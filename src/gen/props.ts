import * as THREE from 'three';
import {
  createBoxSolid,
  makeCrossedCardGeometry,
  mergeCleanGeometries,
  toCleanNonIndexed,
} from '../core/geometry';
import { computeHalfTexelInsetUVs, PixelCanvas } from '../core/pixelcanvas';
import {
  makePaletteThreeColor,
  paletteHex,
  RAMPS,
  ROLES,
} from '../core/palette';
import { fbm2 } from '../core/noise';
import { mulberry32 } from '../core/rng';
import { createRockFamilyGeometry } from './rocks';
import { applySpriteFrameUVs, SPRITE_EXTRUDE, SPRITE_GUTTER, type SpriteBBox } from './sprites';
import type { GeneratedTextures } from './textures';
export {
  buildProceduralIconCanvases,
  generateProceduralIcons,
  type ProceduralIconName,
} from './icons';

export interface FlameFrameMeta {
  frame: number;
  x: number;
  y: number;
  w: number;
  h: number;
  cellX: number;
  cellY: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  bbox: SpriteBBox;
}

export interface FlameSheetData {
  sheetPc: PixelCanvas;
  frames: FlameFrameMeta[];
  sheetWidth: number;
  sheetHeight: number;
  allIndices: Uint8Array;
}

export interface GeneratedFlameSheet extends FlameSheetData {
  texture: THREE.CanvasTexture;
}

export function buildFlameSheetData(seed = 303): FlameSheetData {
  const frameCount = 8;
  const fw = 16;
  const fh = 24;
  const strideW = fw + SPRITE_EXTRUDE * 2 + SPRITE_GUTTER; // 20
  const strideH = fh + SPRITE_EXTRUDE * 2 + SPRITE_GUTTER; // 28
  const sheetWidth = strideW * frameCount;
  const sheetHeight = strideH;
  const sheetPc = new PixelCanvas(sheetWidth, sheetHeight, RAMPS.fuego);
  const frames: FlameFrameMeta[] = [];

  for (let f = 0; f < frameCount; f++) {
    const pc = new PixelCanvas(fw, fh, RAMPS.fuego);
    const phase = (f / frameCount) * Math.PI * 2;
    for (let y = 2; y < fh - 1; y++) {
      const ny = (fh - 1 - y) / fh;
      const baseWidth = Math.sin(Math.pow(ny, 0.55) * Math.PI) * 5.8;
      const sway = Math.sin(phase + ny * 4.2) * (1.2 * ny);
      for (let x = 1; x < fw - 1; x++) {
        const dx = Math.abs(x - (7.5 + sway));
        const n = fbm2(x * 0.25, y * 0.22 - f * 0.7, seed, 2);
        if (dx < baseWidth * (0.75 + n * 0.45)) {
          let idx = 1;
          if (dx < baseWidth * 0.65 && ny < 0.75) idx = 2;
          if (dx < baseWidth * 0.42 && ny < 0.55) idx = 3;
          if (dx < baseWidth * 0.24 && ny < 0.35) idx = 4;
          pc.setPx(x, y, idx, RAMPS.fuego);
        }
      }
    }
    const cellX = f * strideW;
    const cellY = 0;
    const offset = SPRITE_EXTRUDE + Math.floor(SPRITE_GUTTER / 2);
    const x = cellX + offset;
    const y = cellY + offset;
    sheetPc.stampExtruded(pc, x, y, SPRITE_EXTRUDE, false);
    const uv = computeHalfTexelInsetUVs(x, y, fw, fh, sheetWidth, sheetHeight);
    frames.push({
      frame: f,
      x,
      y,
      w: fw,
      h: fh,
      cellX,
      cellY,
      ...uv,
      bbox: pc.computeContentBBox(),
    });
  }

  return {
    sheetPc,
    frames,
    sheetWidth,
    sheetHeight,
    allIndices: sheetPc.indices,
  };
}

export function generateFlameSpritesheet(seed = 303): GeneratedFlameSheet {
  const data = buildFlameSheetData(seed);
  const texture = data.sheetPc.toTexture(false);
  return { ...data, texture };
}

export function createNormalColoredRockGeometry(seed: number, radius = 1): THREE.BufferGeometry {
  return createRockFamilyGeometry('penasco', seed, radius);
}

export type CampfireFuelState = 'embers' | 'normal' | 'large';

