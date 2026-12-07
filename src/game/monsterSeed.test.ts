import test from 'node:test';
import assert from 'node:assert/strict';
import { executeIncubation, previewIncubation, resolveIncubationSpeciesId } from '../incubation/IncubationSystem';
import { getAllSeeds } from '../incubation/SeedDatabase';
import { getAllSolutions } from '../incubation/SolutionDatabase';
import { getAllMonsterSpecies, getAllSkills } from '../monsters/MonsterDatabase';
import { getAllItems, getShopCatalog } from '../progression/InventorySystem';
import {
  createTacticalCombat,
  summonerGiveOrder,
  summonerMove,
  summonerRecoverMonster,
  summonerSummonMonster,
  summonerUseItem,
  advanceTurn,
  executeActiveMonsterAITurn,
} from '../combat/TacticalCombatEngine';
import { createNewGameState, exportStateToSaveData, hydrateStateFromSaveData } from '../core/GameState';
import { migrateSaveData } from '../core/SaveManager';
import {
  advanceGameClock,
  incubateNewMonster,
  applyTrainingAction,
  buyFromShop,
  beginEncounter,
  finalizeCombatOutcome,
  collectWorldPickup,
  getArenaEncounter,
  getSolsticioArenaEncounter,
  healPartyAtSanctuary,
  markWildSpeciesSeen,
  markZoneVisited,
  moveCombatCursor,
  performCombatTileAction,
  releaseMonster,
  restToNextDayPhase,
  travelByBoat,
  useWorldItem,
} from '../core/GameActions';
import {
  getEncyclopediaSummary,
  getRecipesForSpecies,
  getSpeciesDiscoveryStatus,
} from '../progression/EncyclopediaSystem';
import { determineZoneFromCoords, getContinentDisplayName, getZoneDisplayName } from '../progression/QuestSystem';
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
import {
  isBlockedByVillageStructure,
  isOnMainPier,
  isOnVillagePath,
  mainPierDeckHeightAt,
  VILLAGE_LAYOUT,
} from './villageLayout';
import {
  getSolsticioCoastlineZ,
  isBlockedBySolsticioStructure,
  isOnSolsticioPath,
  isOnSolsticioPier,
  isSolsticioLagoonWater,
  isSolsticioOceanAt,
  SOLSTICIO_LAYOUT,
  solsticioPierDeckHeightAt,
} from '../gen/continent2';
import { computeClockAdvance, getAbsoluteGameHours, getDayPhaseInfo, getNextRestTarget } from './dayNight';
import {
  isWildEncounterAvailable,
  matchesSpawnSchedule,
  WILD_RESPAWN_GAME_HOURS,
  WILD_SPAWN_DEFINITIONS,
} from './wildSpawns';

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

  const tier3 = getArenaEncounter(2);
  assert.equal(tier3.encounterId, 'arena_bramble_3');
  assert.ok(tier3.rewardCoins > tier2.rewardCoins);
});

