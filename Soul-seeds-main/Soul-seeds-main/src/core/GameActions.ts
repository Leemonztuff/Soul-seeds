import { executeIncubation } from '../incubation/IncubationSystem';
import { getSeedDef } from '../incubation/SeedDatabase';
import { getSolutionDef } from '../incubation/SolutionDatabase';
import { grantMonsterExperience } from '../monsters/MonsterStats';
import { addCount, getItemDef, getShopCatalog, removeCount } from '../progression/InventorySystem';
import {
  trainMonsterStats,
  unlockNextMonsterSkill,
  upgradeSkillCompetency,
  type TrainingFocus,
} from '../progression/TrainingSystem';
import encountersData from '../data/encounters.json';
import {
  advanceTurn,
  createTacticalCombat,
  executeActiveMonsterAITurn,
  getActiveUnit,
  summonerAttack,
  summonerGiveOrder,
  summonerMove,
  summonerRecoverMonster,
  summonerSummonMonster,
  summonerUseItem,
} from '../combat/TacticalCombatEngine';
import type { CombatEncounterConfig, TacticalOrder } from '../combat/types';
import type { MonsterSeedGameState } from './GameState';

export function checkAndCompleteQuests(state: MonsterSeedGameState): MonsterSeedGameState {
  let coins = state.coins;
  let seedsInventory = { ...state.seedsInventory };
  let unlockedZones = [...state.unlockedZones];
  let completedAny: string | null = null;

  const quests = state.quests.map((q) => {
    if (q.completed) return q;
    let shouldComplete = false;
    if (q.id === 'q_gather' && state.gatheredWorldSeeds >= 1 && state.gatheredWorldSolutions >= 1) {
      shouldComplete = true;
    } else if (q.id === 'q_incubate' && state.monsters.length >= 2) {
      shouldComplete = true;
    } else if (q.id === 'q_arena_1' && state.arenaWins >= 1) {
      shouldComplete = true;
    }

    if (shouldComplete) {
      coins += q.rewardCoins;
      if (q.rewardSeedId) {
        seedsInventory = addCount(seedsInventory, q.rewardSeedId, 1);
      }
      if (q.id === 'q_arena_1' && !unlockedZones.includes('senda_bosque')) {
        unlockedZones.push('senda_bosque');
      }
      completedAny = q.title;
      return { ...q, completed: true };
    }
    return q;
  });

  return {
    ...state,
    coins,
    seedsInventory,
    unlockedZones,
    quests,
    dialogue: completedAny ? `¡Encargo completado: ${completedAny}!` : state.dialogue,
  };
}

export function collectWorldPickup(
  state: MonsterSeedGameState,
  kind: 'seed' | 'solution',
  itemId: string,
  name: string,
): MonsterSeedGameState {
  if (kind === 'seed') {
    const discoveredSeeds = state.discoveredSeeds.includes(itemId)
      ? state.discoveredSeeds
      : [...state.discoveredSeeds, itemId];
    return checkAndCompleteQuests({
      ...state,
      discoveredSeeds,
      gatheredWorldSeeds: state.gatheredWorldSeeds + 1,
      seedsInventory: addCount(state.seedsInventory, itemId, 1),
      dialogue: `¡Semilla obtenida: ${name}!`,
    });
  }
  return checkAndCompleteQuests({
    ...state,
    gatheredWorldSolutions: state.gatheredWorldSolutions + 1,
    solutionsInventory: addCount(state.solutionsInventory, itemId, 1),
    dialogue: `¡Solución obtenida: ${name}!`,
  });
}

