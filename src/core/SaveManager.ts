import type { MonsterInstance } from '../monsters/types';

export const SAVE_STORAGE_KEY = 'monster_seed_reborn_save_v1';
export const CURRENT_SAVE_VERSION = 2;

export type ContinentId = 'valle_inicial' | 'archipielago_solsticio';
export type ZoneId =
  | 'pueblo_central'
  | 'pradera_rio'
  | 'senda_bosque'
  | 'puerto_brisa'
  | 'meseta_basalto'
  | 'selva_cristal'
  | 'ciudadela_sol';
export type QualityLevel = 'high' | 'medium' | 'low';

export interface QuestProgress {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  rewardCoins: number;
  rewardSeedId?: string;
}

export interface EncyclopediaProgress {
  seenSpecies: string[];
  obtainedSpecies: string[];
  mutatedSpecies: string[];
  discoveredSeeds: string[];
  discoveredSolutions: string[];
  discoveredItems: string[];
  discoveredSkills: string[];
  discoveredRecipes: string[];
  discoveredZones: ZoneId[];
  milestones: string[];
  totalIncubations: number;
  totalMutations: number;
  totalBattlesWon: number;
}

export interface SaveDataV2 {
  version: number;
  savedAt: string;
  seed: number;
  day: number;
  timeHours: number;
  coins: number;
  summonerHp: number;
  summonerMaxHp: number;
  summonerMp: number;
  summonerMaxMp: number;
  summonerXp: number;
  summonerLevel: number;
  playerPos: { x: number; z: number };
  currentContinent?: ContinentId;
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
  wildCooldownUntilHours?: Record<string, number>;
  gatheredWorldSeeds?: number;
  gatheredWorldSolutions?: number;
  encyclopedia?: EncyclopediaProgress;
}

function normalizeContinentId(raw: unknown): ContinentId {
  return raw === 'archipielago_solsticio' ? 'archipielago_solsticio' : 'valle_inicial';
}

export function migrateSaveData(raw: unknown): SaveDataV2 | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const version = typeof obj.version === 'number' ? obj.version : 1;

  if (version === 1) {
    // Migrate v1 -> v2 (add permadeathEnabled, qualityLevel, soundEnabled, defeatedEnemies defaults)
    return {
      ...(obj as unknown as SaveDataV2),
      version: CURRENT_SAVE_VERSION,
      currentContinent: normalizeContinentId(obj.currentContinent),
      permadeathEnabled: typeof obj.permadeathEnabled === 'boolean' ? obj.permadeathEnabled : true,
      qualityLevel: (obj.qualityLevel as QualityLevel) ?? 'medium',
      soundEnabled: typeof obj.soundEnabled === 'boolean' ? obj.soundEnabled : true,
      defeatedEnemies: Array.isArray(obj.defeatedEnemies) ? (obj.defeatedEnemies as string[]) : [],
      discoveredSeeds: Array.isArray(obj.discoveredSeeds) ? (obj.discoveredSeeds as string[]) : ['seed_sylva_sprout'],
      arenaWins: typeof obj.arenaWins === 'number' ? obj.arenaWins : 0,
      gatheredWorldSeeds: typeof obj.gatheredWorldSeeds === 'number' ? obj.gatheredWorldSeeds : 0,
      gatheredWorldSolutions: typeof obj.gatheredWorldSolutions === 'number' ? obj.gatheredWorldSolutions : 0,
    };
  }

  if (version === CURRENT_SAVE_VERSION) {
    const v2 = obj as unknown as SaveDataV2;
    return {
      ...v2,
      currentContinent: normalizeContinentId(obj.currentContinent),
      gatheredWorldSeeds: typeof obj.gatheredWorldSeeds === 'number' ? obj.gatheredWorldSeeds : 0,
      gatheredWorldSolutions: typeof obj.gatheredWorldSolutions === 'number' ? obj.gatheredWorldSolutions : 0,
      wildCooldownUntilHours:
        obj.wildCooldownUntilHours && typeof obj.wildCooldownUntilHours === 'object'
          ? (obj.wildCooldownUntilHours as Record<string, number>)
          : {},
      encyclopedia: obj.encyclopedia && typeof obj.encyclopedia === 'object'
        ? (obj.encyclopedia as EncyclopediaProgress)
        : undefined,
    };
  }

  return null;
}

export function saveGameToStorage(data: SaveDataV2): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const payload: SaveDataV2 = {
      ...data,
      version: CURRENT_SAVE_VERSION,
      savedAt: new Date().toISOString(),
    };
    localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadGameFromStorage(): SaveDataV2 | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const text = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!text) return null;
    const parsed = JSON.parse(text) as unknown;
    return migrateSaveData(parsed);
  } catch {
    return null;
  }
}

export function hasSavedGame(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(SAVE_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

export function clearSavedGame(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(SAVE_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}
