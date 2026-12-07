import { ROLES } from '../core/palette';
import type { BehaviorParams, ElementFamily, MonsterArchetype, MutationRecord } from '../monsters/types';
import type {
  CreatureRigId,
  MutationVisualTraits,
  PersonalityArchetype,
  PersonalityPosture,
  VfxKind,
} from './types';

export const SIGNATURE_CREATURE_IDS: readonly Exclude<CreatureRigId, 'summoner'>[] = [
  'emberling',
  'mossback',
  'aquafin',
  'stoneclaw',
  'wispkin',
  'thornbeast',
] as const;

export const ALL_MONSTER_RIG_IDS: readonly Exclude<CreatureRigId, 'summoner'>[] = [
  'emberling',
  'mossback',
  'aquafin',
  'stoneclaw',
  'wispkin',
  'thornbeast',
  'avian',
  'serpent',
  'scarab',
  'lamia',
] as const;

const SPECIES_TO_RIG: Record<string, CreatureRigId> = {
  // 6 Signature Overhaul Creatures
  emberling: 'emberling',
  mossback: 'mossback',
  aquafin: 'aquafin',
  stoneclaw: 'stoneclaw',
  wispkin: 'wispkin',
  thornbeast: 'thornbeast',
  // Extended species mapped across all 9 creature rigs
  cindefox: 'emberling',
  sproutimp: 'emberling',
  pyrohorn: 'thornbeast',
  breezefawn: 'thornbeast',
  ashjackal: 'thornbeast',
  magmagolem: 'stoneclaw',
  basaltusk: 'stoneclaw',
  frostgolem: 'stoneclaw',
  mossowl: 'avian',
  auradrake: 'avian',
  suncrest: 'avian',
  galehawk: 'avian',
  glacierwing: 'avian',
  cinderwyrm: 'serpent',
  fernviper: 'serpent',
  tidalwyrm: 'serpent',
  thornback: 'scarab',
  abyssshell: 'scarab',
  forgebeetle: 'scarab',
  barkscarab: 'scarab',
  pearlcrab: 'scarab',
  tidefrog: 'aquafin',
  kelptoad: 'aquafin',
  coralwisp: 'wispkin',
  lampdjinn: 'wispkin',
  petalwisp: 'wispkin',
  lamia: 'lamia',
  summoner: 'summoner',
};

export function resolveCreatureRigId(
  speciesId?: string | null,
  archetype?: MonsterArchetype | 'summoner',
): CreatureRigId {
  if (speciesId && SPECIES_TO_RIG[speciesId]) {
    return SPECIES_TO_RIG[speciesId];
  }
  switch (archetype) {
    case 'summoner':
      return 'summoner';
    case 'fox':
      return 'emberling';
    case 'amphibian':
      return 'aquafin';
    case 'golem':
      return 'stoneclaw';
    case 'wisp':
      return 'wispkin';
    case 'avian':
      return 'avian';
    case 'horned':
      return 'thornbeast';
    default:
      return 'mossback';
  }
}

export function resolveAmbientVfxKind(rigId: CreatureRigId, element: ElementFamily): VfxKind | null {
  switch (rigId) {
    case 'emberling':
      return 'embers';
    case 'mossback':
      return 'leaves';
    case 'aquafin':
      return 'water';
    case 'stoneclaw':
      return 'rock';
    case 'wispkin':
      return 'magic';
    case 'thornbeast':
      return 'dust';
    case 'avian':
      return element === 'ignis' ? 'embers' : element === 'aqua' || element === 'wind' ? 'water' : 'leaves';
    case 'serpent':
      return element === 'ignis' ? 'embers' : element === 'aqua' ? 'water' : 'leaves';
    case 'scarab':
      return element === 'ignis' ? 'embers' : element === 'aqua' ? 'water' : 'rock';
    case 'lamia':
      return element === 'aqua' ? 'water' : element === 'ignis' ? 'embers' : 'magic';
    case 'summoner':
      return null;
    default:
      if (element === 'ignis') return 'embers';
      if (element === 'aqua') return 'water';
      if (element === 'sylva') return 'leaves';
      return 'magic';
  }
}

export function resolveSkillVfxKind(element: ElementFamily, rigId: CreatureRigId): VfxKind {
  if (rigId === 'stoneclaw' || rigId === 'scarab') return element === 'aqua' ? 'water' : 'rock';
  if (rigId === 'wispkin' || rigId === 'lamia') return 'magic';
  if (element === 'ignis') return 'embers';
  if (element === 'aqua') return 'water';
  if (element === 'sylva') return 'leaves';
  return 'magic';
}

/**
 * Derives visual posture, idle tempo, and expressiveness directly from
 * a creature's real behavior stats and agility.
 */
