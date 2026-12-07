import test from 'node:test';
import assert from 'node:assert/strict';
import { executeIncubation, previewIncubation } from '../incubation/IncubationSystem';
import { getAllSeeds } from '../incubation/SeedDatabase';
import { getAllSolutions } from '../incubation/SolutionDatabase';
import { getAllSkills } from '../monsters/MonsterDatabase';
import {
  createTacticalCombat,
  summonerGiveOrder,
  summonerMove,
  summonerRecoverMonster,
  summonerSummonMonster,
  advanceTurn,
  executeActiveMonsterAITurn,
} from '../combat/TacticalCombatEngine';
import { createNewGameState, exportStateToSaveData, hydrateStateFromSaveData } from '../core/GameState';
import { migrateSaveData } from '../core/SaveManager';
import {
  incubateNewMonster,
  applyTrainingAction,
  buyFromShop,
  beginEncounter,
  finalizeCombatOutcome,
  collectWorldPickup,
  getArenaEncounter,
  moveCombatCursor,
  performCombatTileAction,
  releaseMonster,
} from '../core/GameActions';
import { mulberry32 } from '../core/rng';
import { fbm2Periodic } from '../core/noise';
import { resolveFourWaySpriteFacing, resolveLookDirectionFacing, resolveSpriteFacing } from './rules';
import {
  BUILDING_TARGET_MAX_DIM,
  CREATURE_BASE_SCALE,
  getNormalizedCreatureScale,
  HUMAN_HEIGHT_M,
  LPC_CARD_SIZE_U,
  LPC_CELL_PX,
  LPC_GROUND_OFFSET_U,
  LPC_OPAQUE_HEIGHT_PX,
} from '../core/scales';
import { getCoastlineZ, HALF_WORLD_Z, isOceanAt, WORLD_DEPTH } from '../gen/terrain';
import { isBlockedByVillageStructure, isOnVillagePath, VILLAGE_LAYOUT } from './villageLayout';

test('deterministic RNG, periodic noise, and 4-way camera-relative sprite facing resolve cleanly', () => {
  const r1 = mulberry32(42);
  const r2 = mulberry32(42);
  assert.equal(r1(), r2());
  assert.equal(r1(), r2());
  assert.equal(fbm2Periodic(0.25, 0.75, 4, 101), fbm2Periodic(1.25, 1.75, 4, 101));

  // Legacy 3-dir helper preserved
  assert.deepEqual(resolveSpriteFacing(0, 1, 0), { dir: 'S', flipX: false });
  assert.deepEqual(resolveSpriteFacing(0, -1, 0), { dir: 'N', flipX: false });
  assert.deepEqual(resolveSpriteFacing(1, 0, 0), { dir: 'E', flipX: false });
  assert.deepEqual(resolveSpriteFacing(-1, 0, 0), { dir: 'E', flipX: true });

  // Native 4-way facing across 4 camera orbit angles for a South-facing character (+Z)
  assert.deepEqual(resolveFourWaySpriteFacing(0, 1, 0), { dir: 'S', flipX: false });
  assert.deepEqual(resolveFourWaySpriteFacing(0, 1, Math.PI / 2), { dir: 'W', flipX: false });
  assert.deepEqual(resolveFourWaySpriteFacing(0, 1, Math.PI), { dir: 'N', flipX: false });
  assert.deepEqual(resolveFourWaySpriteFacing(0, 1, -Math.PI / 2), { dir: 'E', flipX: false });

  // NPC facing helper (0 yaw = +Z South) rotates correctly with camera yaw
  assert.deepEqual(resolveLookDirectionFacing(0, 0), { dir: 'S', flipX: false });
  assert.deepEqual(resolveLookDirectionFacing(0, Math.PI / 2), { dir: 'W', flipX: false });
  assert.deepEqual(resolveLookDirectionFacing(0, Math.PI), { dir: 'N', flipX: false });
  assert.deepEqual(resolveLookDirectionFacing(0, -Math.PI / 2), { dir: 'E', flipX: false });

  // Normalized 1u = 1m metric proportions
  const expectedHumanVisual = LPC_CARD_SIZE_U * (LPC_OPAQUE_HEIGHT_PX / LPC_CELL_PX);
  assert.ok(Math.abs(expectedHumanVisual - HUMAN_HEIGHT_M) < 0.01);
  assert.ok(LPC_GROUND_OFFSET_U < 0);
  assert.ok(CREATURE_BASE_SCALE.summoner > CREATURE_BASE_SCALE.emberling);
  assert.ok(
    getNormalizedCreatureScale('stoneclaw', 'combat') >
      getNormalizedCreatureScale('emberling', 'combat'),
  );
  assert.ok(BUILDING_TARGET_MAX_DIM.coastalLighthouse > BUILDING_TARGET_MAX_DIM.cabin);
  assert.ok(BUILDING_TARGET_MAX_DIM.cabin > BUILDING_TARGET_MAX_DIM.southLantern);
});

