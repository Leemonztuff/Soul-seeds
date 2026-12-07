import { getMonsterSpecies, getSkillDef } from '../monsters/MonsterDatabase';
import { createMonsterInstance } from '../monsters/MonsterFactory';
import { computeSummonDelayTurns, getElementEffectiveness } from '../monsters/MonsterStats';
import type { MonsterInstance } from '../monsters/types';
import { getItemDef } from '../progression/InventorySystem';
import { decideMonsterAction } from './CombatAI';
import { createArenaGrid, getReachableTiles, getTileAt, isTileOccupied, manhattanDist } from './CombatGrid';
import { calculateSkillEffect, nextDeterministicRand } from './DamageSystem';
import { buildTurnOrder } from './TurnSystem';
import type {
  CombatEncounterConfig,
  CombatUnit,
  CombatVisualEvent,
  SummonQueueEntry,
  TacticalCombatState,
  TacticalOrder,
} from './types';

export const SUMMON_LIMIT_PER_SIDE = 3;

function makeCombatEvent(
  state: TacticalCombatState,
  payload: Omit<CombatVisualEvent, 'seq'>,
): CombatVisualEvent {
  return {
    seq: (state.lastEvent?.seq ?? 0) + 1,
    ...payload,
  };
}

function monsterToCombatUnit(
  m: MonsterInstance,
  team: 'player' | 'enemy',
  gx: number,
  gz: number,
  order: TacticalOrder = 'attack',
): CombatUnit {
  return {
    unitId: `${team}_${m.id}`,
    sourceMonsterId: m.id,
    speciesId: m.speciesId,
    isSummoner: false,
    team,
    name: m.name,
    family: m.family,
    element: m.element,
    archetype: m.archetype,
    paletteColors: [...m.paletteColors],
    mutation: m.incubationHistory.mutation ? { ...m.incubationHistory.mutation } : null,
    gx,
    gz,
    hp: m.hp,
    maxHp: m.maxHp,
    mp: m.mp,
    maxMp: m.maxMp,
    physicalAttack: m.physicalAttack,
    physicalDefense: m.physicalDefense,
    mentalDefense: m.mentalDefense,
    agility: m.agility,
    actionPower: m.actionPower,
    elementalPower: m.elementalPower,
    moveBudget: m.agility >= 16 ? 3 : 2,
    hasMoved: false,
    hasActed: false,
    behavior: { ...m.behavior },
    order,
    skills: [...m.skills],
    competencies: { ...m.competencies },
    statuses: [],
    alive: true,
    obedienceBonus: 0,
  };
}

