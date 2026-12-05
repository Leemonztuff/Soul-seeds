import * as THREE from 'three';
import {
  buildClosedPrismXY,
  disposeObject3D,
  mergeCleanGeometries,
  toCleanNonIndexed,
} from '../core/geometry';
import { paletteHex, RAMPS, ROLES } from '../core/palette';
import type { MonsterInstance, MonsterSpecies } from '../monsters/types';
import { CreatureAnimator } from './CreatureAnimator';
import {
  computePersonalityPosture,
  resolveAmbientVfxKind,
  resolveCreatureRigId,
  resolveMutationVisuals,
} from './CreaturePersonality';
import { getCreatureSkinTexture } from './CreatureTextures';
import { CreatureVfxController } from './CreatureVfx';
import type {
  CreatureAnimState,
  CreatureRigId,
  CreatureRigParts,
  CreatureVisualProfile,
  MutationVisualTraits,
  PersonalityPosture,
  VfxKind,
} from './types';

export interface CreatureInstance3D {
  readonly group: THREE.Group;
  readonly parts: CreatureRigParts;
  readonly animator: CreatureAnimator;
  readonly vfx: CreatureVfxController;
  readonly profile: CreatureVisualProfile;
  readonly posture: PersonalityPosture;
  readonly mutationVisuals: MutationVisualTraits;
  update(dt: number): void;
  setLocomotion(state: 'idle' | 'walk' | 'run' | 'victory'): void;
  triggerAction(action: 'attack' | 'special' | 'hit' | 'summon' | 'defeat', force?: boolean): boolean;
  triggerBurst(kind: VfxKind, count?: number): void;
  getAnimState(): CreatureAnimState;
  dispose(): void;
}

interface BuilderMats {
  primary: THREE.MeshToonMaterial;
  secondary: THREE.MeshToonMaterial;
  accent: THREE.MeshToonMaterial;
  darkTrim: THREE.MeshToonMaterial;
  eyeIris: THREE.MeshBasicMaterial;
  eyeSclera: THREE.MeshBasicMaterial;
  eyePupil: THREE.MeshBasicMaterial;
  mouthInterior: THREE.MeshBasicMaterial;
}

/**
 * Builds an organic closed low-poly LatheGeometry from [radius, y] control points.
 * Ensures watertight closed caps (first and last point radius = 0).
 */
function buildSculptedLathe(
  points: readonly [number, number][],
  radialSegments = 8,
  scaleX = 1,
  scaleZ = 1,
): THREE.BufferGeometry {
  const vecs = points.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y));
  const raw = new THREE.LatheGeometry(vecs, radialSegments);
  if (scaleX !== 1 || scaleZ !== 1) {
    raw.scale(scaleX, 1, scaleZ);
  }
  const clean = toCleanNonIndexed(raw);
  raw.dispose();
  return clean;
}

/**
 * Builds a tapered curved horn from stacked rings, closed at base and tip.
 */
function buildCurvedHorn(
  length: number,
  baseRadius: number,
  curveBack: number,
  curveOut: number,
  segs = 4,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  let cx = 0;
  let cy = 0;
  let cz = 0;
  const stepY = length / segs;

  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    const r0 = baseRadius * (1 - t0 * 0.85);
    const r1 = i === segs - 1 ? 0.005 : baseRadius * (1 - t1 * 0.85);
    const seg = toCleanNonIndexed(new THREE.CylinderGeometry(r1, r0, stepY * 1.08, 6));
    const dx = curveOut * (t1 - t0) * (1 + t0);
    const dz = curveBack * (t1 - t0) * (1 + t0);
    seg.rotateZ(-dx * 2.2);
    seg.rotateX(dz * 2.2);
    seg.translate(cx + dx * 0.5, cy + stepY * 0.5, cz + dz * 0.5);
    parts.push(seg);
    cx += dx;
    cy += stepY;
    cz += dz;
  }
  return mergeCleanGeometries(parts);
}

/**
 * Creates an expressive layered JRPG eye pair (sclera backing + glowing iris + dark pupil dot).
 */
function attachExpressiveEyes(
  head: THREE.Group,
  mats: BuilderMats,
  opts: {
    spreadX: number;
    y: number;
    z: number;
    size?: number;
    tiltZ?: number;
    glowOnly?: boolean;
  },
): THREE.Mesh[] {
  const created: THREE.Mesh[] = [];
  const s = opts.size ?? 0.085;
  const tilt = opts.tiltZ ?? 0;

  for (const side of [-1, 1]) {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * opts.spreadX, opts.y, opts.z);
    eyeGroup.rotation.z = side * tilt;
    eyeGroup.rotation.y = side * 0.16;

    if (!opts.glowOnly) {
      const scleraGeo = toCleanNonIndexed(new THREE.CylinderGeometry(s, s, 0.025, 6));
      scleraGeo.rotateX(Math.PI * 0.5);
      const sclera = new THREE.Mesh(scleraGeo, mats.eyeSclera);
      eyeGroup.add(sclera);
    }

    const irisGeo = toCleanNonIndexed(new THREE.CylinderGeometry(s * 0.72, s * 0.72, 0.03, 6));
    irisGeo.rotateX(Math.PI * 0.5);
    const iris = new THREE.Mesh(irisGeo, mats.eyeIris);
    iris.position.z = 0.012;
    eyeGroup.add(iris);
    created.push(iris);

    if (!opts.glowOnly) {
      const pupilGeo = toCleanNonIndexed(new THREE.CylinderGeometry(s * 0.34, s * 0.34, 0.032, 5));
      pupilGeo.rotateX(Math.PI * 0.5);
      const pupil = new THREE.Mesh(pupilGeo, mats.eyePupil);
      pupil.position.set(-side * s * 0.12, 0.005, 0.018);
      eyeGroup.add(pupil);
    }

    head.add(eyeGroup);
  }
  return created;
}

function makeMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  castShadow = true,
  receiveShadow = true,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = castShadow;
  m.receiveShadow = receiveShadow;
  return m;
}

