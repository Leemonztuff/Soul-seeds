import { executeIncubation } from '../incubation/IncubationSystem';
import { getSeedDef } from '../incubation/SeedDatabase';
import { getSolutionDef } from '../incubation/SolutionDatabase';
import { executeEvolution } from '../monsters/EvolutionSystem';
import { getMonsterSpecies } from '../monsters/MonsterDatabase';
import { grantMonsterExperience } from '../monsters/MonsterStats';
import { addCount, getItemDef, getShopCatalog, removeCount } from '../progression/InventorySystem';
import {
  trainMonsterStats,
  unlockNextMonsterSkill,
  upgradeSkillCompetency,
  type TrainingFocus,
} from '../progression/TrainingSystem';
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
import type { ContinentId, ZoneId } from './SaveManager';
import {
  recordBattleVictoryEntry,
  recordIncubationEntry,
  recordItemDiscovered,
  recordSeedDiscovered,
  recordSkillsDiscovered,
  recordSolutionDiscovered,
  recordSpeciesSeen,
  recordZoneVisited,
} from '../progression/EncyclopediaSystem';
import {
  computeClockAdvance,
  getAbsoluteGameHours,
  getDayPhaseInfo,
  getDayPhaseTransitionMessage,
  getNextRestTarget,
} from '../game/dayNight';
import { WILD_RESPAWN_GAME_HOURS } from '../game/wildSpawns';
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
    } else if (
      q.id === 'q_voyage_solsticio' &&
      (state.currentContinent === 'archipielago_solsticio' ||
        state.encyclopedia.discoveredZones.includes('puerto_brisa'))
    ) {
      shouldComplete = true;
    } else if (
      q.id === 'q_citadel_arena' &&
      state.defeatedEnemies.includes('arena_solsticio_citadel')
    ) {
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

export function travelByBoat(
  state: MonsterSeedGameState,
  destinationContinent: ContinentId,
  landingPos: { x: number; z: number },
  landingZone: ZoneId,
): MonsterSeedGameState {
  const newZones: ZoneId[] =
    destinationContinent === 'archipielago_solsticio'
      ? ['puerto_brisa', 'selva_cristal', 'meseta_basalto', 'ciudadela_sol']
      : ['pueblo_central', 'pradera_rio'];
  const unlockedZones = [...state.unlockedZones];
  for (const z of newZones) {
    if (!unlockedZones.includes(z)) unlockedZones.push(z);
  }
  const encyclopedia = recordZoneVisited(state.encyclopedia, landingZone);
  const destinationLabel =
    destinationContinent === 'archipielago_solsticio'
      ? 'Puerto Brisa (Continente Solsticio)'
      : 'Muelle del Valle Inicial';

  return checkAndCompleteQuests({
    ...state,
    currentContinent: destinationContinent,
    currentZone: landingZone,
    playerPos: { ...landingPos },
    unlockedZones,
    encyclopedia,
    nearbyPoi: null,
    dialogue: `¡Desembarcaste en ${destinationLabel}!`,
  });
}

export function healPartyAtSanctuary(state: MonsterSeedGameState): MonsterSeedGameState {
  return {
    ...state,
    summonerHp: state.summonerMaxHp,
    summonerMp: state.summonerMaxMp,
    monsters: state.monsters.map((m) =>
      m.isDead ? m : { ...m, hp: m.maxHp, mp: m.maxMp },
    ),
    dialogue: 'La brisa curativa del puerto restauró por completo al Invocador y su equipo.',
  };
}

export function advanceGameClock(state: MonsterSeedGameState, deltaHours: number): {
  state: MonsterSeedGameState;
  phaseChanged: boolean;
} {
  if (deltaHours <= 0) return { state, phaseChanged: false };
  const prevPhase = getDayPhaseInfo(state.timeHours).phase;
  const next = computeClockAdvance(state.day, state.timeHours, deltaHours);
  const nextPhase = getDayPhaseInfo(next.timeHours).phase;
  const phaseChanged = prevPhase !== nextPhase;
  const absNow = getAbsoluteGameHours(next.day, next.timeHours);

  // Prune expired wild cooldowns once their respawn window has elapsed
  let nextCooldowns = state.wildCooldownUntilHours;
  for (const [k, until] of Object.entries(state.wildCooldownUntilHours)) {
    if (absNow >= until) {
      if (nextCooldowns === state.wildCooldownUntilHours) {
        nextCooldowns = { ...state.wildCooldownUntilHours };
      }
      delete nextCooldowns[k];
    }
  }

  return {
    state: {
      ...state,
      day: next.day,
      timeHours: next.timeHours,
      wildCooldownUntilHours: nextCooldowns,
      dialogue: phaseChanged ? getDayPhaseTransitionMessage(nextPhase) : state.dialogue,
    },
    phaseChanged,
  };
}

export function restToNextDayPhase(
  state: MonsterSeedGameState,
  locationLabel = 'la fogata del claro',
): MonsterSeedGameState {
  const { nextDay, targetHours, targetLabel } = getNextRestTarget(state.day, state.timeHours);
  const absTarget = getAbsoluteGameHours(nextDay, targetHours);

  const nextCooldowns: Record<string, number> = {};
  for (const [k, until] of Object.entries(state.wildCooldownUntilHours)) {
    if (absTarget < until) nextCooldowns[k] = until;
  }

  const nextSummonerHp = Math.min(state.summonerMaxHp, state.summonerHp + Math.round(state.summonerMaxHp * 0.45));
  const nextSummonerMp = Math.min(state.summonerMaxMp, state.summonerMp + Math.round(state.summonerMaxMp * 0.6));

  return {
    ...state,
    day: nextDay,
    timeHours: targetHours,
    summonerHp: nextSummonerHp,
    summonerMp: nextSummonerMp,
    monsters: state.monsters.map((m) =>
      m.isDead
        ? m
        : {
            ...m,
            hp: Math.min(m.maxHp, m.hp + Math.max(4, Math.round(m.maxHp * 0.4))),
            mp: Math.min(m.maxMp, m.mp + Math.max(2, Math.round(m.maxMp * 0.5))),
          },
    ),
    wildCooldownUntilHours: nextCooldowns,
    dialogue: `Descansaste en ${locationLabel} hasta el ${targetLabel} (Día ${nextDay}).`,
  };
}

export function markWildSpeciesSeen(state: MonsterSeedGameState, speciesId: string): MonsterSeedGameState {
  const nextEnc = recordSpeciesSeen(state.encyclopedia, [speciesId]);
  if (nextEnc === state.encyclopedia) return state;
  return { ...state, encyclopedia: nextEnc };
}

export function markZoneVisited(state: MonsterSeedGameState, zone: ZoneId): MonsterSeedGameState {
  const nextEnc = recordZoneVisited(state.encyclopedia, zone);
  if (nextEnc === state.encyclopedia) return state;
  return { ...state, encyclopedia: nextEnc };
}

export function collectWorldPickup(
  state: MonsterSeedGameState,
  kind: 'seed' | 'solution' | 'item',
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
      encyclopedia: recordSeedDiscovered(state.encyclopedia, itemId),
      gatheredWorldSeeds: state.gatheredWorldSeeds + 1,
      seedsInventory: addCount(state.seedsInventory, itemId, 1),
      dialogue: `¡Semilla obtenida: ${name}!`,
    });
  }
  if (kind === 'item') {
    return {
      ...state,
      encyclopedia: recordItemDiscovered(state.encyclopedia, itemId),
      itemsInventory: addCount(state.itemsInventory, itemId, 1),
      dialogue: `¡Objeto obtenido: ${name}!`,
    };
  }
  return checkAndCompleteQuests({
    ...state,
    encyclopedia: recordSolutionDiscovered(state.encyclopedia, itemId),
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

  const encyclopedia = recordIncubationEntry(state.encyclopedia, {
    seedId,
    temperature,
    solutionIds,
    speciesId: hatchedMonster.speciesId,
    skillIds: hatchedMonster.skills,
    mutated: outcome.mutated,
  });

  const nextState = checkAndCompleteQuests({
    ...state,
    coins: state.coins - seed.incubationCost,
    seedsInventory: nextSeeds,
    solutionsInventory: nextSolutions,
    monsters: [...state.monsters, hatchedMonster],
    encyclopedia,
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
    encyclopedia: recordSkillsDiscovered(state.encyclopedia, outcome.monster.skills),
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
      encyclopedia: recordSeedDiscovered(state.encyclopedia, entry.id),
      seedsInventory: addCount(state.seedsInventory, entry.id, 1),
      dialogue: `Compraste ${entry.name}.`,
    });
  }
  if (entry.category === 'solution') {
    return checkAndCompleteQuests({
      ...state,
      coins: state.coins - entry.buyPrice,
      encyclopedia: recordSolutionDiscovered(state.encyclopedia, entry.id),
      solutionsInventory: addCount(state.solutionsInventory, entry.id, 1),
      dialogue: `Compraste ${entry.name}.`,
    });
  }
  return {
    ...state,
    coins: state.coins - entry.buyPrice,
    encyclopedia: recordItemDiscovered(state.encyclopedia, entry.id),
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

  const isWorldCapable =
    def.effect === 'heal_hp' ||
    def.effect === 'heal_mp' ||
    def.effect === 'heal_both' ||
    def.effect === 'grant_xp';
  if (!isWorldCapable) {
    return { ...state, dialogue: `${def.name} solo puede usarse en combate táctico.` };
  }

  if (!monsterId) {
    if (def.effect === 'grant_xp') {
      return { ...state, dialogue: `Selecciona un monstruo aliado para darle ${def.name}.` };
    }
    const mpBonus = def.effect === 'heal_mp' ? def.power : def.effect === 'heal_both' ? (def.mpPower ?? 12) : 0;
    const hpBonus = def.effect === 'heal_hp' || def.effect === 'heal_both' ? def.power : 0;
    return {
      ...state,
      encyclopedia: recordItemDiscovered(state.encyclopedia, itemId),
      itemsInventory: nextInv,
      summonerHp: Math.min(state.summonerMaxHp, state.summonerHp + hpBonus),
      summonerMp: Math.min(state.summonerMaxMp, state.summonerMp + mpBonus),
      dialogue: `Usaste ${def.name} sobre el Invocador.`,
    };
  }

  const target = state.monsters.find((m) => m.id === monsterId && !m.isDead);
  if (!target) {
    return { ...state, dialogue: 'El monstruo elegido no está disponible.' };
  }

  let leveledUp = false;
  const monsters = state.monsters.map((m) => {
    if (m.id !== monsterId || m.isDead) return m;
    if (def.effect === 'heal_hp') return { ...m, hp: Math.min(m.maxHp, m.hp + def.power) };
    if (def.effect === 'heal_mp') return { ...m, mp: Math.min(m.maxMp, m.mp + def.power) };
    if (def.effect === 'heal_both') {
      return {
        ...m,
        hp: Math.min(m.maxHp, m.hp + def.power),
        mp: Math.min(m.maxMp, m.mp + (def.mpPower ?? 12)),
      };
    }
    const xpRes = grantMonsterExperience(m, def.power);
    leveledUp = xpRes.leveledUp;
    return xpRes.monster;
  });

  return {
    ...state,
    encyclopedia: recordItemDiscovered(state.encyclopedia, itemId),
    itemsInventory: nextInv,
    monsters,
    dialogue:
      def.effect === 'grant_xp'
        ? leveledUp
          ? `¡${target.name} ganó ${def.power} EXP y subió de nivel!`
          : `${target.name} ganó +${def.power} EXP gracias a ${def.name}.`
        : `Usaste ${def.name} en ${target.name}.`,
  };
}

export function getArenaEncounter(arenaWins: number): CombatEncounterConfig {
  if (arenaWins >= 2) {
    return {
      encounterId: 'arena_bramble_3',
      title: 'Gran Torneo · Élite de Bramble',
      isArenaBattle: true,
      enemyMonsters: [
        { speciesId: 'forgebeetle', name: 'Escarabajo Forja Real', level: 4, gx: 6, gz: 1, order: 'defend' },
        { speciesId: 'tidalwyrm', name: 'Sierpe Abisal', level: 4, gx: 7, gz: 3, order: 'focus_target' },
        { speciesId: 'auradrake', name: 'Draco Áureo Campeón', level: 4, gx: 8, gz: 5, order: 'attack' },
      ],
      rewardCoins: 175,
      rewardXp: 200,
      rewardSeedId: 'seed_ignis_phoenix',
      rewardSolutionId: 'sol_elemental',
    };
  }
  if (arenaWins >= 1) {
    return {
      encounterId: 'arena_bramble_2',
      title: 'Revancha Arena · Campeón Bramble',
      isArenaBattle: true,
      enemyMonsters: [
        { speciesId: 'stoneclaw', name: 'Stoneclaw Campeón', level: 3, gx: 6, gz: 2, order: 'defend' },
        { speciesId: 'thornbeast', name: 'Thornbeast Alfa', level: 3, gx: 7, gz: 4, order: 'attack' },
        { speciesId: 'wispkin', name: 'Wispkin Arcano', level: 2, gx: 8, gz: 3, order: 'focus_target' },
      ],
      rewardCoins: 110,
      rewardXp: 130,
      rewardSeedId: 'seed_ignis_solar',
      rewardSolutionId: 'sol_mental',
    };
  }
  return {
    encounterId: 'arena_bramble_1',
    title: 'Arena del Pueblo · Capitán Bramble',
    isArenaBattle: true,
    enemyMonsters: [
      { speciesId: 'aquafin', name: 'Aquafin', level: 1, gx: 7, gz: 2, order: 'attack' },
      { speciesId: 'mossback', name: 'Mossback', level: 1, gx: 7, gz: 4, order: 'advance' },
    ],
    rewardCoins: 65,
    rewardXp: 90,
    rewardSeedId: 'seed_aqua_dew',
    rewardSolutionId: 'sol_elemental',
    unlocksZone: 'senda_bosque',
  };
}

export function getSolsticioArenaEncounter(): CombatEncounterConfig {
  return {
    encounterId: 'arena_solsticio_citadel',
    title: 'Gran Arena del Sol · Maestra Solis',
    isArenaBattle: true,
    enemyMonsters: [
      { speciesId: 'basaltusk', name: 'Basaltusk Guardián', level: 4, gx: 6, gz: 1, order: 'defend' },
      { speciesId: 'lampdjinn', name: 'Genio Ámbar', level: 4, gx: 7, gz: 3, order: 'focus_target' },
      { speciesId: 'suncrest', name: 'Cresta Solar', level: 5, gx: 8, gz: 5, order: 'attack' },
    ],
    rewardCoins: 240,
    rewardXp: 260,
    rewardSeedId: 'seed_ignis_phoenix',
    rewardSolutionId: 'sol_elemental',
  };
}

export function getMirrorSummonerEncounter(): CombatEncounterConfig {
  return {
    encounterId: 'arena_mirror_summoner',
    title: 'Desafío del Espejo de Invocadores · Sombra Espejo',
    isArenaBattle: true,
    enemyMonsters: [
      { speciesId: 'lamia', name: 'Sombra Lamia', level: 6, gx: 6, gz: 2, order: 'focus_target' },
      { speciesId: 'cinderwyrm', name: 'Sombra Sierpe', level: 6, gx: 7, gz: 4, order: 'attack' },
      { speciesId: 'stoneclaw', name: 'Sombra Titán', level: 6, gx: 8, gz: 3, order: 'defend' },
    ],
    rewardCoins: 400,
    rewardXp: 500,
    rewardSeedId: 'seed_ignis_phoenix',
    rewardSolutionId: 'sol_mental',
  };
}

export function evolveMonsterAction(state: MonsterSeedGameState, monsterId: string): MonsterSeedGameState {
  const monster = state.monsters.find((m) => m.id === monsterId);
  if (!monster) return state;
  const res = executeEvolution(monster);
  if (!res.success || !res.monster) {
    return { ...state, dialogue: res.error ?? 'No se pudo evolucionar al monstruo.' };
  }
  return {
    ...state,
    dialogue: `¡Evolución exitosa! ${monster.name} ha evolucionado en ${getMonsterSpecies(res.monster.speciesId)?.name ?? res.monster.speciesId}!`,
    monsters: state.monsters.map((m) => (m.id === monsterId ? res.monster! : m)),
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

  const enemySpeciesIds = encounter.enemyMonsters.map((e) => e.speciesId);
  const unitSkillIds = combatState.units.flatMap((u) => u.skills);
  let nextEnc = recordSpeciesSeen(state.encyclopedia, enemySpeciesIds);
  nextEnc = recordSkillsDiscovered(nextEnc, unitSkillIds);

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
    encyclopedia: nextEnc,
    dialogue: null,
  };
}

export function stepCombatAiIfNeeded(state: MonsterSeedGameState): MonsterSeedGameState {
  if (!state.combatState || state.combatState.isOver) return state;
  const active = getActiveUnit(state.combatState);
  if (!active || active.isSummoner) return state;
  const nextCs = executeActiveMonsterAITurn(state.combatState, state.monsters);
  const usedSkill = nextCs.lastEvent?.skillId;
  const nextEnc = usedSkill
    ? recordSkillsDiscovered(state.encyclopedia, [usedSkill])
    : state.encyclopedia;
  return { ...state, combatState: nextCs, encyclopedia: nextEnc };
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
        encyclopedia: recordSkillsDiscovered(state.encyclopedia, monster.skills),
      };
    }
  }

  if (state.combatUiMode === 'item' && state.selectedItemId) {
    const itDef = getItemDef(state.selectedItemId);
    const targetTeam = itDef?.effect === 'damage_enemy' ? 'enemy' : 'player';
    const unitTarget = cs.units.find((u) => u.alive && u.team === targetTeam && u.gx === gx && u.gz === gz);
    if (unitTarget) {
      const res = summonerUseItem(cs, state.selectedItemId, unitTarget.unitId);
      if (res.used) {
        const nextInv = removeCount(state.itemsInventory, state.selectedItemId, 1) ?? state.itemsInventory;
        return {
          ...state,
          itemsInventory: nextInv,
          combatState: res.state,
          combatUiMode: 'idle',
          selectedItemId: null,
          combatCursor: cursor,
          encyclopedia: recordItemDiscovered(state.encyclopedia, state.selectedItemId),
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
  let wildCooldownUntilHours = { ...state.wildCooldownUntilHours };

  let nextEnc = state.encyclopedia;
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
    if (cs.isArenaBattle) {
      if (cs.encounterId === 'arena_solsticio_citadel' && !defeatedEnemies.includes(cs.encounterId)) {
        defeatedEnemies.push(cs.encounterId);
      }
    } else {
      // Wild patrols respawn after WILD_RESPAWN_GAME_HOURS in-game rather than vanishing forever
      wildCooldownUntilHours[cs.encounterId] =
        getAbsoluteGameHours(state.day, state.timeHours) + WILD_RESPAWN_GAME_HOURS;
    }
    const enemySpeciesIds = cs.units
      .filter((u) => u.team === 'enemy' && !u.isSummoner)
      .map((u) => u.speciesId);
    nextEnc = recordBattleVictoryEntry(nextEnc, {
      enemySpeciesIds,
      rewardSeedId: cs.rewardSeedId,
      rewardSolutionId: cs.rewardSolutionId,
      unlockedZone: cs.unlocksZone,
    });
  }
  nextEnc = recordSkillsDiscovered(
    nextEnc,
    monsters.flatMap((m) => m.skills),
  );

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
    wildCooldownUntilHours,
    encyclopedia: nextEnc,
    dialogue: victory
      ? `¡Batalla ganada! +${cs.rewardCoins} oro y +${cs.rewardXp} EXP.`
      : 'Regresaste al pueblo para recuperarte.',
  });

  return nextState;
}