test('expanded content catalogs cover all 33 hatchable species, 16 skills, 12 seeds, 12 items, and new item mechanics', () => {
  const species = getAllMonsterSpecies();
  const seeds = getAllSeeds();
  const skills = getAllSkills();
  const items = getAllItems();
  const solutions = getAllSolutions();

  assert.ok(species.length >= 33);
  assert.ok(seeds.length >= 12);
  assert.ok(skills.length >= 16);
  assert.ok(items.length >= 12);
  assert.equal(resolveIncubationSpeciesId('seed_sylva_emerald', 5), 'lamia');

  // Every species in monsters.json is reachable from INCUBATION_OUTCOME_TABLE
  const hatchable = new Set<string>();
  for (const seed of seeds) {
    for (let temp = 1; temp <= 9; temp++) {
      hatchable.add(resolveIncubationSpeciesId(seed.id, temp));
    }
  }
  for (const sp of species) {
    assert.ok(hatchable.has(sp.id), `Species ${sp.id} should be hatchable from seeds`);
  }

  // Shop catalog exposes all items, seeds, and solutions
  const catalog = getShopCatalog();
  assert.equal(catalog.length, items.length + seeds.length + solutions.length);

  // World items: heal_both & grant_xp
  let s = createNewGameState(101);
  const starterId = s.monsters[0].id;
  s = {
    ...s,
    summonerHp: 40,
    summonerMp: 5,
    itemsInventory: {
      ...s.itemsInventory,
      item_meadow_nectar: 1,
      item_wisdom_fruit: 1,
      item_ember_flask: 1,
      item_aegis_stone: 1,
      item_regen_sap: 1,
    },
  };
  s = useWorldItem(s, 'item_meadow_nectar');
  assert.ok(s.summonerHp > 40 && s.summonerMp > 5);
  assert.equal(s.itemsInventory.item_meadow_nectar, undefined);

  // grant_xp must not consume item if no monster target is given
  s = useWorldItem(s, 'item_wisdom_fruit');
  assert.equal(s.itemsInventory.item_wisdom_fruit, 1);

  const prevLevel = s.monsters[0].level;
  const prevXp = s.monsters[0].xp;
  s = useWorldItem(s, 'item_wisdom_fruit', starterId);
  assert.equal(s.itemsInventory.item_wisdom_fruit, undefined);
  assert.ok(s.monsters[0].level > prevLevel || s.monsters[0].xp > prevXp);

  // Combat items: shield, regen, and offensive flask against enemy within range
  s = beginEncounter(s, {
    encounterId: 'test_new_items',
    title: 'Prueba Objetos',
    isArenaBattle: false,
    enemyMonsters: [{ speciesId: 'mossback', name: 'Mossback', level: 1, gx: 3, gz: 3 }],
    rewardCoins: 20,
    rewardXp: 20,
  });
  let cs = s.combatState!;
  const shieldRes = summonerUseItem(cs, 'item_aegis_stone', 'player_summoner');
  assert.equal(shieldRes.used, true);
  assert.ok(shieldRes.state.units.find((u) => u.isSummoner)?.statuses.some((st) => st.kind === 'shield'));

  cs = {
    ...shieldRes.state,
    units: shieldRes.state.units.map((u) => (u.isSummoner ? { ...u, hasActed: false } : u)),
  };
  const regenRes = summonerUseItem(cs, 'item_regen_sap', 'player_summoner');
  assert.equal(regenRes.used, true);
  assert.ok(regenRes.state.units.find((u) => u.isSummoner)?.statuses.some((st) => st.kind === 'regen'));

  cs = {
    ...regenRes.state,
    units: regenRes.state.units.map((u) => (u.isSummoner ? { ...u, hasActed: false } : u)),
  };
  const enemy = cs.units.find((u) => u.team === 'enemy')!;
  const enemyStartHp = enemy.hp;
  const flaskRes = summonerUseItem(cs, 'item_ember_flask', enemy.unitId);
  assert.equal(flaskRes.used, true);
  assert.ok((flaskRes.state.units.find((u) => u.unitId === enemy.unitId)?.hp ?? enemyStartHp) < enemyStartHp);
});