// ---------------------------------------------------------------------------
// 1. EMBERLING — Compact fire elemental with curved horns & multi-segment flame tail
// ---------------------------------------------------------------------------
function buildEmberlingRig(mats: BuilderMats, parts: CreatureRigParts): void {
  parts.body.position.y = 0.38;
  parts.body.userData.restY = 0.38;

  // Compact pear-shaped elemental torso
  const torsoGeo = buildSculptedLathe(
    [
      [0, -0.22],
      [0.2, -0.18],
      [0.27, -0.04],
      [0.24, 0.12],
      [0.16, 0.22],
      [0, 0.25],
    ],
    8,
    1.04,
    0.94,
  );
  parts.body.add(makeMesh(torsoGeo, mats.primary));

  // Glowing ember furnace chest crest
  const bellyGeo = buildSculptedLathe(
    [
      [0, -0.14],
      [0.16, -0.06],
      [0.18, 0.05],
      [0.1, 0.14],
      [0, 0.16],
    ],
    6,
    0.95,
    0.45,
  );
  const belly = makeMesh(bellyGeo, mats.accent, false, false);
  belly.position.set(0, -0.02, 0.18);
  parts.body.add(belly);

  // Expressive oversized imp head
  parts.head.position.set(0, 0.3, 0.06);
  const headGeo = buildSculptedLathe(
    [
      [0, -0.18],
      [0.22, -0.13],
      [0.27, 0.02],
      [0.24, 0.16],
      [0.14, 0.23],
      [0, 0.25],
    ],
    8,
    1.08,
    0.98,
  );
  parts.head.add(makeMesh(headGeo, mats.primary));

  // Cheek flame tufts
  for (const side of [-1, 1]) {
    const tuftGeo = buildClosedPrismXY(
      [
        [0, 0],
        [side * 0.16, 0.04],
        [side * 0.12, -0.08],
      ],
      -0.03,
      0.03,
    );
    const tuft = makeMesh(tuftGeo, mats.accent);
    tuft.position.set(side * 0.2, -0.02, 0.02);
    parts.head.add(tuft);
  }

  // Twin curved obsidian-ember horns
  for (const side of [-1, 1]) {
    const hornGeo = buildCurvedHorn(0.3, 0.065, -0.12, side * 0.14, 4);
    const horn = makeMesh(hornGeo, mats.darkTrim);
    horn.position.set(side * 0.14, 0.18, -0.02);
    parts.head.add(horn);
    parts.distinctives.push(horn);
  }

  // Expressive slanted glowing eyes + impish brow
  parts.eyes.push(
    ...attachExpressiveEyes(parts.head, mats, {
      spreadX: 0.105,
      y: 0.04,
      z: 0.225,
      size: 0.075,
      tiltZ: -0.22,
    }),
  );

  // Hinged imp jaw with small fangs
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.08, 0.16);
  const jawGeo = buildSculptedLathe(
    [
      [0, -0.05],
      [0.11, -0.02],
      [0.12, 0.03],
      [0, 0.04],
    ],
    6,
    1.1,
    0.75,
  );
  jaw.add(makeMesh(jawGeo, mats.secondary, false, false));
  for (const fx of [-0.055, 0.055]) {
    const fang = makeMesh(toCleanNonIndexed(new THREE.ConeGeometry(0.02, 0.055, 4)), mats.eyeSclera, false, false);
    fang.position.set(fx, 0.03, 0.06);
    jaw.add(fang);
  }
  parts.head.add(jaw);
  parts.jaw = jaw;
  parts.body.add(parts.head);

  // Nimble arms with ember claws
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.26, 0.08, 0.03);
    const upper = buildSculptedLathe(
      [
        [0, -0.22],
        [0.065, -0.16],
        [0.055, -0.02],
        [0.07, 0.04],
        [0, 0.06],
      ],
      6,
    );
    arm.add(makeMesh(upper, mats.secondary));
    const claw = makeMesh(toCleanNonIndexed(new THREE.ConeGeometry(0.045, 0.11, 4)), mats.accent);
    claw.rotation.x = Math.PI * 0.85;
    claw.position.set(0, -0.22, 0.04);
    arm.add(claw);
    parts.body.add(arm);
    if (side < 0) parts.leftArm = arm;
    else parts.rightArm = arm;
  }

  // Sturdy nimble feet
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.14, -0.16, 0.02);
    const thigh = buildSculptedLathe(
      [
        [0, -0.22],
        [0.08, -0.18],
        [0.07, -0.05],
        [0.085, 0.03],
        [0, 0.05],
      ],
      6,
      1,
      1.2,
    );
    leg.add(makeMesh(thigh, mats.secondary));
    const foot = makeMesh(
      buildClosedPrismXY(
        [
          [-0.07, 0],
          [0.07, 0],
          [0.05, 0.08],
          [-0.05, 0.08],
        ],
        -0.06,
        0.12,
      ),
      mats.darkTrim,
    );
    foot.position.set(0, -0.22, 0.03);
    leg.add(foot);
    parts.body.add(leg);
    if (side < 0) parts.leftLeg = leg;
    else parts.rightLeg = leg;
  }

  // 3-segment curved fiery tail with sculpted flame crown at tip
  let tailParent: THREE.Object3D = parts.body;
  for (let i = 0; i < 3; i++) {
    const seg = new THREE.Group();
    seg.position.set(0, i === 0 ? -0.06 : 0.08, i === 0 ? -0.22 : -0.17);
    const radius = 0.07 - i * 0.016;
    const limb = toCleanNonIndexed(new THREE.CylinderGeometry(radius * 0.8, radius, 0.2, 6));
    limb.rotateX(Math.PI * 0.36);
    limb.translate(0, 0.04, -0.08);
    seg.add(makeMesh(limb, i < 2 ? mats.primary : mats.accent));

    if (i === 2) {
      // Sculpted layered flame tip
      const outerFlame = buildSculptedLathe(
        [
          [0, 0],
          [0.12, 0.08],
          [0.11, 0.18],
          [0.05, 0.3],
          [0, 0.38],
        ],
        6,
      );
      const flameMesh = makeMesh(outerFlame, mats.accent, false, false);
      flameMesh.position.set(0, 0.06, -0.14);
      flameMesh.rotation.x = -0.25;
      seg.add(flameMesh);
      parts.distinctives.push(flameMesh);
    }

    tailParent.add(seg);
    parts.tailSegments.push(seg);
    tailParent = seg;
  }
}

