import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILDING_TARGET_MAX_DIM, HUMAN_HEIGHT_M } from '../core/scales';
import { SOLSTICIO_LAYOUT, isBlockedBySolsticioStructure, isOnSolsticioPath } from '../gen/continent2';
import {
  computeGroundedModelTransform,
  isBlockedByVillageStructure,
  isOnVillagePath,
  VILLAGE_LAYOUT,
} from './villageLayout';

test('computeGroundedModelTransform grounds hause.glb exact bounds flush at Y=0 with character-consistent scale', () => {
  // Exact bounding box derived from public/assets/hause.glb node transform + accessor min/max
  const min: [number, number, number] = [-0.380615, -0.476807, -0.330322];
  const max: [number, number, number] = [0.384538, 0.476318, 0.332264];

  const t = computeGroundedModelTransform(min, max, BUILDING_TARGET_MAX_DIM.cabin);

  // Post-scale minY + offsetY must be exactly 0 (neither sunk nor floating)
  const finalMinY = min[1] * t.scale + t.offset[1];
  const finalMaxY = max[1] * t.scale + t.offset[1];
  const finalCenterX = ((min[0] + max[0]) * 0.5) * t.scale + t.offset[0];
  const finalCenterZ = ((min[2] + max[2]) * 0.5) * t.scale + t.offset[2];

  assert.ok(Math.abs(finalMinY) < 1e-6, `Expected bottom Y=0, got ${finalMinY}`);
  assert.ok(
    Math.abs(finalMaxY - BUILDING_TARGET_MAX_DIM.cabin) < 1e-4,
    `Expected top Y=${BUILDING_TARGET_MAX_DIM.cabin}, got ${finalMaxY}`,
  );
  assert.ok(Math.abs(finalCenterX) < 1e-6, `Expected centered X=0, got ${finalCenterX}`);
  assert.ok(Math.abs(finalCenterZ) < 1e-6, `Expected centered Z=0, got ${finalCenterZ}`);
  assert.ok(t.scaledSize[0] > 5.8 && t.scaledSize[0] < 6.8);
  assert.ok(t.scaledSize[2] > 5.0 && t.scaledSize[2] < 6.0);

  // Door ratio on hause.glb is ~28.1% of total bounding height -> must comfortably exceed 1.72 m character sprite
  const estimatedCabinDoorHeight = finalMaxY * 0.281;
  assert.ok(
    estimatedCabinDoorHeight > HUMAN_HEIGHT_M * 1.15,
    `Cabin door (${estimatedCabinDoorHeight.toFixed(2)}m) must clear ${HUMAN_HEIGHT_M}m character`,
  );
});

test('village spawn, NPCs, and POI approaches are walkable and not blocked', () => {
  const { playerSpawn, npcs, poiApproaches } = VILLAGE_LAYOUT;
  assert.equal(isBlockedByVillageStructure(playerSpawn.x, playerSpawn.z), false);
  assert.equal(isOnVillagePath(playerSpawn.x, playerSpawn.z), true);

  for (const [key, npc] of Object.entries(npcs)) {
    assert.equal(isBlockedByVillageStructure(npc.x, npc.z), false, `NPC ${key} is inside a structure`);
  }
  for (const [key, pt] of Object.entries(poiApproaches)) {
    assert.equal(isBlockedByVillageStructure(pt.x, pt.z), false, `POI approach ${key} is blocked`);
  }

  for (const { id, approach } of VILLAGE_LAYOUT.districtBuildings) {
    assert.equal(isOnVillagePath(approach.x, approach.z), true, `${id} has no street access`);
    assert.equal(isBlockedByVillageStructure(approach.x, approach.z), false, `${id} entrance is blocked`);
  }
  assert.equal(isOnVillagePath(-18.9, 33.4), true, 'coastal lighthouse has no trail access');
  assert.equal(isBlockedByVillageStructure(-18.9, 33.4), false, 'coastal lighthouse approach is blocked');
  assert.equal(isOnVillagePath(-20.5, 32.9), true, 'coastal lighthouse stairs end has no trail');
  assert.equal(isBlockedByVillageStructure(-20.5, 32.9), false, 'coastal lighthouse stairs end is blocked');
  assert.ok(BUILDING_TARGET_MAX_DIM.coastalLighthouse >= 18, 'coastal lighthouse should stand tall as coastal landmark');
  assert.equal(
    isBlockedByVillageStructure(VILLAGE_LAYOUT.coastalLighthouse.x, VILLAGE_LAYOUT.coastalLighthouse.z),
    true,
    'coastal lighthouse is missing collision',
  );
});