export function computePersonalityPosture(
  behavior: BehaviorParams,
  agility: number,
): PersonalityPosture {
  const { aggressiveness, defensiveness, willToFight, summonSpeed } = behavior;

  let archetype: PersonalityArchetype = 'balanced';
  if (willToFight < 58 && defensiveness >= aggressiveness) {
    archetype = 'timid';
  } else if (aggressiveness >= 72 && aggressiveness >= defensiveness + 15) {
    archetype = 'aggressive';
  } else if (defensiveness >= 72 && defensiveness >= aggressiveness + 12) {
    archetype = 'defensive';
  } else if (agility >= 16 || summonSpeed >= 78) {
    archetype = 'swift';
  }

  switch (archetype) {
    case 'aggressive':
      return {
        archetype,
        label: 'Agresiva',
        forwardLean: 0.16,
        tempoScale: 1.18,
        bounceScale: 1.15,
        headAlertness: 0.08,
        recoilScale: 0.9,
      };
    case 'defensive':
      return {
        archetype,
        label: 'Defensiva',
        forwardLean: -0.05,
        tempoScale: 0.82,
        bounceScale: 0.72,
        headAlertness: 0.05,
        recoilScale: 0.65,
      };
    case 'timid':
      return {
        archetype,
        label: 'Tímida',
        forwardLean: -0.14,
        tempoScale: 0.95,
        bounceScale: 0.85,
        headAlertness: 0.22,
        recoilScale: 1.35,
      };
    case 'swift':
      return {
        archetype,
        label: 'Ágil',
        forwardLean: 0.08,
        tempoScale: 1.32,
        bounceScale: 1.25,
        headAlertness: 0.14,
        recoilScale: 1.05,
      };
    default:
      return {
        archetype: 'balanced',
        label: 'Equilibrada',
        forwardLean: 0.03,
        tempoScale: 1.0,
        bounceScale: 1.0,
        headAlertness: 0.09,
        recoilScale: 1.0,
      };
  }
}

/**
 * Translates real gameplay mutations into coherent anatomical and VFX changes.
 * Never invents cosmetic mutations when mutation.occurred is false.
 */
export function resolveMutationVisuals(mutation?: MutationRecord | null): MutationVisualTraits {
  if (!mutation || !mutation.occurred) {
    return {
      hasMutation: false,
      variantKind: 'none',
      addCrownHalo: false,
      addCrystalSpines: false,
      addFeralHorns: false,
      eyeColorOverride: null,
      extraVfx: null,
      visualSummary: 'Sin rasgos mutantes',
    };
  }

  const name = (mutation.variantName ?? '').toLowerCase();
  if (name.includes('áurea') || name.includes('aurea')) {
    return {
      hasMutation: true,
      variantKind: 'aurea',
      addCrownHalo: true,
      addCrystalSpines: false,
      addFeralHorns: false,
      eyeColorOverride: ROLES.uiGold,
      extraVfx: 'magic',
      visualSummary: 'Corona áurea, ojos dorados y aura arcana',
    };
  }
  if (name.includes('cristal')) {
    return {
      hasMutation: true,
      variantKind: 'cristalina',
      addCrownHalo: false,
      addCrystalSpines: true,
      addFeralHorns: false,
      eyeColorOverride: 5, // aqua-vivo
      extraVfx: 'magic',
      visualSummary: 'Cristales dorsales, ojos luminosos y destellos',
    };
  }
  return {
    hasMutation: true,
    variantKind: 'feral',
    addCrownHalo: false,
    addCrystalSpines: false,
    addFeralHorns: true,
    eyeColorOverride: 24, // naranja-teja
    extraVfx: 'embers',
    visualSummary: 'Cuernos ferales, mirada ardiente y chispas',
  };
}

export type MonsterRarityLabel = 'Común' | 'Poco común' | 'Rara' | 'Épica';

const SPECIES_RARITY: Record<string, MonsterRarityLabel> = {
  emberling: 'Común',
  mossback: 'Común',
  aquafin: 'Común',
  stoneclaw: 'Poco común',
  wispkin: 'Rara',
  thornbeast: 'Rara',
  breezefawn: 'Común',
  cindefox: 'Común',
  tidefrog: 'Común',
  pyrohorn: 'Poco común',
  mossowl: 'Poco común',
  thornback: 'Poco común',
  coralwisp: 'Rara',
  magmagolem: 'Rara',
  abyssshell: 'Rara',
  auradrake: 'Épica',
  ashjackal: 'Poco común',
  forgebeetle: 'Poco común',
  cinderwyrm: 'Rara',
  suncrest: 'Épica',
  lampdjinn: 'Rara',
  basaltusk: 'Épica',
  fernviper: 'Poco común',
  petalwisp: 'Rara',
  barkscarab: 'Poco común',
  galehawk: 'Rara',
  sproutimp: 'Común',
  glacierwing: 'Rara',
  tidalwyrm: 'Rara',
  kelptoad: 'Poco común',
  frostgolem: 'Épica',
  pearlcrab: 'Poco común',
  lamia: 'Rara',
};

export function resolveSpeciesRarity(
  speciesId: string,
  mutated = false,
): MonsterRarityLabel {
  const base = SPECIES_RARITY[speciesId] ?? 'Común';
  if (!mutated) return base;
  if (base === 'Común') return 'Rara';
  return 'Épica';
}