export interface CampfireRig {
  group: THREE.Group;
  flameMesh: THREE.Mesh;
  flameTexture: THREE.CanvasTexture;
  flameFrames: FlameFrameMeta[];
  light: THREE.PointLight;
  glowDecal: THREE.Mesh;
  setFuelState: (fuelState: CampfireFuelState, nightFactor: number, elapsedSec: number) => void;
}

export function createCampfire(seed: number, genTex: GeneratedTextures): CampfireRig {
  const group = new THREE.Group();
  const rng = mulberry32(seed);

  const stoneParts: THREE.BufferGeometry[] = [];
  const stoneCount = 10;
  for (let i = 0; i < stoneCount; i++) {
    const a = (i / stoneCount) * Math.PI * 2;
    const stoneGeo = createBoxSolid(0.42, 0.34, 0.36, 0.42, true);
    const pos = stoneGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const topC = makePaletteThreeColor(RAMPS.campfireStone[3 + (i % 2)]);
    const baseC = makePaletteThreeColor(RAMPS.campfireStone[0]);
    const midC = makePaletteThreeColor(RAMPS.campfireStone[2]);

    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v);
      const y = pos.getY(v);
      const z = pos.getZ(v);
      const topShrink = y > 0 ? 0.86 : 1.04;
      pos.setXYZ(v, x * topShrink, y, z * topShrink);
      const c = y > 0.08 ? topC : y < -0.08 ? baseC : midC;
      colors[v * 3] = c.r;
      colors[v * 3 + 1] = c.g;
      colors[v * 3 + 2] = c.b;
    }
    stoneGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    stoneGeo.computeVertexNormals();
    stoneGeo.rotateY(-a + (rng() - 0.5) * 0.3);
    stoneGeo.translate(Math.cos(a) * 0.92, 0.14, Math.sin(a) * 0.92);
    stoneParts.push(stoneGeo);
  }

  const stonesMesh = new THREE.Mesh(
    mergeCleanGeometries(stoneParts),
    new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: genTex.toonGradient }),
  );
  stonesMesh.name = 'campfire_stones';
  stonesMesh.castShadow = true;
  stonesMesh.receiveShadow = true;
  group.add(stonesMesh);

  const logParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const rawLog = new THREE.CylinderGeometry(0.11, 0.13, 1.1, 6);
    const logGeo = toCleanNonIndexed(rawLog);
    rawLog.dispose();
    logGeo.rotateZ(Math.PI / 2 - 0.22);
    logGeo.rotateY((i / 3) * Math.PI);
    logGeo.translate(0, 0.16, 0);
    logParts.push(logGeo);
  }
  const logsMesh = new THREE.Mesh(
    mergeCleanGeometries(logParts),
    new THREE.MeshToonMaterial({ map: genTex.textures.bark, gradientMap: genTex.toonGradient }),
  );
  logsMesh.name = 'campfire_logs';
  logsMesh.castShadow = true;
  group.add(logsMesh);

  const flameSheet = generateFlameSpritesheet(seed + 11);
  const flameGeo = makeCrossedCardGeometry(1.0, 1.5, 2, { upwardBias: 0.45 });
  applySpriteFrameUVs(flameGeo, flameSheet.frames[0]);
  const flameMat = new THREE.MeshBasicMaterial({
    map: flameSheet.texture,
    alphaTest: 0.5,
  });
  const flameMesh = new THREE.Mesh(flameGeo, flameMat);
  flameMesh.name = 'campfire_flame';
  flameMesh.position.set(0, 0.85, 0);
  group.add(flameMesh);

  const glowGeo = toCleanNonIndexed(new THREE.PlaneGeometry(4.2, 4.2));
  const glowMat = new THREE.MeshBasicMaterial({
    map: genTex.textures.campfireGlow,
    alphaTest: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const glowDecal = new THREE.Mesh(glowGeo, glowMat);
  glowDecal.name = 'campfire_glow_decal';
  glowDecal.rotation.x = -Math.PI / 2;
  glowDecal.position.y = 0.03;
  group.add(glowDecal);

  const light = new THREE.PointLight(paletteHex(ROLES.campfireLight), 2.4, 19, 1.5);
  light.position.set(0, 1.25, 0);
  group.add(light);

  const setFuelState = (fuelState: CampfireFuelState, nightFactor: number, elapsedSec: number) => {
    const flicker = 0.88 + Math.sin(elapsedSec * 14) * 0.1 + Math.cos(elapsedSec * 23) * 0.08;
    if (fuelState === 'embers') {
      flameMesh.visible = false;
      glowDecal.visible = true;
      glowDecal.scale.setScalar(0.55);
      light.distance = 9;
      light.intensity = (0.55 + nightFactor * 1.4) * flicker;
    } else if (fuelState === 'normal') {
      flameMesh.visible = true;
      flameMesh.scale.setScalar(0.95);
      glowDecal.visible = true;
      glowDecal.scale.setScalar(0.95);
      light.distance = 19;
      light.intensity = (1.8 + nightFactor * 4.5) * flicker;
    } else {
      flameMesh.visible = true;
      flameMesh.scale.setScalar(1.25);
      glowDecal.visible = true;
      glowDecal.scale.setScalar(1.15);
      light.distance = 22;
      light.intensity = (2.6 + nightFactor * 5.8) * flicker;
    }
  };

  return {
    group,
    flameMesh,
    flameTexture: flameSheet.texture,
    flameFrames: flameSheet.frames,
    light,
    glowDecal,
    setFuelState,
  };
}

export function createLanternMesh(genTex: GeneratedTextures): {
  group: THREE.Group;
  glassMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();
  const frameMat = new THREE.MeshToonMaterial({
    color: paletteHex(RAMPS.roca_lado[0]),
    gradientMap: genTex.toonGradient,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: paletteHex(RAMPS.fuego[3]),
    emissive: makePaletteThreeColor(RAMPS.fuego[2]),
    emissiveIntensity: 0.85,
    roughness: 0.4,
  });

  const rawCap = new THREE.ConeGeometry(0.2, 0.14, 4);
  const capGeo = toCleanNonIndexed(rawCap);
  rawCap.dispose();
  capGeo.rotateY(Math.PI / 4);
  capGeo.translate(0, 0.25, 0);

  const baseGeo = createBoxSolid(0.24, 0.06, 0.24, 0.24, true);
  baseGeo.translate(0, -0.06, 0);

  const bracketGeo = createBoxSolid(0.06, 0.06, 0.26, 0.26, true);
  bracketGeo.translate(0, 0.22, -0.14);

  const frameMesh = new THREE.Mesh(mergeCleanGeometries([capGeo, baseGeo, bracketGeo]), frameMat);
  frameMesh.name = 'lantern_frame';
  group.add(frameMesh);

  const glass = new THREE.Mesh(createBoxSolid(0.2, 0.24, 0.2, 0.24, true), glassMat);
  glass.name = 'lantern_glass';
  glass.position.y = 0.08;
  group.add(glass);

  return { group, glassMat };
}

export function createCrateMesh(genTex: GeneratedTextures): THREE.Mesh {
  const geo = createBoxSolid(0.85, 0.85, 0.85, 0.85, true);
  const mat = new THREE.MeshToonMaterial({
    map: genTex.textures.crateX,
    gradientMap: genTex.toonGradient,
  });
  const crate = new THREE.Mesh(geo, mat);
  crate.name = 'crate';
  crate.position.y = 0.425;
  crate.castShadow = true;
  crate.receiveShadow = true;
  return crate;
}

export function createGatherableProp(
  type: 'branch' | 'stone' | 'mushroom' | 'stump',
  seed: number,
  genTex: GeneratedTextures,
): THREE.Group {
  const g = new THREE.Group();
  if (type === 'branch') {
    const mat = new THREE.MeshToonMaterial({ map: genTex.textures.bark, gradientMap: genTex.toonGradient });
    const mainGeo = toCleanNonIndexed(new THREE.CylinderGeometry(0.08, 0.1, 0.9, 5));
    mainGeo.rotateZ(Math.PI / 2);
    mainGeo.translate(0, 0.06, 0);
    const twigGeo = toCleanNonIndexed(new THREE.CylinderGeometry(0.05, 0.06, 0.35, 5));
    twigGeo.rotateX(0.5);
    twigGeo.rotateZ(0.8);
    twigGeo.translate(0.15, 0.14, 0.12);
    const mesh = new THREE.Mesh(mergeCleanGeometries([mainGeo, twigGeo]), mat);
    mesh.name = 'prop_branch';
    mesh.castShadow = true;
    g.add(mesh);
  } else if (type === 'stone') {
    const geo = createNormalColoredRockGeometry(seed, 0.34);
    const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: genTex.toonGradient });
    const m = new THREE.Mesh(geo, mat);
    m.name = 'prop_stone';
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  } else if (type === 'mushroom') {
    const stemGeo = toCleanNonIndexed(new THREE.CylinderGeometry(0.09, 0.12, 0.28, 6));
    stemGeo.translate(0, 0.1, 0);
    const spotParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 3; i++) {
      const sGeo = createBoxSolid(0.06, 0.06, 0.06, 0.06, true);
      const a = (i / 3) * Math.PI * 2;
      sGeo.translate(Math.cos(a) * 0.13, 0.31, Math.sin(a) * 0.13);
      spotParts.push(sGeo);
    }
    const creamMesh = new THREE.Mesh(
      mergeCleanGeometries([stemGeo, ...spotParts]),
      new THREE.MeshToonMaterial({ color: paletteHex(ROLES.uiCream), gradientMap: genTex.toonGradient }),
    );
    creamMesh.name = 'prop_mushroom_stem';
    creamMesh.castShadow = true;

    const capGeo = toCleanNonIndexed(new THREE.ConeGeometry(0.28, 0.22, 7));
    capGeo.translate(0, 0.31, 0);
    const cap = new THREE.Mesh(
      capGeo,
      new THREE.MeshToonMaterial({ color: paletteHex(RAMPS.tejas[2]), gradientMap: genTex.toonGradient }),
    );
    cap.name = 'prop_mushroom_cap';
    cap.castShadow = true;
    g.add(creamMesh, cap);
  } else {
    const trunkGeo = toCleanNonIndexed(new THREE.CylinderGeometry(0.32, 0.4, 0.49, 7));
    trunkGeo.translate(0, 0.205, 0);
    const trunk = new THREE.Mesh(
      trunkGeo,
      new THREE.MeshToonMaterial({ map: genTex.textures.bark, gradientMap: genTex.toonGradient }),
    );
    trunk.name = 'prop_stump_bark';
    trunk.castShadow = true;
    const topGeo = toCleanNonIndexed(new THREE.CylinderGeometry(0.29, 0.29, 0.04, 7));
    topGeo.translate(0, 0.45, 0);
    const top = new THREE.Mesh(
      topGeo,
      new THREE.MeshToonMaterial({ color: paletteHex(RAMPS.roca_top[1]), gradientMap: genTex.toonGradient }),
    );
    top.name = 'prop_stump_top';
    g.add(trunk, top);
  }
  return g;
}

