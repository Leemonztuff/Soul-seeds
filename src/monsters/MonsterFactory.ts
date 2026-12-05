import { getMonsterSpecies } from './MonsterDatabase';
import { clampBehavior, computeNextLevelXp } from './MonsterStats';
import type {
  BehaviorParams,
  IncubationHistory,
  MonsterBaseStats,
  MonsterInstance,
} from './types';

export interface CreateMonsterOptions {
  speciesId: string;
  customName?: string;
  level?: number;
  statBonus?: Partial<MonsterBaseStats>;
  behaviorBonus?: Partial<BehaviorParams>;
  extraSkills?: string[];
  incubationHistory: IncubationHistory;
  inActiveSquad?: boolean;
  idOverride?: string;
}

let idCounter = 1;

export function createMonsterInstance(opts: CreateMonsterOptions): MonsterInstance {
  const species = getMonsterSpecies(opts.speciesId) ?? getMonsterSpecies('breezefawn')!;
  const level = Math.max(1, opts.level ?? 1);
  const levelScale = level - 1;

  const sb = opts.statBonus ?? {};
  const bb = opts.behaviorBonus ?? {};

  const maxHp = Math.max(20, species.baseStats.hp + levelScale * 4 + (sb.hp ?? 0));
  const maxMp = Math.max(8, species.baseStats.mp + levelScale * 2 + (sb.mp ?? 0));
  const physicalAttack = Math.max(5, species.baseStats.physicalAttack + levelScale * 2 + (sb.physicalAttack ?? 0));
  const physicalDefense = Math.max(5, species.baseStats.physicalDefense + levelScale * 2 + (sb.physicalDefense ?? 0));
  const mentalDefense = Math.max(5, species.baseStats.mentalDefense + levelScale * 2 + (sb.mentalDefense ?? 0));
  const agility = Math.max(5, species.baseStats.agility + levelScale * 1 + (sb.agility ?? 0));
  const actionPower = Math.max(5, species.baseStats.actionPower + levelScale * 1 + (sb.actionPower ?? 0));
  const elementalPower = Math.max(5, species.baseStats.elementalPower + levelScale * 2 + (sb.elementalPower ?? 0));

  const behavior: BehaviorParams = {
    willToFight: clampBehavior(species.defaultBehavior.willToFight + (bb.willToFight ?? 0)),
    summonSpeed: clampBehavior(species.defaultBehavior.summonSpeed + (bb.summonSpeed ?? 0)),
    obedience: clampBehavior(species.defaultBehavior.obedience + (bb.obedience ?? 0)),
    aggressiveness: clampBehavior(species.defaultBehavior.aggressiveness + (bb.aggressiveness ?? 0)),
    defensiveness: clampBehavior(species.defaultBehavior.defensiveness + (bb.defensiveness ?? 0)),
  };

  const skillsSet = new Set<string>(species.startingSkills);
  if (opts.extraSkills) {
    for (const sk of opts.extraSkills) {
      skillsSet.add(sk);
    }
  }
  if (opts.incubationHistory.mutation.grantedSkillId) {
    skillsSet.add(opts.incubationHistory.mutation.grantedSkillId);
  }
  const skills = Array.from(skillsSet);
  const competencies: Record<string, number> = {};
  for (const sk of skills) {
    competencies[sk] = 1;
  }

  const paletteColors: [number, number, number] = [...species.paletteColors];
  if (opts.incubationHistory.mutation.colorTintIndex !== null) {
    paletteColors[2] = opts.incubationHistory.mutation.colorTintIndex;
  }

  const uid = opts.idOverride ?? `mon_${opts.incubationHistory.rngSeed}_${idCounter++}`;

  return {
    id: uid,
    speciesId: species.id,
    name: opts.customName ?? species.name,
    family: species.family,
    element: species.element,
    archetype: species.archetype,
    level,
    xp: 0,
    nextLevelXp: computeNextLevelXp(level),
    hp: maxHp,
    maxHp,
    mp: maxMp,
    maxMp,
    physicalAttack,
    physicalDefense,
    mentalDefense,
    agility,
    actionPower,
    elementalPower,
    behavior,
    skills,
    competencies,
    trainingCount: 0,
    inActiveSquad: opts.inActiveSquad ?? false,
    isDead: false,
    incubationHistory: opts.incubationHistory,
    paletteColors,
  };
}