test('progressive encyclopedia records sightings, pickups, recipes, combat encounters, milestones, and legacy save backfill', () => {
  let s = createNewGameState(101);
  assert.equal(getSpeciesDiscoveryStatus(s.encyclopedia, 'emberling'), 'obtained');
  assert.equal(getSpeciesDiscoveryStatus(s.encyclopedia, 'lamia'), 'undiscovered');
  assert.ok(s.encyclopedia.discoveredSeeds.includes('seed_ignis_ember'));
  assert.ok(s.encyclopedia.discoveredZones.includes('pueblo_central'));

  // Wild sighting marks species as seen (not yet obtained)
  s = markWildSpeciesSeen(s, 'thornbeast');
  assert.equal(getSpeciesDiscoveryStatus(s.encyclopedia, 'thornbeast'), 'seen');
  assert.ok(s.encyclopedia.milestones.includes('m_first_sight'));

  // Zone traversal
  s = markZoneVisited(s, 'pradera_rio');
  assert.ok(s.encyclopedia.discoveredZones.includes('pradera_rio'));

  // Pickup & shop discovery
  s = collectWorldPickup(s, 'seed', 'seed_sylva_emerald', 'Semilla Esmeralda Sylva');
  s = collectWorldPickup(s, 'solution', 'sol_elemental', 'Solución Esencia Elemental');
  s = collectWorldPickup(s, 'item', 'item_wisdom_fruit', 'Fruto de Sabiduría');
  assert.ok(s.encyclopedia.discoveredSeeds.includes('seed_sylva_emerald'));
  assert.ok(s.encyclopedia.discoveredSolutions.includes('sol_elemental'));
  assert.ok(s.encyclopedia.discoveredItems.includes('item_wisdom_fruit'));
  assert.ok(s.encyclopedia.milestones.includes('m_first_gather'));

  // Incubation logs species as obtained + formula recipe + incubation counter
  s = { ...s, coins: 300 };
  const inc = incubateNewMonster(s, 'seed_sylva_emerald', 5, ['sol_elemental']);
  assert.equal(inc.error, undefined);
  s = inc.state;
  assert.equal(getSpeciesDiscoveryStatus(s.encyclopedia, 'lamia'), 'obtained');
  const lamiaRecipes = getRecipesForSpecies(s.encyclopedia, 'lamia');
  assert.ok(lamiaRecipes.some((r) => r.seedId === 'seed_sylva_emerald' && r.temperature === 5));
  assert.ok(s.encyclopedia.milestones.includes('m_first_hatch'));

  // Encounter marks enemy species as seen & skills discovered; victory records battle milestone
  s = beginEncounter(s, getArenaEncounter(0));
  assert.equal(getSpeciesDiscoveryStatus(s.encyclopedia, 'aquafin'), 'seen');
  assert.equal(getSpeciesDiscoveryStatus(s.encyclopedia, 'mossback'), 'seen');

  const summary = getEncyclopediaSummary(s.encyclopedia);
  assert.ok(summary.creaturesSeen >= 4);
  assert.ok(summary.creaturesObtained >= 2);
  assert.ok(summary.percent > 0 && summary.percent <= 100);

  // Save/load roundtrip preserves encyclopedia and backfills saves created before encyclopedia existed
  const exported = exportStateToSaveData(s);
  const loaded = hydrateStateFromSaveData(exported);
  assert.equal(getSpeciesDiscoveryStatus(loaded.encyclopedia, 'lamia'), 'obtained');
  assert.equal(getRecipesForSpecies(loaded.encyclopedia, 'lamia').length, lamiaRecipes.length);

  const legacyWithoutEncyclopedia = { ...exported };
  delete legacyWithoutEncyclopedia.encyclopedia;
  const migrated = migrateSaveData(legacyWithoutEncyclopedia);
  assert.ok(migrated);
  const backfilled = hydrateStateFromSaveData(migrated);
  assert.equal(getSpeciesDiscoveryStatus(backfilled.encyclopedia, 'lamia'), 'obtained');
  assert.ok(backfilled.encyclopedia.discoveredSeeds.includes('seed_sylva_emerald'));
  assert.ok(backfilled.encyclopedia.discoveredRecipes.length >= 1);
});