export function createTacticalCombat(params: {
  encounter: CombatEncounterConfig;
  summonerLevel: number;
  summonerHp: number;
  summonerMaxHp: number;
  summonerMp: number;
  summonerMaxMp: number;
  permadeathEnabled: boolean;
  rngSeed: number;
}): TacticalCombatState {
  const { encounter } = params;
  const grid = createArenaGrid(params.rngSeed);

  const summonerUnit: CombatUnit = {
    unitId: 'player_summoner',
    sourceMonsterId: null,
    speciesId: 'summoner',
    isSummoner: true,
    team: 'player',
    name: 'Invocador',
    family: 'summoner',
    element: 'normal',
    archetype: 'summoner',
    paletteColors: [24, 32, 18],
    mutation: null,
    gx: 1,
    gz: 3,
    hp: Math.max(10, params.summonerHp),
    maxHp: Math.max(40, params.summonerMaxHp),
    mp: params.summonerMp,
    maxMp: params.summonerMaxMp,
    physicalAttack: 11 + params.summonerLevel * 2,
    physicalDefense: 11 + params.summonerLevel,
    mentalDefense: 12 + params.summonerLevel,
    agility: 20 + params.summonerLevel,
    actionPower: 15,
    elementalPower: 12 + params.summonerLevel,
    moveBudget: 3,
    hasMoved: false,
    hasActed: false,
    behavior: {
      willToFight: 100,
      summonSpeed: 100,
      obedience: 100,
      aggressiveness: 50,
      defensiveness: 50,
    },
    order: 'attack',
    skills: ['sk_strike'],
    competencies: { sk_strike: 1 },
    statuses: [],
    alive: true,
    obedienceBonus: 0,
  };

  const units: CombatUnit[] = [summonerUnit];

  encounter.enemyMonsters.forEach((em, idx) => {
    const species = getMonsterSpecies(em.speciesId) ?? getMonsterSpecies('pyrohorn')!;
    const inst = createMonsterInstance({
      speciesId: species.id,
      customName: em.name,
      level: em.level,
      idOverride: `enemy_${idx}_${em.speciesId}`,
      incubationHistory: {
        seedId: 'wild',
        seedName: 'Salvaje',
        temperature: 5,
        solutionsUsed: [],
        rngSeed: params.rngSeed + idx * 19,
        incubatedAtDay: 1,
        mutation: {
          occurred: false,
          variantName: null,
          statBoostSummary: 'Salvaje',
          grantedSkillId: null,
          colorTintIndex: null,
        },
      },
    });
    units.push(monsterToCombatUnit(inst, 'enemy', em.gx, em.gz, em.order ?? 'attack'));
  });

  const turnQueue = buildTurnOrder(units);
  const activeUnitId = turnQueue[0] ?? null;

  return {
    encounterId: encounter.encounterId,
    title: encounter.title,
    isArenaBattle: encounter.isArenaBattle,
    gridWidth: grid.width,
    gridHeight: grid.height,
    tiles: grid.tiles,
    units,
    turnQueue,
    activeUnitId,
    round: 1,
    summonLimitPerSide: SUMMON_LIMIT_PER_SIDE,
    summonQueue: [],
    summonedMonsterIdsUsed: [],
    recoveredUnitVitals: {},
    deadPlayerMonsterIds: [],
    selectedOrder: 'attack',
    permadeathEnabled: params.permadeathEnabled,
    rngState: params.rngSeed,
    log: [`¡Combate táctico: ${encounter.title}!`, 'Mueve al Invocador o invoca tus monstruos en casillas adyacentes.'],
    isOver: false,
    winner: null,
    rewardCoins: encounter.rewardCoins,
    rewardXp: encounter.rewardXp,
    rewardSeedId: encounter.rewardSeedId,
    rewardSolutionId: encounter.rewardSolutionId,
    unlocksZone: encounter.unlocksZone,
  };
}

export function getActiveUnit(state: TacticalCombatState): CombatUnit | undefined {
  if (!state.activeUnitId) return undefined;
  return state.units.find((u) => u.unitId === state.activeUnitId && u.alive);
}

export function countSideMonsters(state: TacticalCombatState, team: 'player' | 'enemy'): number {
  const onField = state.units.filter((u) => u.alive && !u.isSummoner && u.team === team).length;
  const queued = state.summonQueue.filter((q) => q.team === team).length;
  return onField + queued;
}

function checkBattleEnd(state: TacticalCombatState): TacticalCombatState {
  const playerSummonerAlive = state.units.some((u) => u.isSummoner && u.team === 'player' && u.alive);
  const enemyUnitsAlive = state.units.some((u) => u.team === 'enemy' && u.alive);

  if (!enemyUnitsAlive) {
    return {
      ...state,
      isOver: true,
      winner: 'player',
      log: [...state.log, '¡Victoria táctica! Todos los enemigos han sido derrotados.'],
    };
  }
  if (!playerSummonerAlive) {
    return {
      ...state,
      isOver: true,
      winner: 'enemy',
      log: [...state.log, 'El Invocador ha caído. Derrota en el campo de batalla...'],
    };
  }
  return state;
}

function applyStatusTick(unit: CombatUnit): { unit: CombatUnit; messages: string[]; died: boolean } {
  let hp = unit.hp;
  const msgs: string[] = [];
  const nextStatuses = [];

  for (const st of unit.statuses) {
    if (st.kind === 'burn') {
      const dmg = Math.max(3, Math.round(unit.maxHp * 0.08));
      hp = Math.max(0, hp - dmg);
      msgs.push(`${unit.name} sufre ${dmg} por quemadura.`);
    } else if (st.kind === 'poison') {
      const dmg = Math.max(3, Math.round(unit.maxHp * 0.07));
      hp = Math.max(0, hp - dmg);
      msgs.push(`${unit.name} sufre ${dmg} por veneno.`);
    } else if (st.kind === 'regen') {
      const heal = Math.max(4, Math.round(unit.maxHp * 0.08));
      hp = Math.min(unit.maxHp, hp + heal);
      msgs.push(`${unit.name} regenera +${heal} PV.`);
    }
    if (st.turnsRemaining > 1) {
      nextStatuses.push({ ...st, turnsRemaining: st.turnsRemaining - 1 });
    }
  }

  return {
    unit: { ...unit, hp, alive: hp > 0, statuses: nextStatuses },
    messages: msgs,
    died: hp <= 0,
  };
}

