import type { ElementFamily, MonsterInstance } from './types';

export const ELEMENT_ADVANTAGES: Record<ElementFamily, ElementFamily[]> = {
  ignis: ['sylva'],
  sylva: ['aqua', 'wind'],
  aqua: ['ignis'],
  wind: ['sylva'],
  normal: [],
};

export function getElementEffectiveness(attacker: ElementFamily, defender: ElementFamily): number {
  if (ELEMENT_ADVANTAGES[attacker]?.includes(defender)) return 1.3;
  if (ELEMENT_ADVANTAGES[defender]?.includes(attacker)) return 0.78;
  return 1.0;
}

export function computeNextLevelXp(level: number): number {
  return 60 + level * 45;
}

export function grantMonsterExperience(monster: MonsterInstance, xpGain: number): {
  monster: MonsterInstance;
  leveledUp: boolean;
  levelsGained: number;
} {
  if (monster.isDead || xpGain <= 0) {
    return { monster, leveledUp: false, levelsGained: 0 };
  }

  let cur = { ...monster, xp: monster.xp + xpGain };
  let levelsGained = 0;

  while (cur.xp >= cur.nextLevelXp && cur.level < 50) {
    cur.xp -= cur.nextLevelXp;
    cur.level += 1;
    levelsGained += 1;
    cur.nextLevelXp = computeNextLevelXp(cur.level);

    const hpGain = 4 + Math.floor(cur.level * 0.4);
    const mpGain = 2;
    cur.maxHp += hpGain;
    cur.hp = Math.min(cur.maxHp, cur.hp + hpGain);
    cur.maxMp += mpGain;
    cur.mp = Math.min(cur.maxMp, cur.mp + mpGain);
    cur.physicalAttack += 2;
    cur.physicalDefense += 2;
    cur.mentalDefense += 2;
    cur.agility += 1 + (cur.level % 2);
    cur.actionPower += 1;
    cur.elementalPower += 2;
  }

  return {
    monster: cur,
    leveledUp: levelsGained > 0,
    levelsGained,
  };
}

export interface StatComparisonDelta {
  hp: number;
  mp: number;
  physicalAttack: number;
  physicalDefense: number;
  mentalDefense: number;
  agility: number;
  actionPower: number;
  elementalPower: number;
}

export function compareMonsters(a: MonsterInstance, b: MonsterInstance): StatComparisonDelta {
  return {
    hp: a.maxHp - b.maxHp,
    mp: a.maxMp - b.maxMp,
    physicalAttack: a.physicalAttack - b.physicalAttack,
    physicalDefense: a.physicalDefense - b.physicalDefense,
    mentalDefense: a.mentalDefense - b.mentalDefense,
    agility: a.agility - b.agility,
    actionPower: a.actionPower - b.actionPower,
    elementalPower: a.elementalPower - b.elementalPower,
  };
}

export function clampBehavior(val: number): number {
  return Math.max(10, Math.min(100, Math.round(val)));
}

export function computeSummonDelayTurns(summonSpeed: number): number {
  if (summonSpeed >= 80) return 0; // Immediate materialization
  if (summonSpeed >= 55) return 1; // 1 turn materialization
  return 2; // 2 turns materialization
}
