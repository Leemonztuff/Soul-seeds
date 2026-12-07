import * as THREE from 'three';
import { createBoxSolid, mergeCleanGeometries, toCleanNonIndexed } from '../core/geometry';
import { paletteHex, RAMPS, ROLES } from '../core/palette';
import type { MonsterArchetype } from '../monsters/types';
import type { GeneratedTextures } from './textures';

/**
 * Builds original multi-part PS1-style low-poly 3D meshes for monsters and the summoner.
 */
export function createMonsterMesh3D(
  archetype: MonsterArchetype | 'summoner',
  paletteColors: readonly [number, number, number],
  toonGradient: THREE.DataTexture,
): THREE.Group {
  const g = new THREE.Group();
  g.name = `monster_3d_${archetype}`;

  const matPrimary = new THREE.MeshToonMaterial({
    color: paletteHex(paletteColors[0]),
    gradientMap: toonGradient,
  });
  const matSecondary = new THREE.MeshToonMaterial({
    color: paletteHex(paletteColors[1]),
    gradientMap: toonGradient,
  });
  const matAccent = new THREE.MeshToonMaterial({
    color: paletteHex(paletteColors[2]),
    gradientMap: toonGradient,
  });
  const matEye = new THREE.MeshBasicMaterial({ color: paletteHex(ROLES.uiIvory) });

  const primaryParts: THREE.BufferGeometry[] = [];
  const secondaryParts: THREE.BufferGeometry[] = [];
  const accentParts: THREE.BufferGeometry[] = [];

  if (archetype === 'summoner') {
    // Stylized PS1 JRPG Summoner: cloak torso, head, hood/crest, staff
    const cloak = toCleanNonIndexed(new THREE.CylinderGeometry(0.18, 0.34, 0.72, 6));
    cloak.translate(0, 0.36, 0);
    primaryParts.push(cloak);

    const torso = createBoxSolid(0.32, 0.34, 0.24, 1, false);
    torso.translate(0, 0.78, 0);
    secondaryParts.push(torso);

    const head = createBoxSolid(0.28, 0.28, 0.28, 1, false);
    head.translate(0, 1.08, 0);
    accentParts.push(head);

    const hat = toCleanNonIndexed(new THREE.ConeGeometry(0.26, 0.34, 5));
    hat.translate(0, 1.34, 0);
    primaryParts.push(hat);

    const staff = toCleanNonIndexed(new THREE.CylinderGeometry(0.035, 0.04, 1.15, 5));
    staff.translate(0.32, 0.58, 0.06);
    secondaryParts.push(staff);

    const orb = toCleanNonIndexed(new THREE.OctahedronGeometry(0.11, 0));
    orb.translate(0.32, 1.22, 0.06);
    accentParts.push(orb);
  } else if (archetype === 'horned') {
    // Quadruped horned beast
    const body = createBoxSolid(0.52, 0.36, 0.72, 1, false);
    body.translate(0, 0.42, 0);
    primaryParts.push(body);

    const head = createBoxSolid(0.34, 0.3, 0.36, 1, false);
    head.translate(0, 0.62, 0.42);
    secondaryParts.push(head);

    for (const lx of [-0.18, 0.18]) {
      for (const lz of [-0.24, 0.24]) {
        const leg = createBoxSolid(0.12, 0.28, 0.12, 1, false);
        leg.translate(lx, 0.14, lz);
        secondaryParts.push(leg);
      }
      const horn = toCleanNonIndexed(new THREE.ConeGeometry(0.07, 0.28, 5));
      horn.rotateX(0.35);
      horn.translate(lx * 0.75, 0.85, 0.46);
      accentParts.push(horn);
    }

    const tail = createBoxSolid(0.12, 0.16, 0.22, 1, false);
    tail.translate(0, 0.5, -0.44);
    accentParts.push(tail);
  } else if (archetype === 'fox') {
    // Agile fox spirit with twin ear tufts and large tail
    const body = createBoxSolid(0.36, 0.32, 0.62, 1, false);
    body.translate(0, 0.36, 0);
    primaryParts.push(body);

    const head = createBoxSolid(0.32, 0.28, 0.34, 1, false);
    head.translate(0, 0.58, 0.34);
    secondaryParts.push(head);

    const snout = createBoxSolid(0.16, 0.12, 0.16, 1, false);
    snout.translate(0, 0.52, 0.54);
    accentParts.push(snout);

    for (const sx of [-0.12, 0.12]) {
      const ear = toCleanNonIndexed(new THREE.ConeGeometry(0.07, 0.22, 4));
      ear.translate(sx, 0.8, 0.32);
      accentParts.push(ear);
      for (const sz of [-0.2, 0.2]) {
        const leg = createBoxSolid(0.1, 0.24, 0.1, 1, false);
        leg.translate(sx, 0.12, sz);
        secondaryParts.push(leg);
      }
    }

    const tail = toCleanNonIndexed(new THREE.ConeGeometry(0.18, 0.52, 5));
    tail.rotateX(-1.1);
    tail.translate(0, 0.48, -0.46);
    accentParts.push(tail);
  } else if (archetype === 'amphibian') {
    // Squat amphibian with broad head, dorsal crest & hind legs
    const body = createBoxSolid(0.56, 0.32, 0.54, 1, false);
    body.translate(0, 0.28, 0);
    primaryParts.push(body);

    const head = createBoxSolid(0.48, 0.24, 0.36, 1, false);
    head.translate(0, 0.48, 0.22);
    secondaryParts.push(head);

    for (const sx of [-0.22, 0.22]) {
      const eyeBump = createBoxSolid(0.12, 0.12, 0.12, 1, false);
      eyeBump.translate(sx * 0.85, 0.62, 0.28);
      accentParts.push(eyeBump);

      const leg = createBoxSolid(0.16, 0.22, 0.24, 1, false);
      leg.translate(sx * 1.1, 0.12, -0.14);
      secondaryParts.push(leg);
    }

    const crest = createBoxSolid(0.14, 0.14, 0.34, 1, false);
    crest.translate(0, 0.48, -0.12);
    accentParts.push(crest);
  } else if (archetype === 'avian') {
    // Winged creature / drake
    const body = toCleanNonIndexed(new THREE.CylinderGeometry(0.18, 0.26, 0.55, 6));
    body.rotateX(0.35);
    body.translate(0, 0.55, 0);
    primaryParts.push(body);

    const head = createBoxSolid(0.24, 0.24, 0.28, 1, false);
    head.translate(0, 0.86, 0.18);
    secondaryParts.push(head);

    const beak = toCleanNonIndexed(new THREE.ConeGeometry(0.08, 0.2, 4));
    beak.rotateX(Math.PI / 2);
    beak.translate(0, 0.84, 0.38);
    accentParts.push(beak);

    for (const sx of [-1, 1]) {
      const wing = createBoxSolid(0.46, 0.08, 0.32, 1, false);
      wing.rotateZ(sx * 0.28);
      wing.translate(sx * 0.36, 0.68, -0.02);
      secondaryParts.push(wing);

      const talon = createBoxSolid(0.08, 0.28, 0.08, 1, false);
      talon.translate(sx * 0.12, 0.14, 0);
      accentParts.push(talon);
    }
  } else if (archetype === 'golem') {
    // Heavy armored golem / shell guardian
    const torso = createBoxSolid(0.64, 0.56, 0.5, 1, false);
    torso.translate(0, 0.54, 0);
    primaryParts.push(torso);

    const head = createBoxSolid(0.3, 0.24, 0.28, 1, false);
    head.translate(0, 0.9, 0.12);
    secondaryParts.push(head);

    for (const sx of [-1, 1]) {
      const shoulder = createBoxSolid(0.24, 0.28, 0.28, 1, false);
      shoulder.translate(sx * 0.44, 0.68, 0);
      accentParts.push(shoulder);

      const arm = createBoxSolid(0.18, 0.36, 0.18, 1, false);
      arm.translate(sx * 0.44, 0.38, 0.06);
      secondaryParts.push(arm);

      const leg = createBoxSolid(0.2, 0.28, 0.22, 1, false);
      leg.translate(sx * 0.18, 0.14, 0);
      secondaryParts.push(leg);
    }
  } else {
    // Floating crystal wisp
    const core = toCleanNonIndexed(new THREE.OctahedronGeometry(0.32, 0));
    core.translate(0, 0.65, 0);
    primaryParts.push(core);

    const halo = toCleanNonIndexed(new THREE.TorusGeometry(0.38, 0.05, 5, 8));
    halo.rotateX(Math.PI * 0.42);
    halo.translate(0, 0.65, 0);
    accentParts.push(halo);

    for (const sx of [-1, 1]) {
      const shard = toCleanNonIndexed(new THREE.ConeGeometry(0.09, 0.28, 4));
      shard.translate(sx * 0.38, 0.72, 0);
      secondaryParts.push(shard);
    }
  }

  const m1 = new THREE.Mesh(mergeCleanGeometries(primaryParts), matPrimary);
  m1.castShadow = true;
  m1.receiveShadow = true;
  const m2 = new THREE.Mesh(mergeCleanGeometries(secondaryParts), matSecondary);
  m2.castShadow = true;
  m2.receiveShadow = true;
  const m3 = new THREE.Mesh(mergeCleanGeometries(accentParts), matAccent);
  m3.castShadow = true;

  g.add(m1, m2, m3);

  // Crisp glowing eyes on front face
  if (archetype !== 'wisp') {
    const eyeY = archetype === 'summoner' ? 1.1 : archetype === 'avian' ? 0.88 : archetype === 'golem' ? 0.92 : 0.62;
    const eyeZ = archetype === 'summoner' ? 0.15 : archetype === 'horned' ? 0.61 : archetype === 'fox' ? 0.52 : 0.38;
    for (const ex of [-0.07, 0.07]) {
      const eye = new THREE.Mesh(createBoxSolid(0.05, 0.05, 0.03, 1, true), matEye);
      eye.position.set(ex, eyeY, eyeZ);
      g.add(eye);
    }
  }

  return g;
}

