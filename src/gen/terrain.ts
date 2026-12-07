import * as THREE from 'three';
import { createBoxSolid, computeInstancedBounds } from '../core/geometry';
import { fbm2 } from '../core/noise';
import { paletteColor, RAMPS } from '../core/palette';
import { mulberry32 } from '../core/rng';
import { isNearAnyVillageStructure, isOnVillagePath, VILLAGE_LAYOUT } from '../game/villageLayout';
import { createRockFamilyGeometry, type RockFamily } from './rocks';
import type { GeneratedTextures } from './textures';

export const WORLD_WIDTH = 72;
export const WORLD_DEPTH = 108;
export const HALF_WORLD = WORLD_WIDTH / 2;
export const HALF_WORLD_Z = WORLD_DEPTH / 2;
export const TERRAIN_GRID_X = 144;
export const TERRAIN_GRID_Z = 216;
export const TERRAIN_CHUNKS_X = 4;
export const TERRAIN_CHUNKS_Z = 6;
export const OCEAN_START_Z = 37;
const TERRAIN_CELL_SIZE = 0.5;
const OCEAN_FLOOR_Y = -2.6;
export const SEA_LEVEL_Y = -0.78;

export function getCoastlineZ(x: number, seed: number): number {
  const broadCove = Math.sin(x * 0.13 + 0.7) * 1.65;
  const smallCove = (fbm2(x * 0.12, 3.4, seed + 733, 2) - 0.5) * 2.2;
  return 40.2 + broadCove + smallCove;
}

export function isOceanAt(x: number, z: number, seed: number): boolean {
  return z >= getCoastlineZ(x, seed) - 0.4;
}

export interface WaterfallSpot {
  x: number;
  z: number;
  width: number;
  topY: number;
  bottomY: number;
}

export interface BridgeAnchor {
  x: number;
  z: number;
  span: number;
  angleY: number;
  deckY: number;
}

export interface TerrainData {
  mesh: THREE.Group;
  wallsMesh: THREE.InstancedMesh;
  bouldersMesh: THREE.InstancedMesh;
  waterfallSpots: WaterfallSpot[];
  bridgeAnchor: BridgeAnchor;
  steppingStones: { x: number; y: number; z: number }[];
  riverCurve: THREE.CatmullRomCurve3;
  riverSamples: { x: number; z: number; halfWidth: number; waterY: number }[];
  getHeight: (x: number, z: number) => number;
  isRiver: (x: number, z: number) => boolean;
  isOcean: (x: number, z: number) => boolean;
  getCoastlineZ: (x: number) => number;
  isClearing: (x: number, z: number) => boolean;
  isPath: (x: number, z: number) => boolean;
  getWaterY: (z: number) => number;
}

const CLEARING_CENTER = VILLAGE_LAYOUT.clearingCenter;
const CABIN_CENTER = { x: VILLAGE_LAYOUT.cabin.x, z: VILLAGE_LAYOUT.cabin.z };
const CAMPFIRE_POS = { x: VILLAGE_LAYOUT.campfire.x, z: VILLAGE_LAYOUT.campfire.z };

