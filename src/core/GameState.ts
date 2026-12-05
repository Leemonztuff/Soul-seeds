import {
  CURRENT_SAVE_VERSION,
  type QualityLevel,
  type QuestProgress,
  type SaveDataV2,
  type ZoneId,
} from './SaveManager';
import { createMonsterInstance } from '../monsters/MonsterFactory';
import type { MonsterInstance } from '../monsters/types';
import { createInitialQuests } from '../progression/QuestSystem';
import type { TacticalCombatState } from '../combat/types';

export type GameScreen = 'loading' | 'title' | 'playing' | 'paused' | 'combat' | 'gameover';
export type ModalKind =
  | 'none'
  | 'incubator'
  | 'monsters'
  | 'shop'
  | 'inventory'
  | 'quests'
  | 'save'
  | 'settings'
  | 'devtools'
  | 'dialog';

export type CombatUiMode = 'idle' | 'move' | 'attack' | 'summon' | 'item' | 'recover' | 'inspect';

export interface WorldPoi {
  type: 'incubator' | 'shop' | 'arena' | 'npc' | 'wildEnemy' | 'seedPickup' | 'solutionPickup';
  id: string;
  title: string;
  subtitle: string;
  actionLabel: string;
}

export interface WorldGatherPickup {
  id: string;
  kind: 'seed' | 'solution';
  itemId: string;
  name: string;
  x: number;
  z: number;
  zone: ZoneId;
  collected: boolean;
  respawnTimer: number;
}

export interface WorldEnemySpawn {
  id: string;
  encounterId: string;
  name: string;
  speciesId: string;
  level: number;
  x: number;
  z: number;
  zone: ZoneId;
  defeated: boolean;
}

export interface MonsterSeedGameState {
  seed: number;
  screen: GameScreen;
  activeModal: ModalKind;
  day: number;
  timeHours: number;
  timePaused: boolean;
  coins: number;
  summonerHp: number;
  summonerMaxHp: number;
  summonerMp: number;
  summonerMaxMp: number;
  summonerXp: number;
  summonerLevel: number;
  playerPos: { x: number; z: number };
  currentZone: ZoneId;
  unlockedZones: ZoneId[];
  discoveredSeeds: string[];
  seedsInventory: Record<string, number>;
  solutionsInventory: Record<string, number>;
  itemsInventory: Record<string, number>;
  monsters: MonsterInstance[];
  quests: QuestProgress[];
  arenaWins: number;
  permadeathEnabled: boolean;
  qualityLevel: QualityLevel;
  soundEnabled: boolean;
  defeatedEnemies: string[];
  gatheredWorldSeeds: number;
  gatheredWorldSolutions: number;
  nearbyPoi: WorldPoi | null;
  dialogue: string | null;
  dialogModal: { speaker: string; text: string } | null;
  combatState: TacticalCombatState | null;
  combatUiMode: CombatUiMode;
  selectedSummonMonsterId: string | null;
  selectedItemId: string | null;
  inspectedUnitId: string | null;
  combatCursor: { gx: number; gz: number };
  fps: number;
  frameMs: number;
}

export function createNewGameState(seed = 101): MonsterSeedGameState {
  const starter = createMonsterInstance({
    speciesId: 'emberling',
    customName: 'Emberling',
    level: 2,
    inActiveSquad: true,
    idOverride: 'starter_emberling',
    incubationHistory: {
      seedId: 'seed_ignis_ember',
      seedName: 'Semilla Ascua Ignis',
      temperature: 6,
      solutionsUsed: ['sol_atk_fis'],
      rngSeed: seed,
      incubatedAtDay: 1,
      mutation: {
        occurred: false,
        variantName: null,
        statBoostSummary: 'Sin mutación',
        grantedSkillId: null,
        colorTintIndex: null,
      },
    },
  });

  return {
    seed,
    screen: 'loading',
    activeModal: 'none',
    day: 1,
    timeHours: 14.5,
    timePaused: false,
    coins: 90,
    summonerHp: 95,
    summonerMaxHp: 95,
    summonerMp: 24,
    summonerMaxMp: 24,
    summonerXp: 0,
    summonerLevel: 1,
    playerPos: { x: -1.4, z: 1.2 },
    currentZone: 'pueblo_central',
    unlockedZones: ['pueblo_central', 'pradera_rio'],
    discoveredSeeds: ['seed_sylva_sprout', 'seed_ignis_ember', 'seed_aqua_dew'],
    seedsInventory: {
      seed_sylva_sprout: 1,
      seed_ignis_ember: 1,
      seed_aqua_dew: 1,
    },
    solutionsInventory: {
      sol_vital: 1,
      sol_atk_fis: 1,
      sol_agilidad: 1,
    },
    itemsInventory: {
      item_herb: 3,
      item_ether: 1,
    },
    monsters: [starter],
    quests: createInitialQuests(),
    arenaWins: 0,
    permadeathEnabled: true,
    qualityLevel: 'medium',
    soundEnabled: true,
    defeatedEnemies: [],
    gatheredWorldSeeds: 0,
    gatheredWorldSolutions: 0,
    nearbyPoi: null,
    dialogue: null,
    dialogModal: null,
    combatState: null,
    combatUiMode: 'idle',
    selectedSummonMonsterId: null,
    selectedItemId: null,
    inspectedUnitId: null,
    combatCursor: { gx: 1, gz: 3 },
    fps: 30,
    frameMs: 16.7,
  };
}

