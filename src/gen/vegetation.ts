import * as THREE from 'three';
import {
  computeInstancedBounds,
  createBoxSolid,
  makeCrossedCardGeometry,
  makeTwoSidedCardGeometry,
  mergeCleanGeometries,
  toCleanNonIndexed,
} from '../core/geometry';
import { paletteHex, RAMPS, ROLES, type RampIndices } from '../core/palette';
import { fbm2, fbm3 } from '../core/noise';
import { mulberry32, poissonDisc } from '../core/rng';
import { isNearAnyVillageStructure } from '../game/villageLayout';
import type { GeneratedTextures } from './textures';
import type { TerrainData } from './terrain';

export type TreeAgeStage = 'sprout' | 'young' | 'adult' | 'old';
export type TreeSpecies =
  | 'tallSpruce'
  | 'youngPine'
  | 'drySpruce'
  | 'autumnOak'
  | 'pinkCherry'
  | 'birch'
  | 'lollipop';

export interface VegetationRig {
  group: THREE.Group;
  windUniforms: { uTime: { value: number }; uGust: { value: number } };
  setTreesVisible: (visible: boolean) => void;
}

const AGE_SCALE: Record<TreeAgeStage, number> = {
  sprout: 0.48,
  young: 0.74,
  adult: 1.0,
  old: 1.22,
};

