import monstersData from '../data/monsters.json';
import skillsData from '../data/skills.json';
import type { MonsterSpecies, SkillDef } from './types';

const SPECIES_LIST: MonsterSpecies[] = monstersData as unknown as MonsterSpecies[];
const SKILLS_LIST: SkillDef[] = skillsData as unknown as SkillDef[];

const SPECIES_MAP = new Map<string, MonsterSpecies>(SPECIES_LIST.map((s) => [s.id, s]));
const SKILL_MAP = new Map<string, SkillDef>(SKILLS_LIST.map((sk) => [sk.id, sk]));

export function getAllMonsterSpecies(): readonly MonsterSpecies[] {
  return SPECIES_LIST;
}

export function getMonsterSpecies(id: string): MonsterSpecies | undefined {
  return SPECIES_MAP.get(id);
}

export function getAllSkills(): readonly SkillDef[] {
  return SKILLS_LIST;
}

export function getSkillDef(id: string): SkillDef | undefined {
  return SKILL_MAP.get(id);
}

export function getSkillsForMonster(skillIds: readonly string[]): SkillDef[] {
  const result: SkillDef[] = [];
  for (const id of skillIds) {
    const sk = SKILL_MAP.get(id);
    if (sk) result.push(sk);
  }
  return result;
}
