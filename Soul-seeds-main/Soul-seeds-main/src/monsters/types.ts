export type ElementFamily = 'ignis' | 'sylva' | 'aqua' | 'normal' | 'wind';

export type MonsterArchetype = 'horned' | 'fox' | 'amphibian' | 'avian' | 'golem' | 'wisp';

export type SkillCategory =
  | 'ataque_fisico'
  | 'ataque_distancia'
  | 'ataque_magico'
  | 'curacion'
  | 'proteccion'
  | 'especial';

export type DamageType = 'physical' | 'magic' | 'support';

export type StatusEffectKind = 'none' | 'burn' | 'poison' | 'stun' | 'shield' | 'regen';

export interface SkillDef {
  id: string;
  name: string;
  category: SkillCategory;
  damageType: DamageType;
  element: ElementFamily;
  cost: number;
  range: number;
  power: number;
  sideEffect: StatusEffectKind;
  animation: string;
  description: string;
  /** Si la skill afecta área (AoE) en vez de un solo objetivo. */
  aoe: boolean;
  /** Radio del área afectada (en casillas Manhattan). */
  aoeRadius: number;
  /** Forma del área: 'cross' (cruz Manhattan) o 'square' (cuadrado). */
  aoeShape: 'cross' | 'square';
}

export interface MonsterBaseStats {
  hp: number;
  mp: number;
  physicalAttack: number;
  physicalDefense: number;
  mentalDefense: number;
  agility: number;
  actionPower: number;
  elementalPower: number;
}

export interface BehaviorParams {
  /** Voluntad de combate (0..100): evita vacilar o huir ante daño alto */
  willToFight: number;
  /** Velocidad de invocación (0..100): reduce los turnos de materialización */
  summonSpeed: number;
  /** Tendencia a obedecer (0..100): probabilidad de acatar órdenes tácticas */
  obedience: number;
  /** Agresividad (0..100): prioriza atacar frente a posicionarse */
  aggressiveness: number;
  /** Tendencia defensiva (0..100): prioriza proteger al invocador o mantener posición */
  defensiveness: number;
}

export interface MonsterSpecies {
  id: string;
  name: string;
  family: 'ignis' | 'sylva' | 'aqua';
  category: string;
  element: ElementFamily;
  archetype: MonsterArchetype;
  paletteColors: [number, number, number];
  description: string;
  baseStats: MonsterBaseStats;
  defaultBehavior: BehaviorParams;
  startingSkills: string[];
  unlockableSkills: string[];
}

export interface MutationRecord {
  occurred: boolean;
  variantName: string | null;
  statBoostSummary: string;
  grantedSkillId: string | null;
  colorTintIndex: number | null;
}

export interface IncubationHistory {
  seedId: string;
  seedName: string;
  temperature: number; // 1..9
  solutionsUsed: string[];
  rngSeed: number;
  incubatedAtDay: number;
  mutation: MutationRecord;
}

export interface MonsterInstance {
  id: string;
  speciesId: string;
  name: string;
  family: 'ignis' | 'sylva' | 'aqua';
  element: ElementFamily;
  archetype: MonsterArchetype;
  level: number;
  xp: number;
  nextLevelXp: number;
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
  behavior: BehaviorParams;
  skills: string[];
  competencies: Record<string, number>; // skillId -> mastery level (1..5)
  trainingCount: number;
  inActiveSquad: boolean;
  isDead: boolean;
  incubationHistory: IncubationHistory;
  paletteColors: [number, number, number];
}