function attachWindShader(
  mat: THREE.Material,
  windUniforms: { uTime: { value: number }; uGust: { value: number } },
  strength: number,
  flutterSpeed: number,
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uGust = windUniforms.uGust;
    shader.vertexShader =
      `uniform float uTime;\nuniform float uGust;\n` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec4 wPos = instanceMatrix * vec4(transformed, 1.0);
      #else
        vec4 wPos = vec4(transformed, 1.0);
      #endif
      float hFactor = max(0.0, transformed.y);
      float swayAmp = hFactor * hFactor * ${strength.toFixed(4)} * uGust;
      float phase = wPos.x * 0.45 + wPos.z * 0.35 + uTime * ${flutterSpeed.toFixed(2)};
      transformed.x += sin(phase) * swayAmp;
      transformed.z += cos(phase * 0.83) * swayAmp * 0.65;
      `,
    );
  };
}

function tintGeometry(geo: THREE.BufferGeometry, paletteIdx: number): THREE.BufferGeometry {
  const g = toCleanNonIndexed(geo);
  g.computeVertexNormals();
  const count = g.attributes.position.count;
  const col = new Float32Array(count * 3);
  const c = new THREE.Color(paletteHex(paletteIdx));
  for (let i = 0; i < count; i++) {
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export function buildPineVariant(
  seed: number,
  kind: 'tall' | 'young' = 'tall',
): { trunkGeo: THREE.BufferGeometry; foliageGeo: THREE.BufferGeometry } {
  const rng = mulberry32(seed);
  const height = kind === 'tall' ? 4.4 + rng() * 2.4 : 2.3 + rng() * 1.1;
  const tiers = kind === 'tall' ? 6 + Math.floor(rng() * 3) : 3 + Math.floor(rng() * 2);

  const trunk = new THREE.CylinderGeometry(
    kind === 'tall' ? 0.11 : 0.08,
    kind === 'tall' ? 0.23 : 0.15,
    height * 0.74 + 0.08,
    5,
  );
  trunk.translate(0, height * 0.37, 0);
  const trunkGeo = tintGeometry(trunk, RAMPS.madera_cabana[2]);
  trunk.dispose();

  const cardGeos: THREE.BufferGeometry[] = [];
  for (let t = 0; t < tiers; t++) {
    const ty = tiers === 1 ? 0.5 : t / (tiers - 1);
    const tierY = height * (0.24 + ty * 0.72);
    const baseRadius = kind === 'tall' ? 1.3 + rng() * 0.35 : 0.92 + rng() * 0.25;
    const radius = (1 - ty * 0.76) * baseRadius;
    const cardsInRing = Math.max(5, Math.round((kind === 'tall' ? 12 : 9) - ty * 5));
    const rampIdx = Math.min(RAMPS.pino.length - 1, Math.max(0, Math.floor(ty * 3.0) + (rng() > 0.65 ? 1 : 0)));
    const tierColorIdx = RAMPS.pino[rampIdx];

    for (let c = 0; c < cardsInRing; c++) {
      const yaw = (c / cardsInRing) * Math.PI * 2 + t * 0.4 + (rng() - 0.5) * 0.25;
      const card = makeTwoSidedCardGeometry(radius * 0.95, radius * 1.05, { upwardBias: 0.45 });
      card.translate(0, -radius * 0.35, 0);
      card.rotateX(0.62);
      card.rotateY(yaw);
      card.translate(Math.sin(yaw) * radius * 0.22, tierY, Math.cos(yaw) * radius * 0.22);
      cardGeos.push(tintGeometry(card, tierColorIdx));
      card.dispose();
    }
  }

  return { trunkGeo, foliageGeo: mergeCleanGeometries(cardGeos) };
}

export function buildDrySpruceVariant(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const height = 3.2 + rng() * 1.5;
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.08, 0.2, height, 5);
  trunk.translate(0, height * 0.5, 0);
  parts.push(tintGeometry(trunk, RAMPS.madera_cabana[3]));
  trunk.dispose();

  const bCount = 5 + Math.floor(rng() * 4);
  for (let i = 0; i < bCount; i++) {
    const by = height * (0.3 + (i / bCount) * 0.6);
    const len = (1 - i / bCount) * (0.9 + rng() * 0.35);
    const br = new THREE.CylinderGeometry(0.03, 0.06, len, 4);
    br.translate(0, len * 0.5, 0);
    br.rotateZ(1.15 + rng() * 0.35);
    br.rotateY((i * 2.2) + rng() * 0.5);
    br.translate(0, by, 0);
    parts.push(tintGeometry(br, RAMPS.madera_cabana[2]));
    br.dispose();
  }
  return mergeCleanGeometries(parts);
}

export function buildDeciduousVariant(
  seed: number,
  ramp: RampIndices,
  barkRamp: RampIndices = RAMPS.madera_cabana,
  lollipop = false,
): { trunkGeo: THREE.BufferGeometry; crownGeo: THREE.BufferGeometry; leafCardsGeo: THREE.BufferGeometry } {
  const rng = mulberry32(seed);
  const trunkParts: THREE.BufferGeometry[] = [];

  const isBirch = barkRamp === RAMPS.abedul;
  const h0 = lollipop ? 1.85 + rng() * 0.45 : isBirch ? 2.1 + rng() * 0.6 : 1.45 + rng() * 0.5;
  const rTop = isBirch ? 0.11 : 0.18;
  const rBot = isBirch ? 0.17 : 0.28;
  const t0 = new THREE.CylinderGeometry(rTop, rBot, h0 + 0.08, 6);
  t0.translate(0, h0 * 0.5, 0);
  trunkParts.push(tintGeometry(t0, barkRamp[2]));
  t0.dispose();

  const branchCount = lollipop ? 1 : 2 + (rng() > 0.35 ? 2 : 0);
  const tips: [number, number, number][] = [[0, h0 + 0.55, 0]];
  for (let b = 0; b < branchCount; b++) {
    const a = (b / branchCount) * Math.PI * 2 + rng() * 0.6;
    const bh = 0.85 + rng() * 0.45;
    const br = new THREE.CylinderGeometry(rTop * 0.55, rBot * 0.55, bh, 5);
    br.translate(0, bh * 0.5, 0);
    br.rotateZ(isBirch ? 0.32 : 0.48);
    br.rotateY(a);
    br.translate(0, h0 * 0.78, 0);
    trunkParts.push(tintGeometry(br, barkRamp[1]));
    br.dispose();
    tips.push([Math.cos(a) * 0.65, h0 + bh * 0.65, Math.sin(a) * 0.65]);
  }

  const crownParts: THREE.BufferGeometry[] = [];
  const cardParts: THREE.BufferGeometry[] = [];
  const blobCount = lollipop ? 2 : 4 + Math.floor(rng() * 3);
  for (let i = 0; i < blobCount; i++) {
    const tip = tips[i % tips.length];
    const r = lollipop ? (i === 0 ? 1.25 : 0.85) : 0.8 + rng() * 0.55;
    const rawIco = new THREE.IcosahedronGeometry(r, 1);
    const ico = toCleanNonIndexed(rawIco);
    rawIco.dispose();

    const pos = ico.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const vx = pos.getX(v);
      const vy = pos.getY(v);
      const vz = pos.getZ(v);
      const n = lollipop
        ? 0.92 + fbm3(vx * 1.1, vy * 1.1, vz * 1.1, seed + i * 19, 2) * 0.16
        : 0.78 + fbm3(vx * 1.4, vy * 1.4, vz * 1.4, seed + i * 23, 2) * 0.45;
      pos.setXYZ(v, vx * n, vy * n * (lollipop ? 1.05 : 0.88), vz * n);
    }
    ico.computeVertexNormals();
    const cx = lollipop ? 0 : tip[0] + (rng() - 0.5) * 0.7;
    const cy = lollipop ? h0 + 0.8 + i * 0.75 : tip[1] + (rng() - 0.3) * 0.65;
    const cz = lollipop ? 0 : tip[2] + (rng() - 0.5) * 0.7;
    ico.translate(cx, cy, cz);

    const norm = ico.attributes.normal;
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let f = 0; f < pos.count; f += 3) {
      const ny = (norm.getY(f) + norm.getY(f + 1) + norm.getY(f + 2)) / 3;
      const idx = ny > 0.35 ? 3 : ny < -0.2 ? 0 : 1 + Math.floor(rng() * 2);
      c.set(paletteHex(ramp[Math.min(ramp.length - 1, idx)]));
      for (let k = 0; k < 3; k++) {
        col[(f + k) * 3] = c.r;
        col[(f + k) * 3 + 1] = c.g;
        col[(f + k) * 3 + 2] = c.b;
      }
    }
    ico.setAttribute('color', new THREE.BufferAttribute(col, 3));
    crownParts.push(ico);

    for (let s = 0; s < 3; s++) {
      const ca = rng() * Math.PI * 2;
      const card = makeTwoSidedCardGeometry(0.85, 0.85, { upwardBias: 0.4 });
      card.rotateY(ca);
      card.translate(cx + Math.cos(ca) * r * 0.85, cy + (rng() - 0.3) * 0.35, cz + Math.sin(ca) * r * 0.85);
      cardParts.push(tintGeometry(card, ROLES.uiIvory));
      card.dispose();
    }
  }

  return {
    trunkGeo: mergeCleanGeometries(trunkParts),
    crownGeo: mergeCleanGeometries(crownParts),
    leafCardsGeo: mergeCleanGeometries(cardParts),
  };
}

export function buildBushGeometry(seed: number, withBerries: boolean): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const parts: THREE.BufferGeometry[] = [];
  const blobs = 3 + Math.floor(rng() * 2);
  for (let i = 0; i < blobs; i++) {
    const r = 0.32 + rng() * 0.18;
    const raw = new THREE.IcosahedronGeometry(r, 0);
    const b = tintGeometry(raw, RAMPS.pasto[1 + (i % 2)]);
    raw.dispose();
    const a = (i / blobs) * Math.PI * 2;
    b.translate(Math.cos(a) * 0.22, r * 0.72, Math.sin(a) * 0.22);
    parts.push(b);
  }
  if (withBerries) {
    const berryIdx = rng() > 0.5 ? RAMPS.tejas[2] : RAMPS.copa_rosa[2];
    for (let k = 0; k < 5; k++) {
      const berry = createBoxSolid(0.08, 0.08, 0.08, 0.2, true);
      const a = (k / 5) * Math.PI * 2 + 0.3;
      berry.translate(Math.cos(a) * 0.38, 0.28 + rng() * 0.22, Math.sin(a) * 0.38);
      parts.push(tintGeometry(berry, berryIdx));
      berry.dispose();
    }
  }
  return mergeCleanGeometries(parts);
}

export function buildFlowerGeometry(speciesIdx: number): THREE.BufferGeometry {
  const petalPalettes = [
    RAMPS.moneda[2],        // 0: Golden buttercup
    RAMPS.copa_rosa[3],     // 1: Bubblegum daisy
    RAMPS.xp[2],            // 2: Lavender bluebell
    ROLES.uiIvory,          // 3: Ivory wood anemone
    RAMPS.copa_naranja[2],  // 4: Warm marigold
  ];
  const stem = createBoxSolid(0.05, 0.22, 0.05, 0.2, true);
  stem.translate(0, 0.11, 0);
  const stemTinted = tintGeometry(stem, RAMPS.pasto[1]);
  stem.dispose();

  const head = createBoxSolid(0.16, 0.08, 0.16, 0.2, true);
  head.translate(0, 0.23, 0);
  const headTinted = tintGeometry(head, petalPalettes[speciesIdx % petalPalettes.length]);
  head.dispose();

  return mergeCleanGeometries([stemTinted, headTinted]);
}

export function buildMushroomSpeciesGeometry(speciesIdx: number): THREE.BufferGeometry {
  const capPalette = [RAMPS.tejas[2], RAMPS.moneda[2], RAMPS.xp[1]][speciesIdx % 3];
  const stem = toCleanNonIndexed(new THREE.CylinderGeometry(0.05, 0.07, 0.16, 5));
  stem.translate(0, 0.08, 0);
  const stemT = tintGeometry(stem, ROLES.uiCream);
  stem.dispose();

  const cap = toCleanNonIndexed(new THREE.ConeGeometry(0.16, 0.14, 6));
  cap.translate(0, 0.19, 0);
  const capT = tintGeometry(cap, capPalette);
  cap.dispose();

  return mergeCleanGeometries([stemT, capT]);
}

export function generateVegetation(
  seed: number,
  terrain: TerrainData,
  genTex: GeneratedTextures,
  toonMatFactory: (params: THREE.MeshToonMaterialParameters) => THREE.MeshToonMaterial,
): VegetationRig {
  const rng = mulberry32(seed);
  const group = new THREE.Group();
  group.name = 'vegetation';
  const treesGroup = new THREE.Group();
  treesGroup.name = 'trees';
  const windUniforms = {
    uTime: { value: 0 },
    uGust: { value: 1 },
  };

  const trunkMat = toonMatFactory({ vertexColors: true, gradientMap: genTex.toonGradient });
  attachWindShader(trunkMat, windUniforms, 0.012, 1.4);

  const pineNeedleMat = new THREE.MeshStandardMaterial({
    map: genTex.textures.pineNeedle,
    alphaTest: 0.5,
    vertexColors: true,
    roughness: 0.9,
  });
  attachWindShader(pineNeedleMat, windUniforms, 0.018, 2.2);

  const crownMat = toonMatFactory({
    vertexColors: true,
    gradientMap: genTex.toonGradient,
  });
  attachWindShader(crownMat, windUniforms, 0.015, 1.5);

  const makeLeafCardMat = (tex: THREE.CanvasTexture) => {
    const m = new THREE.MeshBasicMaterial({
      map: tex,
      alphaTest: 0.5,
    });
    attachWindShader(m, windUniforms, 0.024, 3.0);
    return m;
  };
  const leafCardMats = {
    yellow: makeLeafCardMat(genTex.textures.leafClusterYellow),
    orange: makeLeafCardMat(genTex.textures.leafClusterOrange),
    pink: makeLeafCardMat(genTex.textures.leafClusterPink),
  };

  const points = poissonDisc(seed + 50, -32, -32, 32, 32, 3.05, 20);
  const tallPineMats: THREE.Matrix4[] = [];
  const youngPineMats: THREE.Matrix4[] = [];
  const drySpruceMats: THREE.Matrix4[] = [];
  const decPositions: {
    mat: THREE.Matrix4;
    species: 'yellow' | 'orange' | 'pink' | 'lime' | 'birch' | 'lollipop';
  }[] = [];

  const ageStages: TreeAgeStage[] = ['sprout', 'young', 'adult', 'adult', 'old'];
  const dummy = new THREE.Object3D();

  for (const p of points) {
    if (terrain.isClearing(p.x, p.y) || terrain.isPath(p.x, p.y) || terrain.isRiver(p.x, p.y)) continue;
    if (isNearAnyVillageStructure(p.x, p.y, 1.8)) continue;
    if (Math.hypot(p.x - 1, p.y - 10) < 4.5) continue;
    if (Math.hypot(p.x - terrain.bridgeAnchor.x, p.y - terrain.bridgeAnchor.z) < 4.2) continue;

    const dCenter = Math.hypot(p.x, p.y);
    const forestMask = fbm2(p.x * 0.08, p.y * 0.08, seed + 71, 2);
    if (forestMask < 0.24 && dCenter < 16) continue;

    const gy = terrain.getHeight(p.x, p.y);
    if (gy < -0.1) continue;

    const age = ageStages[Math.floor(rng() * ageStages.length)];
    const s = AGE_SCALE[age] * (0.9 + rng() * 0.22);
    dummy.position.set(p.x, gy - 0.05, p.y);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();

    const pineBias = (dCenter > 17 ? 0.64 : 0.34) + (p.y < -8 ? 0.14 : 0);
    if (rng() < pineBias) {
      const rP = rng();
      if (rP < 0.14 && dCenter > 15) {
        drySpruceMats.push(dummy.matrix.clone());
      } else if (age === 'sprout' || age === 'young' || rP < 0.34) {
        youngPineMats.push(dummy.matrix.clone());
      } else {
        tallPineMats.push(dummy.matrix.clone());
      }
    } else {
      const rCol = rng();
      const species =
        rCol < 0.34 ? 'yellow'
        : rCol < 0.62 ? 'orange'
        : rCol < 0.76 ? 'birch'
        : rCol < 0.86 ? 'lime'
        : rCol < 0.94 ? 'pink'
        : 'lollipop';
      decPositions.push({ mat: dummy.matrix.clone(), species });
    }
  }

  // 8 variants tall spruce + 8 variants young pine + 8 variants dry spruce
  const addPineSet = (namePrefix: string, matsList: THREE.Matrix4[], kind: 'tall' | 'young', seedBase: number) => {
    const variants = Array.from({ length: 8 }, (_, v) => buildPineVariant(seedBase + v * 37, kind));
    variants.forEach((variant, vIdx) => {
      const sub = matsList.filter((_, i) => i % variants.length === vIdx);
      if (sub.length === 0) return;
      const tMesh = new THREE.InstancedMesh(variant.trunkGeo, trunkMat, sub.length);
      const fMesh = new THREE.InstancedMesh(variant.foliageGeo, pineNeedleMat, sub.length);
      tMesh.name = `${namePrefix}_trunk_v${vIdx}`;
      fMesh.name = `${namePrefix}_foliage_v${vIdx}`;
      sub.forEach((m, i) => {
        tMesh.setMatrixAt(i, m);
        fMesh.setMatrixAt(i, m);
      });
      tMesh.castShadow = true;
      fMesh.castShadow = true;
      fMesh.receiveShadow = true;
      computeInstancedBounds(tMesh);
      computeInstancedBounds(fMesh);
      treesGroup.add(tMesh, fMesh);
    });
  };

  addPineSet('tall_spruce', tallPineMats, 'tall', seed + 1000);
  addPineSet('young_pine', youngPineMats, 'young', seed + 1400);

  if (drySpruceMats.length > 0) {
    const dryVariants = Array.from({ length: 8 }, (_, v) => buildDrySpruceVariant(seed + 1800 + v * 29));
    dryVariants.forEach((geo, vIdx) => {
      const sub = drySpruceMats.filter((_, i) => i % dryVariants.length === vIdx);
      if (sub.length === 0) return;
      const mesh = new THREE.InstancedMesh(geo, trunkMat, sub.length);
      mesh.name = `dry_spruce_v${vIdx}`;
      sub.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.castShadow = true;
      computeInstancedBounds(mesh);
      treesGroup.add(mesh);
    });
  }

  const decSpecs: {
    sp: 'yellow' | 'orange' | 'pink' | 'lime' | 'birch' | 'lollipop';
    ramp: RampIndices;
    bark: RampIndices;
    cardMat: THREE.MeshBasicMaterial;
    variantsCount: number;
    lollipop: boolean;
  }[] = [
    { sp: 'yellow', ramp: RAMPS.copa_amarilla, bark: RAMPS.madera_cabana, cardMat: leafCardMats.yellow, variantsCount: 8, lollipop: false },
    { sp: 'orange', ramp: RAMPS.copa_naranja, bark: RAMPS.madera_cabana, cardMat: leafCardMats.orange, variantsCount: 8, lollipop: false },
    { sp: 'pink', ramp: RAMPS.copa_rosa, bark: RAMPS.madera_cabana, cardMat: leafCardMats.pink, variantsCount: 8, lollipop: false },
    { sp: 'lime', ramp: RAMPS.copa_lima, bark: RAMPS.madera_cabana, cardMat: leafCardMats.yellow, variantsCount: 4, lollipop: false },
    { sp: 'birch', ramp: RAMPS.copa_amarilla, bark: RAMPS.abedul, cardMat: leafCardMats.yellow, variantsCount: 8, lollipop: false },
    { sp: 'lollipop', ramp: RAMPS.copa_naranja, bark: RAMPS.madera_cabana, cardMat: leafCardMats.orange, variantsCount: 4, lollipop: true },
  ];

  decSpecs.forEach((spec, sIdx) => {
    const list = decPositions.filter((d) => d.species === spec.sp);
    if (list.length === 0) return;
    const variants = Array.from({ length: spec.variantsCount }, (_, v) =>
      buildDeciduousVariant(seed + 2200 + sIdx * 137 + v * 41, spec.ramp, spec.bark, spec.lollipop),
    );
    variants.forEach((variant, vIdx) => {
      const sub = list.filter((_, i) => i % variants.length === vIdx);
      if (sub.length === 0) return;
      const tMesh = new THREE.InstancedMesh(variant.trunkGeo, trunkMat, sub.length);
      const cMesh = new THREE.InstancedMesh(variant.crownGeo, crownMat, sub.length);
      const lMesh = new THREE.InstancedMesh(variant.leafCardsGeo, spec.cardMat, sub.length);
      tMesh.name = `dec_trunk_${spec.sp}_v${vIdx}`;
      cMesh.name = `dec_crown_${spec.sp}_v${vIdx}`;
      lMesh.name = `dec_cards_${spec.sp}_v${vIdx}`;

      sub.forEach((d, i) => {
        tMesh.setMatrixAt(i, d.mat);
        cMesh.setMatrixAt(i, d.mat);
        lMesh.setMatrixAt(i, d.mat);
      });
      tMesh.castShadow = true;
      cMesh.castShadow = true;
      cMesh.receiveShadow = true;
      computeInstancedBounds(tMesh);
      computeInstancedBounds(cMesh);
      computeInstancedBounds(lMesh);
      treesGroup.add(tMesh, cMesh, lMesh);
    });
  });

  group.add(treesGroup);

  // Understory: Ferns, Tall Grass, Riverside Reeds, 4 Bush Variants (plain + berry), 5 Flowers, 3 Mushrooms, Fallen Logs
  const fernGeo = makeCrossedCardGeometry(0.9, 0.72, 2, { upwardBias: 0.45, offsetY: 0.32 });
  const fernMat = new THREE.MeshBasicMaterial({ map: genTex.textures.fernFrond, alphaTest: 0.5 });
  attachWindShader(fernMat, windUniforms, 0.04, 2.6);

  const grassGeo = makeCrossedCardGeometry(0.6, 0.48, 2, { upwardBias: 0.45, offsetY: 0.22 });
  const grassMat = new THREE.MeshBasicMaterial({ map: genTex.textures.tallGrassCard, alphaTest: 0.5 });
  attachWindShader(grassMat, windUniforms, 0.05, 3.2);

  const reedGeo = makeCrossedCardGeometry(0.65, 1.1, 2, { upwardBias: 0.45, offsetY: 0.52 });
  const reedMat = new THREE.MeshBasicMaterial({ map: genTex.textures.reedFrond, alphaTest: 0.5 });
  attachWindShader(reedMat, windUniforms, 0.04, 2.2);

  const groundPts = poissonDisc(seed + 600, -28, -28, 28, 28, 1.75, 16);
  const fernMats: THREE.Matrix4[] = [];
  const tallGrassMats: THREE.Matrix4[] = [];
  const leafMats: THREE.Matrix4[][] = [[], [], []];
  const bushMats: THREE.Matrix4[][] = [[], [], [], []];
  const flowerMats: THREE.Matrix4[][] = [[], [], [], [], []];
  const mushMats: THREE.Matrix4[][] = [[], [], []];
  const logMats: THREE.Matrix4[] = [];

  for (const p of groundPts) {
    if (terrain.isRiver(p.x, p.y) || terrain.isPath(p.x, p.y) || isNearAnyVillageStructure(p.x, p.y, 0.75)) continue;
    const gy = terrain.getHeight(p.x, p.y);
    if (gy < 0.0) continue;

    dummy.position.set(p.x, gy - 0.02, p.y);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    const sc = 0.78 + rng() * 0.44;
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();

    const roll = rng();
    if (!terrain.isClearing(p.x, p.y) && roll < 0.14) {
      bushMats[Math.floor(rng() * 4)].push(dummy.matrix.clone());
    } else if (!terrain.isClearing(p.x, p.y) && roll < 0.34) {
      fernMats.push(dummy.matrix.clone());
    } else if (roll < 0.52) {
      tallGrassMats.push(dummy.matrix.clone());
    } else if (roll < 0.68) {
      flowerMats[Math.floor(rng() * 5)].push(dummy.matrix.clone());
    } else if (!terrain.isClearing(p.x, p.y) && roll < 0.74) {
      mushMats[Math.floor(rng() * 3)].push(dummy.matrix.clone());
    } else if (!terrain.isClearing(p.x, p.y) && roll < 0.78 && logMats.length < 14) {
      dummy.position.set(p.x, gy + 0.14, p.y);
      dummy.updateMatrix();
      logMats.push(dummy.matrix.clone());
    } else {
      dummy.position.set(p.x, gy + 0.03, p.y);
      dummy.updateMatrix();
      leafMats[Math.floor(rng() * 3)].push(dummy.matrix.clone());
    }
  }

  // Riverside reeds
  const reedMats: THREE.Matrix4[] = [];
  for (let i = 6; i < terrain.riverSamples.length - 6; i += 3) {
    const s = terrain.riverSamples[i];
    const side = i % 2 === 0 ? 1 : -1;
    const rx = s.x + side * (s.halfWidth + 0.35 + rng() * 0.45);
    const rz = s.z + (rng() - 0.5) * 0.7;
    if (terrain.isPath(rx, rz)) continue;
    const ry = terrain.getHeight(rx, rz);
    dummy.position.set(rx, Math.max(s.waterY - 0.1, ry - 0.05), rz);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    const sc = 0.8 + rng() * 0.4;
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    reedMats.push(dummy.matrix.clone());
  }

  const addSimpleInstanced = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[], shadow = false) => {
    if (mats.length === 0) return;
    const inst = new THREE.InstancedMesh(geo, mat, mats.length);
    inst.name = name;
    mats.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.castShadow = shadow;
    inst.receiveShadow = shadow;
    computeInstancedBounds(inst);
    group.add(inst);
  };

  addSimpleInstanced('ground_ferns', fernGeo, fernMat, fernMats);
  addSimpleInstanced('ground_tall_grass', grassGeo, grassMat, tallGrassMats);
  addSimpleInstanced('river_reeds', reedGeo, reedMat, reedMats);

  // 4 bush variants (2 plain, 2 berry)
  for (let v = 0; v < 4; v++) {
    addSimpleInstanced(`ground_bush_v${v}`, buildBushGeometry(seed + 710 + v * 19, v >= 2), crownMat, bushMats[v], true);
  }

  // 5 wildflower species
  for (let s = 0; s < 5; s++) {
    addSimpleInstanced(`ground_flower_sp${s}`, buildFlowerGeometry(s), crownMat, flowerMats[s]);
  }

  // 3 mushroom species
  for (let s = 0; s < 3; s++) {
    addSimpleInstanced(`ground_mushroom_sp${s}`, buildMushroomSpeciesGeometry(s), crownMat, mushMats[s]);
  }

  // Fallen logs
  if (logMats.length > 0) {
    const logGeo = toCleanNonIndexed(new THREE.CylinderGeometry(0.16, 0.2, 1.8, 6));
    logGeo.rotateZ(Math.PI / 2);
    const barkMat = toonMatFactory({ map: genTex.textures.bark, gradientMap: genTex.toonGradient });
    addSimpleInstanced('ground_fallen_logs', logGeo, barkMat, logMats, true);
  }

  // Fallen autumn leaf clusters (orange, yellow, pink)
  const leafTexes = [genTex.textures.fallenLeaf, genTex.textures.fallenLeafYellow, genTex.textures.fallenLeafPink];
  const fallenGeo = toCleanNonIndexed(new THREE.PlaneGeometry(0.55, 0.55));
  fallenGeo.rotateX(-Math.PI / 2);
  leafTexes.forEach((tex, idx) => {
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      alphaTest: 0.5,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    addSimpleInstanced(`ground_fallen_leaves_${idx}`, fallenGeo, mat, leafMats[idx]);
  });

  return {
    group,
    windUniforms,
    setTreesVisible: (visible: boolean) => {
      treesGroup.visible = visible;
    },
  };
}