export function incubateNewMonster(
  state: MonsterSeedGameState,
  seedId: string,
  temperature: number,
  solutionIds: readonly string[],
  customName?: string,
): { state: MonsterSeedGameState; hatchedMonsterId: string | null; mutated: boolean; error?: string } {
  const seed = getSeedDef(seedId);
  if (!seed) return { state, hatchedMonsterId: null, mutated: false, error: 'Semilla inválida.' };
  if ((state.seedsInventory[seedId] ?? 0) < 1) {
    return { state, hatchedMonsterId: null, mutated: false, error: 'No dispones de esta semilla.' };
  }
  if (state.coins < seed.incubationCost) {
    return {
      state,
      hatchedMonsterId: null,
      mutated: false,
      error: `Falta oro para incubar (cuesta ${seed.incubationCost}).`,
    };
  }

  let nextSolutions = { ...state.solutionsInventory };
  for (const solId of solutionIds) {
    const removed = removeCount(nextSolutions, solId, 1);
    if (!removed) {
      return { state, hatchedMonsterId: null, mutated: false, error: 'Solución insuficiente en inventario.' };
    }
    nextSolutions = removed;
  }

  const nextSeeds = removeCount(state.seedsInventory, seedId, 1);
  if (!nextSeeds) {
    return { state, hatchedMonsterId: null, mutated: false, error: 'Semilla insuficiente.' };
  }

  const activeCount = state.monsters.filter((m) => m.inActiveSquad && !m.isDead).length;
  const rngSeed = (state.seed + state.monsters.length * 97 + state.day * 31) >>> 0;

  const outcome = executeIncubation({
    seedId,
    temperature,
    solutionIds,
    rngSeed,
    day: state.day,
    customName: customName?.trim() ? customName.trim() : undefined,
    inActiveSquad: activeCount < 3,
  });

  if (!outcome) {
    return { state, hatchedMonsterId: null, mutated: false, error: 'Error al incubar.' };
  }

  let hatchedMonster = outcome.monster;
  if (state.monsters.some((m) => m.id === hatchedMonster.id)) {
    let suffix = 1;
    while (state.monsters.some((m) => m.id === `${hatchedMonster.id}_${suffix}`)) {
      suffix++;
    }
    hatchedMonster = { ...hatchedMonster, id: `${hatchedMonster.id}_${suffix}` };
  }

  const nextState = checkAndCompleteQuests({
    ...state,
    coins: state.coins - seed.incubationCost,
    seedsInventory: nextSeeds,
    solutionsInventory: nextSolutions,
    monsters: [...state.monsters, hatchedMonster],
    dialogue: outcome.mutated
      ? `¡MUTACIÓN EXCEPCIONAL! Nació ${hatchedMonster.name} (${hatchedMonster.incubationHistory.mutation.variantName})!`
      : `¡Ha nacido ${hatchedMonster.name}!`,
  });

  return { state: nextState, hatchedMonsterId: hatchedMonster.id, mutated: outcome.mutated };
}

export function renameMonster(state: MonsterSeedGameState, monsterId: string, newName: string): MonsterSeedGameState {
  const clean = newName.trim().slice(0, 18);
  if (!clean) return state;
  return {
    ...state,
    monsters: state.monsters.map((m) => (m.id === monsterId ? { ...m, name: clean } : m)),
    dialogue: `Nombre actualizado a ${clean}.`,
  };
}

export function toggleMonsterSquad(state: MonsterSeedGameState, monsterId: string): MonsterSeedGameState {
  const target = state.monsters.find((m) => m.id === monsterId);
  if (!target || target.isDead) return state;

  if (!target.inActiveSquad) {
    const activeCount = state.monsters.filter((m) => m.inActiveSquad && !m.isDead).length;
    if (activeCount >= 3) {
      return { ...state, dialogue: 'El equipo activo admite un máximo de 3 monstruos.' };
    }
  }

  return {
    ...state,
    monsters: state.monsters.map((m) => (m.id === monsterId ? { ...m, inActiveSquad: !m.inActiveSquad } : m)),
  };
}

export function releaseMonster(state: MonsterSeedGameState, monsterId: string): MonsterSeedGameState {
  const alive = state.monsters.filter((m) => !m.isDead);
  const target = state.monsters.find((m) => m.id === monsterId);
  if (!target) return state;
  if (!target.isDead && alive.length <= 1) {
    return { ...state, dialogue: 'Debes conservar al menos un monstruo vivo en tu plantel.' };
  }
  return {
    ...state,
    monsters: state.monsters.filter((m) => m.id !== monsterId),
    dialogue: `${target.name} ha sido liberado en el claro.`,
  };
}

