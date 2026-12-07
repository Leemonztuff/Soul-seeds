import type { MonsterInstance } from '../monsters/types';
import { getMonsterSpecies } from './MonsterDatabase';

export interface EvolutionResult {
  success: boolean;
  monster?: MonsterInstance;
  error?: string;
}

const EVOLUTION_MAP: Record<string, string> = {
  emberling: 'solflare',
  mossback: 'treant_guardian',
  aquafin: 'tidegoliath',
  thornbeast: 'thorn_emperor',
  stoneclaw: 'titanolith',
  galehawk: 'stormlord',
  pearlcrab: 'abyssal_leviathan',
  cinderwyrm: 'sol_wyrm',
  tidalwyrm: 'oceanus_serpent',
  lamia: 'naga_queen',
  wispkin: 'astral_sylph',
  ashjackal: 'lunar_hound',
  lampdjinn: 'solar_djinn',
};

export function canMonsterEvolve(monster: MonsterInstance): boolean {
  if (monster.level < 10) return false;
  const currentSpecies = getMonsterSpecies(monster.speciesId);
  if (!currentSpecies) return false;
  return Boolean(EVOLUTION_MAP[monster.speciesId]);
}

export function getEvolutionTargetSpeciesId(speciesId: string): string | undefined {
  return EVOLUTION_MAP[speciesId];
}

export function executeEvolution(monster: MonsterInstance): EvolutionResult {
  if (monster.level < 10) {
    return { success: false, error: 'El monstruo necesita alcanzar al menos Nivel 10 para evolucionar.' };
  }
  const targetId = EVOLUTION_MAP[monster.speciesId];
  if (!targetId) {
    return { success: false, error: 'Esta especie ya ha alcanzado su máximo potencial evolutivo.' };
  }
  const targetSpecies = getMonsterSpecies(targetId);
  if (!targetSpecies) {
    return { success: false, error: 'Especie de evolución no encontrada.' };
  }

  const upgradedMonster: MonsterInstance = {
    ...monster,
    speciesId: targetId,
    name: monster.name === getMonsterSpecies(monster.speciesId)?.name ? targetSpecies.name : monster.name,
    maxHp: monster.maxHp + 28,
    hp: monster.hp + 28,
    maxMp: monster.maxMp + 12,
    mp: monster.mp + 12,
    physicalAttack: monster.physicalAttack + 10,
    physicalDefense: monster.physicalDefense + 8,
    mentalDefense: monster.mentalDefense + 8,
    agility: monster.agility + 7,
    elementalPower: monster.elementalPower + 10,
    skills: Array.from(new Set([...monster.skills, ...targetSpecies.unlockableSkills])),
  };

  return { success: true, monster: upgradedMonster };
}
