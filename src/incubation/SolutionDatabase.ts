import solutionsData from '../data/solutions.json';
import type { BehaviorParams, MonsterBaseStats } from '../monsters/types';

export type SolutionCategory =
  | 'fuerza_vital'
  | 'poder_mental'
  | 'ataque_fisico'
  | 'defensa_fisica'
  | 'defensa_mental'
  | 'agilidad'
  | 'poder_actuacion'
  | 'poder_elemental';

export interface SolutionDef {
  id: string;
  name: string;
  category: SolutionCategory;
  categoryLabel: string;
  description: string;
  colorIndex: number;
  statModifiers: Omit<MonsterBaseStats, 'mp'>;
  behaviorModifiers: BehaviorParams;
  buyPrice: number;
  sellPrice: number;
}

const SOLUTIONS_LIST: SolutionDef[] = solutionsData as unknown as SolutionDef[];
const SOLUTION_MAP = new Map<string, SolutionDef>(SOLUTIONS_LIST.map((s) => [s.id, s]));

export function getAllSolutions(): readonly SolutionDef[] {
  return SOLUTIONS_LIST;
}

export function getSolutionDef(id: string): SolutionDef | undefined {
  return SOLUTION_MAP.get(id);
}