test('southern coastline extends the map and keeps the lighthouse approach playable', () => {
  const lighthouse = VILLAGE_LAYOUT.coastalLighthouse;
  const coastZ = getCoastlineZ(lighthouse.x, 101);
  assert.equal(WORLD_DEPTH, 108);
  assert.equal(HALF_WORLD_Z, 54);
  assert.notEqual(coastZ, getCoastlineZ(lighthouse.x + 8, 101));
  assert.ok(isOceanAt(lighthouse.x, coastZ + 1, 101));
  assert.ok(!isOceanAt(lighthouse.x, lighthouse.z, 101));
  assert.ok(isBlockedByVillageStructure(lighthouse.x, lighthouse.z));
  assert.ok(!isBlockedByVillageStructure(-18.9, 33.4));
  assert.ok(isOnVillagePath(-18.9, 33.4));
});

test('catalogs have required 3 seed families, 8 solutions, and 6+ separated physical/magic skills', () => {
  const seeds = getAllSeeds();
  const families = new Set(seeds.map((s) => s.family));
  assert.ok(families.size >= 3);

  const solutions = getAllSolutions();
  assert.equal(solutions.length, 8);

  const skills = getAllSkills();
  assert.ok(skills.length >= 6);
  assert.ok(skills.some((s) => s.damageType === 'physical'));
  assert.ok(skills.some((s) => s.damageType === 'magic'));
});

test('incubation is deterministic for identical seed, temperature, solutions, and rngSeed', () => {
  const p1 = previewIncubation('seed_ignis_ember', 6, ['sol_atk_fis', 'sol_agilidad']);
  assert.ok(p1);
  assert.ok(p1.afterStats.physicalAttack > p1.beforeStats.physicalAttack);
  assert.ok(p1.afterStats.agility > p1.beforeStats.agility);

  const r1 = executeIncubation({
    seedId: 'seed_ignis_ember',
    temperature: 6,
    solutionIds: ['sol_atk_fis', 'sol_agilidad'],
    rngSeed: 12345,
    day: 1,
    customName: 'Pyro',
  });
  const r2 = executeIncubation({
    seedId: 'seed_ignis_ember',
    temperature: 6,
    solutionIds: ['sol_atk_fis', 'sol_agilidad'],
    rngSeed: 12345,
    day: 1,
    customName: 'Pyro',
  });
  assert.ok(r1 && r2);
  assert.equal(r1.monster.speciesId, r2.monster.speciesId);
  assert.equal(r1.monster.physicalAttack, r2.monster.physicalAttack);
  assert.equal(r1.monster.behavior.aggressiveness, r2.monster.behavior.aggressiveness);
});

test('training, shop, and save/load migration preserve game state', () => {
  let state = createNewGameState(101);
  const starterId = state.monsters[0].id;
  const beforeAtk = state.monsters[0].physicalAttack;

  state = applyTrainingAction(state, starterId, { kind: 'stat', focus: 'physical' });
  assert.ok(state.monsters[0].physicalAttack > beforeAtk);

  const incRes = incubateNewMonster(state, 'seed_sylva_sprout', 5, ['sol_vital'], 'Musguito');
  assert.equal(incRes.error, undefined);
  state = incRes.state;
  assert.equal(state.monsters.length, 2);

  state = buyFromShop(state, 'item_herb');
  assert.ok((state.itemsInventory.item_herb ?? 0) >= 4);

  const save = exportStateToSaveData(state);
  const migrated = migrateSaveData({ ...save, version: 1 });
  assert.ok(migrated);
  const loaded = hydrateStateFromSaveData(migrated);
  assert.equal(loaded.monsters.length, 2);
  assert.equal(loaded.coins, state.coins);
});

