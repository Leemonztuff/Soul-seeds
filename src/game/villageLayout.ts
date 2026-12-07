import { BUILDING_TARGET_MAX_DIM } from '../core/scales';

export interface Vec2XZ {
  readonly x: number;
  readonly z: number;
}

export interface RectFootprint extends Vec2XZ {
  readonly halfW: number;
  readonly halfD: number;
  readonly rotationY?: number;
}

export interface CircleFootprint extends Vec2XZ {
  readonly radius: number;
  readonly rotationY?: number;
}

export interface VillageBuilding {
  readonly id: string;
  readonly modelPath: string;
  readonly targetMaxDimension: number;
  readonly footprint: RectFootprint;
  readonly approach: Vec2XZ;
}

export interface GroundedTransformResult {
  scale: number;
  offset: [number, number, number];
  scaledSize: [number, number, number];
}

/**
 * Computes uniform scale and post-scale translation so that a 3D model's bounding box
 * sits horizontally centered at X=0, Z=0 and flush with the ground at Y=0.
 *
 * Apply `model.scale.setScalar(scale)` and `model.position.set(...offset)` on the same Object3D
 * (since Three.js applies scale before position in local space).
 */
export function computeGroundedModelTransform(
  min: readonly [number, number, number],
  max: readonly [number, number, number],
  targetMaxDim: number,
  groundSinkOffset = 0,
): GroundedTransformResult {
  const sx = max[0] - min[0];
  const sy = max[1] - min[1];
  const sz = max[2] - min[2];
  const maxDim = Math.max(sx, sy, sz);
  const scale = maxDim > 1e-4 ? targetMaxDim / maxDim : 1;

  const cx = (min[0] + max[0]) * 0.5;
  const cz = (min[2] + max[2]) * 0.5;

  return {
    scale,
    offset: [-cx * scale, -min[1] * scale - groundSinkOffset, -cz * scale],
    scaledSize: [sx * scale, sy * scale, sz * scale],
  };
}

/**
 * Canonical Pueblo Central & Pradera del Río layout.
 * Single source of truth shared by terrain flattening, road painting,
 * rock/tree exclusion, 3D building placement, collisions, and POI triggers.
 */
export const VILLAGE_LAYOUT = {
  clearingCenter: { x: -1.5, z: 0.4 } as Vec2XZ,
  clearingFlatRadius: 15.8,
  clearingBlendOuter: 19.2,
  riverBaseX: 14.6,
  bridgeZ: 4.6,
  playerSpawn: { x: -1.4, z: 1.2 } as Vec2XZ,
  coastalLighthouse: {
    x: -24.8,
    z: 31.8,
    halfW: 4.2,
    halfD: 3.6,
    rotationY: 0.35,
  } as RectFootprint,

  // North-West Homestead
  cabin: { x: -6.2, z: -5.4, halfW: 3.05, halfD: 2.65, rotationY: 0 } as RectFootprint,
  corral: { x: -11.2, z: -3.5, halfW: 1.4, halfD: 1.15, rotationY: 0.25 } as RectFootprint,

  // West Science / Incubation Terrace
  incubator: { x: -6.8, z: 1.8, radius: 0.92 } as CircleFootprint,

  // Central Town Square
  well: { x: -0.6, z: -1.4, radius: 0.88 } as CircleFootprint,
  campfire: { x: -1.8, z: 3.6, radius: 0.62 } as CircleFootprint,
  bench: { x: -3.6, z: 4.3, rotationY: Math.PI * 0.72 },

  // North-East Training & Arena Grounds
  training: { x: 0.8, z: -5.2, halfW: 1.5, halfD: 1.5, rotationY: 0 } as RectFootprint,
  arena: { x: 2.6, z: -0.3, radius: 0.78, rotationY: Math.PI * 0.4 } as CircleFootprint,

  // South-East Market Corner (before the river bridge)
  shop: { x: 2.6, z: 3.0, radius: 0.92, rotationY: -0.5 } as CircleFootprint,

  // North and East districts: homes, crafts, shrine figure, and river approach.
  districtBuildings: [
    {
      id: 'north_residence',
      modelPath: '/assets/building1/build01.glb',
      targetMaxDimension: BUILDING_TARGET_MAX_DIM.northResidence,
      footprint: { x: 0.6, z: -11.4, halfW: 3.45, halfD: 3.15, rotationY: 0.08 },
      approach: { x: 0.6, z: -7.55 },
    },
    {
      id: 'east_forge',
      modelPath: '/assets/forge/forge.glb',
      targetMaxDimension: BUILDING_TARGET_MAX_DIM.eastForge,
      footprint: { x: 6.6, z: -4.2, halfW: 2.85, halfD: 3.35, rotationY: 0.2 },
      approach: { x: 6.6, z: -0.45 },
    },
    {
      id: 'east_soul_trainer',
      modelPath: '/assets/soultrainer/soultrainer.glb',
      targetMaxDimension: BUILDING_TARGET_MAX_DIM.eastSoulTrainer,
      footprint: { x: 6.8, z: 1.6, halfW: 0.85, halfD: 0.55, rotationY: -0.18 },
      approach: { x: 5.5, z: 1.6 },
    },
    {
      id: 'south_lantern',
      modelPath: '/assets/farol/farol.glb',
      targetMaxDimension: BUILDING_TARGET_MAX_DIM.southLantern,
      footprint: { x: 4.4, z: 7.4, halfW: 1.05, halfD: 0.9, rotationY: 0.35 },
      approach: { x: 4.4, z: 5.9 },
    },
  ] satisfies readonly VillageBuilding[],

  // Southern Embarcation Pier (extends out into the ocean bay)
  southPier: {
    x: -1.5,
    startZ: 36.8,
    endZ: 47.0,
    halfWidth: 1.45,
    deckY: 0.22,
  },

  // Village NPCs (positioned cleanly outside building footprints)
  npcs: {
    mentor: { x: -5.0, z: 2.6 } as Vec2XZ,
    merchant: { x: 1.2, z: 3.8 } as Vec2XZ,
    arena: { x: 1.6, z: 0.1 } as Vec2XZ,
    sailor: { x: -0.45, z: 44.8 } as Vec2XZ,
  },

  // Approach targets when tapping 3D POIs
  poiApproaches: {
    incubator: { x: -5.4, z: 2.1 } as Vec2XZ,
    shop: { x: 1.5, z: 3.5 } as Vec2XZ,
    arena: { x: 1.8, z: 0.3 } as Vec2XZ,
    training: { x: 0.8, z: -3.0 } as Vec2XZ,
    pier: { x: -1.5, z: 45.2 } as Vec2XZ,
  },
} as const;

function distToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  curveAmp = 0,
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const len2 = vx * vx + vz * vz;
  if (len2 < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / len2));
  const cx = ax + vx * t;
  const cz = az + vz * t + (curveAmp !== 0 ? Math.sin(t * Math.PI) * curveAmp : 0);
  return Math.hypot(px - cx, pz - cz);
}

/**
 * Cobblestone village square and connecting flagstone avenues.
 */
export function isOnVillagePath(x: number, z: number, bridgeX: number = VILLAGE_LAYOUT.riverBaseX): boolean {
  // Central cobblestone town plaza
  if (Math.hypot(x - -1.1, z - 0.9) < 2.25) return true;
  // North avenue to House front porch
  if (distToSegment(x, z, -1.1, 0.9, VILLAGE_LAYOUT.cabin.x, VILLAGE_LAYOUT.cabin.z + VILLAGE_LAYOUT.cabin.halfD + 0.55) < 0.88) return true;
  // West path to Incubator
  if (distToSegment(x, z, -1.1, 0.9, VILLAGE_LAYOUT.incubator.x + 1.0, VILLAGE_LAYOUT.incubator.z) < 0.82) return true;
  // North-East branch to Training Ring
  if (distToSegment(x, z, -0.5, 0.3, VILLAGE_LAYOUT.training.x - 0.2, VILLAGE_LAYOUT.training.z + 1.9) < 0.78) return true;
  // East branch to Arena Post
  if (distToSegment(x, z, -0.3, 0.7, VILLAGE_LAYOUT.arena.x - 0.7, VILLAGE_LAYOUT.arena.z + 0.3) < 0.78) return true;
  // North residential lane west of Training Ring to the Guild Residence porch.
  if (distToSegment(x, z, -1.5, -0.2, -1.8, -7.55) < 0.8) return true;
  if (distToSegment(x, z, -1.8, -7.55, 0.6, -7.55) < 0.8) return true;
  // East market street linking the plaza, soul shrine, and forge entrance.
  if (distToSegment(x, z, 0.1, 0.8, 5.5, 1.6) < 0.84) return true;
  if (distToSegment(x, z, 5.5, 1.6, 6.6, -0.45) < 0.82) return true;
  // South garden lane and lantern plaza rejoin the existing meadow trail.
  if (distToSegment(x, z, 4.9, 1.4, 4.4, 5.9) < 0.82) return true;
  if (distToSegment(x, z, 4.4, 5.9, -1.6, 7.6) < 0.8) return true;
  // South-East main road past Shop to the Log Bridge
  if (distToSegment(x, z, -0.4, 1.2, bridgeX, VILLAGE_LAYOUT.bridgeZ, 0.95) < 0.92) return true;
  // Southern trail toward the river mouth and coastal lighthouse.
  if (distToSegment(x, z, -1.2, 1.5, -1.6, 7.6) < 0.78) return true;
  if (distToSegment(x, z, -1.6, 7.6, -8.5, 15.0) < 0.92) return true;
  if (distToSegment(x, z, -8.5, 15.0, -15.5, 23.0) < 0.92) return true;
  if (distToSegment(x, z, -15.5, 23.0, -18.9, 33.4) < 0.92) return true;
  if (distToSegment(x, z, -18.9, 33.4, -20.5, 32.9) < 0.92) return true;
  // Pier approach branch from the southern meadow directly to the dock entrance.
  if (distToSegment(x, z, -1.6, 7.6, -2.0, 24.0) < 0.9) return true;
  if (distToSegment(x, z, -2.0, 24.0, VILLAGE_LAYOUT.southPier.x, VILLAGE_LAYOUT.southPier.startZ + 0.5) < 1.05) return true;
  return false;
}