function materializeQueuedMonsters(
  state: TacticalCombatState,
  allPlayerMonsters: readonly MonsterInstance[],
): TacticalCombatState {
  if (state.summonQueue.length === 0) return state;

  let units = [...state.units];
  const remainingQueue: SummonQueueEntry[] = [];
  const newLogs = [...state.log];
  let queueUpdated = [...state.turnQueue];

  let lastEvent = state.lastEvent ?? null;
  let recoveredUnitVitals = { ...state.recoveredUnitVitals };
  for (const entry of state.summonQueue) {
    if (entry.turnsRemaining > 0) {
      remainingQueue.push({ ...entry, turnsRemaining: entry.turnsRemaining - 1 });
      continue;
    }

    const monster = allPlayerMonsters.find((m) => m.id === entry.monsterId && !m.isDead);
    if (!monster) continue;

    // Find target tile or fallback nearby free walkable tile
    let spawnGx = entry.targetGx;
    let spawnGz = entry.targetGz;
    if (isTileOccupied(units, spawnGx, spawnGz)) {
      const summoner = units.find((u) => u.isSummoner && u.team === entry.team);
      const cx = summoner ? summoner.gx : spawnGx;
      const cz = summoner ? summoner.gz : spawnGz;
      let found = false;
      for (let dz = -1; dz <= 1 && !found; dz++) {
        for (let dx = -1; dx <= 1 && !found; dx++) {
          const tx = cx + dx;
          const tz = cz + dz;
          const t = getTileAt(state.tiles, state.gridWidth, state.gridHeight, tx, tz);
          if (t && t.walkable && !isTileOccupied(units, tx, tz)) {
            spawnGx = tx;
            spawnGz = tz;
            found = true;
          }
        }
      }
    }

    const savedVitals = recoveredUnitVitals[monster.id];
    const effectiveMonster = savedVitals
      ? { ...monster, hp: savedVitals.hp, mp: savedVitals.mp }
      : monster;
    if (savedVitals) {
      delete recoveredUnitVitals[monster.id];
    }

    const summonedUnit = monsterToCombatUnit(effectiveMonster, entry.team, spawnGx, spawnGz, state.selectedOrder);
    units.push(summonedUnit);
    queueUpdated.push(summonedUnit.unitId);
    newLogs.push(`¡${monster.name} se ha materializado en (${spawnGx}, ${spawnGz})!`);
    lastEvent = {
      seq: (lastEvent?.seq ?? 0) + 1,
      kind: 'summon',
      actorUnitId: summonedUnit.unitId,
      element: summonedUnit.element,
    };
  }

  return {
    ...state,
    units,
    summonQueue: remainingQueue,
    turnQueue: queueUpdated,
    recoveredUnitVitals,
    log: newLogs,
    lastEvent,
  };
}