// ---------------------------------------------------------------------------
// 2. MOSSBACK — Defensive plant-bark carapace quadruped with sprouting leaves
// ---------------------------------------------------------------------------
function buildMossbackRig(mats: BuilderMats, parts: CreatureRigParts): void {
  parts.body.position.y = 0.36;
  parts.body.userData.restY = 0.36;

  // Heavy lower belly / underbody
  const underGeo = buildSculptedLathe(
    [
      [0, -0.14],
      [0.34, -0.1],
      [0.39, 0.02],
      [0.34, 0.1],
      [0, 0.12],
    ],
    8,
    1.08,
    1.22,
  );
  parts.body.add(makeMesh(underGeo, mats.secondary));

  // Domed wooden bark & moss carapace shell
  const shellGeo = buildSculptedLathe(
    [
      [0, 0.0],
      [0.44, 0.04],
      [0.42, 0.2],
      [0.31, 0.36],
      [0.16, 0.44],
      [0, 0.46],
    ],
    8,
    1.1,
    1.24,
  );
  const shell = makeMesh(shellGeo, mats.primary);
  shell.position.set(0, 0.02, -0.04);
  parts.body.add(shell);
  parts.distinctives.push(shell);

  // Layered bark shield scutes around shell rim
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const plate = makeMesh(
      buildClosedPrismXY(
        [
          [-0.1, 0],
          [0.1, 0],
          [0.07, 0.16],
          [-0.07, 0.16],
        ],
        -0.04,
        0.04,
      ),
      mats.darkTrim,
    );
    plate.position.set(Math.sin(a) * 0.41, 0.12, Math.cos(a) * 0.45 - 0.04);
    plate.rotation.y = a;
    plate.rotation.x = -0.35;
    parts.body.add(plate);
  }

  // Sprouting 3D leaf crown & bud on top of carapace
  const sproutGroup = new THREE.Group();
  sproutGroup.position.set(0, 0.45, -0.02);
  const stem = makeMesh(toCleanNonIndexed(new THREE.CylinderGeometry(0.025, 0.04, 0.16, 5)), mats.darkTrim);
  stem.position.y = 0.07;
  sproutGroup.add(stem);

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    const leafGeo = buildClosedPrismXY(
      [
        [0, 0],
        [0.08, 0.11],
        [0.03, 0.24],
        [-0.06, 0.14],
      ],
      -0.018,
      0.018,
    );
    const leaf = makeMesh(leafGeo, mats.accent);
    leaf.position.set(0, 0.13, 0);
    leaf.rotation.y = a;
    leaf.rotation.x = 0.85;
    sproutGroup.add(leaf);
  }
  const bud = makeMesh(toCleanNonIndexed(new THREE.OctahedronGeometry(0.065, 0)), mats.eyeIris, false, false);
  bud.position.y = 0.18;
  sproutGroup.add(bud);
  parts.body.add(sproutGroup);
  parts.distinctives.push(sproutGroup);

  // Sturdy tortoise-plant head peeking forward
  parts.head.position.set(0, 0.09, 0.46);
  const headGeo = buildSculptedLathe(
    [
      [0, -0.14],
      [0.2, -0.1],
      [0.24, 0.02],
      [0.2, 0.14],
      [0.1, 0.2],
      [0, 0.21],
    ],
    8,
    1.1,
    1.15,
  );
  parts.head.add(makeMesh(headGeo, mats.secondary));

  // Mossy brow ridge & leaf cheek frills
  const brow = makeMesh(
    buildClosedPrismXY(
      [
        [-0.18, 0],
        [0.18, 0],
        [0.14, 0.08],
        [-0.14, 0.08],
      ],
      -0.06,
      0.08,
    ),
    mats.accent,
  );
  brow.position.set(0, 0.1, 0.15);
  parts.head.add(brow);

  parts.eyes.push(
    ...attachExpressiveEyes(parts.head, mats, {
      spreadX: 0.11,
      y: 0.04,
      z: 0.21,
      size: 0.068,
    }),
  );

  // Sturdy rounded lower jaw
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.07, 0.14);
  const jawMesh = makeMesh(
    buildSculptedLathe(
      [
        [0, -0.05],
        [0.14, -0.02],
        [0.15, 0.03],
        [0, 0.04],
      ],
      6,
      1.05,
      0.85,
    ),
    mats.darkTrim,
    false,
    false,
  );
  jaw.add(jawMesh);
  parts.head.add(jaw);
  parts.jaw = jaw;
  parts.body.add(parts.head);

  // 4 Pillar-like tree-root legs
  const legSpecs: Array<{
    key: 'leftLeg' | 'rightLeg' | 'backLeftLeg' | 'backRightLeg';
    x: number;
    z: number;
  }> = [
    { key: 'leftLeg', x: -0.32, z: 0.26 },
    { key: 'rightLeg', x: 0.32, z: 0.26 },
    { key: 'backLeftLeg', x: -0.32, z: -0.28 },
    { key: 'backRightLeg', x: 0.32, z: -0.28 },
  ];
  for (const spec of legSpecs) {
    const leg = new THREE.Group();
    leg.position.set(spec.x, -0.04, spec.z);
    const stump = buildSculptedLathe(
      [
        [0, -0.31],
        [0.14, -0.29],
        [0.11, -0.12],
        [0.13, 0.02],
        [0, 0.06],
      ],
      7,
    );
    leg.add(makeMesh(stump, mats.darkTrim));
    const mossCap = makeMesh(toCleanNonIndexed(new THREE.CylinderGeometry(0.12, 0.13, 0.07, 6)), mats.accent);
    mossCap.position.y = -0.04;
    leg.add(mossCap);
    parts.body.add(leg);
    parts[spec.key] = leg;
  }

  // Stubby mossy leaf tail
  const tailSeg = new THREE.Group();
  tailSeg.position.set(0, -0.02, -0.48);
  const tailGeo = buildSculptedLathe(
    [
      [0, 0],
      [0.09, 0.06],
      [0.06, 0.16],
      [0, 0.22],
    ],
    6,
  );
  tailGeo.rotateX(-Math.PI * 0.55);
  tailSeg.add(makeMesh(tailGeo, mats.accent));
  parts.body.add(tailSeg);
  parts.tailSegments.push(tailSeg);
}