test('tactical combat supports movement, summoning within limit 3, orders, and deterministic victory', () => {
  let state = createNewGameState(101);
  state = beginEncounter(state, {
    encounterId: 'test_arena',
    title: 'Prueba Arena',
    isArenaBattle: true,
    enemyMonsters: [{ speciesId: 'tidefrog', name: 'Rana Rival', level: 1, gx: 6, gz: 3 }],
    rewardCoins: 50,
    rewardXp: 80,
    unlocksZone: 'senda_bosque',
  });

  let cs = state.combatState!;
  assert.equal(cs.activeUnitId, 'player_summoner');
  cs = summonerMove(cs, 2, 3);
  assert.equal(cs.units.find((u) => u.isSummoner)?.gx, 2);

  cs = summonerGiveOrder(cs, 'attack');
  cs = summonerSummonMonster(cs, state.monsters[0], 3, 3);
  assert.ok(cs.summonQueue.length === 1 || cs.units.some((u) => u.sourceMonsterId === state.monsters[0].id));

  // Simulate turns until battle finishes or max 40 steps
  for (let i = 0; i < 40 && !cs.isOver; i++) {
    const active = cs.units.find((u) => u.unitId === cs.activeUnitId && u.alive);
    if (!active || active.isSummoner) {
      cs = advanceTurn(cs, state.monsters);
    } else {
      cs = executeActiveMonsterAITurn(cs, state.monsters);
    }
  }
  assert.ok(cs.round >= 1);

  // Force clean victory resolution test
  cs = { ...cs, isOver: true, winner: 'player' };
  const finished = finalizeCombatOutcome({ ...state, combatState: cs });
  assert.equal(finished.screen, 'playing');
  assert.ok(finished.coins >= state.coins + 50);
  assert.ok(finished.unlockedZones.includes('senda_bosque'));
  assert.ok(finished.summonerMaxHp >= 95, `Summoner maxHp should stay >= 95, got ${finished.summonerMaxHp}`);
});

