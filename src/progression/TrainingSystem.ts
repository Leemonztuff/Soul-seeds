import { getMonsterSpecies, getSkillDef } from '../monsters/MonsterDatabase';
import { grantMonsterExperience } from '../monsters/MonsterStats';
import type { MonsterInstance } from '../monsters/types';

export type TrainingFocus = 'physical' | 'mental' | 'agility' | 'vitality';

export interface TrainingConfig {
  coinCost: number;
  maxTrainingsPerMonster: number;
  maxSkillCompetency: number;
  xpPerSession: number;
  unlockSkillCostCoins: number;
  competencyCostCoins: number;
}

export const TRAINING_CONFIG: TrainingConfig = {
  coinCost: 12,
  maxTrainingsPerMonster: 15,
  maxSkillCompetency: 5,
  xpPerSession: 35,
  unlockSkillCostCoins: 25,
  competencyCostCoins: 18,
};

export interface TrainingOutcome {
  ok: boolean;
  reason?: string;
  monster: MonsterInstance;
  coinsSpent: number;
  unlockedSkillName?: string;
}

export function trainMonsterStats(
  monster: MonsterInstance,
  focus: TrainingFocus,
  playerCoins: number,
): TrainingOutcome {
  if (monster.isDead) {
    return { ok: false, reason: 'No se puede entrenar a una criatura caída.', monster, coinsSpent: 0 };
  }
  if (monster.trainingCount >= TRAINING_CONFIG.maxTrainingsPerMonster) {
    return {
      ok: false,
      reason: `Límite de entrenamientos alcanzado (${TRAINING_CONFIG.maxTrainingsPerMonster}).`,
      monster,
      coinsSpent: 0,
    };
  }
  if (playerCoins < TRAINING_CONFIG.coinCost) {
    return {
      ok: false,
      reason: `Necesitas ${TRAINING_CONFIG.coinCost} oro para entrenar.`,
      monster,
      coinsSpent: 0,
    };
  }

  let updated: MonsterInstance = {
    ...monster,
    trainingCount: monster.trainingCount + 1,
    maxHp: monster.maxHp + (focus === 'vitality' ? 6 : 2),
    hp: Math.min(monster.maxHp + (focus === 'vitality' ? 6 : 2), monster.hp + (focus === 'vitality' ? 6 : 2)),
    physicalAttack: monster.physicalAttack + (focus === 'physical' ? 3 : 0),
    physicalDefense: monster.physicalDefense + (focus === 'physical' ? 2 : focus === 'vitality' ? 1 : 0),
    mentalDefense: monster.mentalDefense + (focus === 'mental' ? 3 : 0),
    elementalPower: monster.elementalPower + (focus === 'mental' ? 3 : 0),
    agility: monster.agility + (focus === 'agility' ? 3 : 0),
    actionPower: monster.actionPower + (focus === 'agility' ? 2 : 1),
    behavior: {
      ...monster.behavior,
      obedience: Math.min(100, monster.behavior.obedience + 2),
      willToFight: Math.min(100, monster.behavior.willToFight + 2),
    },
  };

  const xpRes = grantMonsterExperience(updated, TRAINING_CONFIG.xpPerSession);
  updated = xpRes.monster;

  return {
    ok: true,
    monster: updated,
    coinsSpent: TRAINING_CONFIG.coinCost,
  };
}

export function unlockNextMonsterSkill(
  monster: MonsterInstance,
  playerCoins: number,
): TrainingOutcome {
  if (monster.isDead) {
    return { ok: false, reason: 'Criatura caída.', monster, coinsSpent: 0 };
  }
  if (playerCoins < TRAINING_CONFIG.unlockSkillCostCoins) {
    return {
      ok: false,
      reason: `Necesitas ${TRAINING_CONFIG.unlockSkillCostCoins} oro para desbloquear habilidad.`,
      monster,
      coinsSpent: 0,
    };
  }

  const species = getMonsterSpecies(monster.speciesId);
  if (!species) {
    return { ok: false, reason: 'Especie desconocida.', monster, coinsSpent: 0 };
  }

  const nextSkillId = species.unlockableSkills.find((sk) => !monster.skills.includes(sk));
  if (!nextSkillId) {
    return { ok: false, reason: 'Ya domina todas sus habilidades nativas.', monster, coinsSpent: 0 };
  }

  const skillDef = getSkillDef(nextSkillId);
  const updated: MonsterInstance = {
    ...monster,
    skills: [...monster.skills, nextSkillId],
    competencies: { ...monster.competencies, [nextSkillId]: 1 },
  };

  return {
    ok: true,
    monster: updated,
    coinsSpent: TRAINING_CONFIG.unlockSkillCostCoins,
    unlockedSkillName: skillDef?.name ?? nextSkillId,
  };
}

export function upgradeSkillCompetency(
  monster: MonsterInstance,
  skillId: string,
  playerCoins: number,
): TrainingOutcome {
  if (monster.isDead) {
    return { ok: false, reason: 'Criatura caída.', monster, coinsSpent: 0 };
  }
  if (!monster.skills.includes(skillId)) {
    return { ok: false, reason: 'El monstruo no conoce esa habilidad.', monster, coinsSpent: 0 };
  }
  const curRank = monster.competencies[skillId] ?? 1;
  if (curRank >= TRAINING_CONFIG.maxSkillCompetency) {
    return { ok: false, reason: 'Competencia ya al máximo.', monster, coinsSpent: 0 };
  }
  if (playerCoins < TRAINING_CONFIG.competencyCostCoins) {
    return {
      ok: false,
      reason: `Necesitas ${TRAINING_CONFIG.competencyCostCoins} oro para mejorar competencia.`,
      monster,
      coinsSpent: 0,
    };
  }

  const updated: MonsterInstance = {
    ...monster,
    competencies: { ...monster.competencies, [skillId]: curRank + 1 },
  };

  return {
    ok: true,
    monster: updated,
    coinsSpent: TRAINING_CONFIG.competencyCostCoins,
  };
}