export function applyTrainingAction(
  state: MonsterSeedGameState,
  monsterId: string,
  action: { kind: 'stat'; focus: TrainingFocus } | { kind: 'unlock_skill' } | { kind: 'upgrade_skill'; skillId: string },
): MonsterSeedGameState {
  const idx = state.monsters.findIndex((m) => m.id === monsterId);
  if (idx < 0) return state;
  const target = state.monsters[idx];

  const outcome =
    action.kind === 'stat'
      ? trainMonsterStats(target, action.focus, state.coins)
      : action.kind === 'unlock_skill'
        ? unlockNextMonsterSkill(target, state.coins)
        : upgradeSkillCompetency(target, action.skillId, state.coins);

  if (!outcome.ok) {
    return { ...state, dialogue: outcome.reason ?? 'No se pudo entrenar.' };
  }

  const nextMonsters = [...state.monsters];
  nextMonsters[idx] = outcome.monster;

  return {
    ...state,
    coins: state.coins - outcome.coinsSpent,
    monsters: nextMonsters,
    dialogue: outcome.unlockedSkillName
      ? `¡${outcome.monster.name} aprendió ${outcome.unlockedSkillName}!`
      : `Entrenamiento completado para ${outcome.monster.name}.`,
  };
}

export function buyFromShop(state: MonsterSeedGameState, entryId: string): MonsterSeedGameState {
  const entry = getShopCatalog().find((e) => e.id === entryId);
  if (!entry) return state;
  if (state.coins < entry.buyPrice) {
    return { ...state, dialogue: `Oro insuficiente (necesitas ${entry.buyPrice}).` };
  }

  if (entry.category === 'seed') {
    const discoveredSeeds = state.discoveredSeeds.includes(entry.id)
      ? state.discoveredSeeds
      : [...state.discoveredSeeds, entry.id];
    return checkAndCompleteQuests({
      ...state,
      coins: state.coins - entry.buyPrice,
      discoveredSeeds,
      seedsInventory: addCount(state.seedsInventory, entry.id, 1),
      dialogue: `Compraste ${entry.name}.`,
    });
  }
  if (entry.category === 'solution') {
    return checkAndCompleteQuests({
      ...state,
      coins: state.coins - entry.buyPrice,
      solutionsInventory: addCount(state.solutionsInventory, entry.id, 1),
      dialogue: `Compraste ${entry.name}.`,
    });
  }
  return {
    ...state,
    coins: state.coins - entry.buyPrice,
    itemsInventory: addCount(state.itemsInventory, entry.id, 1),
    dialogue: `Compraste ${entry.name}.`,
  };
}

export function sellToShop(
  state: MonsterSeedGameState,
  category: 'item' | 'seed' | 'solution',
  id: string,
): MonsterSeedGameState {
  if (category === 'item') {
    const def = getItemDef(id);
    const nextInv = removeCount(state.itemsInventory, id, 1);
    if (!def || !nextInv) return state;
    return {
      ...state,
      coins: state.coins + def.sellPrice,
      itemsInventory: nextInv,
      dialogue: `Vendiste ${def.name} (+${def.sellPrice} oro).`,
    };
  }
  if (category === 'seed') {
    const def = getSeedDef(id);
    const nextInv = removeCount(state.seedsInventory, id, 1);
    if (!def || !nextInv) return state;
    return {
      ...state,
      coins: state.coins + def.sellPrice,
      seedsInventory: nextInv,
      dialogue: `Vendiste ${def.name} (+${def.sellPrice} oro).`,
    };
  }
  const def = getSolutionDef(id);
  const nextInv = removeCount(state.solutionsInventory, id, 1);
  if (!def || !nextInv) return state;
  return {
    ...state,
    coins: state.coins + def.sellPrice,
    solutionsInventory: nextInv,
    dialogue: `Vendiste ${def.name} (+${def.sellPrice} oro).`,
  };
}

