import { mulberry32 } from '../core/rng';
import type { BehaviorParams, MonsterBaseStats, MutationRecord } from '../monsters/types';

export interface MutationConfig {
  baseChance: number;
  perExtraSolutionBonus: number;
  extremeTempBonus: number;
  maxChance: number;
}

export const MUTATION_CONFIG: MutationConfig = {
  baseChance: 0.06,
  perExtraSolutionBonus: 0.025,
  extremeTempBonus: 0.04,
  maxChance: 0.18,
};

export interface MutationOutcome {
  record: MutationRecord;
  statBonus: Partial<MonsterBaseStats>;
  behaviorBonus: Partial<BehaviorParams>;
  speciesOverride?: string;
}

const MUTATION_VARIANTS = [
  {
    variantName: 'Variante Áurea',
    statBonus: { hp: 8, elementalPower: 6, actionPower: 4 },
    behaviorBonus: { willToFight: 10, summonSpeed: 6 },
    grantedSkillId: 'sk_nova_special',
    colorTintIndex: 18,
    summary: '+8 PV, +6 Poder Elemental, +4 Actuación · Habilidad: Pulso Primordial',
  },
  {
    variantName: 'Mutación Cristalina',
    statBonus: { mentalDefense: 6, physicalDefense: 5, mp: 6 },
    behaviorBonus: { obedience: 12, defensiveness: 8 },
    grantedSkillId: 'sk_iron_guard',
    colorTintIndex: 25,
    summary: '+6 Def.Mental, +5 Def.Física, +6 PM · Habilidad: Escudo Bastión',
  },
  {
    variantName: 'Mutación Feral',
    statBonus: { physicalAttack: 7, agility: 5 },
    behaviorBonus: { aggressiveness: 12, summonSpeed: 10, obedience: -6 },
    grantedSkillId: 'sk_pierce_shot',
    colorTintIndex: 24,
    summary: '+7 Atq.Físico, +5 Agilidad · Habilidad: Dardo Espiral',
  },
] as const;

export function rollMutation(
  rngSeed: number,
  temperature: number,
  solutionCount: number,
): MutationOutcome {
  const rng = mulberry32(rngSeed ^ 0x9e3779b9);
  const isExtremeTemp = temperature === 1 || temperature === 9;
  const chance = Math.min(
    MUTATION_CONFIG.maxChance,
    MUTATION_CONFIG.baseChance +
      Math.max(0, solutionCount - 1) * MUTATION_CONFIG.perExtraSolutionBonus +
      (isExtremeTemp ? MUTATION_CONFIG.extremeTempBonus : 0),
  );

  const roll = rng();
  if (roll >= chance) {
    return {
      record: {
        occurred: false,
        variantName: null,
        statBoostSummary: 'Sin mutación',
        grantedSkillId: null,
        colorTintIndex: null,
      },
      statBonus: {},
      behaviorBonus: {},
    };
  }

  // Rare chance to become Draco Áureo if extreme temp + 3 solutions
  const rareSpeciesRoll = rng();
  const variantIdx = Math.floor(rng() * MUTATION_VARIANTS.length);
  const variant = MUTATION_VARIANTS[variantIdx];

  return {
    record: {
      occurred: true,
      variantName: variant.variantName,
      statBoostSummary: variant.summary,
      grantedSkillId: variant.grantedSkillId,
      colorTintIndex: variant.colorTintIndex,
    },
    statBonus: { ...variant.statBonus },
    behaviorBonus: { ...variant.behaviorBonus },
    speciesOverride: isExtremeTemp && solutionCount >= 3 && rareSpeciesRoll < 0.35 ? 'auradrake' : undefined,
  };
}