/**
 * 3D Crystal Incubator Chamber placed in the Town Center and inside the Incubator Showcase.
 */
export function createIncubatorMachine3D(
  genTex: GeneratedTextures,
  toonMatFactory: (params: THREE.MeshToonMaterialParameters) => THREE.MeshToonMaterial,
): { group: THREE.Group; glassMat: THREE.MeshStandardMaterial; coreLight: THREE.PointLight } {
  const g = new THREE.Group();
  g.name = 'structure_incubator';

  const stoneMat = toonMatFactory({ map: genTex.textures.stoneWall, gradientMap: genTex.toonGradient });
  const brassMat = toonMatFactory({ color: paletteHex(RAMPS.moneda[1]), gradientMap: genTex.toonGradient });
  const woodMat = toonMatFactory({ map: genTex.textures.wood, gradientMap: genTex.toonGradient });

  const base = new THREE.Mesh(toCleanNonIndexed(new THREE.CylinderGeometry(0.95, 1.12, 0.45, 8)), stoneMat);
  base.position.y = 0.22;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  const ringLower = new THREE.Mesh(toCleanNonIndexed(new THREE.CylinderGeometry(0.76, 0.8, 0.18, 8)), brassMat);
  ringLower.position.y = 0.52;
  g.add(ringLower);

  const glassMat = new THREE.MeshStandardMaterial({
    color: paletteHex(ROLES.uiBlue),
    emissive: paletteHex(ROLES.uiBlue),
    emissiveIntensity: 0.45,
    transparent: true,
    opacity: 0.68,
    roughness: 0.2,
  });
  const chamber = new THREE.Mesh(toCleanNonIndexed(new THREE.CylinderGeometry(0.62, 0.62, 1.15, 8)), glassMat);
  chamber.position.y = 1.15;
  g.add(chamber);

  const cap = new THREE.Mesh(toCleanNonIndexed(new THREE.ConeGeometry(0.78, 0.42, 8)), brassMat);
  cap.position.y = 1.92;
  cap.castShadow = true;
  g.add(cap);

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    const strut = new THREE.Mesh(createBoxSolid(0.1, 1.35, 0.1, 1, false), brassMat);
    strut.position.set(Math.cos(a) * 0.68, 1.18, Math.sin(a) * 0.68);
    g.add(strut);
  }

  // Control console beside chamber
  const consoleStand = new THREE.Mesh(createBoxSolid(0.6, 0.72, 0.4, 1, false), woodMat);
  consoleStand.position.set(1.05, 0.36, 0.35);
  consoleStand.rotation.y = -0.35;
  consoleStand.castShadow = true;
  g.add(consoleStand);

  const coreLight = new THREE.PointLight(paletteHex(ROLES.uiBlue), 1.4, 6, 1.5);
  coreLight.position.set(0, 1.15, 0);
  g.add(coreLight);

  return { group: g, glassMat, coreLight };
}

