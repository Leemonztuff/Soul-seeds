import { getElementEffectiveness } from '../monsters/MonsterStats';
import type { SkillDef } from '../monsters/types';
import type { CombatUnit } from './types';

export interface DamageOutcome {
  amount: number;
  isHeal: boolean;
  isShield: boolean;
  isCrit: boolean;
  elementMult: number;
  coverMult: number;
  flankingBonus: boolean;
  appliedStatus: 'burn' | 'poison' | 'stun' | 'shield' | 'regen' | null;
}

export function nextDeterministicRand(rngState: number): { value: number; nextState: number } {
  let t = (rngState + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState: (rngState + 1) | 0 };
}

export function calculateSkillEffect(
  attacker: CombatUnit,
  target: CombatUnit,
  skill: SkillDef,
  attackerElevation: number,
  targetElevation: number,
  targetCover: number,
  flanking: boolean,
  rngState: number,
): { outcome: DamageOutcome; nextRngState: number } {
  let state = rngState;
  const r1 = nextDeterministicRand(state);
  state = r1.nextState;

  const competencyRank = attacker.competencies[skill.id] ?? 1;
  const masteryMult = 1 + (competencyRank - 1) * 0.12;

  if (skill.category === 'curacion') {
    const healBase = skill.power + Math.round(attacker.elementalPower * 0.8);
    const amount = Math.max(12, Math.round(healBase * masteryMult));
    return {
      outcome: {
        amount,
        isHeal: true,
        isShield: false,
        isCrit: false,
        elementMult: 1,
        coverMult: 1,
        flankingBonus: false,
        appliedStatus: skill.sideEffect === 'regen' ? 'regen' : null,
      },
      nextRngState: state,
    };
  }

  if (skill.category === 'proteccion') {
    return {
      outcome: {
        amount: 0,
        isHeal: false,
        isShield: true,
        isCrit: false,
        elementMult: 1,
        coverMult: 1,
        flankingBonus: false,
        appliedStatus: 'shield',
      },
      nextRngState: state,
    };
  }

  const isMagic = skill.damageType === 'magic';
  const atkStat = isMagic ? attacker.elementalPower : attacker.physicalAttack;
  const defStat = isMagic ? target.mentalDefense : target.physicalDefense;
  const elevBonus = attackerElevation > targetElevation ? 1.1 : attackerElevation < targetElevation ? 0.92 : 1.0;
  const elementMult = getElementEffectiveness(skill.element, target.element);
  const isCrit = r1.value < 0.12 + attacker.agility * 0.002 + attacker.actionPower * 0.0015;
  const critMult = isCrit ? 1.45 : 1.0;
  const shieldMult = target.statuses.some((s) => s.kind === 'shield') ? 0.65 : 1.0;

  // Cobertura: parcial (-25%), total (-50%)
  const coverMult = targetCover >= 2 ? 0.5 : targetCover === 1 ? 0.75 : 1.0;
  // Flanqueo: +20% daño
  const flankMult = flanking ? 1.2 : 1.0;

  const raw =
    (skill.power * 0.72 + atkStat * 0.9 + attacker.actionPower * 0.14 - defStat * 0.52) *
    masteryMult *
    elevBonus *
    elementMult *
    critMult *
    shieldMult *
    coverMult *
    flankMult;
  const amount = Math.max(5, Math.round(raw));

  let appliedStatus: DamageOutcome['appliedStatus'] = null;
  if (skill.sideEffect !== 'none') {
    const r2 = nextDeterministicRand(state);
    state = r2.nextState;
    if (r2.value < 0.45) {
      appliedStatus = skill.sideEffect;
    }
  }

  return {
    outcome: {
      amount,
      isHeal: false,
      isShield: false,
      isCrit,
      elementMult,
      coverMult,
      flankingBonus: flanking,
      appliedStatus,
    },
    nextRngState: state,
  };
}
