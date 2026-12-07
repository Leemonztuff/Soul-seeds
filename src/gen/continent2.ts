import * as THREE from 'three';
import {
  buildBarrelRoofShell,
  buildClosedPrismXY,
  computeInstancedBounds,
  createBoxSolid,
  mergeCleanGeometries,
  toCleanNonIndexed,
} from '../core/geometry';
import { fbm2 } from '../core/noise';
import { makePaletteThreeColor, paletteColor, paletteHex, RAMPS, ROLES } from '../core/palette';
import { mulberry32, poissonDisc } from '../core/rng';
import {
  createGymArenaPost,
  createStoneWell,
  createTrainingRing,
  createWoodenBench,
} from './buildings';
import { createIncubatorMachine3D, createShopStall3D } from './monsterMeshes';
import {
  HALF_WORLD,
  HALF_WORLD_Z,
  SEA_LEVEL_Y,
  WORLD_DEPTH,
  WORLD_WIDTH,
} from './terrain';
import type { GeneratedTextures } from './textures';
import { createSailboatRig3D, createWoodenPier3D, type SailboatRig3D } from './voyage';
import { buildOceanGeometry, type WaterRig } from '../render/water';

export const SOLSTICIO_LAYOUT = {
  playerArrival: { x: 0.0, z: 35.4 },
  harborPier: {
    x: 0.0,
    startZ: 28.8,
    endZ: 39.2,
    halfWidth: 1.55,
    deckY: 0.25,
  },
  mooredBoat: { x: 2.55, z: 36.6, rotY: Math.PI * 0.96 },

  // City 1: Puerto Brisa
  harborInn: { x: -7.4, z: 20.4, halfW: 3.05, halfD: 2.55 },
  harborGuild: { x: 7.4, z: 20.0, halfW: 3.05, halfD: 2.55 },
  harborShop: { x: 3.4, z: 24.8, radius: 0.95 },
  harborFountain: { x: -3.2, z: 24.4, radius: 0.92 },

  // Crystal Jungle Lagoon
  lagoonCenter: { x: -14.8, z: 2.2, radius: 4.5 },

  // City 2: Ciudadela del Sol
  citadelTemple: { x: 0.0, z: -26.8, halfW: 3.9, halfD: 3.05 },
  citadelWestWing: { x: -8.6, z: -20.8, halfW: 2.75, halfD: 2.35 },
  citadelEastWing: { x: 8.6, z: -20.8, halfW: 2.75, halfD: 2.35 },
  citadelIncubator: { x: -6.2, z: -14.8, radius: 0.95 },
  citadelTraining: { x: 6.2, z: -14.8, halfW: 1.6, halfD: 1.6 },
  citadelArena: { x: 0.0, z: -18.8, radius: 0.85 },

  npcs: {
    captain: { x: 1.05, z: 36.8 },
    healer: { x: -2.8, z: 26.1 },
    merchant: { x: 2.2, z: 25.4 },
    alchemist: { x: -4.4, z: -14.8 },
    champion: { x: -1.65, z: -18.3 },
  },
} as const;

export function getSolsticioCoastlineZ(x: number, seed: number): number {
  const bay = Math.sin(x * 0.14 + 0.3) * 1.5;
  const cove = (fbm2(x * 0.11, 2.7, seed + 511, 2) - 0.5) * 1.9;
  return 31.2 + bay + cove;
}

export function isSolsticioOceanAt(x: number, z: number, seed: number): boolean {
  return z >= getSolsticioCoastlineZ(x, seed) - 0.35;
}

export function isOnSolsticioPier(x: number, z: number): boolean {
  const pier = SOLSTICIO_LAYOUT.harborPier;
  return Math.abs(x - pier.x) <= pier.halfWidth - 0.1 && z >= pier.startZ && z <= pier.endZ;
}

export function solsticioPierDeckHeightAt(x: number, z: number): number | null {
  return isOnSolsticioPier(x, z) ? SOLSTICIO_LAYOUT.harborPier.deckY : null;
}

export function isSolsticioLagoonWater(x: number, z: number): boolean {
  const lag = SOLSTICIO_LAYOUT.lagoonCenter;
  return Math.hypot(x - lag.x, z - lag.z) < lag.radius - 0.4;
}

function distToSeg(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const l2 = vx * vx + vz * vz;
  if (l2 < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / l2));
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

export function isOnSolsticioPath(x: number, z: number): boolean {
  // Harbor promenade & pier approach
  if (Math.abs(x) <= 4.2 && z >= 18.0 && z <= 29.2) return true;
  if (distToSeg(x, z, -6.2, 23.6, 6.2, 23.6) < 1.1) return true;
  // Central Sun Causeway north to Ciudadela del Sol
  if (distToSeg(x, z, 0, 20.0, 0, -13.0) < 1.35) return true;
  // West branch to Selva de Cristal & Lagoon
  if (distToSeg(x, z, 0, 8.5, -12.5, 6.5) < 1.05) return true;
  if (distToSeg(x, z, -12.5, 6.5, -18.5, -3.5) < 0.95) return true;
  // East branch to Meseta de Basalto
  if (distToSeg(x, z, 0, 8.5, 13.5, 5.5) < 1.05) return true;
  if (distToSeg(x, z, 13.5, 5.5, 19.5, -4.5) < 0.95) return true;
  // Ciudadela del Sol plaza
  if (Math.abs(x) <= 8.8 && z >= -23.5 && z <= -12.5) return true;
  return false;
}