/**
 * 3D Merchant Shop Stall for Monster Seed Town Center.
 */
export function createShopStall3D(
  genTex: GeneratedTextures,
  toonMatFactory: (params: THREE.MeshToonMaterialParameters) => THREE.MeshToonMaterial,
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'structure_shop_stall';

  const woodMat = toonMatFactory({ map: genTex.textures.wood, gradientMap: genTex.toonGradient });
  const barkMat = toonMatFactory({ map: genTex.textures.bark, gradientMap: genTex.toonGradient });
  const awningMat = toonMatFactory({ color: paletteHex(RAMPS.tejas[2]), gradientMap: genTex.toonGradient });
  const flaskMat = toonMatFactory({ color: paletteHex(RAMPS.xp[2]), gradientMap: genTex.toonGradient });

  const counter = new THREE.Mesh(createBoxSolid(2.4, 0.85, 0.95, 1, false), woodMat);
  counter.position.set(0, 0.42, 0);
  counter.castShadow = true;
  counter.receiveShadow = true;
  g.add(counter);

  const posts: THREE.BufferGeometry[] = [];
  for (const px of [-1.05, 1.05]) {
    const pFront = createBoxSolid(0.14, 2.0, 0.14, 1, false);
    pFront.translate(px, 1.0, 0.4);
    const pBack = createBoxSolid(0.14, 2.2, 0.14, 1, false);
    pBack.translate(px, 1.1, -0.4);
    posts.push(pFront, pBack);
  }
  const postsMesh = new THREE.Mesh(mergeCleanGeometries(posts), barkMat);
  postsMesh.castShadow = true;
  g.add(postsMesh);

  const awning = new THREE.Mesh(createBoxSolid(2.7, 0.14, 1.45, 1, false), awningMat);
  awning.rotation.x = 0.2;
  awning.position.set(0, 2.08, 0.05);
  awning.castShadow = true;
  g.add(awning);

  // Decorative flasks on counter
  for (const fx of [-0.6, 0, 0.6]) {
    const flask = new THREE.Mesh(toCleanNonIndexed(new THREE.OctahedronGeometry(0.14, 0)), flaskMat);
    flask.position.set(fx, 0.98, 0.15);
    g.add(flask);
  }

  return g;
}