export function advanceTurn(
  state: TacticalCombatState,
  allPlayerMonsters: readonly MonsterInstance[],
): TacticalCombatState {
  if (state.isOver) return state;

  let cur = checkBattleEnd(state);
  if (cur.isOver) return cur;

  // Pop current active unit
  let remainingQueue = cur.turnQueue.slice(1).filter((id) => {
    const u = cur.units.find((unit) => unit.unitId === id);
    return Boolean(u && u.alive);
  });

  let nextRound = cur.round;
  if (remainingQueue.length === 0) {
    nextRound += 1;
    // Materialize queued summons at round boundary
    cur = materializeQueuedMonsters(cur, allPlayerMonsters);
    remainingQueue = buildTurnOrder(cur.units);
    cur = {
      ...cur,
      round: nextRound,
      units: cur.units.map((u) => ({ ...u, hasMoved: false, hasActed: false })),
      log: [...cur.log, `--- Ronda ${nextRound} ---`],
    };
  }

  const nextId = remainingQueue[0] ?? null;
  if (!nextId) return checkBattleEnd(cur);

  // Tick statuses on the unit starting its turn
  const targetIdx = cur.units.findIndex((u) => u.unitId === nextId);
  if (targetIdx >= 0) {
    const tick = applyStatusTick(cur.units[targetIdx]);
    const units = [...cur.units];
    units[targetIdx] = tick.unit;
    const deadPlayerMonsterIds =
      tick.died && tick.unit.team === 'player' && tick.unit.sourceMonsterId
        ? [...cur.deadPlayerMonsterIds, tick.unit.sourceMonsterId]
        : cur.deadPlayerMonsterIds;

    cur = {
      ...cur,
      units,
      turnQueue: remainingQueue,
      activeUnitId: tick.unit.alive ? nextId : null,
      deadPlayerMonsterIds,
      log: tick.messages.length > 0 ? [...cur.log, ...tick.messages] : cur.log,
    };

    if (tick.died) {
      cur = { ...cur, log: [...cur.log, `¡${tick.unit.name} ha caído!`] };
      return advanceTurn(checkBattleEnd(cur), allPlayerMonsters);
    }

    if (tick.unit.statuses.some((s) => s.kind === 'stun')) {
      cur = { ...cur, log: [...cur.log, `${tick.unit.name} está aturdido y pierde su turno.`] };
      return advanceTurn(cur, allPlayerMonsters);
    }
  }

  return checkBattleEnd(cur);
}

export function summonerMove(state: TacticalCombatState, gx: number, gz: number): TacticalCombatState {
  if (state.isOver) return state;
  const active = getActiveUnit(state);
  if (!active || !active.isSummoner || active.hasMoved) return state;

  const reachable = getReachableTiles(state.tiles, state.gridWidth, state.gridHeight, state.units, active);
  if (!reachable.some((p) => p.gx === gx && p.gz === gz)) return state;

  const units = state.units.map((u) => (u.unitId === active.unitId ? { ...u, gx, gz, hasMoved: true } : u));
  return {
    ...state,
    units,
    lastEvent: makeCombatEvent(state, { kind: 'move', actorUnitId: active.unitId }),
    log: [...state.log, `Invocador se mueve a (${gx}, ${gz}).`],
  };
}

export function summonerAttack(state: TacticalCombatState, targetUnitId: string): TacticalCombatState {
  if (state.isOver) return state;
  const active = getActiveUnit(state);
  if (!active || !active.isSummoner || active.hasActed) return state;

  const target = state.units.find((u) => u.unitId === targetUnitId && u.alive && u.team === 'enemy');
  if (!target) return state;
  if (manhattanDist(active.gx, active.gz, target.gx, target.gz) > 1) return state;

  const sk = getSkillDef('sk_strike')!;
  const aTile = getTileAt(state.tiles, state.gridWidth, state.gridHeight, active.gx, active.gz);
  const tTile = getTileAt(state.tiles, state.gridWidth, state.gridHeight, target.gx, target.gz);
  const { outcome, nextRngState } = calculateSkillEffect(
    active,
    target,
    sk,
    aTile?.elevation ?? 0,
    tTile?.elevation ?? 0,
    state.rngState,
  );

  const nextHp = Math.max(0, target.hp - outcome.amount);
  const units = state.units.map((u) => {
    if (u.unitId === active.unitId) return { ...u, hasActed: true };
    if (u.unitId === target.unitId) return { ...u, hp: nextHp, alive: nextHp > 0 };
    return u;
  });

  const msgs = [`Invocador ataca a ${target.name} (-${outcome.amount} PV)${outcome.isCrit ? ' ¡Crítico!' : ''}.`];
  if (nextHp === 0) msgs.push(`¡${target.name} ha sido derrotado!`);

  return checkBattleEnd({
    ...state,
    units,
    rngState: nextRngState,
    lastEvent: makeCombatEvent(state, {
      kind: 'attack',
      actorUnitId: active.unitId,
      targetUnitId: target.unitId,
      element: sk.element,
      defeatedUnitId: nextHp === 0 ? target.unitId : undefined,
    }),
    log: [...state.log, ...msgs],
  });
}

