import { createMonsterInstance } from '../monsters/MonsterFactory';
import { getMonsterSpecies } from '../monsters/MonsterDatabase';
import type { BehaviorParams, MonsterBaseStats, MonsterInstance } from '../monsters/types';
import { rollMutation } from './MutationSystem';
import { getSeedDef, type SeedDef } from './SeedDatabase';
import { getSolutionDef, type SolutionDef } from './SolutionDatabase';

export const MIN_TEMPERATURE = 1;
export const MAX_TEMPERATURE = 9;

export const TEMPERATURE_LABELS: Record<number, string> = {
  1: '1 · Gélido',
  2: '2 · Muy Frío',
  3: '3 · Frío',
  4: '4 · Fresco',
  5: '5 · Templado',
  6: '6 · Tibio',
  7: '7 · Cálido',
  8: '8 · Ardiente',
  9: '9 · Volcánico',
};

/**
 * Configurable deterministic lookup table: (seedId, temperature 1..9) -> speciesId.
 * Guarantees identical inputs always yield the exact same base creature.
 */
export const INCUBATION_OUTCOME_TABLE: Record<string, Record<number, string>> = {
  seed_ignis_ember: {
    1: 'emberling',
    2: 'emberling',
    3: 'emberling',
    4: 'emberling',
    5: 'emberling',
    6: 'cindefox',
    7: 'cindefox',
    8: 'stoneclaw',
    9: 'stoneclaw',
  },
  seed_ignis_forge: {
    1: 'pyrohorn',
    2: 'pyrohorn',
    3: 'pyrohorn',
    4: 'ashjackal',
    5: 'ashjackal',
    6: 'forgebeetle',
    7: 'forgebeetle',
    8: 'basaltusk',
    9: 'basaltusk',
  },
  seed_ignis_solar: {
    1: 'stoneclaw',
    2: 'stoneclaw',
    3: 'cinderwyrm',
    4: 'cinderwyrm',
    5: 'cinderwyrm',
    6: 'magmagolem',
    7: 'magmagolem',
    8: 'magmagolem',
    9: 'auradrake',
  },
  seed_ignis_phoenix: {
    1: 'lampdjinn',
    2: 'lampdjinn',
    3: 'lampdjinn',
    4: 'suncrest',
    5: 'suncrest',
    6: 'suncrest',
    7: 'cinderwyrm',
    8: 'cinderwyrm',
    9: 'auradrake',
  },
  seed_sylva_sprout: {
    1: 'mossback',
    2: 'mossback',
    3: 'mossback',
    4: 'mossback',
    5: 'mossback',
    6: 'breezefawn',
    7: 'breezefawn',
    8: 'thornbeast',
    9: 'thornbeast',
  },
  seed_sylva_gale: {
    1: 'mossowl',
    2: 'mossowl',
    3: 'mossowl',
    4: 'galehawk',
    5: 'galehawk',
    6: 'galehawk',
    7: 'sproutimp',
    8: 'sproutimp',
    9: 'sproutimp',
  },
  seed_sylva_ancient: {
    1: 'thornback',
    2: 'thornback',
    3: 'thornback',
    4: 'barkscarab',
    5: 'barkscarab',
    6: 'barkscarab',
    7: 'fernviper',
    8: 'fernviper',
    9: 'fernviper',
  },
  seed_sylva_emerald: {
    1: 'petalwisp',
    2: 'petalwisp',
    3: 'petalwisp',
    4: 'lamia',
    5: 'lamia',
    6: 'lamia',
    7: 'galehawk',
    8: 'galehawk',
    9: 'barkscarab',
  },
  seed_aqua_dew: {
    1: 'wispkin',
    2: 'wispkin',
    3: 'wispkin',
    4: 'aquafin',
    5: 'aquafin',
    6: 'aquafin',
    7: 'tidefrog',
    8: 'tidefrog',
    9: 'tidefrog',
  },
  seed_aqua_stream: {
    1: 'kelptoad',
    2: 'kelptoad',
    3: 'kelptoad',
    4: 'pearlcrab',
    5: 'pearlcrab',
    6: 'pearlcrab',
    7: 'tidalwyrm',
    8: 'tidalwyrm',
    9: 'tidalwyrm',
  },
  seed_aqua_abyss: {
    1: 'coralwisp',
    2: 'coralwisp',
    3: 'coralwisp',
    4: 'abyssshell',
    5: 'abyssshell',
    6: 'abyssshell',
    7: 'tidalwyrm',
    8: 'tidalwyrm',
    9: 'tidalwyrm',
  },
  seed_aqua_glacier: {
    1: 'glacierwing',
    2: 'glacierwing',
    3: 'glacierwing',
    4: 'pearlcrab',
    5: 'pearlcrab',
    6: 'pearlcrab',
    7: 'frostgolem',
    8: 'frostgolem',
    9: 'frostgolem',
  },
};