// ---------------------------------------------------------------------------
// 3. AQUAFIN — Sleek aquatic creature with pectoral/dorsal fins & fluke tail
// ---------------------------------------------------------------------------
function buildAquafinRig(mats: BuilderMats, parts: CreatureRigParts): void {
  parts.body.position.y = 0.44;
  parts.body.userData.restY = 0.44;

  // Streamlined teardrop amphibious swimmer torso
  const torsoGeo = buildSculptedLathe(
    [
      [0, -0.28],
      [0.18, -0.2],
      [0.26, -0.02],
      [0.24, 0.16],
      [0.15, 0.28],
      [0, 0.32],
    ],
    8,
    0.96,
    1.16,
  );
  torsoGeo.rotateX(0.32);
  parts.body.add(makeMesh(torsoGeo, mats.primary));

  // Pale cream-aqua belly plating
  const bellyGeo = buildSculptedLathe(
    [
      [0, -0.2],
      [0.16, -0.06],
      [0.17, 0.08],
      [0.09, 0.2],
      [0, 0.22],
    ],
    6,
    0.9,
    0.45,
  );
  const belly = makeMesh(bellyGeo, mats.secondary, false, false);
  belly.position.set(0, -0.02, 0.2);
  belly.rotation.x = 0.22;
  parts.body.add(belly);

  // Swept dorsal crest fin along spine
  const dorsalGeo = buildClosedPrismXY(
    [
      [0, 0],
      [0.04, 0.26],
      [-0.14, 0.18],
      [-0.24, -0.08],
      [-0.08, -0.14],
    ],
    -0.025,
    0.025,
  );
  dorsalGeo.rotateY(Math.PI * 0.5);
  const dorsal = makeMesh(dorsalGeo, mats.accent);
  dorsal.position.set(0, 0.18, -0.18);
  parts.body.add(dorsal);
  parts.distinctives.push(dorsal);

  // Expressive aquatic head with cheek gill fins
  parts.head.position.set(0, 0.3, 0.15);
  const headGeo = buildSculptedLathe(
    [
      [0, -0.15],
      [0.22, -0.1],
      [0.25, 0.03],
      [0.2, 0.15],
      [0.1, 0.21],
      [0, 0.22],
    ],
    8,
    1.08,
    1.18,
  );
  parts.head.add(makeMesh(headGeo, mats.primary));

  // Cheek gill fins
  for (const side of [-1, 1]) {
    const gillGeo = buildClosedPrismXY(
      [
        [0, 0],
        [side * 0.22, 0.11],
        [side * 0.18, -0.07],
      ],
      -0.02,
      0.02,
    );
    const gill = makeMesh(gillGeo, mats.accent);
    gill.position.set(side * 0.2, 0.02, -0.02);
    gill.rotation.y = -side * 0.35;
    parts.head.add(gill);
  }

  // Head crest fin
  const headFinGeo = buildClosedPrismXY(
    [
      [0, 0],
      [0.14, 0.19],
      [-0.12, 0.13],
      [-0.16, -0.02],
    ],
    -0.02,
    0.02,
  );
  headFinGeo.rotateY(Math.PI * 0.5);
  const headFin = makeMesh(headFinGeo, mats.accent);
  headFin.position.set(0, 0.17, -0.04);
  parts.head.add(headFin);

  parts.eyes.push(
    ...attachExpressiveEyes(parts.head, mats, {
      spreadX: 0.12,
      y: 0.045,
      z: 0.24,
      size: 0.078,
    }),
  );

  const jaw = new THREE.Group();
  jaw.position.set(0, -0.07, 0.16);
  const jawGeo = buildSculptedLathe(
    [
      [0, -0.045],
      [0.13, -0.015],
      [0.14, 0.025],
      [0, 0.035],
    ],
    6,
    1.05,
    0.9,
  );
  jaw.add(makeMesh(jawGeo, mats.secondary, false, false));
  parts.head.add(jaw);
  parts.jaw = jaw;
  parts.body.add(parts.head);

  // Articulated pectoral paddle fins (animated via wingsOrFins)
  for (const side of [-1, 1]) {
    const fin = new THREE.Group();
    fin.position.set(side * 0.23, 0.06, 0.04);
    fin.rotation.z = side * -0.25;
    fin.userData.restRotZ = side * -0.25;

    const bladeGeo = buildClosedPrismXY(
      [
        [0, 0.05],
        [side * 0.32, 0.02],
        [side * 0.26, -0.14],
        [side * 0.04, -0.09],
      ],
      -0.025,
      0.025,
    );
    fin.add(makeMesh(bladeGeo, mats.accent));
    parts.body.add(fin);
    parts.wingsOrFins.push(fin);
  }

  // Webbed hind legs
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.16, -0.2, 0.04);
    const shin = buildSculptedLathe(
      [
        [0, -0.24],
        [0.075, -0.2],
        [0.065, -0.04],
        [0.08, 0.03],
        [0, 0.05],
      ],
      6,
    );
    leg.add(makeMesh(shin, mats.primary));
    const flipper = makeMesh(
      buildClosedPrismXY(
        [
          [-0.09, 0],
          [0.09, 0],
          [0.12, 0.05],
          [-0.12, 0.05],
        ],
        -0.06,
        0.16,
      ),
      mats.accent,
    );
    flipper.position.set(0, -0.24, 0.06);
    leg.add(flipper);
    parts.body.add(leg);
    if (side < 0) parts.leftLeg = leg;
    else parts.rightLeg = leg;
  }

  // 3-segment flexible swimmer tail with wide twin-lobed tail fluke
  let tailParent: THREE.Object3D = parts.body;
  for (let i = 0; i < 3; i++) {
    const seg = new THREE.Group();
    seg.position.set(0, i === 0 ? -0.14 : 0.02, i === 0 ? -0.24 : -0.2);
    const r = 0.11 - i * 0.025;
    const bodySeg = toCleanNonIndexed(new THREE.CylinderGeometry(r * 0.72, r, 0.24, 6));
    bodySeg.rotateX(Math.PI * 0.5);
    bodySeg.translate(0, 0, -0.1);
    seg.add(makeMesh(bodySeg, mats.primary));

    if (i === 2) {
      // Wide crescent caudal fluke
      const fluke = makeMesh(
        buildClosedPrismXY(
          [
            [0, 0],
            [0.24, 0.19],
            [0.08, 0.03],
            [0.24, -0.15],
            [-0.04, -0.06],
            [-0.24, -0.15],
            [-0.08, 0.03],
            [-0.24, 0.19],
          ],
          -0.02,
          0.02,
        ),
        mats.accent,
      );
      fluke.rotation.x = Math.PI * 0.45;
      fluke.position.set(0, 0.02, -0.2);
      seg.add(fluke);
      parts.distinctives.push(fluke);
    }

    tailParent.add(seg);
    parts.tailSegments.push(seg);
    tailParent = seg;
  }
}