export function isBlockedBySolsticioStructure(x: number, z: number): boolean {
  const L = SOLSTICIO_LAYOUT;
  const rects = [L.harborInn, L.harborGuild, L.citadelTemple, L.citadelWestWing, L.citadelEastWing];
  for (const r of rects) {
    if (Math.abs(x - r.x) <= r.halfW && Math.abs(z - r.z) <= r.halfD) return true;
  }
  const circles = [L.harborShop, L.harborFountain, L.citadelIncubator, L.citadelArena];
  for (const c of circles) {
    if (Math.hypot(x - c.x, z - c.z) < c.radius) return true;
  }
  return false;
}

function isNearSolsticioStructure(x: number, z: number, pad = 1.4): boolean {
  const L = SOLSTICIO_LAYOUT;
  const rects = [
    L.harborInn,
    L.harborGuild,
    L.citadelTemple,
    L.citadelWestWing,
    L.citadelEastWing,
    L.citadelTraining,
  ];
  for (const r of rects) {
    if (Math.abs(x - r.x) <= r.halfW + pad && Math.abs(z - r.z) <= r.halfD + pad) return true;
  }
  if (Math.hypot(x - L.harborShop.x, z - L.harborShop.z) < L.harborShop.radius + pad) return true;
  if (Math.hypot(x - L.harborFountain.x, z - L.harborFountain.z) < L.harborFountain.radius + pad) return true;
  if (Math.hypot(x - L.citadelIncubator.x, z - L.citadelIncubator.z) < L.citadelIncubator.radius + pad) return true;
  if (Math.hypot(x - L.citadelArena.x, z - L.citadelArena.z) < L.citadelArena.radius + pad) return true;
  const pier = L.harborPier;
  if (Math.abs(x - pier.x) <= pier.halfWidth + pad && z >= pier.startZ - pad && z <= pier.endZ + pad) return true;
  return false;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function tintGeom(geo: THREE.BufferGeometry, paletteIdx: number): THREE.BufferGeometry {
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

function createHarborBuilding3D(
  variant: 'inn' | 'guild',
  genTex: GeneratedTextures,
  toonMatFactory: (params: THREE.MeshToonMaterialParameters) => THREE.MeshToonMaterial,
): THREE.Group {
  const g = new THREE.Group();
  g.name = `solsticio_harbor_${variant}`;

  const wallMat = toonMatFactory({ map: genTex.textures.sandstone, gradientMap: genTex.toonGradient });
  const timberMat = toonMatFactory({ map: genTex.textures.wood, gradientMap: genTex.toonGradient });
  const roofColor = variant === 'inn' ? RAMPS.tejas[2] : RAMPS.agua[1];
  const roofMat = toonMatFactory({
    map: genTex.textures.tiles,
    color: paletteHex(roofColor),
    gradientMap: genTex.toonGradient,
  });

  const plinth = createBoxSolid(6.0, 0.48, 4.9, 1, false);
  plinth.translate(0, 0.24, 0);
  const body = createBoxSolid(5.4, 3.3, 4.35, 1, false);
  body.translate(0, 2.13, 0);

  const wallMesh = new THREE.Mesh(mergeCleanGeometries([plinth, body]), wallMat);
  wallMesh.castShadow = true;
  wallMesh.receiveShadow = true;

  const roof =
    variant === 'inn'
      ? buildBarrelRoofShell(6.0, 2.48, 0.36, 10, 0.92, 1)
      : buildClosedPrismXY([[-3.1, 0], [0, 2.02], [3.1, 0]], -2.6, 2.6, 1);
  roof.translate(0, 3.78, 0);
  const roofMesh = new THREE.Mesh(roof, roofMat);
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;

  const trimParts: THREE.BufferGeometry[] = [];
  const door = createBoxSolid(1.16, 2.22, 0.2, 1, false);
  door.translate(0, 1.56, 2.22);
  trimParts.push(door);
  const lintel = createBoxSolid(1.42, 0.2, 0.26, 1, false);
  lintel.translate(0, 2.74, 2.24);
  trimParts.push(lintel);
  const awning = createBoxSolid(3.9, 0.16, 1.12, 1, false);
  awning.rotateX(0.18);
  awning.translate(0, 2.95, 2.65);
  trimParts.push(awning);
  for (const sx of [-1.68, 1.68]) {
    const post = createBoxSolid(0.18, 2.45, 0.18, 1, false);
    post.translate(sx, 1.55, 3.05);
    trimParts.push(post);
  }
  const trimMesh = new THREE.Mesh(mergeCleanGeometries(trimParts), timberMat);
  trimMesh.castShadow = true;

  const winMat = new THREE.MeshStandardMaterial({
    color: paletteHex(ROLES.windowLit),
    emissive: makePaletteThreeColor(ROLES.windowGlow),
    emissiveIntensity: 0.75,
    roughness: 0.4,
  });
  const winL = new THREE.Mesh(createBoxSolid(0.74, 0.78, 0.14, 1, false), winMat);
  winL.position.set(-1.62, 2.35, 2.2);
  const winR = new THREE.Mesh(createBoxSolid(0.74, 0.78, 0.14, 1, false), winMat);
  winR.position.set(1.62, 2.35, 2.2);

  g.add(wallMesh, roofMesh, trimMesh, winL, winR);
  return g;
}

function createCitadelTemple3D(
  isMainTemple: boolean,
  genTex: GeneratedTextures,
  toonMatFactory: (params: THREE.MeshToonMaterialParameters) => THREE.MeshToonMaterial,
): THREE.Group {
  const g = new THREE.Group();
  g.name = isMainTemple ? 'citadel_sun_temple' : 'citadel_wing';

  const stoneMat = toonMatFactory({ map: genTex.textures.sandstone, gradientMap: genTex.toonGradient });
  const basaltMat = toonMatFactory({ map: genTex.textures.basaltStone, gradientMap: genTex.toonGradient });
  const goldMat = toonMatFactory({ color: paletteHex(RAMPS.moneda[2]), gradientMap: genTex.toonGradient });

  const w = isMainTemple ? 7.2 : 5.0;
  const d = isMainTemple ? 5.5 : 4.2;
  const bodyH = isMainTemple ? 3.35 : 2.75;

  const base = createBoxSolid(w + 0.65, 0.5, d + 0.65, 1, false);
  base.translate(0, 0.25, 0);
  const body = createBoxSolid(w, bodyH, d, 1, false);
  body.translate(0, 0.5 + bodyH * 0.5, 0);

  const stoneParts: THREE.BufferGeometry[] = [base, body];
  for (const sx of [-w * 0.36, w * 0.36]) {
    const pillar = toCleanNonIndexed(new THREE.CylinderGeometry(0.28, 0.34, bodyH + 0.25, 6));
    pillar.translate(sx, 0.5 + bodyH * 0.5, d * 0.52);
    stoneParts.push(pillar);
  }
  const stoneMesh = new THREE.Mesh(mergeCleanGeometries(stoneParts), stoneMat);
  stoneMesh.castShadow = true;
  stoneMesh.receiveShadow = true;

  const upperTier = createBoxSolid(w * 0.72, 1.15, d * 0.72, 1, false);
  upperTier.translate(0, 0.5 + bodyH + 0.55, 0);
  const doorH = isMainTemple ? 2.45 : 2.22;
  const doorW = isMainTemple ? 1.48 : 1.18;
  const portalFrame = createBoxSolid(doorW, doorH, 0.22, 1, false);
  portalFrame.translate(0, 0.5 + doorH * 0.5, d * 0.5 + 0.08);
  const basaltMesh = new THREE.Mesh(mergeCleanGeometries([upperTier, portalFrame]), basaltMat);
  basaltMesh.castShadow = true;
  basaltMesh.receiveShadow = true;

  const crown = buildClosedPrismXY(
    [[-w * 0.38, 0], [0, isMainTemple ? 1.65 : 1.2], [w * 0.38, 0]],
    -d * 0.38,
    d * 0.38,
    1,
  );
  crown.translate(0, 0.5 + bodyH + 1.1, 0);
  const goldMesh = new THREE.Mesh(crown, goldMat);
  goldMesh.castShadow = true;

  const portalMat = new THREE.MeshStandardMaterial({
    color: paletteHex(ROLES.lanternLight),
    emissive: makePaletteThreeColor(ROLES.lanternLight),
    emissiveIntensity: 0.9,
    roughness: 0.35,
  });
  const sunDisc = new THREE.Mesh(
    toCleanNonIndexed(new THREE.CylinderGeometry(0.52, 0.52, 0.18, 8)),
    portalMat,
  );
  sunDisc.rotation.x = Math.PI / 2;
  sunDisc.position.set(0, 0.5 + doorH + 0.65, d * 0.5 + 0.1);

  g.add(stoneMesh, basaltMesh, goldMesh, sunDisc);
  return g;
}

function buildPalmTreeGeometry(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const parts: THREE.BufferGeometry[] = [];
  const segs = 5;
  const leanX = (rng() - 0.5) * 0.7;
  const leanZ = (rng() - 0.5) * 0.7;

  let topX = 0;
  let topY = 0;
  let topZ = 0;
  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    const segH = 0.72;
    const cyl = toCleanNonIndexed(new THREE.CylinderGeometry(0.14 - t * 0.04, 0.18 - t * 0.04, segH, 6));
    cyl.translate(0, segH * 0.5, 0);
    const sx = leanX * t * t;
    const sz = leanZ * t * t;
    const sy = i * segH * 0.92;
    cyl.translate(sx, sy, sz);
    parts.push(tintGeom(cyl, i % 2 === 0 ? RAMPS.madera_cabana[2] : RAMPS.madera_cabana[3]));
    cyl.dispose();
    topX = sx;
    topY = sy + segH * 0.92;
    topZ = sz;
  }

  // Closed radial palm fronds (solid tapered boxes — zero DoubleSide)
  const fronds = 6;
  for (let f = 0; f < fronds; f++) {
    const yaw = (f / fronds) * Math.PI * 2 + rng() * 0.2;
    const frond = createBoxSolid(0.45, 0.08, 1.85, 1, false);
    frond.translate(0, 0, 0.92);
    frond.rotateX(0.32 + (f % 2) * 0.12);
    frond.rotateY(yaw);
    frond.translate(topX, topY, topZ);
    parts.push(tintGeom(frond, f % 2 === 0 ? RAMPS.pasto[2] : RAMPS.pino[2]));
    frond.dispose();
  }

  return mergeCleanGeometries(parts);
}

function buildCrystalClusterGeometry(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const parts: THREE.BufferGeometry[] = [];
  const count = 4;
  for (let i = 0; i < count; i++) {
    const h = i === 0 ? 1.65 : 0.85 + rng() * 0.6;
    const r = i === 0 ? 0.34 : 0.2 + rng() * 0.12;
    const spire = toCleanNonIndexed(new THREE.ConeGeometry(r, h, 5));
    spire.translate(0, h * 0.5, 0);
    spire.rotateZ((rng() - 0.5) * 0.42);
    spire.rotateX((rng() - 0.5) * 0.42);
    spire.translate((rng() - 0.5) * 0.45, -0.05, (rng() - 0.5) * 0.45);
    const colIdx = i % 2 === 0 ? RAMPS.agua[3] : RAMPS.xp[2];
    parts.push(tintGeom(spire, colIdx));
    spire.dispose();
  }
  return mergeCleanGeometries(parts);
}

function buildCactusGeometry(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const parts: THREE.BufferGeometry[] = [];
  const h = 1.6 + rng() * 0.8;
  const trunk = createBoxSolid(0.38, h, 0.38, 1, false);
  trunk.translate(0, h * 0.5, 0);
  parts.push(tintGeom(trunk, RAMPS.pino[1]));
  trunk.dispose();

  for (const side of [-1, 1]) {
    const armY = h * (0.42 + rng() * 0.25);
    const hArm = createBoxSolid(0.45, 0.24, 0.24, 1, false);
    hArm.translate(side * 0.35, armY, 0);
    parts.push(tintGeom(hArm, RAMPS.pino[2]));
    hArm.dispose();

    const vArm = createBoxSolid(0.24, 0.58, 0.24, 1, false);
    vArm.translate(side * 0.46, armY + 0.32, 0);
    parts.push(tintGeom(vArm, RAMPS.pino[2]));
    vArm.dispose();
  }
  return mergeCleanGeometries(parts);
}

function buildBasaltSpireGeometry(seed: number): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const h = i === 0 ? 2.2 + rng() * 0.8 : 1.1 + rng() * 0.8;
    const r = i === 0 ? 0.52 : 0.36;
    const hex = toCleanNonIndexed(new THREE.CylinderGeometry(r * 0.85, r, h, 6));
    hex.translate((i - 1) * 0.48, h * 0.5 - 0.08, (rng() - 0.5) * 0.45);
    parts.push(tintGeom(hex, i === 0 ? RAMPS.roca_lado[1] : RAMPS.roca_lado[2]));
    hex.dispose();
  }
  return mergeCleanGeometries(parts);
}