export function summonerSummonMonster(
  state: TacticalCombatState,
  monster: MonsterInstance,
  targetGx: number,
  targetGz: number,
): TacticalCombatState {
  if (state.isOver || monster.isDead) return state;
  const active = getActiveUnit(state);
  if (!active || !active.isSummoner || active.hasActed) return state;

  if (countSideMonsters(state, 'player') >= state.summonLimitPerSide) {
    return { ...state, log: [...state.log, `Límite alcanzado: máximo ${state.summonLimitPerSide} monstruos simultáneos.`] };
  }

  const alreadyOut =
    state.units.some((u) => u.alive && u.sourceMonsterId === monster.id) ||
    state.summonQueue.some((q) => q.monsterId === monster.id);
  if (alreadyOut) {
    return { ...state, log: [...state.log, `${monster.name} ya está en el campo o materializándose.`] };
  }

  const tile = getTileAt(state.tiles, state.gridWidth, state.gridHeight, targetGx, targetGz);
  if (!tile || !tile.walkable || isTileOccupied(state.units, targetGx, targetGz)) {
    return { ...state, log: [...state.log, 'Casilla de invocación ocupada o bloqueada.'] };
  }
  if (manhattanDist(active.gx, active.gz, targetGx, targetGz) > 2) {
    return { ...state, log: [...state.log, 'Debes invocar dentro de un alcance de 2 casillas del Invocador.'] };
  }

  const delay = computeSummonDelayTurns(monster.behavior.summonSpeed);
  const usedIds = state.summonedMonsterIdsUsed.includes(monster.id)
    ? state.summonedMonsterIdsUsed
    : [...state.summonedMonsterIdsUsed, monster.id];

  if (delay === 0) {
    // Immediate materialization
    const recoveredUnitVitals = { ...state.recoveredUnitVitals };
    const savedVitals = recoveredUnitVitals[monster.id];
    const effectiveMonster = savedVitals
      ? { ...monster, hp: savedVitals.hp, mp: savedVitals.mp }
      : monster;
    if (savedVitals) {
      delete recoveredUnitVitals[monster.id];
    }
    const summonedUnit = monsterToCombatUnit(effectiveMonster, 'player', targetGx, targetGz, state.selectedOrder);
    return {
      ...state,
      units: state.units.map((u) => (u.unitId === active.unitId ? { ...u, hasActed: true } : u)).concat(summonedUnit),
      turnQueue: [...state.turnQueue, summonedUnit.unitId],
      summonedMonsterIdsUsed: usedIds,
      recoveredUnitVitals,
      lastEvent: makeCombatEvent(state, {
        kind: 'summon',
        actorUnitId: summonedUnit.unitId,
        element: summonedUnit.element,
      }),
      log: [...state.log, `¡Invocación instantánea! ${monster.name} aparece en (${targetGx}, ${targetGz}).`],
    };
  }

  const entry: SummonQueueEntry = {
    monsterId: monster.id,
    team: 'player',
    name: monster.name,
    targetGx,
    targetGz,
    turnsRemaining: delay - 1,
  };

  return {
    ...state,
    units: state.units.map((u) => (u.unitId === active.unitId ? { ...u, hasActed: true } : u)),
    summonQueue: [...state.summonQueue, entry],
    summonedMonsterIdsUsed: usedIds,
    log: [
      ...state.log,
      `Invocando a ${monster.name} en (${targetGx}, ${targetGz}) (materialización en ${delay} ronda${delay > 1 ? 's' : ''}).`,
    ],
  };
}

export function summonerGiveOrder(
  state: TacticalCombatState,
  order: TacticalOrder,
  targetMonsterUnitId?: string,
): TacticalCombatState {
  const orderNames: Record<TacticalOrder, string> = {
    attack: 'Atacar',
    defend: 'Defender',
    hold: 'Mantener posición',
    advance: 'Avanzar',
    focus_target: 'Priorizar objetivos',
  };

  const units = state.units.map((u) => {
    if (u.team === 'player' && !u.isSummoner && u.alive) {
      if (!targetMonsterUnitId || u.unitId === targetMonsterUnitId) {
        return { ...u, order };
      }
    }
    return u;
  });

  return {
    ...state,
    selectedOrder: order,
    units,
    log: [...state.log, `Orden táctica emitida: ${orderNames[order]}.`],
  };
}