// ---------------------------------------------------------------------------
// 4. STONECLAW — Heavy armored mineral golem with oversized gauntlets & claws
// ---------------------------------------------------------------------------
function buildStoneclawRig(mats: BuilderMats, parts: CreatureRigParts): void {
  parts.body.position.y = 0.58;
  parts.body.userData.restY = 0.58;

  // Massive faceted broad-shouldered basalt torso
  const torsoGeo = buildSculptedLathe(
    [
      [0, -0.28],
      [0.26, -0.24],
      [0.34, -0.05],
      [0.44, 0.18],
      [0.38, 0.34],
      [0, 0.38],
    ],
    7,
    1.15,
    0.88,
  );
  parts.body.add(makeMesh(torsoGeo, mats.primary));

  // Glowing mineral core fissure embedded in chest
  const core = makeMesh(toCleanNonIndexed(new THREE.OctahedronGeometry(0.14, 0)), mats.accent, false, false);
  core.scale.set(1.1, 1.3, 0.55);
  core.position.set(0, 0.1, 0.34);
  parts.body.add(core);
  parts.distinctives.push(core);

  // Dorsal craggy rock plates
  for (let i = 0; i < 3; i++) {
    const spike = makeMesh(toCleanNonIndexed(new THREE.ConeGeometry(0.11, 0.26, 5)), mats.secondary);
    spike.position.set((i - 1) * 0.18, 0.36 - Math.abs(i - 1) * 0.06, -0.18);
    spike.rotation.x = -0.35;
    parts.body.add(spike);
  }

  // Heavy recessed armored stone head
  parts.head.position.set(0, 0.38, 0.12);
  const headGeo = buildSculptedLathe(
    [
      [0, -0.14],
      [0.2, -0.1],
      [0.24, 0.04],
      [0.21, 0.16],
      [0, 0.2],
    ],
    6,
    1.14,
    1.04,
  );
  parts.head.add(makeMesh(headGeo, mats.secondary));

  // Angular stone brow visor
  const visor = makeMesh(
    buildClosedPrismXY(
      [
        [-0.22, 0],
        [0.22, 0],
        [0.16, 0.1],
        [-0.16, 0.1],
      ],
      -0.06,
      0.09,
    ),
    mats.darkTrim,
  );
  visor.position.set(0, 0.09, 0.16);
  parts.head.add(visor);

  parts.eyes.push(
    ...attachExpressiveEyes(parts.head, mats, {
      spreadX: 0.095,
      y: 0.03,
      z: 0.215,
      size: 0.062,
      tiltZ: -0.25,
      glowOnly: true,
    }),
  );

  // Heavy rocky jaw
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.07, 0.12);
  const jawMesh = makeMesh(
    buildClosedPrismXY(
      [
        [-0.15, -0.05],
        [0.15, -0.05],
        [0.12, 0.04],
        [-0.12, 0.04],
      ],
      -0.06,
      0.1,
    ),
    mats.primary,
  );
  jaw.add(jawMesh);
  parts.head.add(jaw);
  parts.jaw = jaw;
  parts.body.add(parts.head);

  // Oversized rocky gauntlet arms with 3-claw mineral fists
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.48, 0.2, 0.02);

    // Massive boulder pauldron
    const pauldron = makeMesh(toCleanNonIndexed(new THREE.DodecahedronGeometry(0.21, 0)), mats.secondary);
    pauldron.position.set(side * 0.04, 0.08, 0);
    arm.add(pauldron);

    // Thick stone forearm expanding into gauntlet
    const forearm = buildSculptedLathe(
      [
        [0, -0.52],
        [0.2, -0.44],
        [0.17, -0.22],
        [0.12, -0.02],
        [0, 0.04],
      ],
      6,
      1.05,
      1.15,
    );
    arm.add(makeMesh(forearm, mats.primary));

    // Three oversized mineral claws per hand
    for (let c = -1; c <= 1; c++) {
      const claw = makeMesh(toCleanNonIndexed(new THREE.ConeGeometry(0.055, 0.22, 4)), mats.accent);
      claw.rotation.x = Math.PI * 0.85;
      claw.position.set(c * 0.075, -0.54, 0.1);
      arm.add(claw);
    }
    parts.distinctives.push(arm);
    parts.body.add(arm);
    if (side < 0) parts.leftArm = arm;
    else parts.rightArm = arm;
  }

  // Heavy pillar legs
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.22, -0.22, 0);
    const pillar = buildSculptedLathe(
      [
        [0, -0.36],
        [0.16, -0.34],
        [0.14, -0.14],
        [0.16, 0.02],
        [0, 0.06],
      ],
      6,
      1.05,
      1.2,
    );
    leg.add(makeMesh(pillar, mats.secondary));
    const toe = makeMesh(toCleanNonIndexed(new THREE.ConeGeometry(0.07, 0.14, 4)), mats.darkTrim);
    toe.rotation.x = Math.PI * 0.5;
    toe.position.set(0, -0.3, 0.16);
    leg.add(toe);
    parts.body.add(leg);
    if (side < 0) parts.leftLeg = leg;
    else parts.rightLeg = leg;
  }
}

// ---------------------------------------------------------------------------
// 5. WISPKIN — Floating hooded magic sprite with orbiting crystal shards & halo
// ---------------------------------------------------------------------------
function buildWispkinRig(mats: BuilderMats, parts: CreatureRigParts): void {
  // Hovers cleanly above ground
  parts.body.position.y = 0.64;
  parts.body.userData.restY = 0.64;

  // Sculpted flowing floating cloak/bell robe
  const robeGeo = buildSculptedLathe(
    [
      [0, -0.34],
      [0.12, -0.28],
      [0.28, -0.16],
      [0.24, 0.04],
      [0.16, 0.2],
      [0, 0.24],
    ],
    8,
  );
  parts.body.add(makeMesh(robeGeo, mats.primary));

  // Glowing arcane heart core hovering under collar
  const gem = makeMesh(toCleanNonIndexed(new THREE.OctahedronGeometry(0.1, 0)), mats.accent, false, false);
  gem.position.set(0, 0.06, 0.2);
  parts.body.add(gem);
  parts.distinctives.push(gem);

  // Expressive pointed wizard hood head with shadowed face recess & luminous eyes
  parts.head.position.set(0, 0.26, 0.02);
  const hoodGeo = buildSculptedLathe(
    [
      [0, -0.12],
      [0.24, -0.06],
      [0.26, 0.06],
      [0.19, 0.2],
      [0.09, 0.34],
      [0, 0.44],
    ],
    8,
    1.02,
    1.08,
  );
  const hood = makeMesh(hoodGeo, mats.primary);
  hood.rotation.x = -0.18;
  parts.head.add(hood);

  // Shadowed face interior sphere
  const faceVoid = makeMesh(
    buildSculptedLathe(
      [
        [0, -0.13],
        [0.16, -0.08],
        [0.17, 0.04],
        [0.12, 0.14],
        [0, 0.16],
      ],
      7,
    ),
    mats.mouthInterior,
    false,
    false,
  );
  faceVoid.position.set(0, 0.01, 0.12);
  parts.head.add(faceVoid);

  // Oversized glowing oval spirit eyes
  parts.eyes.push(
    ...attachExpressiveEyes(parts.head, mats, {
      spreadX: 0.075,
      y: 0.035,
      z: 0.265,
      size: 0.064,
      glowOnly: true,
    }),
  );

  // Pointed curved hat brim collar
  const brim = makeMesh(toCleanNonIndexed(new THREE.TorusGeometry(0.24, 0.045, 5, 10)), mats.secondary);
  brim.rotation.x = Math.PI * 0.48;
  brim.position.set(0, -0.05, 0.02);
  parts.head.add(brim);
  parts.body.add(parts.head);

  // Floating sleeve hands
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.24, 0.04, 0.06);
    const sleeve = toCleanNonIndexed(new THREE.ConeGeometry(0.085, 0.24, 6));
    sleeve.rotateZ(side * 0.45);
    arm.add(makeMesh(sleeve, mats.secondary));
    const wispOrb = makeMesh(toCleanNonIndexed(new THREE.OctahedronGeometry(0.05, 0)), mats.accent, false, false);
    wispOrb.position.set(side * 0.06, -0.12, 0.04);
    arm.add(wispOrb);
    parts.body.add(arm);
    if (side < 0) parts.leftArm = arm;
    else parts.rightArm = arm;
  }

  // Floating runic wing shards (animated via wingsOrFins)
  for (const side of [-1, 1]) {
    const shardPivot = new THREE.Group();
    shardPivot.position.set(side * 0.36, 0.18, -0.06);
    shardPivot.userData.restRotZ = side * 0.2;
    shardPivot.rotation.z = side * 0.2;

    const crystal = makeMesh(
      buildSculptedLathe(
        [
          [0, -0.18],
          [0.08, -0.02],
          [0.06, 0.12],
          [0, 0.26],
        ],
        5,
      ),
      mats.accent,
      false,
      false,
    );
    shardPivot.add(crystal);
    parts.body.add(shardPivot);
    parts.wingsOrFins.push(shardPivot);
  }

  // Orbiting arcane halo ring with luminous nodes (animated via haloRings)
  const haloGroup = new THREE.Group();
  haloGroup.position.set(0, 0.2, -0.04);
  const ring = makeMesh(toCleanNonIndexed(new THREE.TorusGeometry(0.46, 0.028, 5, 14)), mats.accent, false, false);
  ring.rotation.x = Math.PI * 0.42;
  haloGroup.add(ring);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const node = makeMesh(toCleanNonIndexed(new THREE.OctahedronGeometry(0.055, 0)), mats.eyeIris, false, false);
    node.position.set(Math.cos(a) * 0.46, Math.sin(a) * 0.12, Math.sin(a) * 0.44);
    haloGroup.add(node);
  }
  parts.body.add(haloGroup);
  parts.haloRings.push(haloGroup);

  // Trailing ethereal wisp tail
  let tailParent: THREE.Object3D = parts.body;
  for (let i = 0; i < 2; i++) {
    const seg = new THREE.Group();
    seg.position.set(0, i === 0 ? -0.3 : -0.14, i === 0 ? -0.08 : -0.1);
    const wisp = makeMesh(
      toCleanNonIndexed(new THREE.ConeGeometry(0.09 - i * 0.03, 0.2, 5)),
      i === 0 ? mats.secondary : mats.accent,
      false,
      false,
    );
    wisp.rotation.x = Math.PI * 0.82;
    seg.add(wisp);
    tailParent.add(seg);
    parts.tailSegments.push(seg);
    tailParent = seg;
  }
}