export function useWorldItem(state: MonsterSeedGameState, itemId: string, monsterId?: string): MonsterSeedGameState {
  const def = getItemDef(itemId);
  const nextInv = removeCount(state.itemsInventory, itemId, 1);
  if (!def || !nextInv) return state;

  if (!monsterId) {
    // Use on summoner
    return {
      ...state,
      itemsInventory: nextInv,
      summonerHp: def.effect === 'heal_hp' ? Math.min(state.summonerMaxHp, state.summonerHp + def.power) : state.summonerHp,
      summonerMp: def.effect === 'heal_mp' ? Math.min(state.summonerMaxMp, state.summonerMp + def.power) : state.summonerMp,
      dialogue: `Usaste ${def.name} sobre el Invocador.`,
    };
  }

  return {
    ...state,
    itemsInventory: nextInv,
    monsters: state.monsters.map((m) => {
      if (m.id !== monsterId || m.isDead) return m;
      if (def.effect === 'heal_hp') return { ...m, hp: Math.min(m.maxHp, m.hp + def.power) };
      if (def.effect === 'heal_mp') return { ...m, mp: Math.min(m.maxMp, m.mp + def.power) };
      return m;
    }),
    dialogue: `Usaste ${def.name}.`,
  };
}

export function getArenaEncounter(arenaWins: number): CombatEncounterConfig {
  const arenaEncounters = encountersData.arenaEncounters as Array<{
    encounterId: string;
    title: string;
    isArenaBattle: boolean;
    condition: string;
    enemyMonsters: {
      speciesId: string;
      name: string;
      level: number;
      gx: number;
      gz: number;
      order?: import('../combat/types').TacticalOrder;
    }[];
    rewardCoins: number;
    rewardXp: number;
    rewardSeedId?: string;
    rewardSolutionId?: string;
    unlocksZone?: 'senda_bosque';
  }>;

  const match = arenaEncounters.find((e) => {
    if (e.condition === 'arenaWins >= 1') return arenaWins >= 1;
    if (e.condition === 'arenaWins < 1') return arenaWins < 1;
    return false;
  });

  if (!match) {
    // Fallback al primer encuentro de arena disponible
    const fallback = arenaEncounters[0];
    return {
      encounterId: fallback.encounterId,
      title: fallback.title,
      isArenaBattle: fallback.isArenaBattle,
      enemyMonsters: fallback.enemyMonsters,
      rewardCoins: fallback.rewardCoins,
      rewardXp: fallback.rewardXp,
      rewardSeedId: fallback.rewardSeedId,
      rewardSolutionId: fallback.rewardSolutionId,
      unlocksZone: fallback.unlocksZone,
    };
  }

  return {
    encounterId: match.encounterId,
    title: match.title,
    isArenaBattle: match.isArenaBattle,
    enemyMonsters: match.enemyMonsters,
    rewardCoins: match.rewardCoins,
    rewardXp: match.rewardXp,
    rewardSeedId: match.rewardSeedId,
    rewardSolutionId: match.rewardSolutionId,
    unlocksZone: match.unlocksZone,
  };
}

export function moveCombatCursor(
  cursor: { gx: number; gz: number },
  dx: number,
  dz: number,
  width: number,
  height: number,
): { gx: number; gz: number } {
  return {
    gx: Math.max(0, Math.min(width - 1, cursor.gx + dx)),
    gz: Math.max(0, Math.min(height - 1, cursor.gz + dz)),
  };
}

export function beginEncounter(state: MonsterSeedGameState, encounter: CombatEncounterConfig): MonsterSeedGameState {
  const combatState = createTacticalCombat({
    encounter,
    summonerLevel: state.summonerLevel,
    summonerHp: state.summonerHp,
    summonerMaxHp: state.summonerMaxHp,
    summonerMp: state.summonerMp,
    summonerMaxMp: state.summonerMaxMp,
    permadeathEnabled: state.permadeathEnabled,
    rngSeed: (state.seed + state.day * 101 + state.arenaWins * 37) >>> 0,
  });

  return {
    ...state,
    screen: 'combat',
    activeModal: 'none',
    combatState,
    combatUiMode: 'idle',
    selectedSummonMonsterId: null,
    selectedItemId: null,
    inspectedUnitId: 'player_summoner',
    combatCursor: { gx: 1, gz: 3 },
    dialogue: null,
  };
}