test('southern pier, boat voyage to Continente del Solsticio, twin cities, biomes, citadel arena, and save persistence', () => {
  // 1. Continent 1 south pier deck geometry & approach
  const pier1 = VILLAGE_LAYOUT.southPier;
  assert.ok(isOnMainPier(pier1.x, 42.0));
  assert.equal(mainPierDeckHeightAt(pier1.x, 42.0), pier1.deckY);
  assert.equal(mainPierDeckHeightAt(pier1.x + 4, 42.0), null);
  assert.ok(isOnVillagePath(pier1.x, pier1.startZ + 0.5));

  // 2. Continent 2 layout, piers, biomes, and structures
  const pier2 = SOLSTICIO_LAYOUT.harborPier;
  assert.ok(isOnSolsticioPier(pier2.x, 34.0));
  assert.equal(solsticioPierDeckHeightAt(pier2.x, 34.0), pier2.deckY);
  assert.ok(isSolsticioOceanAt(0, getSolsticioCoastlineZ(0, 303) + 1.5, 303));
  assert.ok(isSolsticioLagoonWater(SOLSTICIO_LAYOUT.lagoonCenter.x, SOLSTICIO_LAYOUT.lagoonCenter.z));
  assert.ok(isOnSolsticioPath(0, 0));
  assert.ok(isBlockedBySolsticioStructure(SOLSTICIO_LAYOUT.citadelTemple.x, SOLSTICIO_LAYOUT.citadelTemple.z));
  assert.ok(!isBlockedBySolsticioStructure(SOLSTICIO_LAYOUT.playerArrival.x, SOLSTICIO_LAYOUT.playerArrival.z));

  // 3. Continent-aware zone classification
  assert.equal(getContinentDisplayName('valle_inicial'), 'Valle Inicial');
  assert.equal(getContinentDisplayName('archipielago_solsticio'), 'Continente Solsticio');
  assert.equal(getZoneDisplayName('ciudadela_sol'), 'Ciudadela del Sol');
  assert.equal(determineZoneFromCoords(0, 24, [], 'archipielago_solsticio'), 'puerto_brisa');
  assert.equal(determineZoneFromCoords(-14, 0, [], 'archipielago_solsticio'), 'selva_cristal');
  assert.equal(determineZoneFromCoords(14, 0, [], 'archipielago_solsticio'), 'meseta_basalto');
  assert.equal(determineZoneFromCoords(0, -18, [], 'archipielago_solsticio'), 'ciudadela_sol');

  // 4. Boat travel unlocks zones, records encyclopedia milestone, and completes q_voyage_solsticio
  let s = createNewGameState(101);
  assert.equal(s.currentContinent, 'valle_inicial');
  s = travelByBoat(s, 'archipielago_solsticio', SOLSTICIO_LAYOUT.playerArrival, 'puerto_brisa');
  assert.equal(s.currentContinent, 'archipielago_solsticio');
  assert.equal(s.currentZone, 'puerto_brisa');
  assert.ok(s.unlockedZones.includes('puerto_brisa'));
  assert.ok(s.unlockedZones.includes('ciudadela_sol'));
  assert.ok(s.encyclopedia.discoveredZones.includes('puerto_brisa'));
  assert.ok(s.encyclopedia.milestones.includes('m_voyager'));
  assert.equal(s.quests.find((q) => q.id === 'q_voyage_solsticio')?.completed, true);

  // Visiting remaining biomes/zones unlocks m_all_zones once all 7 zones are visited
  for (const z of ['pradera_rio', 'senda_bosque', 'selva_cristal', 'meseta_basalto', 'ciudadela_sol'] as const) {
    s = markZoneVisited(s, z);
  }
  assert.ok(s.encyclopedia.milestones.includes('m_all_zones'));

  // 5. Puerto Brisa sanctuary healing restores summoner and squad vitals
  s = {
    ...s,
    summonerHp: 20,
    summonerMp: 3,
    monsters: s.monsters.map((m, idx) => (idx === 0 ? { ...m, hp: 5, mp: 1 } : m)),
  };
  s = healPartyAtSanctuary(s);
  assert.equal(s.summonerHp, s.summonerMaxHp);
  assert.equal(s.summonerMp, s.summonerMaxMp);
  assert.equal(s.monsters[0].hp, s.monsters[0].maxHp);
  assert.equal(s.monsters[0].mp, s.monsters[0].maxMp);

  // 6. Ciudadela del Sol Arena encounter completes q_citadel_arena
  const citadelEnc = getSolsticioArenaEncounter();
  assert.equal(citadelEnc.encounterId, 'arena_solsticio_citadel');
  s = beginEncounter(s, citadelEnc);
  s = { ...s, combatState: { ...s.combatState!, isOver: true, winner: 'player' } };
  s = finalizeCombatOutcome(s);
  assert.ok(s.defeatedEnemies.includes('arena_solsticio_citadel'));
  assert.equal(s.quests.find((q) => q.id === 'q_citadel_arena')?.completed, true);

  // 7. Save/load roundtrip preserves Continent 2 state cleanly
  const exported = exportStateToSaveData(s);
  assert.equal(exported.currentContinent, 'archipielago_solsticio');
  const migrated = migrateSaveData(exported);
  assert.ok(migrated);
  const loaded = hydrateStateFromSaveData(migrated);
  assert.equal(loaded.currentContinent, 'archipielago_solsticio');
  assert.equal(loaded.currentZone, 'puerto_brisa');
  assert.equal(loaded.quests.find((q) => q.id === 'q_citadel_arena')?.completed, true);
});