// ---------------------------------------------------------------------------
// 6. THORNBEAST — Aggressive horned & spined quadruped predator with hinged jaw
// ---------------------------------------------------------------------------
function buildThornbeastRig(mats: BuilderMats, parts: CreatureRigParts): void {
  parts.body.position.y = 0.48;
  parts.body.userData.restY = 0.48;

  // Muscular arched predatory quadruped torso (chest + tapered haunch)
  const torsoGeo = buildSculptedLathe(
    [
      [0, -0.46],
      [0.2, -0.38],
      [0.22, -0.12],
      [0.28, 0.16],
      [0.25, 0.36],
      [0, 0.42],
    ],
    8,
    1.0,
    0.96,
  );
  torsoGeo.rotateX(Math.PI * 0.5);
  parts.body.add(makeMesh(torsoGeo, mats.primary));

  // Bristled shoulder mane ruff
  const mane = makeMesh(
    buildSculptedLathe(
      [
        [0, -0.18],
        [0.3, -0.06],
        [0.33, 0.06],
        [0.24, 0.18],
        [0, 0.2],
      ],
      7,
    ),
    mats.secondary,
  );
  mane.rotation.x = Math.PI * 0.45;
  mane.position.set(0, 0.08, 0.24);
  parts.body.add(mane);

  // Row of razor thorn spines along the back
  for (let i = 0; i < 4; i++) {
    const spine = makeMesh(
      toCleanNonIndexed(new THREE.ConeGeometry(0.06 - i * 0.008, 0.24 - i * 0.02, 4)),
      mats.accent,
    );
    spine.position.set(0, 0.24 - i * 0.015, 0.22 - i * 0.19);
    spine.rotation.x = -0.45;
    parts.body.add(spine);
    parts.distinctives.push(spine);
  }

  // Fierce predatory head with swept ears, fierce eyes & hinged fanged jaw
  parts.head.position.set(0, 0.16, 0.44);
  const skull = buildSculptedLathe(
    [
      [0, -0.16],
      [0.22, -0.1],
      [0.24, 0.04],
      [0.18, 0.18],
      [0, 0.22],
    ],
    7,
    1.0,
    1.22,
  );
  parts.head.add(makeMesh(skull, mats.primary));

  // Upper muzzle snout
  const snout = makeMesh(
    buildClosedPrismXY(
      [
        [-0.12, -0.04],
        [0.12, -0.04],
        [0.09, 0.08],
        [-0.09, 0.08],
      ],
      0,
      0.22,
    ),
    mats.secondary,
  );
  snout.position.set(0, 0.01, 0.14);
  parts.head.add(snout);

  // Swept-back sharp predator ears + brow thorns
  for (const side of [-1, 1]) {
    const ear = makeMesh(buildCurvedHorn(0.24, 0.06, -0.16, side * 0.1, 3), mats.darkTrim);
    ear.position.set(side * 0.14, 0.14, -0.02);
    parts.head.add(ear);
  }

  parts.eyes.push(
    ...attachExpressiveEyes(parts.head, mats, {
      spreadX: 0.11,
      y: 0.075,
      z: 0.22,
      size: 0.066,
      tiltZ: -0.32,
    }),
  );

  // Pronounced hinged jaw with gleaming fangs
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.06, 0.14);
  const jawMesh = makeMesh(
    buildClosedPrismXY(
      [
        [-0.11, -0.06],
        [0.11, -0.06],
        [0.09, 0.02],
        [-0.09, 0.02],
      ],
      0,
      0.22,
    ),
    mats.darkTrim,
  );
  jaw.add(jawMesh);
  for (const fx of [-0.07, 0.07]) {
    const fang = makeMesh(toCleanNonIndexed(new THREE.ConeGeometry(0.024, 0.085, 4)), mats.eyeSclera, false, false);
    fang.position.set(fx, 0.035, 0.17);
    jaw.add(fang);
  }
  parts.head.add(jaw);
  parts.jaw = jaw;
  parts.body.add(parts.head);

  // 4 Articulated predatory legs with sharp claws
  const legSpecs: Array<{
    key: 'leftLeg' | 'rightLeg' | 'backLeftLeg' | 'backRightLeg';
    x: number;
    z: number;
  }> = [
    { key: 'leftLeg', x: -0.22, z: 0.24 },
    { key: 'rightLeg', x: 0.22, z: 0.24 },
    { key: 'backLeftLeg', x: -0.21, z: -0.3 },
    { key: 'backRightLeg', x: 0.21, z: -0.3 },
  ];
  for (const spec of legSpecs) {
    const leg = new THREE.Group();
    leg.position.set(spec.x, -0.04, spec.z);
    const limb = buildSculptedLathe(
      [
        [0, -0.42],
        [0.075, -0.38],
        [0.06, -0.18],
        [0.1, -0.02],
        [0, 0.06],
      ],
      6,
      0.95,
      1.15,
    );
    leg.add(makeMesh(limb, mats.secondary));

    const pawClaw = makeMesh(toCleanNonIndexed(new THREE.ConeGeometry(0.045, 0.12, 4)), mats.accent);
    pawClaw.rotation.x = Math.PI * 0.5;
    pawClaw.position.set(0, -0.4, 0.1);
    leg.add(pawClaw);

    parts.body.add(leg);
    parts[spec.key] = leg;
  }

  // 3-segment barbed whip tail
  let tailParent: THREE.Object3D = parts.body;
  for (let i = 0; i < 3; i++) {
    const seg = new THREE.Group();
    seg.position.set(0, i === 0 ? 0.04 : 0.03, i === 0 ? -0.42 : -0.2);
    const r = 0.065 - i * 0.014;
    const bone = toCleanNonIndexed(new THREE.CylinderGeometry(r * 0.75, r, 0.22, 5));
    bone.rotateX(Math.PI * 0.45);
    bone.translate(0, 0.02, -0.1);
    seg.add(makeMesh(bone, mats.primary));
    if (i >= 1) {
      const barb = makeMesh(toCleanNonIndexed(new THREE.ConeGeometry(0.04, 0.14, 4)), mats.accent);
      barb.position.set(0, 0.07, -0.12);
      barb.rotation.x = -0.4;
      seg.add(barb);
    }
    tailParent.add(seg);
    parts.tailSegments.push(seg);
    tailParent = seg;
  }
}