export interface ExperimentPreview {
  seed: SeedDef;
  temperature: number;
  solutions: SolutionDef[];
  targetSpeciesId: string;
  targetSpeciesName: string;
  isTempCompatible: boolean;
  beforeStats: MonsterBaseStats;
  afterStats: MonsterBaseStats;
  beforeBehavior: BehaviorParams;
  afterBehavior: BehaviorParams;
  totalCost: number;
}

export function resolveIncubationSpeciesId(seedId: string, temperature: number): string {
  const clampedTemp = Math.max(MIN_TEMPERATURE, Math.min(MAX_TEMPERATURE, Math.round(temperature)));
  const row = INCUBATION_OUTCOME_TABLE[seedId];
  if (row && row[clampedTemp]) {
    return row[clampedTemp];
  }
  return 'breezefawn';
}

export function previewIncubation(
  seedId: string,
  temperature: number,
  solutionIds: readonly string[],
): ExperimentPreview | null {
  const seed = getSeedDef(seedId);
  if (!seed) return null;

  const temp = Math.max(MIN_TEMPERATURE, Math.min(MAX_TEMPERATURE, Math.round(temperature)));
  const solutions: SolutionDef[] = [];
  for (const id of solutionIds) {
    const s = getSolutionDef(id);
    if (s) solutions.push(s);
  }

  const targetSpeciesId = resolveIncubationSpeciesId(seed.id, temp);
  const species = getMonsterSpecies(targetSpeciesId)!;
  const isTempCompatible = seed.compatibleTemps.includes(temp);

  // Temperature compatibility bonus/penalty
  const tempCompatOffset = isTempCompatible ? 2 : -2;

  const beforeStats: MonsterBaseStats = { ...species.baseStats };
  const afterStats: MonsterBaseStats = {
    hp: Math.max(20, beforeStats.hp + tempCompatOffset),
    mp: Math.max(8, beforeStats.mp + (isTempCompatible ? 2 : 0)),
    physicalAttack: Math.max(5, beforeStats.physicalAttack + (isTempCompatible ? 1 : -1)),
    physicalDefense: Math.max(5, beforeStats.physicalDefense + (isTempCompatible ? 1 : -1)),
    mentalDefense: Math.max(5, beforeStats.mentalDefense + (isTempCompatible ? 1 : 0)),
    agility: Math.max(5, beforeStats.agility + (isTempCompatible ? 1 : 0)),
    actionPower: Math.max(5, beforeStats.actionPower + (isTempCompatible ? 1 : 0)),
    elementalPower: Math.max(5, beforeStats.elementalPower + (isTempCompatible ? 1 : 0)),
  };

  const beforeBehavior: BehaviorParams = { ...species.defaultBehavior };
  const afterBehavior: BehaviorParams = { ...species.defaultBehavior };

  for (const sol of solutions) {
    afterStats.hp += sol.statModifiers.hp;
    afterStats.physicalAttack += sol.statModifiers.physicalAttack;
    afterStats.physicalDefense += sol.statModifiers.physicalDefense;
    afterStats.mentalDefense += sol.statModifiers.mentalDefense;
    afterStats.agility += sol.statModifiers.agility;
    afterStats.actionPower += sol.statModifiers.actionPower;
    afterStats.elementalPower += sol.statModifiers.elementalPower;
    if (sol.category === 'poder_mental') {
      afterStats.mp += 4;
    }

    afterBehavior.willToFight = Math.max(10, Math.min(100, afterBehavior.willToFight + sol.behaviorModifiers.willToFight));
    afterBehavior.summonSpeed = Math.max(10, Math.min(100, afterBehavior.summonSpeed + sol.behaviorModifiers.summonSpeed));
    afterBehavior.obedience = Math.max(10, Math.min(100, afterBehavior.obedience + sol.behaviorModifiers.obedience));
    afterBehavior.aggressiveness = Math.max(10, Math.min(100, afterBehavior.aggressiveness + sol.behaviorModifiers.aggressiveness));
    afterBehavior.defensiveness = Math.max(10, Math.min(100, afterBehavior.defensiveness + sol.behaviorModifiers.defensiveness));
  }

  return {
    seed,
    temperature: temp,
    solutions,
    targetSpeciesId,
    targetSpeciesName: species.name,
    isTempCompatible,
    beforeStats,
    afterStats,
    beforeBehavior,
    afterBehavior,
    totalCost: seed.incubationCost,
  };
}