export function summonerRecoverMonster(state: TacticalCombatState, monsterUnitId: string): TacticalCombatState {
  if (state.isOver) return state;
  const active = getActiveUnit(state);
  if (!active || !active.isSummoner || active.hasActed) return state;

  const target = state.units.find((u) => u.unitId === monsterUnitId && u.team === 'player' && !u.isSummoner && u.alive);
  if (!target) return state;

  // Recover removes unit safely from battlefield & heals 30% HP
  const healAmount = Math.max(1, Math.round(target.maxHp * 0.3));
  const healedHp = Math.min(target.maxHp, target.hp + healAmount);
  const recoveredUnitVitals = { ...state.recoveredUnitVitals };
  if (target.sourceMonsterId) {
    recoveredUnitVitals[target.sourceMonsterId] = { hp: healedHp, mp: target.mp };
  }

  const units = state.units
    .filter((u) => u.unitId !== target.unitId)
    .map((u) => (u.unitId === active.unitId ? { ...u, hasActed: true } : u));

  const turnQueue = state.turnQueue.filter((id) => id !== target.unitId);

  return {
    ...state,
    units,
    turnQueue,
    recoveredUnitVitals,
    log: [
      ...state.log,
      `${target.name} ha sido retirado del campo a salvo (${healedHp}/${target.maxHp} PV).`,
    ],
  };
}

export function summonerUseItem(
  state: TacticalCombatState,
  itemId: string,
  targetUnitId: string,
): { state: TacticalCombatState; used: boolean } {
  if (state.isOver) return { state, used: false };
  const active = getActiveUnit(state);
  if (!active || !active.isSummoner || active.hasActed) return { state, used: false };

  const item = getItemDef(itemId);
  if (!item || item.effect === 'grant_xp') return { state, used: false };

  if (item.effect === 'damage_enemy') {
    const enemy = state.units.find((u) => u.unitId === targetUnitId && u.alive && u.team === 'enemy');
    if (!enemy) return { state, used: false };
    const maxRange = item.range ?? 3;
    if (manhattanDist(active.gx, active.gz, enemy.gx, enemy.gz) > maxRange) {
      return { state, used: false };
    }

    const elem = item.element ?? 'normal';
    const elementMult = getElementEffectiveness(elem, enemy.element);
    const shieldMult = enemy.statuses.some((s) => s.kind === 'shield') ? 0.65 : 1.0;
    const damage = Math.max(8, Math.round((item.power + active.elementalPower * 0.45) * elementMult * shieldMult));
    const nextHp = Math.max(0, enemy.hp - damage);

    let rngState = state.rngState;
    let appliedSideEffect: 'burn' | 'poison' | 'stun' | null = null;
    if (nextHp > 0 && item.sideEffect && item.sideEffect !== 'none' && item.sideEffect !== 'shield' && item.sideEffect !== 'regen') {
      const roll = nextDeterministicRand(rngState);
      rngState = roll.nextState;
      if (roll.value < 0.55) {
        appliedSideEffect = item.sideEffect;
      }
    }

    const units = state.units.map((u) => {
      if (u.unitId === active.unitId) {
        return { ...u, hasActed: true };
      }
      if (u.unitId === enemy.unitId) {
        const statuses = appliedSideEffect
          ? [...u.statuses.filter((s) => s.kind !== appliedSideEffect), { kind: appliedSideEffect, turnsRemaining: 2 }]
          : u.statuses;
        return { ...u, hp: nextHp, alive: nextHp > 0, statuses };
      }
      return u;
    });

    let msg = `${item.name} impacta a ${enemy.name} (-${damage} PV)`;
    if (elementMult > 1.1) msg += ' ¡Supereficaz!';
    if (appliedSideEffect) msg += ` [${appliedSideEffect}]`;
    const logs = [...state.log, msg];
    if (nextHp === 0) logs.push(`¡${enemy.name} ha sido derrotado!`);

    return {
      used: true,
      state: checkBattleEnd({
        ...state,
        units,
        rngState,
        lastEvent: makeCombatEvent(state, {
          kind: 'special',
          actorUnitId: active.unitId,
          targetUnitId: enemy.unitId,
          element: elem,
          defeatedUnitId: nextHp === 0 ? enemy.unitId : undefined,
        }),
        log: logs,
      }),
    };
  }

  const target = state.units.find((u) => u.unitId === targetUnitId && u.alive && u.team === 'player');
  if (!target) return { state, used: false };

  let msg = '';
  let eventKind: CombatVisualEvent['kind'] | null = null;
  const units = state.units.map((u) => {
    if (u.unitId === active.unitId) {
      u = { ...u, hasActed: true };
    }
    if (u.unitId === target.unitId) {
      if (item.effect === 'heal_hp') {
        const hp = Math.min(u.maxHp, u.hp + item.power);
        msg = `${item.name} restaura PV de ${u.name} (${hp}/${u.maxHp}).`;
        eventKind = 'heal';
        return { ...u, hp };
      }
      if (item.effect === 'heal_mp') {
        const mp = Math.min(u.maxMp, u.mp + item.power);
        msg = `${item.name} restaura PM de ${u.name} (${mp}/${u.maxMp}).`;
        eventKind = 'heal';
        return { ...u, mp };
      }
      if (item.effect === 'heal_both') {
        const hp = Math.min(u.maxHp, u.hp + item.power);
        const mp = Math.min(u.maxMp, u.mp + (item.mpPower ?? 12));
        msg = `${item.name} restaura PV y PM de ${u.name} (${hp}/${u.maxHp} · ${mp}/${u.maxMp}).`;
        eventKind = 'heal';
        return { ...u, hp, mp };
      }
      if (item.effect === 'boost_obedience') {
        msg = `${item.name} refuerza la obediencia de ${u.name}.`;
        return { ...u, obedienceBonus: u.obedienceBonus + item.power };
      }
      if (item.effect === 'cure_status') {
        msg = `${item.name} limpia los estados alterados de ${u.name}.`;
        eventKind = 'heal';
        return { ...u, statuses: [] };
      }
      if (item.effect === 'apply_regen') {
        msg = `${item.name} otorga regeneración a ${u.name} (${item.power} turnos).`;
        eventKind = 'heal';
        return {
          ...u,
          statuses: [...u.statuses.filter((s) => s.kind !== 'regen'), { kind: 'regen' as const, turnsRemaining: item.power }],
        };
      }
      if (item.effect === 'apply_shield') {
        msg = `${item.name} envuelve a ${u.name} con un escudo protector.`;
        eventKind = 'shield';
        return {
          ...u,
          statuses: [...u.statuses.filter((s) => s.kind !== 'shield'), { kind: 'shield' as const, turnsRemaining: item.power }],
        };
      }
    }
    return u;
  });

  if (!msg) return { state, used: false };

  return {
    used: true,
    state: {
      ...state,
      units,
      lastEvent: eventKind
        ? makeCombatEvent(state, {
            kind: eventKind,
            actorUnitId: active.unitId,
            targetUnitId: target.unitId,
            element: target.element,
          })
        : state.lastEvent,
      log: [...state.log, msg],
    },
  };
}