// ---------------------------------------------------------------------------
// 7. SUMMONER — Articulated JRPG Summoner Protagonist with crystal staff
// ---------------------------------------------------------------------------
function buildSummonerRig(mats: BuilderMats, parts: CreatureRigParts): void {
  parts.body.position.y = 0.52;
  parts.body.userData.restY = 0.52;

  // Flowing adventurer tunic/cloak
  const tunic = buildSculptedLathe(
    [
      [0, -0.28],
      [0.3, -0.24],
      [0.24, -0.02],
      [0.22, 0.18],
      [0.14, 0.28],
      [0, 0.3],
    ],
    8,
  );
  parts.body.add(makeMesh(tunic, mats.primary));

  // Shoulder mantle & belt sash
  const mantle = makeMesh(toCleanNonIndexed(new THREE.CylinderGeometry(0.18, 0.3, 0.16, 7)), mats.secondary);
  mantle.position.y = 0.22;
  parts.body.add(mantle);

  // Expressive JRPG head with pointed summoner hat
  parts.head.position.set(0, 0.42, 0);
  const face = buildSculptedLathe(
    [
      [0, -0.14],
      [0.17, -0.1],
      [0.19, 0.02],
      [0.17, 0.13],
      [0, 0.17],
    ],
    8,
  );
  parts.head.add(makeMesh(face, mats.accent));

  // Pointed summoner hat with wide brim
  const brim = makeMesh(toCleanNonIndexed(new THREE.CylinderGeometry(0.32, 0.34, 0.05, 8)), mats.primary);
  brim.position.y = 0.13;
  parts.head.add(brim);

  const hatCone = makeMesh(buildCurvedHorn(0.36, 0.21, -0.12, 0.04, 3), mats.primary);
  hatCone.position.set(0, 0.14, 0);
  parts.head.add(hatCone);

  parts.eyes.push(
    ...attachExpressiveEyes(parts.head, mats, {
      spreadX: 0.072,
      y: 0.02,
      z: 0.175,
      size: 0.048,
    }),
  );
  parts.body.add(parts.head);

  // Arms + Summoner Crystal Staff on right arm
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.24, 0.18, 0);
    const sleeve = toCleanNonIndexed(new THREE.CylinderGeometry(0.055, 0.075, 0.32, 6));
    sleeve.translate(0, -0.14, 0);
    arm.add(makeMesh(sleeve, mats.secondary));

    if (side > 0) {
      const staff = makeMesh(toCleanNonIndexed(new THREE.CylinderGeometry(0.028, 0.035, 1.15, 6)), mats.darkTrim);
      staff.position.set(0.08, -0.02, 0.12);
      arm.add(staff);
      const orb = makeMesh(toCleanNonIndexed(new THREE.OctahedronGeometry(0.1, 0)), mats.eyeIris, false, false);
      orb.position.set(0.08, 0.58, 0.12);
      arm.add(orb);
      parts.distinctives.push(orb);
    }

    parts.body.add(arm);
    if (side < 0) parts.leftArm = arm;
    else parts.rightArm = arm;
  }

  // Boots/legs
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * 0.11, -0.24, 0);
    const boot = toCleanNonIndexed(new THREE.CylinderGeometry(0.065, 0.075, 0.28, 6));
    boot.translate(0, -0.14, 0);
    leg.add(makeMesh(boot, mats.darkTrim));
    parts.body.add(leg);
    if (side < 0) parts.leftLeg = leg;
    else parts.rightLeg = leg;
  }
}

// ---------------------------------------------------------------------------
// Mutation anatomical attachments (100% driven by real MutationRecord)
// ---------------------------------------------------------------------------
function attachMutationAnatomy(
  parts: CreatureRigParts,
  traits: MutationVisualTraits,
  toonGradient: THREE.DataTexture,
): void {
  if (!traits.hasMutation) return;

  if (traits.addCrownHalo) {
    const goldMat = new THREE.MeshBasicMaterial({ color: paletteHex(ROLES.uiGold) });
    const crownGroup = new THREE.Group();
    crownGroup.position.set(0, 0.36, 0);
    const ring = makeMesh(toCleanNonIndexed(new THREE.TorusGeometry(0.24, 0.026, 5, 12)), goldMat, false, false);
    ring.rotation.x = Math.PI * 0.5;
    crownGroup.add(ring);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const star = makeMesh(toCleanNonIndexed(new THREE.OctahedronGeometry(0.048, 0)), goldMat, false, false);
      star.position.set(Math.cos(a) * 0.24, 0.05, Math.sin(a) * 0.24);
      crownGroup.add(star);
    }
    parts.mutationGroup.add(crownGroup);
    parts.head.add(parts.mutationGroup);
    parts.haloRings.push(crownGroup);
  }

  if (traits.addCrystalSpines) {
    const crystalMat = new THREE.MeshToonMaterial({
      color: paletteHex(5),
      emissive: paletteHex(5),
      emissiveIntensity: 0.32,
      gradientMap: toonGradient,
    });
    for (let i = 0; i < 3; i++) {
      const shard = makeMesh(toCleanNonIndexed(new THREE.ConeGeometry(0.065, 0.28, 5)), crystalMat);
      shard.position.set((i - 1) * 0.14, 0.34, -0.14 - Math.abs(i - 1) * 0.06);
      shard.rotation.x = -0.35;
      shard.rotation.z = (1 - i) * 0.25;
      parts.mutationGroup.add(shard);
    }
    parts.body.add(parts.mutationGroup);
  }

  if (traits.addFeralHorns) {
    const feralMat = new THREE.MeshToonMaterial({
      color: paletteHex(24),
      emissive: paletteHex(23),
      emissiveIntensity: 0.22,
      gradientMap: toonGradient,
    });
    for (const side of [-1, 1]) {
      const horn = makeMesh(buildCurvedHorn(0.32, 0.058, -0.16, side * 0.18, 4), feralMat);
      horn.position.set(side * 0.16, 0.22, -0.02);
      parts.mutationGroup.add(horn);
    }
    parts.head.add(parts.mutationGroup);
  }
}