export interface Continent2SceneRig {
  root: THREE.Group;
  waterRig: WaterRig;
  mooredBoat: SailboatRig3D;
  incubatorGlassMat: THREE.MeshStandardMaterial;
  accentLights: THREE.PointLight[];
  windUniforms: { uTime: { value: number }; uGust: { value: number } };
  setTreesVisible: (visible: boolean) => void;
  getHeight: (x: number, z: number) => number;
  isOcean: (x: number, z: number) => boolean;
  isLagoonWater: (x: number, z: number) => boolean;
  pierDeckHeightAt: (x: number, z: number) => number | null;
}

export function generateContinent2Scene(
  seed: number,
  genTex: GeneratedTextures,
  toonMatFactory: (params: THREE.MeshToonMaterialParameters) => THREE.MeshToonMaterial,
): Continent2SceneRig {
  const rng = mulberry32(seed + 777);
  const root = new THREE.Group();
  root.name = 'continent_archipielago_solsticio';

  const GRID_X = 96;
  const GRID_Z = 144;
  const CELL = WORLD_WIDTH / GRID_X; // 0.75
  const CHUNKS_X = 4;
  const CHUNKS_Z = 6;
  const stride = GRID_X + 1;

  const evalHeight = (x: number, z: number): number => {
    // 1. Ciudadela del Sol northern plateau
    const inCitadelX = Math.max(0, Math.abs(x) - 12.2);
    const inCitadelZ = z < -31 ? -31 - z : z > -11.5 ? z - -11.5 : 0;
    const citadelDist = Math.hypot(inCitadelX, inCitadelZ);
    const citadelWeight = 1 - smoothstep(0, 5.2, citadelDist);

    // Ramp causeway from z = -4 -> -12
    const rampMask =
      Math.abs(x) < 3.6 && z >= -12.5 && z <= -2.0
        ? (1 - smoothstep(1.8, 3.6, Math.abs(x))) * (1 - smoothstep(-11.5, -2.5, z))
        : 0;

    // 2. Puerto Brisa southern harbor plaza
    const puertoDist = Math.hypot(Math.max(0, Math.abs(x) - 11.0), Math.max(0, Math.abs(z - 21.5) - 7.5));
    const puertoWeight = 1 - smoothstep(0, 4.5, puertoDist);

    // 3. Meseta de Basalto eastern terraced hills
    const basaltMask = x > 5.0 ? smoothstep(5.0, 12.0, x) * (1 - smoothstep(12.0, 22.0, Math.abs(z - 2.0))) : 0;
    const rawHill = fbm2(x * 0.06, z * 0.06, seed + 821, 3);
    const mesaH = 0.65 + Math.round(rawHill * 3) * 0.55 * basaltMask;

    // 4. Selva de Cristal lagoon bowl
    const lag = SOLSTICIO_LAYOUT.lagoonCenter;
    const lagDist = Math.hypot(x - lag.x, z - lag.z);
    const lagBowl = 1 - smoothstep(lag.radius - 0.8, lag.radius + 2.4, lagDist);

    let h = 0.58 + rawHill * 0.55;
    h = h * (1 - basaltMask * 0.55) + mesaH * (basaltMask * 0.55);
    h = h * (1 - puertoWeight) + 0.45 * puertoWeight;
    const citTarget = 2.15;
    const combinedCit = Math.max(citadelWeight, rampMask);
    h = h * (1 - combinedCit) + citTarget * combinedCit;

    if (lagBowl > 0.01) {
      const targetLag = lagDist < lag.radius - 0.6 ? -0.55 : 0.45;
      h = h * (1 - lagBowl) + targetLag * lagBowl;
    }

    const coastZ = getSolsticioCoastlineZ(x, seed);
    if (z >= coastZ) {
      return -2.55 + (fbm2(x * 0.14, z * 0.14, seed + 901, 2) - 0.5) * 0.2;
    }
    const beachBlend = 1 - smoothstep(0, 4.8, coastZ - z);
    return h * (1 - beachBlend) + 0.14 * beachBlend;
  };

  const heightGrid = new Float32Array(stride * (GRID_Z + 1));
  const normalGrid = new Float32Array(heightGrid.length * 3);

  for (let gz = 0; gz <= GRID_Z; gz++) {
    const wz = -HALF_WORLD_Z + gz * CELL;
    for (let gx = 0; gx <= GRID_X; gx++) {
      const wx = -HALF_WORLD + gx * CELL;
      heightGrid[gz * stride + gx] = evalHeight(wx, wz);
    }
  }

  for (let gz = 0; gz <= GRID_Z; gz++) {
    const gz0 = Math.max(0, gz - 1);
    const gz1 = Math.min(GRID_Z, gz + 1);
    for (let gx = 0; gx <= GRID_X; gx++) {
      const gx0 = Math.max(0, gx - 1);
      const gx1 = Math.min(GRID_X, gx + 1);
      const hL = heightGrid[gz * stride + gx0];
      const hR = heightGrid[gz * stride + gx1];
      const hD = heightGrid[gz0 * stride + gx];
      const hU = heightGrid[gz1 * stride + gx];
      const dx = (gx1 - gx0) * CELL;
      const dz = (gz1 - gz0) * CELL;
      let nx = -(hR - hL) / dx;
      let ny = 1;
      let nz = -(hU - hD) / dz;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const idx = (gz * stride + gx) * 3;
      normalGrid[idx] = nx;
      normalGrid[idx + 1] = ny;
      normalGrid[idx + 2] = nz;
    }
  }

  const getHeight = (x: number, z: number): number => {
    const fx = Math.max(0, Math.min(GRID_X - 1e-6, (x + HALF_WORLD) / CELL));
    const fz = Math.max(0, Math.min(GRID_Z - 1e-6, (z + HALF_WORLD_Z) / CELL));
    const gx = Math.floor(fx);
    const gz = Math.floor(fz);
    const tx = fx - gx;
    const tz = fz - gz;
    const h00 = heightGrid[gz * stride + gx];
    const h10 = heightGrid[gz * stride + gx + 1];
    const h01 = heightGrid[(gz + 1) * stride + gx];
    const h11 = heightGrid[(gz + 1) * stride + gx + 1];
    if ((gx + gz) % 2 === 0) {
      return tx >= tz ? h00 + tx * (h10 - h00) + tz * (h11 - h10) : h00 + tx * (h11 - h01) + tz * (h01 - h00);
    }
    return tx + tz <= 1
      ? h00 + tx * (h10 - h00) + tz * (h01 - h00)
      : h11 + (1 - tx) * (h01 - h11) + (1 - tz) * (h10 - h11);
  };

  // Terrain chunk mesh + pixel biome synthesis
  const tiles = {
    sandstone: genTex.tiles.sandstone.toRgbaBytes(),
    mesaOchre: genTex.tiles.mesaOchre.toRgbaBytes(),
    basaltStone: genTex.tiles.basaltStone.toRgbaBytes(),
    jungleMoss: genTex.tiles.jungleMoss.toRgbaBytes(),
    coralSand: genTex.tiles.coralSand.toRgbaBytes(),
    crystalTile: genTex.tiles.crystalTile.toRgbaBytes(),
    flagstone: genTex.tiles.flagstone.toRgbaBytes(),
  };

  const sampleBiomePixel = (wx: number, wz: number, tx: number, tz: number): [number, number, number] => {
    const coastDist = getSolsticioCoastlineZ(wx, seed) - wz;
    const lagDist = Math.hypot(wx - SOLSTICIO_LAYOUT.lagoonCenter.x, wz - SOLSTICIO_LAYOUT.lagoonCenter.z);
    let buf: Uint8ClampedArray = wx >= 3.2 ? tiles.mesaOchre : tiles.jungleMoss;

    if (coastDist < 3.6) {
      buf = tiles.coralSand;
    } else if (lagDist < SOLSTICIO_LAYOUT.lagoonCenter.radius + 0.9) {
      buf = lagDist < SOLSTICIO_LAYOUT.lagoonCenter.radius - 0.3 ? tiles.crystalTile : tiles.coralSand;
    } else if (isOnSolsticioPath(wx, wz) || (wz <= -10.5 && Math.abs(wx) <= 11.5) || (wz >= 16.5 && Math.abs(wx) <= 10.5)) {
      buf = (Math.abs(wx) > 9.5 && wz < -10.5) ? tiles.basaltStone : tiles.sandstone;
    } else if (wx >= 10.0 && fbm2(wx * 0.14, wz * 0.14, seed + 613, 2) > 0.56) {
      buf = tiles.basaltStone;
    } else if (wx < -3.0 && fbm2(wx * 0.2, wz * 0.2, seed + 641, 2) > 0.72) {
      buf = tiles.crystalTile;
    }

    const u = ((tx % 32) + 32) % 32;
    const v = ((tz % 32) + 32) % 32;
    const idx = (v * 32 + u) * 4;
    return [buf[idx], buf[idx + 1], buf[idx + 2]];
  };

  const terrainGroup = new THREE.Group();
  terrainGroup.name = 'solsticio_terrain';

  const cellsPerChunkX = GRID_X / CHUNKS_X;
  const cellsPerChunkZ = GRID_Z / CHUNKS_Z;
  const chunkSpanX = WORLD_WIDTH / CHUNKS_X;
  const chunkSpanZ = WORLD_DEPTH / CHUNKS_Z;

  for (let cz = 0; cz < CHUNKS_Z; cz++) {
    for (let cx = 0; cx < CHUNKS_X; cx++) {
      const gx0 = cx * cellsPerChunkX;
      const gz0 = cz * cellsPerChunkZ;
      const vW = cellsPerChunkX + 1;
      const vH = cellsPerChunkZ + 1;
      const positions = new Float32Array(vW * vH * 3);
      const normals = new Float32Array(vW * vH * 3);
      const uvs = new Float32Array(vW * vH * 2);
      const indices: number[] = [];

      for (let j = 0; j < vH; j++) {
        for (let i = 0; i < vW; i++) {
          const gx = gx0 + i;
          const gz = gz0 + j;
          const v = j * vW + i;
          const wx = -HALF_WORLD + gx * CELL;
          const wz = -HALF_WORLD_Z + gz * CELL;
          positions[v * 3] = wx;
          positions[v * 3 + 1] = heightGrid[gz * stride + gx];
          positions[v * 3 + 2] = wz;
          const nIdx = (gz * stride + gx) * 3;
          normals[v * 3] = normalGrid[nIdx];
          normals[v * 3 + 1] = normalGrid[nIdx + 1];
          normals[v * 3 + 2] = normalGrid[nIdx + 2];
          uvs[v * 2] = i / cellsPerChunkX;
          uvs[v * 2 + 1] = 1 - j / cellsPerChunkZ;
        }
      }

      for (let j = 0; j < cellsPerChunkZ; j++) {
        for (let i = 0; i < cellsPerChunkX; i++) {
          const a = j * vW + i;
          const b = a + 1;
          const c = a + vW;
          const d = c + 1;
          if ((gx0 + i + gz0 + j) % 2 === 0) {
            indices.push(a, c, d, a, d, b);
          } else {
            indices.push(a, c, b, b, c, d);
          }
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeBoundingBox();
      geo.computeBoundingSphere();

      const texRes = 96;
      const canvas = document.createElement('canvas');
      canvas.width = texRes;
      canvas.height = texRes;
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      const img = ctx.createImageData(texRes, texRes);
      const data = img.data;
      const x0 = -HALF_WORLD + cx * chunkSpanX;
      const z0 = -HALF_WORLD_Z + cz * chunkSpanZ;

      for (let py = 0; py < texRes; py++) {
        const wz = z0 + ((py + 0.5) / texRes) * chunkSpanZ;
        const tz = Math.floor(wz * 8);
        for (let px = 0; px < texRes; px++) {
          const wx = x0 + ((px + 0.5) / texRes) * chunkSpanX;
          const tx = Math.floor(wx * 8);
          const [r, g, b] = sampleBiomePixel(wx, wz, tx, tz);
          const dst = (py * texRes + px) * 4;
          data[dst] = r;
          data[dst + 1] = g;
          data[dst + 2] = b;
          data[dst + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);

      const chunkTex = new THREE.CanvasTexture(canvas);
      chunkTex.colorSpace = THREE.SRGBColorSpace;
      chunkTex.minFilter = THREE.NearestFilter;
      chunkTex.magFilter = THREE.NearestFilter;
      chunkTex.generateMipmaps = false;
      chunkTex.needsUpdate = true;

      const mesh = new THREE.Mesh(
        geo,
        toonMatFactory({ map: chunkTex, gradientMap: genTex.toonGradient }),
      );
      mesh.receiveShadow = true;
      terrainGroup.add(mesh);
    }
  }
  root.add(terrainGroup);

  // Perimeter skirt
  const skirtCol = paletteColor(RAMPS.roca_lado[0]);
  const skirtGeo = createBoxSolid(WORLD_WIDTH, 1.2, WORLD_DEPTH, 1, false);
  skirtGeo.translate(0, -3.3, 0);
  const skirtMesh = new THREE.Mesh(
    skirtGeo,
    toonMatFactory({ color: skirtCol.hex, gradientMap: genTex.toonGradient }),
  );
  terrainGroup.add(skirtMesh);

  // Cities & Landmarks
  const accentLights: THREE.PointLight[] = [];

  // City 1: Puerto Brisa Harbor
  const inn = createHarborBuilding3D('inn', genTex, toonMatFactory);
  inn.position.set(SOLSTICIO_LAYOUT.harborInn.x, getHeight(SOLSTICIO_LAYOUT.harborInn.x, SOLSTICIO_LAYOUT.harborInn.z), SOLSTICIO_LAYOUT.harborInn.z);
  inn.rotation.y = 0.28;
  root.add(inn);

  const guild = createHarborBuilding3D('guild', genTex, toonMatFactory);
  guild.position.set(SOLSTICIO_LAYOUT.harborGuild.x, getHeight(SOLSTICIO_LAYOUT.harborGuild.x, SOLSTICIO_LAYOUT.harborGuild.z), SOLSTICIO_LAYOUT.harborGuild.z);
  guild.rotation.y = -0.28;
  root.add(guild);

  const shopStall = createShopStall3D(genTex, toonMatFactory);
  shopStall.position.set(SOLSTICIO_LAYOUT.harborShop.x, getHeight(SOLSTICIO_LAYOUT.harborShop.x, SOLSTICIO_LAYOUT.harborShop.z), SOLSTICIO_LAYOUT.harborShop.z);
  shopStall.rotation.y = -0.45;
  root.add(shopStall);

  const fountain = createStoneWell(seed + 41, genTex, toonMatFactory);
  fountain.position.set(SOLSTICIO_LAYOUT.harborFountain.x, getHeight(SOLSTICIO_LAYOUT.harborFountain.x, SOLSTICIO_LAYOUT.harborFountain.z), SOLSTICIO_LAYOUT.harborFountain.z);
  root.add(fountain);

  const bench = createWoodenBench(genTex, toonMatFactory);
  bench.position.set(-2.5, getHeight(-2.5, 27.2), 27.2);
  root.add(bench);

  // Harbor Pier + Moored Return Boat
  const pier = createWoodenPier3D(
    SOLSTICIO_LAYOUT.harborPier.endZ - SOLSTICIO_LAYOUT.harborPier.startZ,
    SOLSTICIO_LAYOUT.harborPier.halfWidth * 2,
    SOLSTICIO_LAYOUT.harborPier.deckY,
    genTex,
    toonMatFactory,
  );
  pier.group.position.set(SOLSTICIO_LAYOUT.harborPier.x, 0, SOLSTICIO_LAYOUT.harborPier.startZ);
  root.add(pier.group);
  accentLights.push(pier.lanternLight);

  const mooredBoat = createSailboatRig3D(genTex, toonMatFactory);
  mooredBoat.group.position.set(SOLSTICIO_LAYOUT.mooredBoat.x, SEA_LEVEL_Y - 0.12, SOLSTICIO_LAYOUT.mooredBoat.z);
  mooredBoat.group.rotation.y = SOLSTICIO_LAYOUT.mooredBoat.rotY;
  root.add(mooredBoat.group);
  accentLights.push(mooredBoat.lanternLight);

  // City 2: Ciudadela del Sol
  const temple = createCitadelTemple3D(true, genTex, toonMatFactory);
  temple.position.set(SOLSTICIO_LAYOUT.citadelTemple.x, getHeight(SOLSTICIO_LAYOUT.citadelTemple.x, SOLSTICIO_LAYOUT.citadelTemple.z), SOLSTICIO_LAYOUT.citadelTemple.z);
  root.add(temple);

  const westWing = createCitadelTemple3D(false, genTex, toonMatFactory);
  westWing.position.set(SOLSTICIO_LAYOUT.citadelWestWing.x, getHeight(SOLSTICIO_LAYOUT.citadelWestWing.x, SOLSTICIO_LAYOUT.citadelWestWing.z), SOLSTICIO_LAYOUT.citadelWestWing.z);
  westWing.rotation.y = 0.25;
  root.add(westWing);

  const eastWing = createCitadelTemple3D(false, genTex, toonMatFactory);
  eastWing.position.set(SOLSTICIO_LAYOUT.citadelEastWing.x, getHeight(SOLSTICIO_LAYOUT.citadelEastWing.x, SOLSTICIO_LAYOUT.citadelEastWing.z), SOLSTICIO_LAYOUT.citadelEastWing.z);
  eastWing.rotation.y = -0.25;
  root.add(eastWing);

  const citadelIncubator = createIncubatorMachine3D(genTex, toonMatFactory);
  citadelIncubator.group.position.set(
    SOLSTICIO_LAYOUT.citadelIncubator.x,
    getHeight(SOLSTICIO_LAYOUT.citadelIncubator.x, SOLSTICIO_LAYOUT.citadelIncubator.z),
    SOLSTICIO_LAYOUT.citadelIncubator.z,
  );
  root.add(citadelIncubator.group);

  const citadelTraining = createTrainingRing(seed + 19, genTex, toonMatFactory);
  citadelTraining.position.set(
    SOLSTICIO_LAYOUT.citadelTraining.x,
    getHeight(SOLSTICIO_LAYOUT.citadelTraining.x, SOLSTICIO_LAYOUT.citadelTraining.z),
    SOLSTICIO_LAYOUT.citadelTraining.z,
  );
  root.add(citadelTraining);

  const citadelArena = createGymArenaPost(seed + 29, genTex, toonMatFactory);
  citadelArena.position.set(
    SOLSTICIO_LAYOUT.citadelArena.x,
    getHeight(SOLSTICIO_LAYOUT.citadelArena.x, SOLSTICIO_LAYOUT.citadelArena.z),
    SOLSTICIO_LAYOUT.citadelArena.z,
  );
  root.add(citadelArena);

  // Biome Vegetation & Geodes / Basalt Spires
  const treesGroup = new THREE.Group();
  treesGroup.name = 'solsticio_vegetation';
  const windUniforms = { uTime: { value: 0 }, uGust: { value: 1 } };
  const vegMat = toonMatFactory({ vertexColors: true, gradientMap: genTex.toonGradient });

  const palmMats: THREE.Matrix4[] = [];
  const crystalMats: THREE.Matrix4[] = [];
  const cactusMats: THREE.Matrix4[] = [];
  const basaltMats: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  const pts = poissonDisc(seed + 402, -30, -28, 30, 26, 3.2, 18);
  for (const p of pts) {
    if (isOnSolsticioPath(p.x, p.y) || isNearSolsticioStructure(p.x, p.y, 1.5)) continue;
    if (isSolsticioOceanAt(p.x, p.y, seed) || isSolsticioLagoonWater(p.x, p.y)) continue;
    // Keep Ciudadela del Sol inner square clear
    if (p.y < -10 && Math.abs(p.x) < 12) continue;

    const gy = getHeight(p.x, p.y);
    if (gy < -0.1) continue;

    dummy.position.set(p.x, gy - 0.04, p.y);
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    const sc = 0.85 + rng() * 0.45;
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();

    if (p.x >= 4.0) {
      if (rng() < 0.52) basaltMats.push(dummy.matrix.clone());
      else cactusMats.push(dummy.matrix.clone());
    } else {
      if (rng() < 0.58) palmMats.push(dummy.matrix.clone());
      else crystalMats.push(dummy.matrix.clone());
    }
  }

  const addInstancedProp = (name: string, geo: THREE.BufferGeometry, mats: THREE.Matrix4[]) => {
    if (mats.length === 0) return;
    const mesh = new THREE.InstancedMesh(geo, vegMat, mats.length);
    mesh.name = name;
    mats.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    computeInstancedBounds(mesh);
    treesGroup.add(mesh);
  };

  addInstancedProp('solsticio_palms', buildPalmTreeGeometry(seed + 11), palmMats);
  addInstancedProp('solsticio_crystals', buildCrystalClusterGeometry(seed + 22), crystalMats);
  addInstancedProp('solsticio_cacti', buildCactusGeometry(seed + 33), cactusMats);
  addInstancedProp('solsticio_basalt', buildBasaltSpireGeometry(seed + 44), basaltMats);
  root.add(treesGroup);

  // Tropical Ocean + Crystal Lagoon Water Shader
  const waterGroup = new THREE.Group();
  const waterUniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uReflTex: { value: null as THREE.Texture | null },
    uUseRefl: { value: 0 },
    uWavesTex: { value: genTex.textures.waterWaves },
    uFlowTex: { value: genTex.textures.waterFlow },
    uFoamTex: { value: genTex.textures.foamMask },
    uSkyColor: { value: makePaletteThreeColor(ROLES.morningFog) },
    uDeepCol: { value: makePaletteThreeColor(RAMPS.agua[1]) },
    uMidCol: { value: makePaletteThreeColor(RAMPS.agua[2]) },
    uLitCol: { value: makePaletteThreeColor(RAMPS.agua[3]) },
    uSkyWaterCol: { value: makePaletteThreeColor(RAMPS.agua[4]) },
    uFoamLight: { value: makePaletteThreeColor(RAMPS.espuma[1]) },
    uFoamWhite: { value: makePaletteThreeColor(RAMPS.espuma[2]) },
  };
  const waterMat = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    transparent: false,
    depthWrite: true,
    vertexShader: `
      attribute float aEdge;
      varying float vEdge;
      varying vec3 vWorldPos;
      void main() {
        vEdge = aEdge;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uNight;
      uniform sampler2D uWavesTex;
      uniform sampler2D uFlowTex;
      uniform sampler2D uFoamTex;
      uniform vec3 uSkyColor;
      uniform vec3 uDeepCol;
      uniform vec3 uMidCol;
      uniform vec3 uLitCol;
      uniform vec3 uSkyWaterCol;
      uniform vec3 uFoamLight;
      uniform vec3 uFoamWhite;
      varying float vEdge;
      varying vec3 vWorldPos;
      void main() {
        vec2 q = floor(vWorldPos.xz * 8.0) / 8.0;
        vec3 w1 = texture2D(uWavesTex, q * 0.12 + vec2(0.0, -uTime * 0.14)).rgb;
        vec3 w2 = texture2D(uFlowTex, q * 0.18 + vec2(0.05 * sin(uTime * 0.7), -uTime * 0.22)).rgb;
        float foam = texture2D(uFoamTex, q * 0.16 + vec2(0.0, -uTime * 0.18)).r;
        float lum = (w1.b * 0.55 + w2.b * 0.45) + (1.0 - smoothstep(0.0, 0.45, vEdge)) * 0.12;
        vec3 col = uDeepCol;
        if (lum > 0.34) col = uMidCol;
        if (lum > 0.48) col = uLitCol;
        if (lum > 0.62) col = uSkyWaterCol;
        col = mix(col, uSkyColor * 0.8, 0.16);
        float shoreMask = 1.0 - smoothstep(0.02, 0.36 + 0.04 * sin(q.x + uTime * 2.0), vEdge);
        if (shoreMask * foam > 0.31) col = mix(uFoamLight, uFoamWhite, step(0.5, foam));
        col = mix(col, uDeepCol, uNight * 0.5);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  // Build southern ocean starting around z = 28
  const oceanGeo = buildOceanGeometry((x) => getSolsticioCoastlineZ(x, seed) + 8.5);
  const oceanMesh = new THREE.Mesh(oceanGeo, waterMat);
  oceanMesh.name = 'solsticio_ocean';
  // Shift ocean start edge smoothly from 37 -> 28.5 for Continent 2's wider bay
  oceanMesh.position.z = -8.5;
  waterGroup.add(oceanMesh);

  // Crystal Lagoon surface disc
  const lagGeo = new THREE.CircleGeometry(SOLSTICIO_LAYOUT.lagoonCenter.radius, 24);
  lagGeo.rotateX(-Math.PI / 2);
  const lagMesh = new THREE.Mesh(lagGeo, waterMat);
  lagMesh.position.set(SOLSTICIO_LAYOUT.lagoonCenter.x, 0.08, SOLSTICIO_LAYOUT.lagoonCenter.z);
  lagMesh.name = 'solsticio_lagoon';
  waterGroup.add(lagMesh);
  root.add(waterGroup);

  const waterRig: WaterRig = {
    group: waterGroup,
    uniforms: waterUniforms,
    update: (timeSec, nightFactor, skyColor) => {
      waterUniforms.uTime.value = timeSec;
      waterUniforms.uNight.value = nightFactor;
      waterUniforms.uSkyColor.value.copy(skyColor);
    },
  };

  return {
    root,
    waterRig,
    mooredBoat,
    incubatorGlassMat: citadelIncubator.glassMat,
    accentLights,
    windUniforms,
    setTreesVisible: (visible) => {
      treesGroup.visible = visible;
    },
    getHeight,
    isOcean: (x, z) => isSolsticioOceanAt(x, z, seed),
    isLagoonWater: isSolsticioLagoonWater,
    pierDeckHeightAt: solsticioPierDeckHeightAt,
  };
}