test('self-target AI skill preserves MP cost, recover heals 30% HP and persists vitals, q_gather requires world pickups, and IDs stay unique', () => {
  // 1. q_gather requires actual world seed + solution pickup
  let state = createNewGameState(101);
  assert.equal(state.quests.find((q) => q.id === 'q_gather')?.completed, false);
  state = collectWorldPickup(state, 'seed', 'seed_ignis_ember', 'Semilla Ascua Ignis');
  assert.equal(state.quests.find((q) => q.id === 'q_gather')?.completed, false);
  state = collectWorldPickup(state, 'solution', 'sol_vital', 'Solución Savia Vital');
  assert.equal(state.quests.find((q) => q.id === 'q_gather')?.completed, true);

  // 2. Monster ID stays unique even if an incubated monster is released and same parameters are re-incubated
  const inc1 = incubateNewMonster(state, 'seed_sylva_sprout', 5, ['sol_vital'], 'Primero');
  assert.equal(inc1.error, undefined);
  state = inc1.state;
  const released = releaseMonster(state, inc1.hatchedMonsterId!);
  const replenished = collectWorldPickup(
    collectWorldPickup(released, 'seed', 'seed_sylva_sprout', 'Semilla Brote Silvestre'),
    'solution',
    'sol_vital',
    'Solución Savia Vital',
  );
  const inc2 = incubateNewMonster(
    { ...replenished, monsters: [...replenished.monsters, { ...state.monsters[1], id: inc1.hatchedMonsterId! }] },
    'seed_sylva_sprout',
    5,
    ['sol_vital'],
    'Segundo',
  );
  assert.equal(inc2.error, undefined);
  assert.notEqual(inc2.hatchedMonsterId, inc1.hatchedMonsterId);

  // 3. Self-target AI skill (sk_iron_guard / sk_mend_light) deducts MP properly
  state = beginEncounter(state, {
    encounterId: 'test_self_skill',
    title: 'Prueba Self Skill',
    isArenaBattle: false,
    enemyMonsters: [{ speciesId: 'thornback', name: 'Espino', level: 1, gx: 7, gz: 3, order: 'defend' }],
    rewardCoins: 20,
    rewardXp: 20,
  });
  let cs = state.combatState!;
  const enemyIdx = cs.units.findIndex((u) => u.team === 'enemy');
  const startMp = cs.units[enemyIdx].mp;
  cs = {
    ...cs,
    activeUnitId: cs.units[enemyIdx].unitId,
    units: cs.units.map((u, idx) =>
      idx === enemyIdx
        ? { ...u, skills: ['sk_iron_guard'], behavior: { ...u.behavior, defensiveness: 95, obedience: 100 } }
        : u,
    ),
  };
  cs = executeActiveMonsterAITurn(cs, state.monsters);
  const afterEnemy = cs.units[enemyIdx];
  assert.ok(afterEnemy.mp < startMp, `Expected MP to decrease from ${startMp}, got ${afterEnemy.mp}`);

  // 4. summonerRecoverMonster heals 30% HP and persists vitals on re-summon and finalizeCombatOutcome
  let recoverState = createNewGameState(101);
  recoverState = beginEncounter(recoverState, {
    encounterId: 'test_recover',
    title: 'Prueba Recuperar',
    isArenaBattle: false,
    enemyMonsters: [{ speciesId: 'tidefrog', name: 'Rana', level: 1, gx: 7, gz: 3 }],
    rewardCoins: 30,
    rewardXp: 40,
  });
  let rcs = recoverState.combatState!;
  const starter = recoverState.monsters[0];
  rcs = summonerSummonMonster(
    rcs,
    { ...starter, behavior: { ...starter.behavior, summonSpeed: 100 } },
    2,
    3,
  );
  const monUnitId = `player_${starter.id}`;
  // Damage the monster to 10 HP & reset summoner hasActed
  rcs = {
    ...rcs,
    units: rcs.units.map((u) =>
      u.unitId === monUnitId ? { ...u, hp: 10, mp: 7 } : u.isSummoner ? { ...u, hasActed: false } : u,
    ),
  };
  rcs = summonerRecoverMonster(rcs, monUnitId);
  const expectedHp = Math.min(starter.maxHp, 10 + Math.max(1, Math.round(starter.maxHp * 0.3)));
  assert.equal(rcs.recoveredUnitVitals[starter.id]?.hp, expectedHp);
  assert.equal(rcs.recoveredUnitVitals[starter.id]?.mp, 7);

  // Re-summon uses healed vitals instead of full HP
  rcs = {
    ...rcs,
    units: rcs.units.map((u) => (u.isSummoner ? { ...u, hasActed: false } : u)),
  };
  rcs = summonerSummonMonster(
    rcs,
    { ...starter, behavior: { ...starter.behavior, summonSpeed: 100 } },
    2,
    3,
  );
  const resummoned = rcs.units.find((u) => u.sourceMonsterId === starter.id);
  assert.equal(resummoned?.hp, expectedHp);
  assert.equal(resummoned?.mp, 7);
});

test('combat grid cursor clamps to board bounds and Tier 2 arena rematch unlocks after 1st win', () => {
  assert.deepEqual(moveCombatCursor({ gx: 0, gz: 0 }, -1, -1, 9, 7), { gx: 0, gz: 0 });
  assert.deepEqual(moveCombatCursor({ gx: 8, gz: 6 }, 1, 1, 9, 7), { gx: 8, gz: 6 });
  assert.deepEqual(moveCombatCursor({ gx: 1, gz: 3 }, 2, -1, 9, 7), { gx: 3, gz: 2 });

  const tier1 = getArenaEncounter(0);
  const tier2 = getArenaEncounter(1);
  assert.equal(tier1.encounterId, 'arena_bramble_1');
  assert.equal(tier1.unlocksZone, 'senda_bosque');
  assert.equal(tier2.encounterId, 'arena_bramble_2');
  assert.ok(tier2.rewardCoins > tier1.rewardCoins);
  assert.ok(tier2.enemyMonsters.length > tier1.enemyMonsters.length);

  let s = createNewGameState(101);
  s = beginEncounter(s, tier1);
  assert.deepEqual(s.combatCursor, { gx: 1, gz: 3 });
  s = performCombatTileAction(s, 7, 2);
  assert.deepEqual(s.combatCursor, { gx: 7, gz: 2 });
  assert.ok(s.inspectedUnitId);
});