test('major village and Solsticio structures have non-overlapping footprints', () => {
  const { cabin, corral, incubator, well, campfire, training, arena, shop, districtBuildings, coastalLighthouse } =
    VILLAGE_LAYOUT;

  const rects = [
    { name: 'cabin', ...cabin },
    { name: 'corral', ...corral },
    { name: 'training', ...training },
    { name: 'coastal_lighthouse', ...coastalLighthouse },
    ...districtBuildings.map(({ id, footprint }) => ({ name: id, ...footprint })),
  ];
  const circles = [
    { name: 'incubator', ...incubator },
    { name: 'well', ...well },
    { name: 'campfire', ...campfire },
    { name: 'arena', ...arena },
    { name: 'shop', ...shop },
  ];

  // Rect vs Rect separation
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      const overlapX = Math.abs(a.x - b.x) < a.halfW + b.halfW;
      const overlapZ = Math.abs(a.z - b.z) < a.halfD + b.halfD;
      assert.equal(overlapX && overlapZ, false, `${a.name} overlaps ${b.name}`);
    }
  }

  // Circle vs Circle separation
  for (let i = 0; i < circles.length; i++) {
    for (let j = i + 1; j < circles.length; j++) {
      const a = circles[i];
      const b = circles[j];
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      assert.ok(d > a.radius + b.radius + 0.5, `${a.name} too close to ${b.name} (d=${d.toFixed(2)})`);
    }
  }

  // Rect vs Circle separation
  for (const r of rects) {
    for (const c of circles) {
      const dx = Math.max(0, Math.abs(c.x - r.x) - r.halfW);
      const dz = Math.max(0, Math.abs(c.z - r.z) - r.halfD);
      const d = Math.hypot(dx, dz);
      assert.ok(d > c.radius + 0.4, `${r.name} too close to ${c.name} (d=${d.toFixed(2)})`);
    }
  }

  for (const { id, footprint } of districtBuildings) {
    assert.equal(isBlockedByVillageStructure(footprint.x, footprint.z), true, `${id} is missing collision`);
    assert.equal(
      isBlockedByVillageStructure(footprint.x + footprint.halfW + 0.1, footprint.z),
      false,
      `${id} blocks the street outside its footprint`,
    );
  }

  // Solsticio enlarged structures also stay non-overlapping and clear NPCs/paths
  const solRects = [
    { name: 'harborInn', ...SOLSTICIO_LAYOUT.harborInn },
    { name: 'harborGuild', ...SOLSTICIO_LAYOUT.harborGuild },
    { name: 'citadelTemple', ...SOLSTICIO_LAYOUT.citadelTemple },
    { name: 'citadelWestWing', ...SOLSTICIO_LAYOUT.citadelWestWing },
    { name: 'citadelEastWing', ...SOLSTICIO_LAYOUT.citadelEastWing },
    { name: 'citadelTraining', ...SOLSTICIO_LAYOUT.citadelTraining },
  ];
  for (let i = 0; i < solRects.length; i++) {
    for (let j = i + 1; j < solRects.length; j++) {
      const a = solRects[i];
      const b = solRects[j];
      const overlapX = Math.abs(a.x - b.x) < a.halfW + b.halfW;
      const overlapZ = Math.abs(a.z - b.z) < a.halfD + b.halfD;
      assert.equal(overlapX && overlapZ, false, `Solsticio ${a.name} overlaps ${b.name}`);
    }
  }
  for (const [key, npc] of Object.entries(SOLSTICIO_LAYOUT.npcs)) {
    assert.equal(isBlockedBySolsticioStructure(npc.x, npc.z), false, `Solsticio NPC ${key} is blocked`);
  }
  assert.equal(isOnSolsticioPath(0, 23.6), true);
});