export { CABIN_CENTER, CAMPFIRE_POS, CLEARING_CENTER };

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function generateTerrain(
  seed: number,
  genTex: GeneratedTextures,
  toonMatFactory: (params: THREE.MeshToonMaterialParameters) => THREE.MeshToonMaterial,
): TerrainData {
  const rng = mulberry32(seed);

  const controlPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const z = -38 + t * 76;
    const meander = Math.sin(t * Math.PI * 2.0 + 0.4) * 2.6 + (fbm2(0.5, t * 4, seed + 91, 2) - 0.5) * 2.2;
    const x = VILLAGE_LAYOUT.riverBaseX + meander;
    controlPts.push(new THREE.Vector3(x, 0, z));
  }
  const riverCurve = new THREE.CatmullRomCurve3(controlPts);

  const sampleCount = 160;
  const riverSamples: { x: number; z: number; halfWidth: number; waterY: number }[] = [];
  const waterfallZ = -10.5;
  const waterfallSpots: WaterfallSpot[] = [];

  const getWaterY = (z: number): number => {
    return z < waterfallZ ? 0.55 : -0.75;
  };

  for (let i = 0; i <= sampleCount; i++) {
    const pt = riverCurve.getPoint(i / sampleCount);
    const widthNoise = fbm2(pt.x * 0.12, pt.z * 0.12, seed + 301, 2);
    const halfWidth = 2.4 + widthNoise * 1.4;
    riverSamples.push({
      x: pt.x,
      z: pt.z,
      halfWidth,
      waterY: getWaterY(pt.z),
    });
  }

  let wfSample = riverSamples[0];
  let bestDz = Infinity;
  for (const s of riverSamples) {
    const dz = Math.abs(s.z - waterfallZ);
    if (dz < bestDz) {
      bestDz = dz;
      wfSample = s;
    }
  }
  waterfallSpots.push({
    x: wfSample.x,
    z: wfSample.z,
    width: wfSample.halfWidth * 2.05,
    topY: 0.62,
    bottomY: -0.75,
  });

  const nearestRiver = (x: number, z: number) => {
    let minD = Infinity;
    let low = 0;
    let high = riverSamples.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (riverSamples[mid].z < z) low = mid + 1;
      else high = mid;
    }

    let nearest = riverSamples[Math.min(riverSamples.length - 1, low)];
    const start = Math.max(0, low - 20);
    const end = Math.min(riverSamples.length - 1, low + 20);
    for (let i = start; i <= end; i++) {
      const s = riverSamples[i];
      const d = Math.hypot(x - s.x, z - s.z);
      if (d < minD) {
        minD = d;
        nearest = s;
      }
    }
    return { dist: minD, sample: nearest };
  };

  // Find bridge X on river at bridgeZ so road painting aligns seamlessly with bridge deck
  let roadBridgeSample = riverSamples[0];
  let bestRoadBridgeDz = Infinity;
  for (const s of riverSamples) {
    const dz = Math.abs(s.z - VILLAGE_LAYOUT.bridgeZ);
    if (dz < bestRoadBridgeDz) {
      bestRoadBridgeDz = dz;
      roadBridgeSample = s;
    }
  }

  const isClearing = (x: number, z: number): boolean => {
    const dx = x - CLEARING_CENTER.x;
    const dz = z - CLEARING_CENTER.z;
    const n = (fbm2(x * 0.16, z * 0.16, seed + 17, 2) - 0.5) * 1.8;
    return Math.hypot(dx, dz) < VILLAGE_LAYOUT.clearingFlatRadius + n;
  };

  const isPath = (x: number, z: number): boolean => {
    return isOnVillagePath(x, z, roadBridgeSample.x);
  };

  const isRiver = (x: number, z: number): boolean => {
    const r = nearestRiver(x, z);
    return r.dist < r.sample.halfWidth;
  };
  const coastlineAt = (x: number): number => getCoastlineZ(x, seed);
  const isOcean = (x: number, z: number): boolean => z >= coastlineAt(x) - 0.4;

  // Analytic base height used to populate the canonical heightmap.
  const evalBaseHeight = (x: number, z: number): number => {
    const r = nearestRiver(x, z);
    // Smooth water level transition across waterfall drop so riverbed never spikes vertically
    const fallT = smoothstep(waterfallZ - 1.2, waterfallZ + 1.2, z);
    const wY = 0.55 * (1 - fallT) + -0.75 * fallT;

    const dClear = Math.hypot(x - CLEARING_CENTER.x, z - CLEARING_CENTER.z);
    const n = fbm2(x * 0.045 + 10, z * 0.045 + 10, seed + 7, 3);
    const hill = Math.max(0, (dClear - VILLAGE_LAYOUT.clearingFlatRadius) * 0.085) * (0.45 + n * 1.35);
    const terraceHill = 0.65 + Math.min(2.85, Math.round(hill * 2) * 0.5);
    const clearBlend = smoothstep(VILLAGE_LAYOUT.clearingFlatRadius, VILLAGE_LAYOUT.clearingBlendOuter, dClear);
    const landH = 0.65 * (1 - clearBlend) + terraceHill * clearBlend;

    let baseHeight = landH;
    if (r.dist < r.sample.halfWidth + 2.4) {
      const riverInner = 1 - smoothstep(r.sample.halfWidth - 0.4, r.sample.halfWidth + 2.2, r.dist);
      const bedDepth = wY - 0.42 - (1 - Math.min(1, r.dist / Math.max(0.5, r.sample.halfWidth))) * 0.58;
      const bankH = Math.max(wY + 0.48, landH);
      baseHeight = bankH * (1 - riverInner) + bedDepth * riverInner;
    }

    const lighthouse = VILLAGE_LAYOUT.coastalLighthouse;
    const lighthouseDist = Math.hypot(x - lighthouse.x, z - lighthouse.z);
    const plateauWeight = 1 - smoothstep(5.2, 11.5, lighthouseDist);
    const headlandHeight = 2.95;
    baseHeight = baseHeight * (1 - plateauWeight) + headlandHeight * plateauWeight;

    const coastZ = coastlineAt(x);
    if (z >= coastZ) {
      return OCEAN_FLOOR_Y + (fbm2(x * 0.16, z * 0.16, seed + 741, 2) - 0.5) * 0.2;
    }

    const rawBeachBlend = 1 - smoothstep(0, 5.8, coastZ - z);
    const headlandShield = 1 - smoothstep(5.0, 9.6, lighthouseDist);
    const beachBlend = rawBeachBlend * (1 - headlandShield * 0.92);
    return baseHeight * (1 - beachBlend) + 0.12 * beachBlend;
  };

  // 1. Canonical rectangular heightmap + continuous global normals
  const stride = TERRAIN_GRID_X + 1;
  const heightGrid = new Float32Array(stride * (TERRAIN_GRID_Z + 1));
  const normalGrid = new Float32Array(heightGrid.length * 3);

  for (let gz = 0; gz <= TERRAIN_GRID_Z; gz++) {
    const wz = -HALF_WORLD_Z + gz * TERRAIN_CELL_SIZE;
    for (let gx = 0; gx <= TERRAIN_GRID_X; gx++) {
      const wx = -HALF_WORLD + gx * TERRAIN_CELL_SIZE;
      heightGrid[gz * stride + gx] = evalBaseHeight(wx, wz);
    }
  }

  for (let gz = 0; gz <= TERRAIN_GRID_Z; gz++) {
    const gz0 = Math.max(0, gz - 1);
    const gz1 = Math.min(TERRAIN_GRID_Z, gz + 1);
    for (let gx = 0; gx <= TERRAIN_GRID_X; gx++) {
      const gx0 = Math.max(0, gx - 1);
      const gx1 = Math.min(TERRAIN_GRID_X, gx + 1);
      const hL = heightGrid[gz * stride + gx0];
      const hR = heightGrid[gz * stride + gx1];
      const hD = heightGrid[gz0 * stride + gx];
      const hU = heightGrid[gz1 * stride + gx];
      const dx = (gx1 - gx0) * TERRAIN_CELL_SIZE;
      const dz = (gz1 - gz0) * TERRAIN_CELL_SIZE;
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

  // Exact triangle-plane height lookup matching alternating diagonals `(gx + gz) % 2`
  const getHeight = (x: number, z: number): number => {
    const fx = Math.max(0, Math.min(TERRAIN_GRID_X - 1e-6, (x + HALF_WORLD) / TERRAIN_CELL_SIZE));
    const fz = Math.max(0, Math.min(TERRAIN_GRID_Z - 1e-6, (z + HALF_WORLD_Z) / TERRAIN_CELL_SIZE));
    const gx = Math.floor(fx);
    const gz = Math.floor(fz);
    const tx = fx - gx;
    const tz = fz - gz;

    const h00 = heightGrid[gz * stride + gx];
    const h10 = heightGrid[gz * stride + (gx + 1)];
    const h01 = heightGrid[(gz + 1) * stride + gx];
    const h11 = heightGrid[(gz + 1) * stride + (gx + 1)];

    if ((gx + gz) % 2 === 0) {
      // Diagonal from (0,0) to (1,1)
      if (tx >= tz) {
        return h00 + tx * (h10 - h00) + tz * (h11 - h10);
      }
      return h00 + tx * (h11 - h01) + tz * (h01 - h00);
    }
    // Diagonal from (1,0) to (0,1)
    if (tx + tz <= 1) {
      return h00 + tx * (h10 - h00) + tz * (h01 - h00);
    }
    return h11 + (1 - tx) * (h01 - h11) + (1 - tz) * (h10 - h11);
  };

  // 2. Chunked Terrain Meshes (4x4 chunks, inner 2x2 at exact 16 texels/unit)
  const tileCanvases = {
    grass0: genTex.tiles.grass0.toRgbaBytes(),
    grass1: genTex.tiles.grass1.toRgbaBytes(),
    grass2: genTex.tiles.grass2.toRgbaBytes(),
    dirt: genTex.tiles.dirt.toRgbaBytes(),
    flagstone: genTex.tiles.flagstone.toRgbaBytes(),
    riverBed: genTex.tiles.riverBed.toRgbaBytes(),
    beach: genTex.tiles.beach.toRgbaBytes(),
    rockSide: genTex.tiles.rockSide.toRgbaBytes(),
    rockTop: genTex.tiles.rockTop.toRgbaBytes(),
    waterWaves: genTex.tiles.waterWaves.toRgbaBytes(),
  };

  const puddleCenters = [
    { x: -9.6, z: 7.4, r: 1.05 },
    { x: 4.8, z: -8.6, r: 0.9 },
  ];

  const sampleTerrainPixel = (wx: number, wz: number, texelX: number, texelZ: number): [number, number, number] => {
    const r = nearestRiver(wx, wz);
    const dCamp = Math.hypot(wx - CAMPFIRE_POS.x, wz - CAMPFIRE_POS.z);
    const dCabin = Math.hypot(wx - CABIN_CENTER.x, wz - (CABIN_CENTER.z + 0.8));
    const dTraining = Math.hypot(wx - VILLAGE_LAYOUT.training.x, wz - VILLAGE_LAYOUT.training.z);
    const edgeJitter = (fbm2(wx * 0.7, wz * 0.7, seed + 409, 2) - 0.5) * 0.85;
    const coastDistance = coastlineAt(wx) - wz;
    const lighthouseDistance = Math.hypot(
      wx - VILLAGE_LAYOUT.coastalLighthouse.x,
      wz - VILLAGE_LAYOUT.coastalLighthouse.z,
    );

    let tileBuf: Uint8ClampedArray = tileCanvases.grass0;
    let tileSize = 32;

    const inPuddle = puddleCenters.some((p) => Math.hypot(wx - p.x, wz - p.z) < p.r + edgeJitter * 0.25);

    if (r.dist < r.sample.halfWidth + 0.35 + edgeJitter * 0.4) {
      tileBuf = tileCanvases.riverBed;
    } else if (wz > 0 && r.dist < r.sample.halfWidth + 1.25 + edgeJitter * 0.45 && Math.abs(wz - 4.6) > 1.4) {
      // Lower river pebble beach shoal
      tileBuf = tileCanvases.rockTop;
      tileSize = 16;
    } else if (isPath(wx, wz)) {
      tileBuf = tileCanvases.flagstone;
    } else if (lighthouseDistance < 6.4 + edgeJitter * 0.65) {
      tileBuf = lighthouseDistance < 5.3 ? tileCanvases.rockTop : tileCanvases.rockSide;
      tileSize = 16;
    } else if (coastDistance > -0.5 && coastDistance < 5.8) {
      const rockyShore = lighthouseDistance < 10.5 || fbm2(wx * 0.22, wz * 0.22, seed + 746, 2) > 0.64;
      tileBuf = rockyShore ? tileCanvases.rockTop : tileCanvases.beach;
      tileSize = rockyShore ? 16 : 32;
    } else if (r.dist < r.sample.halfWidth + 1.05 + edgeJitter * 0.4) {
      tileBuf = tileCanvases.rockSide;
      tileSize = 16;
    } else if (inPuddle) {
      tileBuf = tileCanvases.waterWaves;
    } else if (
      dCamp < 2.2 + edgeJitter * 0.5 ||
      dCabin < Math.max(VILLAGE_LAYOUT.cabin.halfW, VILLAGE_LAYOUT.cabin.halfD) + 0.55 + edgeJitter * 0.5 ||
      dTraining < 2.2 + edgeJitter * 0.4
    ) {
      tileBuf = tileCanvases.dirt;
    } else {
      const patch = fbm2(wx * 0.14, wz * 0.14, seed + 511, 2);
      if (patch > 0.62) tileBuf = tileCanvases.grass2;
      else if (patch > 0.42) tileBuf = tileCanvases.grass1;
      else tileBuf = tileCanvases.grass0;
    }

    const tx = ((texelX % tileSize) + tileSize) % tileSize;
    const ty = ((texelZ % tileSize) + tileSize) % tileSize;
    const srcIdx = (ty * tileSize + tx) * 4;
    return [tileBuf[srcIdx], tileBuf[srcIdx + 1], tileBuf[srcIdx + 2]];
  };

  const terrainGroup = new THREE.Group();
  terrainGroup.name = 'terrain_chunks';

  const cellsPerChunkX = TERRAIN_GRID_X / TERRAIN_CHUNKS_X;
  const cellsPerChunkZ = TERRAIN_GRID_Z / TERRAIN_CHUNKS_Z;
  const chunkWorldSpanX = cellsPerChunkX * TERRAIN_CELL_SIZE;
  const chunkWorldSpanZ = cellsPerChunkZ * TERRAIN_CELL_SIZE;

  for (let cz = 0; cz < TERRAIN_CHUNKS_Z; cz++) {
    for (let cx = 0; cx < TERRAIN_CHUNKS_X; cx++) {
      const isInner = cx >= 1 && cx <= 2 && cz >= 2 && cz <= 5;
      const texRes = isInner ? 288 : 144; // inner: exact 16 texels/u; outer: 8 texels/u
      const texelsPerWorldUnit = texRes / chunkWorldSpanX;

      const cStrideX = cellsPerChunkX + 1;
      const cStrideZ = cellsPerChunkZ + 1;
      const positions = new Float32Array(cStrideX * cStrideZ * 3);
      const normals = new Float32Array(cStrideX * cStrideZ * 3);
      const uvs = new Float32Array(cStrideX * cStrideZ * 2);
      const indices: number[] = [];

      const gxStart = cx * cellsPerChunkX;
      const gzStart = cz * cellsPerChunkZ;

      for (let lz = 0; lz < cStrideZ; lz++) {
        const gz = gzStart + lz;
        const wz = -HALF_WORLD_Z + gz * TERRAIN_CELL_SIZE;
        for (let lx = 0; lx < cStrideX; lx++) {
          const gx = gxStart + lx;
          const wx = -HALF_WORLD + gx * TERRAIN_CELL_SIZE;
          const lv = lz * cStrideX + lx;
          const gv = gz * stride + gx;

          positions[lv * 3] = wx;
          positions[lv * 3 + 1] = heightGrid[gv];
          positions[lv * 3 + 2] = wz;

          normals[lv * 3] = normalGrid[gv * 3];
          normals[lv * 3 + 1] = normalGrid[gv * 3 + 1];
          normals[lv * 3 + 2] = normalGrid[gv * 3 + 2];

          uvs[lv * 2] = lx / cellsPerChunkX;
          uvs[lv * 2 + 1] = 1 - lz / cellsPerChunkZ;
        }
      }

      for (let lz = 0; lz < cellsPerChunkZ; lz++) {
        for (let lx = 0; lx < cellsPerChunkX; lx++) {
          const gx = gxStart + lx;
          const gz = gzStart + lz;
          const v00 = lz * cStrideX + lx;
          const v10 = v00 + 1;
          const v01 = v00 + cStrideX;
          const v11 = v01 + 1;

          // CCW viewed from +Y: (x,z) -> cross((0, +dz), (+dx, 0)) = +Y
          if ((gx + gz) % 2 === 0) {
            indices.push(v00, v01, v11, v00, v11, v10);
          } else {
            indices.push(v00, v01, v10, v10, v01, v11);
          }
        }
      }

      const chunkGeo = new THREE.BufferGeometry();
      chunkGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      chunkGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      chunkGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      chunkGeo.setIndex(indices);
      chunkGeo.computeBoundingBox();
      chunkGeo.computeBoundingSphere();

      const canvas = document.createElement('canvas');
      canvas.width = texRes;
      canvas.height = texRes;
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      const img = ctx.createImageData(texRes, texRes);
      const data = img.data;

      const chunkX0 = -HALF_WORLD + cx * chunkWorldSpanX;
      const chunkZ0 = -HALF_WORLD_Z + cz * chunkWorldSpanZ;

      for (let py = 0; py < texRes; py++) {
        const wz = chunkZ0 + ((py + 0.5) / texRes) * chunkWorldSpanZ;
        const tz = Math.floor(wz * texelsPerWorldUnit);
        for (let px = 0; px < texRes; px++) {
          const wx = chunkX0 + ((px + 0.5) / texRes) * chunkWorldSpanX;
          const tx = Math.floor(wx * texelsPerWorldUnit);
          const [r, g, b] = sampleTerrainPixel(wx, wz, tx, tz);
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
      chunkTex.anisotropy = 1;
      chunkTex.needsUpdate = true;

      const chunkMat = toonMatFactory({
        map: chunkTex,
        gradientMap: genTex.toonGradient,
      });
      const chunkMesh = new THREE.Mesh(chunkGeo, chunkMat);
      chunkMesh.name = `terrain_chunk_${cx}_${cz}`;
      chunkMesh.receiveShadow = true;
      terrainGroup.add(chunkMesh);
    }
  }

  // 3. Perimeter skirt closes the rectangular terrain boundary.
  const skirtPos: number[] = [];
  const skirtNorm: number[] = [];
  const skirtUv: number[] = [];
  const skirtCol: number[] = [];
  const skirtBottomY = -3.5;
  const skirtPalette = paletteColor(RAMPS.roca_lado[0]);
  const sr = skirtPalette.lr;
  const sg = skirtPalette.lg;
  const sb = skirtPalette.lb;

  const pushSkirtQuad = (
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    nx: number, nz: number,
  ) => {
    const a: [number, number, number] = [x0, y0, z0];
    const b: [number, number, number] = [x1, y1, z1];
    const c: [number, number, number] = [x1, skirtBottomY, z1];
    const d: [number, number, number] = [x0, skirtBottomY, z0];
    // Outward CCW
    skirtPos.push(...a, ...d, ...c, ...a, ...c, ...b);
    for (let k = 0; k < 6; k++) {
      skirtNorm.push(nx, 0, nz);
      skirtCol.push(sr, sg, sb);
    }
    skirtUv.push(0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 1, 1);
  };

  for (let i = 0; i < TERRAIN_GRID_X; i++) {
    const x0 = -HALF_WORLD + i * TERRAIN_CELL_SIZE;
    const x1 = x0 + TERRAIN_CELL_SIZE;
    const southRow = TERRAIN_GRID_Z * stride;
    pushSkirtQuad(x1, heightGrid[i + 1], -HALF_WORLD_Z, x0, heightGrid[i], -HALF_WORLD_Z, 0, -1);
    pushSkirtQuad(
      x0,
      heightGrid[southRow + i],
      HALF_WORLD_Z,
      x1,
      heightGrid[southRow + i + 1],
      HALF_WORLD_Z,
      0,
      1,
    );
  }
  for (let i = 0; i < TERRAIN_GRID_Z; i++) {
    const z0 = -HALF_WORLD_Z + i * TERRAIN_CELL_SIZE;
    const z1 = z0 + TERRAIN_CELL_SIZE;
    const row0 = i * stride;
    const row1 = (i + 1) * stride;
    pushSkirtQuad(-HALF_WORLD, heightGrid[row0], z0, -HALF_WORLD, heightGrid[row1], z1, -1, 0);
    pushSkirtQuad(
      HALF_WORLD,
      heightGrid[row1 + TERRAIN_GRID_X],
      z1,
      HALF_WORLD,
      heightGrid[row0 + TERRAIN_GRID_X],
      z0,
      1,
      0,
    );
  }

  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(skirtPos), 3));
  skirtGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(skirtNorm), 3));
  skirtGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(skirtUv), 2));
  skirtGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(skirtCol), 3));
  skirtGeo.computeBoundingBox();
  skirtGeo.computeBoundingSphere();

  const skirtMesh = new THREE.Mesh(
    skirtGeo,
    toonMatFactory({ vertexColors: true, gradientMap: genTex.toonGradient }),
  );
  skirtMesh.name = 'terrain_skirt';
  terrainGroup.add(skirtMesh);

  // 4. Riverbank stone retaining walls and boulders
  const wallGeo = createBoxSolid(1.4, 0.9, 0.55, 2, false);
  const wallMat = toonMatFactory({
    map: genTex.textures.stoneWall,
    gradientMap: genTex.toonGradient,
  });

  const wallTransforms: THREE.Matrix4[] = [];
  const boulderTransforms: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  for (let i = 3; i < riverSamples.length - 3; i += 2) {
    const prev = riverSamples[i - 1];
    const curr = riverSamples[i];
    const next = riverSamples[i + 1];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;
    const tangentAngle = Math.atan2(tx, tz);

    for (const side of [-1, 1]) {
      const wx = curr.x + nx * side * (curr.halfWidth + 0.65);
      const wz = curr.z + nz * side * (curr.halfWidth + 0.65);
      const nearBridge = Math.abs(wz - 4.6) < 2.2;
      if (isPath(wx, wz) || nearBridge) continue;

      const bankH = getHeight(wx, wz);
      const wy = Math.max(curr.waterY + 0.25, bankH - 0.18);

      if (i % 4 === 0 || rng() > 0.4) {
        dummy.position.set(wx, wy, wz);
        dummy.rotation.set(0, tangentAngle + (rng() - 0.5) * 0.2, 0);
        dummy.scale.set(0.9 + rng() * 0.3, 0.8 + rng() * 0.3, 0.9 + rng() * 0.2);
        dummy.updateMatrix();
        wallTransforms.push(dummy.matrix.clone());
      }

      if (rng() > 0.52) {
        const bx = curr.x + nx * side * (curr.halfWidth + 1.15 + rng() * 0.65);
        const bz = curr.z + nz * side * (curr.halfWidth + 1.15 + rng() * 0.65);
        if (!isPath(bx, bz) && Math.abs(bz - 4.6) >= 2.2) {
          const by = getHeight(bx, bz) - 0.06;
          dummy.position.set(bx, by, bz);
          dummy.rotation.set((rng() - 0.5) * 0.14, rng() * Math.PI * 2, (rng() - 0.5) * 0.14);
          const s = 0.55 + rng() * 0.45;
          dummy.scale.set(s * 1.1, s * 0.75, s);
          dummy.updateMatrix();
          boulderTransforms.push(dummy.matrix.clone());
        }
      }
    }
  }

  for (let i = 0; i < 14; i++) {
    const a = -0.9 + (i / 14) * 2.2;
    const rad = 13.4 + Math.sin(i * 1.3) * 0.8;
    const wx = CLEARING_CENTER.x + Math.cos(a) * rad;
    const wz = CLEARING_CENTER.z - Math.abs(Math.sin(a) * rad * 0.72) - 2.2;
    if (!isRiver(wx, wz) && !isPath(wx, wz) && !isNearAnyVillageStructure(wx, wz, 1.5)) {
      dummy.position.set(wx, getHeight(wx, wz) + 0.2, wz);
      dummy.rotation.set(0, a + Math.PI / 2, 0);
      dummy.scale.set(1.1, 0.85, 0.9);
      dummy.updateMatrix();
      wallTransforms.push(dummy.matrix.clone());
    }
  }

  const coastRng = mulberry32(seed + 913);
  for (let i = 0; i < 48; i++) {
    const x = -33.5 + i * 1.42;
    if (fbm2(x * 0.1, 4.7, seed + 917, 2) < 0.38) continue;
    const count = 1 + Math.floor(coastRng() * 2);
    for (let rock = 0; rock < count; rock++) {
      const rx = x + (coastRng() - 0.5) * 1.5;
      const rz = getCoastlineZ(rx, seed) - 0.6 - coastRng() * 2.8;
      const lighthouseDist = Math.hypot(
        rx - VILLAGE_LAYOUT.coastalLighthouse.x,
        rz - VILLAGE_LAYOUT.coastalLighthouse.z,
      );
      if (isPath(rx, rz) || isNearAnyVillageStructure(rx, rz, 0.8) || lighthouseDist < 6.5) continue;
      dummy.position.set(rx, getHeight(rx, rz) - 0.08, rz);
      dummy.rotation.set(0, coastRng() * Math.PI * 2, 0);
      const scale = 0.6 + coastRng() * 0.75;
      dummy.scale.set(scale, scale * (0.72 + coastRng() * 0.5), scale);
      dummy.updateMatrix();
      boulderTransforms.push(dummy.matrix.clone());
    }
  }

  const wallsMesh = new THREE.InstancedMesh(wallGeo, wallMat, Math.max(1, wallTransforms.length));
  wallsMesh.name = 'terrain_walls';
  wallTransforms.forEach((m, idx) => wallsMesh.setMatrixAt(idx, m));
  wallsMesh.castShadow = true;
  wallsMesh.receiveShadow = true;
  computeInstancedBounds(wallsMesh);

  const boulderGeo = createRockFamilyGeometry('penasco', seed + 888, 0.85);
  const boulderMat = toonMatFactory({
    vertexColors: true,
    gradientMap: genTex.toonGradient,
  });
  const bouldersMesh = new THREE.InstancedMesh(boulderGeo, boulderMat, Math.max(1, boulderTransforms.length));
  bouldersMesh.name = 'terrain_boulders';
  boulderTransforms.forEach((m, idx) => bouldersMesh.setMatrixAt(idx, m));
  bouldersMesh.castShadow = true;
  bouldersMesh.receiveShadow = true;
  computeInstancedBounds(bouldersMesh);

  // Additional 4 rock families (laja, guijarros, piedra_rio, musgosa) + stepping stones across river ford
  const familySpecs: { family: RockFamily; count: number; radius: number }[] = [
    { family: 'laja', count: 14, radius: 0.72 },
    { family: 'guijarros', count: 18, radius: 0.62 },
    { family: 'piedra_rio', count: 16, radius: 0.56 },
    { family: 'musgosa', count: 14, radius: 0.76 },
  ];

  const steppingStones: { x: number; y: number; z: number }[] = [];
  let fordSample = riverSamples[0];
  let bestFordDz = Infinity;
  for (const s of riverSamples) {
    const dz = Math.abs(s.z - 12.2);
    if (dz < bestFordDz) {
      bestFordDz = dz;
      fordSample = s;
    }
  }
  const fordWidth = fordSample.halfWidth * 1.65;
  for (let i = 0; i < 4; i++) {
    const sx = fordSample.x - fordWidth * 0.5 + (i / 3) * fordWidth;
    const sz = fordSample.z + (i % 2 === 0 ? -0.25 : 0.25);
    steppingStones.push({ x: sx, y: -0.78, z: sz });
  }

  for (const spec of familySpecs) {
    const geo = createRockFamilyGeometry(spec.family, seed + spec.family.length * 97, spec.radius);
    const mats: THREE.Matrix4[] = [];
    if (spec.family === 'laja') {
      for (const st of steppingStones) {
        dummy.position.set(st.x, st.y, st.z);
        dummy.rotation.set(0, rng() * Math.PI, 0);
        dummy.scale.set(1.15, 0.9, 1.05);
        dummy.updateMatrix();
        mats.push(dummy.matrix.clone());
      }
    }
    for (let i = 0; i < spec.count; i++) {
      const s = riverSamples[6 + Math.floor(rng() * (riverSamples.length - 12))];
      const side = rng() > 0.5 ? 1 : -1;
      const spread = spec.family === 'piedra_rio' ? s.halfWidth + 0.15 : s.halfWidth + 1.4 + rng() * 6.5;
      const rx = s.x + side * spread * (spec.family === 'musgosa' ? 1.8 : 1.0);
      const rz = s.z + (rng() - 0.5) * 2.5;
      if (
        isPath(rx, rz) ||
        Math.abs(rz - VILLAGE_LAYOUT.bridgeZ) < 2.2 ||
        isNearAnyVillageStructure(rx, rz, 1.4)
      ) {
        continue;
      }
      const ry = spec.family === 'piedra_rio' ? Math.max(s.waterY - 0.14, getHeight(rx, rz) - 0.08) : getHeight(rx, rz) - 0.05;
      dummy.position.set(rx, ry, rz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      const sc = 0.75 + rng() * 0.5;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      mats.push(dummy.matrix.clone());
    }
    if (mats.length > 0) {
      const fMesh = new THREE.InstancedMesh(geo, boulderMat, mats.length);
      fMesh.name = `terrain_rock_${spec.family}`;
      mats.forEach((m, idx) => fMesh.setMatrixAt(idx, m));
      fMesh.castShadow = true;
      fMesh.receiveShadow = true;
      computeInstancedBounds(fMesh);
      terrainGroup.add(fMesh);
    }
  }

  // Bridge anchor across river at footpath extension (z = 4.6)
  let bridgeSampleIdx = 0;
  let bestBridgeDz = Infinity;
  for (let i = 0; i < riverSamples.length; i++) {
    const dz = Math.abs(riverSamples[i].z - 4.6);
    if (dz < bestBridgeDz) {
      bestBridgeDz = dz;
      bridgeSampleIdx = i;
    }
  }
  const bs = riverSamples[bridgeSampleIdx];
  const bsPrev = riverSamples[Math.max(0, bridgeSampleIdx - 1)];
  const bsNext = riverSamples[Math.min(riverSamples.length - 1, bridgeSampleIdx + 1)];
  const btx = bsNext.x - bsPrev.x;
  const btz = bsNext.z - bsPrev.z;
  const bridgeAnchor: BridgeAnchor = {
    x: bs.x,
    z: bs.z,
    span: bs.halfWidth * 2 + 2.8,
    angleY: Math.atan2(btx, btz),
    deckY: 0.42,
  };

  return {
    mesh: terrainGroup,
    wallsMesh,
    bouldersMesh,
    waterfallSpots,
    bridgeAnchor,
    steppingStones,
    riverCurve,
    riverSamples,
    getHeight,
    isRiver,
    isOcean,
    getCoastlineZ: coastlineAt,
    isClearing,
    isPath,
    getWaterY,
  };
}
