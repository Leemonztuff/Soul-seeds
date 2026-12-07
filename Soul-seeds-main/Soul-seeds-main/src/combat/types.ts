import type {
  BehaviorParams,
  ElementFamily,
  MonsterArchetype,
  MutationRecord,
  StatusEffectKind,
} from '../monsters/types';

export type TacticalOrder = 'attack' | 'defend' | 'hold' | 'advance' | 'focus_target';

export type TileTerrain = 'arena' | 'grass' | 'stone' | 'blocked';

export interface GridTile {
  gx: number;
  gz: number;
  elevation: number; // 0, 1, 2
  terrain: TileTerrain;
  walkable: boolean;
  /** Cobertura: 0 = ninguna, 1 = parcial (-25% daño), 2 = total (-50% daño). */
  cover: number;
}

export interface ActiveStatus {
  kind: Exclude<StatusEffectKind, 'none'>;
  turnsRemaining: number;
}

export interface CombatVisualEvent {
  seq: number;
  kind: 'summon' | 'move' | 'attack' | 'special' | 'heal' | 'shield' | 'defeat';
  actorUnitId: string;
  targetUnitId?: string;
  element?: ElementFamily;
  defeatedUnitId?: string;
}

export interface CombatUnit {
  unitId: string;
  sourceMonsterId: string | null; // null if Summoner
  speciesId: string;
  isSummoner: boolean;
  team: 'player' | 'enemy';
  name: string;
  family: 'ignis' | 'sylva' | 'aqua' | 'summoner';
  element: ElementFamily;
  archetype: MonsterArchetype | 'summoner';
  paletteColors: [number, number, number];
  mutation?: MutationRecord | null;
  gx: number;
  gz: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  physicalAttack: number;
  physicalDefense: number;
  mentalDefense: number;
  agility: number;
  actionPower: number;
  elementalPower: number;
  /** Puntos de acción máximos por turno (basado en agilidad). */
  maxActionPoints: number;
  /** Puntos de acción restantes en el turno actual. */
  actionPoints: number;
  moveBudget: number;
  hasMoved: boolean;
  hasActed: boolean;
  behavior: BehaviorParams;
  order: TacticalOrder;
  skills: string[];
  competencies: Record<string, number>;
  statuses: ActiveStatus[];
  alive: boolean;
  obedienceBonus: number;
}

export interface SummonQueueEntry {
  monsterId: string;
  team: 'player' | 'enemy';
  name: string;
  targetGx: number;
  targetGz: number;
  turnsRemaining: number; // 0 means materializes on next tick
}

export interface CombatEncounterConfig {
  encounterId: string;
  title: string;
  isArenaBattle: boolean;
  enemyMonsters: {
    speciesId: string;
    name: string;
    level: number;
    gx: number;
    gz: number;
    order?: TacticalOrder;
  }[];
  enemySummonerName?: string;
  rewardCoins: number;
  rewardXp: number;
  rewardSeedId?: string;
  rewardSolutionId?: string;
  unlocksZone?: 'senda_bosque';
}

export interface TacticalCombatState {
  encounterId: string;
  title: string;
  isArenaBattle: boolean;
  gridWidth: number;
  gridHeight: number;
  tiles: GridTile[];
  units: CombatUnit[];
  turnQueue: string[]; // ordered unitIds for current/upcoming turns
  activeUnitId: string | null;
  round: number;
  summonLimitPerSide: number;
  summonQueue: SummonQueueEntry[];
  summonedMonsterIdsUsed: string[]; // tracks all player monsters deployed in this battle
  recoveredUnitVitals: Record<string, { hp: number; mp: number }>; // tracks HP/MP of monsters recovered mid-battle
  deadPlayerMonsterIds: string[]; // tracks monsters killed for permadeath
  selectedOrder: TacticalOrder;
  permadeathEnabled: boolean;
  rngState: number;
  log: string[];
  lastEvent?: CombatVisualEvent | null;
  isOver: boolean;
  winner: 'player' | 'enemy' | null;
  rewardCoins: number;
  rewardXp: number;
  rewardSeedId?: string;
  rewardSolutionId?: string;
  unlocksZone?: 'senda_bosque';
}