export function createSeedPickupMesh3D(family: 'ignis' | 'sylva' | 'aqua', genTex: GeneratedTextures): THREE.Group {
  const g = new THREE.Group();
  const colorIdx = family === 'ignis' ? 24 : family === 'aqua' ? 58 : 44;
  const podMat = new THREE.MeshToonMaterial({ color: paletteHex(colorIdx), gradientMap: genTex.toonGradient });
  const leafMat = new THREE.MeshToonMaterial({ color: paletteHex(ROLES.uiIvory), gradientMap: genTex.toonGradient });

  const pod = new THREE.Mesh(toCleanNonIndexed(new THREE.OctahedronGeometry(0.24, 0)), podMat);
  pod.position.y = 0.28;
  pod.castShadow = true;
  const crown = new THREE.Mesh(toCleanNonIndexed(new THREE.ConeGeometry(0.12, 0.18, 4)), leafMat);
  crown.position.y = 0.52;
  g.add(pod, crown);
  return g;
}

export function createSolutionPickupMesh3D(colorIndex: number, genTex: GeneratedTextures): THREE.Group {
  const g = new THREE.Group();
  const liquidMat = new THREE.MeshToonMaterial({ color: paletteHex(colorIndex), gradientMap: genTex.toonGradient });
  const corkMat = new THREE.MeshToonMaterial({ color: paletteHex(RAMPS.madera_clara[1]), gradientMap: genTex.toonGradient });

  const bottle = new THREE.Mesh(toCleanNonIndexed(new THREE.CylinderGeometry(0.14, 0.18, 0.34, 6)), liquidMat);
  bottle.position.y = 0.2;
  bottle.castShadow = true;
  const neck = new THREE.Mesh(toCleanNonIndexed(new THREE.CylinderGeometry(0.08, 0.08, 0.12, 6)), corkMat);
  neck.position.y = 0.42;
  g.add(bottle, neck);
  return g;
}

export function createItemPickupMesh3D(colorIndex: number, genTex: GeneratedTextures): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshToonMaterial({ color: paletteHex(colorIndex), gradientMap: genTex.toonGradient });
  const rimMat = new THREE.MeshToonMaterial({ color: paletteHex(RAMPS.moneda[1]), gradientMap: genTex.toonGradient });

  const orb = new THREE.Mesh(toCleanNonIndexed(new THREE.DodecahedronGeometry(0.2, 0)), bodyMat);
  orb.position.y = 0.25;
  orb.castShadow = true;
  const ring = new THREE.Mesh(toCleanNonIndexed(new THREE.CylinderGeometry(0.12, 0.14, 0.08, 6)), rimMat);
  ring.position.y = 0.46;
  g.add(orb, ring);
  return g;
}