export function exportStateToSaveData(state: MonsterSeedGameState): SaveDataV2 {
  return {
    version: CURRENT_SAVE_VERSION,
    savedAt: new Date().toISOString(),
    seed: state.seed,
    day: state.day,
    timeHours: state.timeHours,
    coins: state.coins,
    summonerHp: state.summonerHp,
    summonerMaxHp: state.summonerMaxHp,
    summonerMp: state.summonerMp,
    summonerMaxMp: state.summonerMaxMp,
    summonerXp: state.summonerXp,
    summonerLevel: state.summonerLevel,
    playerPos: { ...state.playerPos },
    currentZone: state.currentZone,
    unlockedZones: [...state.unlockedZones],
    discoveredSeeds: [...state.discoveredSeeds],
    seedsInventory: { ...state.seedsInventory },
    solutionsInventory: { ...state.solutionsInventory },
    itemsInventory: { ...state.itemsInventory },
    monsters: state.monsters.map((m) => ({
      ...m,
      behavior: { ...m.behavior },
      skills: [...m.skills],
      competencies: { ...m.competencies },
      paletteColors: [...m.paletteColors] as [number, number, number],
      incubationHistory: {
        ...m.incubationHistory,
        solutionsUsed: [...m.incubationHistory.solutionsUsed],
        mutation: { ...m.incubationHistory.mutation },
      },
    })),
    quests: state.quests.map((q) => ({ ...q })),
    arenaWins: state.arenaWins,
    permadeathEnabled: state.permadeathEnabled,
    qualityLevel: state.qualityLevel,
    soundEnabled: state.soundEnabled,
    defeatedEnemies: [...state.defeatedEnemies],
    gatheredWorldSeeds: state.gatheredWorldSeeds,
    gatheredWorldSolutions: state.gatheredWorldSolutions,
  };
}

export function hydrateStateFromSaveData(save: SaveDataV2): MonsterSeedGameState {
  const base = createNewGameState(save.seed);
  return {
    ...base,
    screen: 'playing',
    activeModal: 'none',
    day: save.day,
    timeHours: save.timeHours,
    coins: save.coins,
    summonerHp: save.summonerHp,
    summonerMaxHp: save.summonerMaxHp,
    summonerMp: save.summonerMp,
    summonerMaxMp: save.summonerMaxMp,
    summonerXp: save.summonerXp,
    summonerLevel: save.summonerLevel,
    playerPos: { ...save.playerPos },
    currentZone: save.currentZone,
    unlockedZones: [...save.unlockedZones],
    discoveredSeeds: [...save.discoveredSeeds],
    seedsInventory: { ...save.seedsInventory },
    solutionsInventory: { ...save.solutionsInventory },
    itemsInventory: { ...save.itemsInventory },
    monsters: save.monsters.map((m) => ({
      ...m,
      behavior: { ...m.behavior },
      skills: [...m.skills],
      competencies: { ...m.competencies },
      paletteColors: [...m.paletteColors] as [number, number, number],
      incubationHistory: {
        ...m.incubationHistory,
        solutionsUsed: [...m.incubationHistory.solutionsUsed],
        mutation: { ...m.incubationHistory.mutation },
      },
    })),
    quests: save.quests.map((q) => ({ ...q })),
    arenaWins: save.arenaWins,
    permadeathEnabled: save.permadeathEnabled,
    qualityLevel: save.qualityLevel,
    soundEnabled: save.soundEnabled,
    defeatedEnemies: [...save.defeatedEnemies],
    gatheredWorldSeeds: save.gatheredWorldSeeds ?? 0,
    gatheredWorldSolutions: save.gatheredWorldSolutions ?? 0,
    dialogue: 'Partida cargada correctamente.',
  };
}