export type PropKind =
  | 'crate'
  | 'lantern'
  | 'branch'
  | 'stone'
  | 'mushroom'
  | 'stump'
  | 'torch'
  | 'barrel'
  | 'bucket'
  | 'sack'
  | 'woodpile'
  | 'workbench'
  | 'axeInStump';

export function createPropMesh(kind: PropKind, seed: number, genTex: GeneratedTextures): THREE.Group {
  if (kind === 'branch' || kind === 'stone' || kind === 'mushroom' || kind === 'stump') {
    return createGatherableProp(kind, seed, genTex);
  }
  if (kind === 'crate') {
    const g = new THREE.Group();
    g.name = 'prop_crate';
    g.add(createCrateMesh(genTex));
    return g;
  }
  if (kind === 'lantern') {
    const g = new THREE.Group();
    g.name = 'prop_lantern';
    const post = new THREE.Mesh(
      createBoxSolid(0.12, 1.35, 0.12, 1, false),
      new THREE.MeshToonMaterial({ map: genTex.textures.wood, gradientMap: genTex.toonGradient }),
    );
    post.position.y = 0.65;
    post.castShadow = true;
    const arm = new THREE.Mesh(
      createBoxSolid(0.1, 0.1, 0.42, 1, false),
      new THREE.MeshToonMaterial({ map: genTex.textures.wood, gradientMap: genTex.toonGradient }),
    );
    arm.position.set(0, 1.28, 0.18);
    const lan = createLanternMesh(genTex);
    lan.group.position.set(0, 1.0, 0.34);
    g.add(post, arm, lan.group);
    return g;
  }

  const g = new THREE.Group();
  g.name = `prop_${kind}`;
  const barkMat = new THREE.MeshToonMaterial({ map: genTex.textures.bark, gradientMap: genTex.toonGradient });
  const woodMat = new THREE.MeshToonMaterial({ map: genTex.textures.wood, gradientMap: genTex.toonGradient });
  const stoneMat = new THREE.MeshToonMaterial({ color: paletteHex(RAMPS.roca_lado[1]), gradientMap: genTex.toonGradient });

  if (kind === 'torch') {
    const stake = new THREE.Mesh(toCleanNonIndexed(new THREE.CylinderGeometry(0.06, 0.08, 1.25, 6)), barkMat);
    stake.position.y = 0.58;
    stake.castShadow = true;
    const head = new THREE.Mesh(
      createBoxSolid(0.18, 0.24, 0.18, 0.2, true),
      new THREE.MeshBasicMaterial({ color: paletteHex(RAMPS.fuego[2]) }),
    );
    head.position.y = 1.26;
    g.add(stake, head);
  } else if (kind === 'barrel') {
    const body = new THREE.Mesh(toCleanNonIndexed(new THREE.CylinderGeometry(0.34, 0.3, 0.84, 8)), woodMat);
    body.position.y = 0.4;
    body.castShadow = true;
    body.receiveShadow = true;
    const hoopTop = toCleanNonIndexed(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 8));
    hoopTop.translate(0, 0.62, 0);
    const hoopBot = toCleanNonIndexed(new THREE.CylinderGeometry(0.33, 0.33, 0.06, 8));
    hoopBot.translate(0, 0.18, 0);
    const hoops = new THREE.Mesh(mergeCleanGeometries([hoopTop, hoopBot]), stoneMat);
    g.add(body, hoops);
  } else if (kind === 'bucket') {
    const pail = new THREE.Mesh(toCleanNonIndexed(new THREE.CylinderGeometry(0.22, 0.17, 0.38, 7)), woodMat);
    pail.position.y = 0.17;
    pail.castShadow = true;
    const rim = new THREE.Mesh(toCleanNonIndexed(new THREE.CylinderGeometry(0.23, 0.23, 0.05, 7)), stoneMat);
    rim.position.y = 0.34;
    g.add(pail, rim);
  } else if (kind === 'sack') {
    const sackMat = new THREE.MeshToonMaterial({ color: paletteHex(RAMPS.roca_top[1]), gradientMap: genTex.toonGradient });
    const base = createBoxSolid(0.52, 0.54, 0.46, 0.5, true);
    base.translate(0, 0.25, 0);
    const neck = toCleanNonIndexed(new THREE.CylinderGeometry(0.16, 0.22, 0.2, 6));
    neck.translate(0, 0.58, 0);
    const mesh = new THREE.Mesh(mergeCleanGeometries([base, neck]), sackMat);
    mesh.castShadow = true;
    g.add(mesh);
  } else if (kind === 'woodpile') {
    const logs: THREE.BufferGeometry[] = [];
    for (let row = 0; row < 3; row++) {
      const count = 3 - (row % 2);
      for (let c = 0; c < count; c++) {
        const log = toCleanNonIndexed(new THREE.CylinderGeometry(0.11, 0.12, 0.95, 6));
        log.rotateZ(Math.PI / 2);
        log.translate(0, 0.1 + row * 0.2, (c - (count - 1) * 0.5) * 0.25);
        logs.push(log);
      }
    }
    const mesh = new THREE.Mesh(mergeCleanGeometries(logs), barkMat);
    mesh.castShadow = true;
    g.add(mesh);
  } else if (kind === 'workbench') {
    const top = createBoxSolid(1.5, 0.12, 0.78, 1, false);
    top.translate(0, 0.78, 0);
    const legs: THREE.BufferGeometry[] = [];
    for (const lx of [-0.62, 0.62]) {
      for (const lz of [-0.28, 0.28]) {
        const leg = createBoxSolid(0.12, 0.78, 0.12, 1, false);
        leg.translate(lx, 0.37, lz);
        legs.push(leg);
      }
    }
    const topMesh = new THREE.Mesh(top, woodMat);
    topMesh.castShadow = true;
    topMesh.receiveShadow = true;
    const legMesh = new THREE.Mesh(mergeCleanGeometries(legs), barkMat);
    legMesh.castShadow = true;
    const vise = new THREE.Mesh(createBoxSolid(0.22, 0.14, 0.18, 0.5, true), stoneMat);
    vise.position.set(0.55, 0.86, 0.22);
    g.add(topMesh, legMesh, vise);
  } else if (kind === 'axeInStump') {
    const stump = createGatherableProp('stump', seed, genTex);
    const handle = new THREE.Mesh(createBoxSolid(0.08, 0.65, 0.08, 0.5, true), woodMat);
    handle.rotation.z = -0.35;
    handle.position.set(0.12, 0.72, 0);
    handle.castShadow = true;
    const blade = new THREE.Mesh(createBoxSolid(0.24, 0.18, 0.06, 0.5, true), stoneMat);
    blade.rotation.z = -0.35;
    blade.position.set(0.02, 0.48, 0);
    g.add(stump, handle, blade);
  }

  return g;
}