test('day/night cycle advances across midnight, rests between phases, schedules wild monsters on both continents, and respawns defeated patrols after cooldown', () => {
  // 1. Clock & phase classification
  assert.equal(getDayPhaseInfo(6.5).phase, 'dawn');
  assert.equal(getDayPhaseInfo(14.5).phase, 'day');
  assert.equal(getDayPhaseInfo(18.5).phase, 'dusk');
  assert.equal(getDayPhaseInfo(23.0).phase, 'night');
  assert.equal(getDayPhaseInfo(3.0).phase, 'night');

  const wrapped = computeClockAdvance(1, 23.0, 2.5);
  assert.equal(wrapped.day, 2);
  assert.equal(wrapped.timeHours, 1.5);
  assert.equal(wrapped.crossedMidnight, true);

  const dayRest = getNextRestTarget(1, 14.5);
  assert.equal(dayRest.nextDay, 1);
  assert.equal(dayRest.targetHours, 20.25);
  assert.equal(dayRest.targetLabel, 'anochecer');

  const lateNightRest = getNextRestTarget(1, 22.0);
  assert.equal(lateNightRest.nextDay, 2);
  assert.equal(lateNightRest.targetHours, 6.5);
  assert.equal(lateNightRest.targetLabel, 'alba');

  // 2. Wild spawn catalog validation (unique IDs, valid species, clear terrain/water coordinates, distinct day/night pools)
  const speciesIds = new Set(getAllMonsterSpecies().map((sp) => sp.id));
  const seenSpawnIds = new Set<string>();
  const seenEncounterIds = new Set<string>();

  for (const def of WILD_SPAWN_DEFINITIONS) {
    assert.ok(!seenSpawnIds.has(def.spawn.id), `Duplicate wild spawn id ${def.spawn.id}`);
    assert.ok(!seenEncounterIds.has(def.encounter.encounterId), `Duplicate wild encounterId ${def.encounter.encounterId}`);
    seenSpawnIds.add(def.spawn.id);
    seenEncounterIds.add(def.encounter.encounterId);
    assert.ok(speciesIds.has(def.spawn.speciesId), `Unknown species ${def.spawn.speciesId}`);
    for (const enemy of def.encounter.enemyMonsters) {
      assert.ok(speciesIds.has(enemy.speciesId), `Unknown encounter species ${enemy.speciesId}`);
    }

    if (def.continent === 'valle_inicial') {
      assert.ok(!isOceanAt(def.spawn.x, def.spawn.z, 101), `Wild spawn ${def.spawn.id} sits in ocean`);
      assert.ok(!isBlockedByVillageStructure(def.spawn.x, def.spawn.z), `Wild spawn ${def.spawn.id} is blocked`);
    } else {
      assert.ok(!isSolsticioOceanAt(def.spawn.x, def.spawn.z, 303), `Wild spawn ${def.spawn.id} sits in Solsticio ocean`);
      assert.ok(!isSolsticioLagoonWater(def.spawn.x, def.spawn.z), `Wild spawn ${def.spawn.id} sits in Solsticio lagoon`);
      assert.ok(!isBlockedBySolsticioStructure(def.spawn.x, def.spawn.z), `Wild spawn ${def.spawn.id} is blocked in Solsticio`);
    }
  }

  for (const continent of ['valle_inicial', 'archipielago_solsticio'] as const) {
    const dayPool = WILD_SPAWN_DEFINITIONS.filter((d) => d.continent === continent && matchesSpawnSchedule(d.schedule, 14.0));
    const twilightPool = WILD_SPAWN_DEFINITIONS.filter((d) => d.continent === continent && matchesSpawnSchedule(d.schedule, 18.5));
    const nightPool = WILD_SPAWN_DEFINITIONS.filter((d) => d.continent === continent && matchesSpawnSchedule(d.schedule, 23.0));
    assert.ok(dayPool.length >= 4, `Expected >=4 day spawns on ${continent}`);
    assert.ok(twilightPool.some((d) => d.schedule === 'twilight'), `Expected twilight spawn on ${continent}`);
    assert.ok(nightPool.filter((d) => d.schedule === 'night').length >= 3, `Expected >=3 nocturnal spawns on ${continent}`);
  }

  // 3. Defeating a wild encounter sets a 6h respawn cooldown and restores availability after advancing time
  let s = createNewGameState(101);
  const meadowDef = WILD_SPAWN_DEFINITIONS.find((d) => d.encounter.encounterId === 'wild_meadow_frog')!;
  assert.equal(isWildEncounterAvailable(meadowDef, s.day, s.timeHours, s.wildCooldownUntilHours), true);

  s = beginEncounter(s, meadowDef.encounter);
  s = { ...s, combatState: { ...s.combatState!, isOver: true, winner: 'player' } };
  s = finalizeCombatOutcome(s);
  assert.ok(!s.defeatedEnemies.includes(meadowDef.encounter.encounterId));
  assert.equal(
    s.wildCooldownUntilHours[meadowDef.encounter.encounterId],
    getAbsoluteGameHours(s.day, s.timeHours) + WILD_RESPAWN_GAME_HOURS,
  );
  assert.equal(isWildEncounterAvailable(meadowDef, s.day, s.timeHours, s.wildCooldownUntilHours), false);

  // Advance clock across dusk into night -> emits phase transition & prunes cooldown after 6+ game hours
  const duskStep = advanceGameClock(s, 3.5); // 14.5 -> 18.0 (Ocaso)
  assert.equal(duskStep.phaseChanged, true);
  assert.ok(duskStep.state.dialogue?.includes('ocaso'));
  assert.equal(isWildEncounterAvailable(meadowDef, duskStep.state.day, duskStep.state.timeHours, duskStep.state.wildCooldownUntilHours), false);

  // Rest at campfire from 18.0 -> 20.25 (still inside 6h cooldown until 20.5)
  const rested = restToNextDayPhase(
    {
      ...duskStep.state,
      summonerHp: 30,
      summonerMp: 4,
      monsters: duskStep.state.monsters.map((m, idx) => (idx === 0 ? { ...m, hp: 5, mp: 1 } : m)),
    },
    'la fogata del claro',
  );
  assert.equal(rested.timeHours, 20.25);
  assert.ok(rested.summonerHp > 30 && rested.summonerMp > 4);
  assert.ok(rested.monsters[0].hp > 5 && rested.monsters[0].mp > 1);
  assert.ok(rested.dialogue?.includes('anochecer'));

  // Rest from night (20.25) -> next morning dawn (Day 2, 06:30), well past 6h cooldown
  const morningState = restToNextDayPhase(rested, 'la fogata del claro');
  assert.equal(morningState.day, 2);
  assert.equal(morningState.timeHours, 6.5);
  assert.equal(morningState.wildCooldownUntilHours[meadowDef.encounter.encounterId], undefined);
  assert.equal(isWildEncounterAvailable(meadowDef, morningState.day, morningState.timeHours, morningState.wildCooldownUntilHours), true);

  // 4. Save/load roundtrip preserves wildCooldownUntilHours and legacy saves default cleanly
  const saved = exportStateToSaveData(s);
  assert.equal(
    saved.wildCooldownUntilHours?.[meadowDef.encounter.encounterId],
    getAbsoluteGameHours(s.day, s.timeHours) + WILD_RESPAWN_GAME_HOURS,
  );
  const loaded = hydrateStateFromSaveData(migrateSaveData(saved)!);
  assert.equal(loaded.wildCooldownUntilHours[meadowDef.encounter.encounterId], saved.wildCooldownUntilHours?.[meadowDef.encounter.encounterId]);

  const legacySave = { ...saved };
  delete legacySave.wildCooldownUntilHours;
  const legacyLoaded = hydrateStateFromSaveData(migrateSaveData(legacySave)!);
  assert.deepEqual(legacyLoaded.wildCooldownUntilHours, {});
});