export function isOnMainPier(x: number, z: number): boolean {
  const pier = VILLAGE_LAYOUT.southPier;
  return Math.abs(x - pier.x) <= pier.halfWidth - 0.12 && z >= pier.startZ && z <= pier.endZ;
}

export function mainPierDeckHeightAt(x: number, z: number): number | null {
  return isOnMainPier(x, z) ? VILLAGE_LAYOUT.southPier.deckY : null;
}

/**
 * Solid footprint collision check for all Pueblo Central structures.
 */
export function isBlockedByVillageStructure(x: number, z: number): boolean {
  const { cabin, corral, incubator, well, campfire, shop, arena, coastalLighthouse } = VILLAGE_LAYOUT;
  if (Math.abs(x - cabin.x) <= cabin.halfW && Math.abs(z - cabin.z) <= cabin.halfD) return true;
  if (Math.abs(x - corral.x) <= corral.halfW && Math.abs(z - corral.z) <= corral.halfD) return true;
  for (const { footprint } of VILLAGE_LAYOUT.districtBuildings) {
    if (
      Math.abs(x - footprint.x) <= footprint.halfW &&
      Math.abs(z - footprint.z) <= footprint.halfD
    ) {
      return true;
    }
  }
  if (
    Math.abs(x - coastalLighthouse.x) <= coastalLighthouse.halfW &&
    Math.abs(z - coastalLighthouse.z) <= coastalLighthouse.halfD
  ) {
    return true;
  }
  if (Math.hypot(x - incubator.x, z - incubator.z) < incubator.radius) return true;
  if (Math.hypot(x - well.x, z - well.z) < well.radius) return true;
  if (Math.hypot(x - campfire.x, z - campfire.z) < campfire.radius) return true;
  if (Math.hypot(x - shop.x, z - shop.z) < shop.radius) return true;
  if (Math.hypot(x - arena.x, z - arena.z) < arena.radius) return true;
  return false;
}

/**
 * Exclusion test used by procedural rock, retaining wall, and vegetation generators
 * so decor never clips into buildings, NPCs, or walkways.
 */
export function isNearAnyVillageStructure(x: number, z: number, padding = 1.1): boolean {
  const { cabin, corral, incubator, well, campfire, bench, training, shop, arena, coastalLighthouse } = VILLAGE_LAYOUT;
  if (Math.abs(x - cabin.x) <= cabin.halfW + padding && Math.abs(z - cabin.z) <= cabin.halfD + padding) return true;
  if (Math.abs(x - corral.x) <= corral.halfW + padding && Math.abs(z - corral.z) <= corral.halfD + padding) return true;
  if (Math.abs(x - training.x) <= training.halfW + padding && Math.abs(z - training.z) <= training.halfD + padding) return true;
  if (
    Math.abs(x - coastalLighthouse.x) <= coastalLighthouse.halfW + padding &&
    Math.abs(z - coastalLighthouse.z) <= coastalLighthouse.halfD + padding
  ) return true;
  for (const { footprint } of VILLAGE_LAYOUT.districtBuildings) {
    if (
      Math.abs(x - footprint.x) <= footprint.halfW + padding &&
      Math.abs(z - footprint.z) <= footprint.halfD + padding
    ) {
      return true;
    }
  }
  if (Math.hypot(x - incubator.x, z - incubator.z) < incubator.radius + padding) return true;
  if (Math.hypot(x - well.x, z - well.z) < well.radius + padding) return true;
  if (Math.hypot(x - campfire.x, z - campfire.z) < campfire.radius + padding + 0.8) return true;
  if (Math.hypot(x - bench.x, z - bench.z) < 1.1 + padding) return true;
  if (Math.hypot(x - shop.x, z - shop.z) < shop.radius + padding) return true;
  if (Math.hypot(x - arena.x, z - arena.z) < arena.radius + padding) return true;
  const pier = VILLAGE_LAYOUT.southPier;
  if (
    Math.abs(x - pier.x) <= pier.halfWidth + padding &&
    z >= pier.startZ - padding &&
    z <= pier.endZ + padding
  ) {
    return true;
  }
  return false;
}
