import seedsData from '../data/seeds.json';
import type { MonsterBaseStats } from '../monsters/types';

export interface SeedDef {
  id: string;
  name: string;
  family: 'ignis' | 'sylva' | 'aqua';
  familyLabel: string;
  description: string;
  possibleCategories: string[];
  initialStats: Omit<MonsterBaseStats, 'mp'>;
  compatibleTemps: number[];
  rarity: 'Común' | 'Rara' | 'Épica';
  discoveryInfo: string;
  buyPrice: number;
  sellPrice: number;
  incubationCost: number;
}

const SEEDS_LIST: SeedDef[] = seedsData as unknown as SeedDef[];
const SEED_MAP = new Map<string, SeedDef>(SEEDS_LIST.map((s) => [s.id, s]));

export function getAllSeeds(): readonly SeedDef[] {
  return SEEDS_LIST;
}

export function getSeedDef(id: string): SeedDef | undefined {
  return SEED_MAP.get(id);
}