function getEyeColorIndex(rigId: CreatureRigId, mutationTraits: MutationVisualTraits): number {
  if (mutationTraits.eyeColorOverride !== null) {
    return mutationTraits.eyeColorOverride;
  }
  switch (rigId) {
    case 'emberling':
      return ROLES.uiGold;
    case 'mossback':
      return 45; // lima-brillo
    case 'aquafin':
      return 5; // aqua-vivo
    case 'stoneclaw':
      return 25; // naranja-calido
    case 'wispkin':
      return ROLES.uiGold;
    case 'thornbeast':
      return 28; // coral-rosa
    case 'summoner':
      return 5; // aqua-vivo
  }
}

/**
 * Builds a complete, articulated, animated 3D creature instance with procedural pixel-art
 * textures, personality posture, mutation anatomy, and pooled elemental VFX.
 */
export function createCreatureInstance3D(
  profile: CreatureVisualProfile,
  toonGradient: THREE.DataTexture,
): CreatureInstance3D {
  const posture = computePersonalityPosture(profile.behavior, profile.agility);
  const mutationVisuals = resolveMutationVisuals(profile.mutation);

  const root = new THREE.Group();
  root.name = `creature_${profile.rigId}_${profile.speciesId}`;
  const body = new THREE.Group();
  body.name = 'body';
  const head = new THREE.Group();
  head.name = 'head';
  const mutationGroup = new THREE.Group();
  mutationGroup.name = 'mutation_traits';
  root.add(body);

  const texPrimary = getCreatureSkinTexture(profile.rigId, profile.paletteColors, 'primary');
  const texSecondary = getCreatureSkinTexture(profile.rigId, profile.paletteColors, 'secondary');

  const primaryMat = new THREE.MeshToonMaterial({
    color: texPrimary ? paletteHex(ROLES.uiIvory) : paletteHex(profile.paletteColors[0]),
    ...(texPrimary ? { map: texPrimary } : {}),
    gradientMap: toonGradient,
    emissive: paletteHex(ROLES.uiGold),
    emissiveIntensity: 0,
  });
  const secondaryMat = new THREE.MeshToonMaterial({
    color: texSecondary ? paletteHex(ROLES.uiIvory) : paletteHex(profile.paletteColors[1]),
    ...(texSecondary ? { map: texSecondary } : {}),
    gradientMap: toonGradient,
    emissive: paletteHex(ROLES.uiGold),
    emissiveIntensity: 0,
  });
  const accentMat = new THREE.MeshToonMaterial({
    color: paletteHex(profile.paletteColors[2]),
    gradientMap: toonGradient,
    emissive: paletteHex(profile.paletteColors[2]),
    emissiveIntensity: profile.rigId === 'emberling' || profile.rigId === 'wispkin' ? 0.16 : 0,
  });
  const darkTrimMat = new THREE.MeshToonMaterial({
    color: paletteHex(RAMPS.roca_lado[0]),
    gradientMap: toonGradient,
    emissive: paletteHex(ROLES.uiGold),
    emissiveIntensity: 0,
  });

  const eyeIris = new THREE.MeshBasicMaterial({
    color: paletteHex(getEyeColorIndex(profile.rigId, mutationVisuals)),
  });
  const eyeSclera = new THREE.MeshBasicMaterial({ color: paletteHex(ROLES.uiIvory) });
  const eyePupil = new THREE.MeshBasicMaterial({ color: paletteHex(ROLES.uiInk) });
  const mouthInterior = new THREE.MeshBasicMaterial({ color: paletteHex(ROLES.nightSky) });

  const mats: BuilderMats = {
    primary: primaryMat,
    secondary: secondaryMat,
    accent: accentMat,
    darkTrim: darkTrimMat,
    eyeIris,
    eyeSclera,
    eyePupil,
    mouthInterior,
  };

  const parts: CreatureRigParts = {
    root,
    body,
    head,
    eyes: [],
    tailSegments: [],
    wingsOrFins: [],
    haloRings: [],
    distinctives: [],
    mutationGroup,
    eyeMaterials: [eyeIris],
    bodyMaterials: [primaryMat, secondaryMat, accentMat, darkTrimMat],
  };

  switch (profile.rigId) {
    case 'emberling':
      buildEmberlingRig(mats, parts);
      break;
    case 'mossback':
      buildMossbackRig(mats, parts);
      break;
    case 'aquafin':
      buildAquafinRig(mats, parts);
      break;
    case 'stoneclaw':
      buildStoneclawRig(mats, parts);
      break;
    case 'wispkin':
      buildWispkinRig(mats, parts);
      break;
    case 'thornbeast':
      buildThornbeastRig(mats, parts);
      break;
    case 'summoner':
      buildSummonerRig(mats, parts);
      break;
  }

  attachMutationAnatomy(parts, mutationVisuals, toonGradient);

  const scale = profile.scale ?? 1.0;
  if (scale !== 1.0) {
    root.scale.setScalar(scale);
  }

  // Deterministic phase seed from speciesId so squad creatures breathe asynchronously
  let phaseHash = 0;
  for (let i = 0; i < profile.speciesId.length; i++) {
    phaseHash = (phaseHash * 31 + profile.speciesId.charCodeAt(i)) % 997;
  }
  const animator = new CreatureAnimator(profile.rigId, posture, (phaseHash / 997) * Math.PI * 2);

  const ambientKind = resolveAmbientVfxKind(profile.rigId, profile.element);
  const vfx = new CreatureVfxController(
    ambientKind,
    mutationVisuals.extraVfx,
    profile.rigId === 'stoneclaw' ? 0.72 : profile.rigId === 'wispkin' ? 0.76 : 0.48,
  );
  root.add(vfx.group);

  // Apply initial rest pose immediately
  animator.applyToRig(parts, 0.05);

  return {
    group: root,
    parts,
    animator,
    vfx,
    profile,
    posture,
    mutationVisuals,
    update(dt: number) {
      animator.step(dt);
      animator.applyToRig(parts, dt);
      const state = animator.getState();
      const rateScale =
        state === 'defeat'
          ? 0
          : state === 'special' || state === 'summon'
            ? 2.2
            : state === 'run'
              ? 1.5
              : 1.0;
      vfx.update(dt, rateScale);
    },
    setLocomotion(state) {
      animator.setLocomotionState(state);
    },
    triggerAction(action, force = false) {
      return animator.triggerAction(action, undefined, force);
    },
    triggerBurst(kind, count = 8) {
      vfx.triggerBurst(kind, count);
    },
    getAnimState() {
      return animator.getState();
    },
    dispose() {
      vfx.dispose();
      disposeObject3D(root);
    },
  };
}

/**
 * Helper to construct a CreatureVisualProfile directly from a real MonsterInstance + MonsterSpecies,
 * guaranteeing visual parity across Incubator, Overworld, and Tactical Combat.
 */
export function profileFromMonsterInstance(
  monster: MonsterInstance,
  species: MonsterSpecies,
  scale = 1.0,
): CreatureVisualProfile {
  return {
    speciesId: species.id,
    rigId: resolveCreatureRigId(species.id, species.archetype),
    element: species.element,
    paletteColors: monster.paletteColors,
    behavior: monster.behavior,
    agility: monster.agility,
    mutation: monster.incubationHistory.mutation,
    scale,
  };
}