export interface ExecuteIncubationParams {
  seedId: string;
  temperature: number;
  solutionIds: readonly string[];
  rngSeed: number;
  day: number;
  customName?: string;
  inActiveSquad?: boolean;
}

export interface IncubationResult {
  monster: MonsterInstance;
  preview: ExperimentPreview;
  mutated: boolean;
}

export function executeIncubation(params: ExecuteIncubationParams): IncubationResult | null {
  const preview = previewIncubation(params.seedId, params.temperature, params.solutionIds);
  if (!preview) return null;

  // Deterministic composite seed combining parameters + saved rngSeed
  const solHash = params.solutionIds.reduce((acc, id, i) => acc + id.length * (i + 17) * 31, 0);
  const compositeSeed = (params.rngSeed ^ (params.temperature * 7919) ^ solHash) >>> 0;

  const mutationOutcome = rollMutation(compositeSeed, preview.temperature, params.solutionIds.length);
  const finalSpeciesId = mutationOutcome.speciesOverride ?? preview.targetSpeciesId;
  const finalSpecies = getMonsterSpecies(finalSpeciesId)!;

  // Compute net bonus relative to final species base stats
  const statBonus: Partial<MonsterBaseStats> = {
    hp: preview.afterStats.hp - preview.beforeStats.hp + (mutationOutcome.statBonus.hp ?? 0),
    mp: preview.afterStats.mp - preview.beforeStats.mp + (mutationOutcome.statBonus.mp ?? 0),
    physicalAttack: preview.afterStats.physicalAttack - preview.beforeStats.physicalAttack + (mutationOutcome.statBonus.physicalAttack ?? 0),
    physicalDefense: preview.afterStats.physicalDefense - preview.beforeStats.physicalDefense + (mutationOutcome.statBonus.physicalDefense ?? 0),
    mentalDefense: preview.afterStats.mentalDefense - preview.beforeStats.mentalDefense + (mutationOutcome.statBonus.mentalDefense ?? 0),
    agility: preview.afterStats.agility - preview.beforeStats.agility + (mutationOutcome.statBonus.agility ?? 0),
    actionPower: preview.afterStats.actionPower - preview.beforeStats.actionPower + (mutationOutcome.statBonus.actionPower ?? 0),
    elementalPower: preview.afterStats.elementalPower - preview.beforeStats.elementalPower + (mutationOutcome.statBonus.elementalPower ?? 0),
  };

  const behaviorBonus: Partial<BehaviorParams> = {
    willToFight: preview.afterBehavior.willToFight - preview.beforeBehavior.willToFight + (mutationOutcome.behaviorBonus.willToFight ?? 0),
    summonSpeed: preview.afterBehavior.summonSpeed - preview.beforeBehavior.summonSpeed + (mutationOutcome.behaviorBonus.summonSpeed ?? 0),
    obedience: preview.afterBehavior.obedience - preview.beforeBehavior.obedience + (mutationOutcome.behaviorBonus.obedience ?? 0),
    aggressiveness: preview.afterBehavior.aggressiveness - preview.beforeBehavior.aggressiveness + (mutationOutcome.behaviorBonus.aggressiveness ?? 0),
    defensiveness: preview.afterBehavior.defensiveness - preview.beforeBehavior.defensiveness + (mutationOutcome.behaviorBonus.defensiveness ?? 0),
  };

  const monster = createMonsterInstance({
    speciesId: finalSpecies.id,
    customName: params.customName,
    level: 1,
    statBonus,
    behaviorBonus,
    incubationHistory: {
      seedId: preview.seed.id,
      seedName: preview.seed.name,
      temperature: preview.temperature,
      solutionsUsed: params.solutionIds.slice(),
      rngSeed: compositeSeed,
      incubatedAtDay: params.day,
      mutation: mutationOutcome.record,
    },
    inActiveSquad: params.inActiveSquad ?? false,
  });

  return {
    monster,
    preview,
    mutated: mutationOutcome.record.occurred,
  };
}