export function executeActiveMonsterAITurn(
  state: TacticalCombatState,
  allPlayerMonsters: readonly MonsterInstance[],
): TacticalCombatState {
  if (state.isOver) return state;
  const active = getActiveUnit(state);
  if (!active || active.isSummoner) return state;

  const { decision, nextRngState } = decideMonsterAction(
    active,
    state.units,
    state.tiles,
    state.gridWidth,
    state.gridHeight,
    state.rngState,
  );

  let cur: TacticalCombatState = { ...state, rngState: nextRngState };
  const logs = [...cur.log];

  if (decision.hesitated) {
    logs.push(`${active.name} vacila por baja voluntad de combate.`);
    return advanceTurn({ ...cur, log: logs }, allPlayerMonsters);
  }
  if (decision.disobeyed) {
    logs.push(`${active.name} desobedece la orden y actúa por instinto.`);
  }

  let units = [...cur.units];
  const activeIdx = units.findIndex((u) => u.unitId === active.unitId);

  let emittedEvent: CombatVisualEvent | null = null;
  if (decision.moveTarget) {
    units[activeIdx] = {
      ...units[activeIdx],
      gx: decision.moveTarget.gx,
      gz: decision.moveTarget.gz,
      hasMoved: true,
    };
    emittedEvent = makeCombatEvent(cur, {
      kind: 'move',
      actorUnitId: active.unitId,
    });
  }

  const mover = units[activeIdx];
  if (decision.skillId && decision.targetUnitId) {
    const skill = getSkillDef(decision.skillId);
    const targetIdx = units.findIndex((u) => u.unitId === decision.targetUnitId && u.alive);
    if (skill && targetIdx >= 0) {
      const target = units[targetIdx];
      const aTile = getTileAt(cur.tiles, cur.gridWidth, cur.gridHeight, mover.gx, mover.gz);
      const tTile = getTileAt(cur.tiles, cur.gridWidth, cur.gridHeight, target.gx, target.gz);
      const { outcome, nextRngState: rng2 } = calculateSkillEffect(
        mover,
        target,
        skill,
        aTile?.elevation ?? 0,
        tTile?.elevation ?? 0,
        cur.rngState,
      );
      cur.rngState = rng2;

      units[activeIdx] = { ...units[activeIdx], mp: Math.max(0, mover.mp - skill.cost), hasActed: true };
      const latestTarget = units[targetIdx];

      if (outcome.isHeal) {
        const nextHp = Math.min(latestTarget.maxHp, latestTarget.hp + outcome.amount);
        const statuses = outcome.appliedStatus
          ? [...latestTarget.statuses.filter((s) => s.kind !== outcome.appliedStatus), { kind: outcome.appliedStatus, turnsRemaining: 2 }]
          : latestTarget.statuses;
        units[targetIdx] = { ...latestTarget, hp: nextHp, statuses };
        logs.push(`${mover.name} usa ${skill.name} sobre ${latestTarget.name} (+${outcome.amount} PV).`);
        emittedEvent = makeCombatEvent(cur, {
          kind: 'heal',
          actorUnitId: mover.unitId,
          targetUnitId: latestTarget.unitId,
          skillId: skill.id,
          element: skill.element,
        });
      } else if (outcome.isShield) {
        const statuses = [...latestTarget.statuses.filter((s) => s.kind !== 'shield'), { kind: 'shield' as const, turnsRemaining: 2 }];
        units[targetIdx] = { ...latestTarget, statuses };
        logs.push(`${mover.name} activa ${skill.name} (+Protección).`);
        emittedEvent = makeCombatEvent(cur, {
          kind: 'shield',
          actorUnitId: mover.unitId,
          targetUnitId: latestTarget.unitId,
          skillId: skill.id,
          element: skill.element,
        });
      } else {
        const nextHp = Math.max(0, latestTarget.hp - outcome.amount);
        const statuses =
          outcome.appliedStatus && nextHp > 0
            ? [...latestTarget.statuses.filter((s) => s.kind !== outcome.appliedStatus), { kind: outcome.appliedStatus, turnsRemaining: 2 }]
            : latestTarget.statuses;
        units[targetIdx] = { ...latestTarget, hp: nextHp, alive: nextHp > 0, statuses };
        let msg = `${mover.name} usa ${skill.name} contra ${latestTarget.name} (-${outcome.amount} PV)`;
        if (outcome.isCrit) msg += ' ¡Crítico!';
        if (outcome.elementMult > 1.1) msg += ' ¡Supereficaz!';
        if (outcome.appliedStatus) msg += ` [${outcome.appliedStatus}]`;
        logs.push(msg);

        if (nextHp === 0) {
          logs.push(`¡${latestTarget.name} ha caído en combate!`);
          if (latestTarget.team === 'player' && latestTarget.sourceMonsterId) {
            cur.deadPlayerMonsterIds = [...cur.deadPlayerMonsterIds, latestTarget.sourceMonsterId];
          }
        }
        const isSpecialSkill = skill.damageType === 'magic' || skill.category === 'especial' || skill.range > 1;
        emittedEvent = makeCombatEvent(cur, {
          kind: isSpecialSkill ? 'special' : 'attack',
          actorUnitId: mover.unitId,
          targetUnitId: latestTarget.unitId,
          skillId: skill.id,
          element: skill.element,
          defeatedUnitId: nextHp === 0 ? latestTarget.unitId : undefined,
        });
      }
    }
  }

  cur = { ...cur, units, log: logs, lastEvent: emittedEvent ?? cur.lastEvent };
  return advanceTurn(checkBattleEnd(cur), allPlayerMonsters);
}