export function stepCombatAiIfNeeded(state: MonsterSeedGameState): MonsterSeedGameState {
  if (!state.combatState || state.combatState.isOver) return state;
  const active = getActiveUnit(state.combatState);
  if (!active || active.isSummoner) return state;
  const nextCs = executeActiveMonsterAITurn(state.combatState, state.monsters);
  return { ...state, combatState: nextCs };
}

export function performCombatTileAction(state: MonsterSeedGameState, gx: number, gz: number): MonsterSeedGameState {
  if (!state.combatState || state.combatState.isOver) return state;
  const cs = state.combatState;
  const active = getActiveUnit(cs);
  if (!active || !active.isSummoner) return state;

  const cursor = { gx, gz };

  if (state.combatUiMode === 'move') {
    const nextCs = summonerMove(cs, gx, gz);
    return { ...state, combatState: nextCs, combatUiMode: 'idle', combatCursor: cursor };
  }

  if (state.combatUiMode === 'attack') {
    const enemy = cs.units.find((u) => u.alive && u.team === 'enemy' && u.gx === gx && u.gz === gz);
    if (enemy) {
      const nextCs = summonerAttack(cs, enemy.unitId);
      return { ...state, combatState: nextCs, combatUiMode: 'idle', combatCursor: cursor };
    }
  }

  if (state.combatUiMode === 'summon' && state.selectedSummonMonsterId) {
    const monster = state.monsters.find((m) => m.id === state.selectedSummonMonsterId && !m.isDead);
    if (monster) {
      const nextCs = summonerSummonMonster(cs, monster, gx, gz);
      return {
        ...state,
        combatState: nextCs,
        combatUiMode: 'idle',
        selectedSummonMonsterId: null,
        combatCursor: cursor,
      };
    }
  }

  if (state.combatUiMode === 'item' && state.selectedItemId) {
    const ally = cs.units.find((u) => u.alive && u.team === 'player' && u.gx === gx && u.gz === gz);
    if (ally) {
      const res = summonerUseItem(cs, state.selectedItemId, ally.unitId);
      if (res.used) {
        const nextInv = removeCount(state.itemsInventory, state.selectedItemId, 1) ?? state.itemsInventory;
        return {
          ...state,
          itemsInventory: nextInv,
          combatState: res.state,
          combatUiMode: 'idle',
          selectedItemId: null,
          combatCursor: cursor,
        };
      }
    }
  }

  if (state.combatUiMode === 'recover') {
    const allyMonster = cs.units.find(
      (u) => u.alive && u.team === 'player' && !u.isSummoner && u.gx === gx && u.gz === gz,
    );
    if (allyMonster) {
      const nextCs = summonerRecoverMonster(cs, allyMonster.unitId);
      return { ...state, combatState: nextCs, combatUiMode: 'idle', combatCursor: cursor };
    }
  }

  // Inspect unit at clicked tile
  const unitAtTile = cs.units.find((u) => u.alive && u.gx === gx && u.gz === gz);
  if (unitAtTile) {
    return { ...state, inspectedUnitId: unitAtTile.unitId, combatCursor: cursor };
  }

  return { ...state, combatCursor: cursor };
}

export function performCombatOrder(state: MonsterSeedGameState, order: TacticalOrder): MonsterSeedGameState {
  if (!state.combatState || state.combatState.isOver) return state;
  return {
    ...state,
    combatState: summonerGiveOrder(state.combatState, order),
  };
}

export function endSummonerTurn(state: MonsterSeedGameState): MonsterSeedGameState {
  if (!state.combatState || state.combatState.isOver) return state;
  let nextCs = advanceTurn(state.combatState, state.monsters);
  return {
    ...state,
    combatState: nextCs,
    combatUiMode: 'idle',
  };
}

export function finalizeCombatOutcome(state: MonsterSeedGameState): MonsterSeedGameState {
  const cs = state.combatState;
  if (!cs || !cs.isOver) return state;

  const victory = cs.winner === 'player';

  // Sync surviving HP/MP back & apply permadeath if enabled
  const deadSet = new Set(cs.deadPlayerMonsterIds);
  let monsters = state.monsters.map((m) => {
    const onField = cs.units.find((u) => u.sourceMonsterId === m.id);
    const recovered = cs.recoveredUnitVitals[m.id];
    if (deadSet.has(m.id)) {
      if (cs.permadeathEnabled) {
        return { ...m, hp: 0, inActiveSquad: false, isDead: true };
      }
      return { ...m, hp: 1 };
    }
    let updated = {
      ...m,
      hp: onField ? Math.max(1, onField.hp) : recovered ? Math.max(1, recovered.hp) : m.hp,
      mp: onField ? onField.mp : recovered ? recovered.mp : m.mp,
    };
    if (victory && cs.summonedMonsterIdsUsed.includes(m.id)) {
      updated = grantMonsterExperience(updated, cs.rewardXp).monster;
    }
    return updated;
  });

  const summonerUnit = cs.units.find((u) => u.isSummoner);
  const nextSummonerXp = victory ? state.summonerXp + cs.rewardXp : state.summonerXp;
  const leveledUpSummoner = Math.floor(nextSummonerXp / 120) + 1;
  const nextLevel = Math.max(state.summonerLevel, leveledUpSummoner);
  const maxHp = 95 + (nextLevel - 1) * 8;
  const maxMp = 24 + (nextLevel - 1) * 3;

  let seedsInventory = { ...state.seedsInventory };
  let solutionsInventory = { ...state.solutionsInventory };
  let discoveredSeeds = [...state.discoveredSeeds];
  let unlockedZones = [...state.unlockedZones];
  let defeatedEnemies = [...state.defeatedEnemies];

  if (victory) {
    if (cs.rewardSeedId) {
      seedsInventory = addCount(seedsInventory, cs.rewardSeedId, 1);
      if (!discoveredSeeds.includes(cs.rewardSeedId)) discoveredSeeds.push(cs.rewardSeedId);
    }
    if (cs.rewardSolutionId) {
      solutionsInventory = addCount(solutionsInventory, cs.rewardSolutionId, 1);
    }
    if (cs.unlocksZone && !unlockedZones.includes(cs.unlocksZone)) {
      unlockedZones.push(cs.unlocksZone);
    }
    if (!cs.isArenaBattle && !defeatedEnemies.includes(cs.encounterId)) {
      defeatedEnemies.push(cs.encounterId);
    }
  }

  const nextState = checkAndCompleteQuests({
    ...state,
    screen: 'playing',
    activeModal: 'none',
    combatState: null,
    combatUiMode: 'idle',
    coins: victory ? state.coins + cs.rewardCoins : state.coins,
    summonerXp: nextSummonerXp,
    summonerLevel: nextLevel,
    summonerMaxHp: maxHp,
    summonerMaxMp: maxMp,
    summonerHp: victory ? Math.max(25, summonerUnit?.hp ?? maxHp) : Math.max(30, Math.round(maxHp * 0.5)),
    summonerMp: victory ? Math.max(10, summonerUnit?.mp ?? maxMp) : maxMp,
    arenaWins: victory && cs.isArenaBattle ? state.arenaWins + 1 : state.arenaWins,
    monsters,
    seedsInventory,
    solutionsInventory,
    discoveredSeeds,
    unlockedZones,
    defeatedEnemies,
    dialogue: victory
      ? `¡Batalla ganada! +${cs.rewardCoins} oro y +${cs.rewardXp} EXP.`
      : 'Regresaste al pueblo para recuperarte.',
  });

  return nextState;
}
