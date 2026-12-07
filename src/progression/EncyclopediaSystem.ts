import type { EncyclopediaProgress, ZoneId } from '../core/SaveManager';
import { getAllSeeds } from '../incubation/SeedDatabase';
import { getAllSolutions } from '../incubation/SolutionDatabase';
import { getAllMonsterSpecies, getAllSkills } from '../monsters/MonsterDatabase';
import type { MonsterInstance } from '../monsters/types';
import { getAllItems } from './InventorySystem';

export interface EncyclopediaMilestoneDef {
  id: string;
  title: string;
  description: string;
  check: (enc: EncyclopediaProgress) => boolean;
}

export const ENCYCLOPEDIA_ZONES: readonly { id: ZoneId; name: string; hint: string }[] = [
  {
    id: 'pueblo_central',
    name: 'Pueblo Central',
    hint: 'Tu aldea de partida, sede de la incubadora, tienda, círculo de entrenamiento y arena.',
  },
  {
    id: 'pradera_rio',
    name: 'Pradera del Río',
    hint: 'Cruza los senderos al sur del pueblo hasta la costa, el faro y el muelle de embarque.',
  },
  {
    id: 'senda_bosque',
    name: 'Senda del Bosque',
    hint: 'Vence al Capitán Bramble en la Arena del Pueblo para abrir el puente hacia el bosque oriental.',
  },
  {
    id: 'puerto_brisa',
    name: 'Puerto Brisa (Solsticio)',
    hint: 'Ciudad portuaria del Continente del Solsticio. Toma el barco en el Muelle del Sur para desembarcar aquí.',
  },
  {
    id: 'selva_cristal',
    name: 'Selva de Cristal (Solsticio)',
    hint: 'Bioma occidental del nuevo continente cubierto de palmas tropicales, laguna turquesa y geodas.',
  },
  {
    id: 'meseta_basalto',
    name: 'Meseta de Basalto (Solsticio)',
    hint: 'Bioma oriental de tierra ocre, columnas volcánicas y criaturas ígneas salvajes.',
  },
  {
    id: 'ciudadela_sol',
    name: 'Ciudadela del Sol (Solsticio)',
    hint: 'Ciudad alta al norte del Continente del Solsticio con plaza solar, incubadora y Gran Arena.',
  },
] as const;

export const ENCYCLOPEDIA_MILESTONES: readonly EncyclopediaMilestoneDef[] = [
  {
    id: 'm_first_sight',
    title: 'Ojo de Naturalista',
    description: 'Avista o enfrenta a 2 especies de monstruos distintas.',
    check: (e) => e.seenSpecies.length >= 2,
  },
  {
    id: 'm_first_gather',
    title: 'Herbolario del Claro',
    description: 'Descubre al menos 5 variedades entre semillas y soluciones químicas.',
    check: (e) => e.discoveredSeeds.length + e.discoveredSolutions.length >= 5,
  },
  {
    id: 'm_first_hatch',
    title: 'Despertar Botánico',
    description: 'Realiza tu primera incubación en la cámara alquímica.',
    check: (e) => e.totalIncubations >= 1,
  },
  {
    id: 'm_first_mutation',
    title: 'Anomalía Viva',
    description: 'Provoca una mutación genética al combinar temperatura y soluciones.',
    check: (e) => e.totalMutations >= 1,
  },
  {
    id: 'm_first_victory',
    title: 'Bautismo Táctico',
    description: 'Consigue tu primera victoria en combate táctico.',
    check: (e) => e.totalBattlesWon >= 1,
  },
  {
    id: 'm_forest_path',
    title: 'Más Allá del Puente',
    description: 'Explora la Senda del Bosque al este del pueblo.',
    check: (e) => e.discoveredZones.includes('senda_bosque'),
  },
  {
    id: 'm_voyager',
    title: 'Navegante del Solsticio',
    description: 'Zarpa desde el Muelle del Sur y desembarca en Puerto Brisa.',
    check: (e) => e.discoveredZones.includes('puerto_brisa'),
  },
  {
    id: 'm_all_zones',
    title: 'Cartógrafo de Dos Mundos',
    description: 'Explora las 7 regiones entre el Valle Inicial y el Continente del Solsticio.',
    check: (e) => e.discoveredZones.length >= 7,
  },
  {
    id: 'm_naturalist_8',
    title: 'Cuaderno de Campo',
    description: 'Registra 8 especies diferentes de criaturas en el bestiario.',
    check: (e) => e.seenSpecies.length >= 8,
  },
  {
    id: 'm_alchemist_5',
    title: 'Alquimista Experimental',
    description: 'Documenta 5 fórmulas distintas de semilla + temperatura.',
    check: (e) => e.discoveredRecipes.length >= 5,
  },
  {
    id: 'm_master_breeder',
    title: 'Archivo Viviente',
    description: 'Obtén 6 especies distintas mediante crianza e incubación.',
    check: (e) => e.obtainedSpecies.length >= 6,
  },
] as const;

export function createEmptyEncyclopedia(): EncyclopediaProgress {
  return {
    seenSpecies: [],
    obtainedSpecies: [],
    mutatedSpecies: [],
    discoveredSeeds: [],
    discoveredSolutions: [],
    discoveredItems: [],
    discoveredSkills: [],
    discoveredRecipes: [],
    discoveredZones: ['pueblo_central'],
    milestones: [],
    totalIncubations: 0,
    totalMutations: 0,
    totalBattlesWon: 0,
  };
}

function uniquePush<T extends string>(list: readonly T[], value: T): T[] {
  if (!value || list.includes(value)) return [...list];
  return [...list, value];
}

function uniqueMerge<T extends string>(base: readonly T[], additions: readonly T[]): T[] {
  const seen = new Set<T>(base);
  const out = [...base];
  for (const item of additions) {
    if (item && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

export function formatRecipeKey(seedId: string, temperature: number, speciesId: string): string {
  return `${seedId}@${temperature}=>${speciesId}`;
}

export function parseRecipeKey(
  key: string,
): { seedId: string; temperature: number; speciesId: string } | null {
  const arrowIdx = key.indexOf('=>');
  if (arrowIdx <= 0) return null;
  const left = key.slice(0, arrowIdx);
  const speciesId = key.slice(arrowIdx + 2);
  const atIdx = left.lastIndexOf('@');
  if (atIdx <= 0 || !speciesId) return null;
  const seedId = left.slice(0, atIdx);
  const temperature = Number(left.slice(atIdx + 1));
  if (!seedId || !Number.isFinite(temperature)) return null;
  return { seedId, temperature, speciesId };
}

export function evaluateMilestones(progress: EncyclopediaProgress): EncyclopediaProgress {
  const nextMilestones = [...progress.milestones];
  for (const m of ENCYCLOPEDIA_MILESTONES) {
    if (!nextMilestones.includes(m.id) && m.check(progress)) {
      nextMilestones.push(m.id);
    }
  }
  if (nextMilestones.length === progress.milestones.length) return progress;
  return { ...progress, milestones: nextMilestones };
}

export function syncEncyclopediaWithState(source: {
  encyclopedia?: Partial<EncyclopediaProgress>;
  discoveredSeeds: readonly string[];
  seedsInventory: Record<string, number>;
  solutionsInventory: Record<string, number>;
  itemsInventory: Record<string, number>;
  monsters: readonly MonsterInstance[];
  unlockedZones: readonly ZoneId[];
  currentZone: ZoneId;
  arenaWins: number;
  defeatedEnemies: readonly string[];
}): EncyclopediaProgress {
  const prev = source.encyclopedia;
  const empty = createEmptyEncyclopedia();

  let seenSpecies = uniqueMerge(prev?.seenSpecies ?? empty.seenSpecies, []);
  let obtainedSpecies = uniqueMerge(prev?.obtainedSpecies ?? empty.obtainedSpecies, []);
  let mutatedSpecies = uniqueMerge(prev?.mutatedSpecies ?? empty.mutatedSpecies, []);
  let discoveredSeeds = uniqueMerge(
    prev?.discoveredSeeds ?? empty.discoveredSeeds,
    [...source.discoveredSeeds, ...Object.keys(source.seedsInventory)],
  );
  let discoveredSolutions = uniqueMerge(
    prev?.discoveredSolutions ?? empty.discoveredSolutions,
    Object.keys(source.solutionsInventory),
  );
  let discoveredItems = uniqueMerge(
    prev?.discoveredItems ?? empty.discoveredItems,
    Object.keys(source.itemsInventory),
  );
  let discoveredSkills = uniqueMerge(prev?.discoveredSkills ?? empty.discoveredSkills, []);
  let discoveredRecipes = uniqueMerge(prev?.discoveredRecipes ?? empty.discoveredRecipes, []);
  const discoveredZones = uniqueMerge(
    prev?.discoveredZones ?? empty.discoveredZones,
    [source.currentZone, ...source.unlockedZones.filter((z) => z === source.currentZone || z === 'pueblo_central')],
  );

  let inferredIncubations = 0;
  let inferredMutations = 0;

  for (const m of source.monsters) {
    seenSpecies = uniquePush(seenSpecies, m.speciesId);
    obtainedSpecies = uniquePush(obtainedSpecies, m.speciesId);
    discoveredSkills = uniqueMerge(discoveredSkills, m.skills);
    if (m.incubationHistory?.seedId) {
      discoveredSeeds = uniquePush(discoveredSeeds, m.incubationHistory.seedId);
      if (m.id !== 'starter_emberling') {
        inferredIncubations += 1;
        discoveredRecipes = uniquePush(
          discoveredRecipes,
          formatRecipeKey(m.incubationHistory.seedId, m.incubationHistory.temperature, m.speciesId),
        );
      }
    }
    if (m.incubationHistory?.solutionsUsed) {
      discoveredSolutions = uniqueMerge(discoveredSolutions, m.incubationHistory.solutionsUsed);
    }
    if (m.incubationHistory?.mutation?.occurred) {
      mutatedSpecies = uniquePush(mutatedSpecies, m.speciesId);
      inferredMutations += 1;
    }
  }

  const next: EncyclopediaProgress = {
    seenSpecies,
    obtainedSpecies,
    mutatedSpecies,
    discoveredSeeds,
    discoveredSolutions,
    discoveredItems,
    discoveredSkills,
    discoveredRecipes,
    discoveredZones,
    milestones: Array.isArray(prev?.milestones) ? [...prev.milestones] : [],
    totalIncubations: Math.max(prev?.totalIncubations ?? 0, inferredIncubations),
    totalMutations: Math.max(prev?.totalMutations ?? 0, inferredMutations),
    totalBattlesWon: Math.max(prev?.totalBattlesWon ?? 0, source.arenaWins + source.defeatedEnemies.length),
  };

  return evaluateMilestones(next);
}

export function recordSpeciesSeen(
  progress: EncyclopediaProgress,
  speciesIds: readonly string[],
): EncyclopediaProgress {
  const seenSpecies = uniqueMerge(progress.seenSpecies, speciesIds);
  if (seenSpecies.length === progress.seenSpecies.length) return progress;
  return evaluateMilestones({ ...progress, seenSpecies });
}

export function recordSeedDiscovered(
  progress: EncyclopediaProgress,
  seedId: string,
): EncyclopediaProgress {
  if (!seedId || progress.discoveredSeeds.includes(seedId)) return progress;
  return evaluateMilestones({
    ...progress,
    discoveredSeeds: uniquePush(progress.discoveredSeeds, seedId),
  });
}

export function recordSolutionDiscovered(
  progress: EncyclopediaProgress,
  solutionId: string,
): EncyclopediaProgress {
  if (!solutionId || progress.discoveredSolutions.includes(solutionId)) return progress;
  return evaluateMilestones({
    ...progress,
    discoveredSolutions: uniquePush(progress.discoveredSolutions, solutionId),
  });
}

export function recordItemDiscovered(
  progress: EncyclopediaProgress,
  itemId: string,
): EncyclopediaProgress {
  if (!itemId || progress.discoveredItems.includes(itemId)) return progress;
  return evaluateMilestones({
    ...progress,
    discoveredItems: uniquePush(progress.discoveredItems, itemId),
  });
}

export function recordSkillsDiscovered(
  progress: EncyclopediaProgress,
  skillIds: readonly string[],
): EncyclopediaProgress {
  const discoveredSkills = uniqueMerge(progress.discoveredSkills, skillIds);
  if (discoveredSkills.length === progress.discoveredSkills.length) return progress;
  return evaluateMilestones({ ...progress, discoveredSkills });
}

export function recordZoneVisited(
  progress: EncyclopediaProgress,
  zone: ZoneId,
): EncyclopediaProgress {
  if (!zone || progress.discoveredZones.includes(zone)) return progress;
  return evaluateMilestones({
    ...progress,
    discoveredZones: uniquePush(progress.discoveredZones, zone),
  });
}

export function recordIncubationEntry(
  progress: EncyclopediaProgress,
  opts: {
    seedId: string;
    temperature: number;
    solutionIds: readonly string[];
    speciesId: string;
    skillIds: readonly string[];
    mutated: boolean;
  },
): EncyclopediaProgress {
  const recipeKey = formatRecipeKey(opts.seedId, opts.temperature, opts.speciesId);
  return evaluateMilestones({
    ...progress,
    seenSpecies: uniquePush(progress.seenSpecies, opts.speciesId),
    obtainedSpecies: uniquePush(progress.obtainedSpecies, opts.speciesId),
    mutatedSpecies: opts.mutated
      ? uniquePush(progress.mutatedSpecies, opts.speciesId)
      : progress.mutatedSpecies,
    discoveredSeeds: uniquePush(progress.discoveredSeeds, opts.seedId),
    discoveredSolutions: uniqueMerge(progress.discoveredSolutions, opts.solutionIds),
    discoveredSkills: uniqueMerge(progress.discoveredSkills, opts.skillIds),
    discoveredRecipes: uniquePush(progress.discoveredRecipes, recipeKey),
    totalIncubations: progress.totalIncubations + 1,
    totalMutations: progress.totalMutations + (opts.mutated ? 1 : 0),
  });
}

export function recordBattleVictoryEntry(
  progress: EncyclopediaProgress,
  opts: {
    enemySpeciesIds: readonly string[];
    rewardSeedId?: string;
    rewardSolutionId?: string;
    unlockedZone?: ZoneId;
  },
): EncyclopediaProgress {
  return evaluateMilestones({
    ...progress,
    seenSpecies: uniqueMerge(progress.seenSpecies, opts.enemySpeciesIds),
    discoveredSeeds: opts.rewardSeedId
      ? uniquePush(progress.discoveredSeeds, opts.rewardSeedId)
      : progress.discoveredSeeds,
    discoveredSolutions: opts.rewardSolutionId
      ? uniquePush(progress.discoveredSolutions, opts.rewardSolutionId)
      : progress.discoveredSolutions,
    discoveredZones: opts.unlockedZone
      ? uniquePush(progress.discoveredZones, opts.unlockedZone)
      : progress.discoveredZones,
    totalBattlesWon: progress.totalBattlesWon + 1,
  });
}

export type SpeciesDiscoveryStatus = 'undiscovered' | 'seen' | 'obtained';

export function getSpeciesDiscoveryStatus(
  progress: EncyclopediaProgress,
  speciesId: string,
): SpeciesDiscoveryStatus {
  if (progress.obtainedSpecies.includes(speciesId)) return 'obtained';
  if (progress.seenSpecies.includes(speciesId)) return 'seen';
  return 'undiscovered';
}

export function getRecipesForSpecies(
  progress: EncyclopediaProgress,
  speciesId: string,
): { seedId: string; temperature: number }[] {
  const out: { seedId: string; temperature: number }[] = [];
  for (const key of progress.discoveredRecipes) {
    const parsed = parseRecipeKey(key);
    if (parsed && parsed.speciesId === speciesId) {
      out.push({ seedId: parsed.seedId, temperature: parsed.temperature });
    }
  }
  return out;
}

export interface EncyclopediaSummary {
  creaturesSeen: number;
  creaturesObtained: number;
  creaturesTotal: number;
  seedsDiscovered: number;
  seedsTotal: number;
  solutionsDiscovered: number;
  solutionsTotal: number;
  itemsDiscovered: number;
  itemsTotal: number;
  skillsDiscovered: number;
  skillsTotal: number;
  recipesCount: number;
  zonesDiscovered: number;
  zonesTotal: number;
  milestonesUnlocked: number;
  milestonesTotal: number;
  totalDiscovered: number;
  totalPossible: number;
  percent: number;
}

export function getEncyclopediaSummary(progress: EncyclopediaProgress): EncyclopediaSummary {
  const creaturesTotal = getAllMonsterSpecies().length;
  const seedsTotal = getAllSeeds().length;
  const solutionsTotal = getAllSolutions().length;
  const itemsTotal = getAllItems().length;
  const skillsTotal = getAllSkills().length;
  const zonesTotal = ENCYCLOPEDIA_ZONES.length;
  const milestonesTotal = ENCYCLOPEDIA_MILESTONES.length;

  const creaturesSeen = progress.seenSpecies.filter((id) =>
    getAllMonsterSpecies().some((s) => s.id === id),
  ).length;
  const creaturesObtained = progress.obtainedSpecies.filter((id) =>
    getAllMonsterSpecies().some((s) => s.id === id),
  ).length;
  const seedsDiscovered = progress.discoveredSeeds.filter((id) =>
    getAllSeeds().some((s) => s.id === id),
  ).length;
  const solutionsDiscovered = progress.discoveredSolutions.filter((id) =>
    getAllSolutions().some((s) => s.id === id),
  ).length;
  const itemsDiscovered = progress.discoveredItems.filter((id) =>
    getAllItems().some((it) => it.id === id),
  ).length;
  const skillsDiscovered = progress.discoveredSkills.filter((id) =>
    getAllSkills().some((sk) => sk.id === id),
  ).length;
  const zonesDiscovered = progress.discoveredZones.filter((z) =>
    ENCYCLOPEDIA_ZONES.some((ez) => ez.id === z),
  ).length;
  const milestonesUnlocked = progress.milestones.filter((m) =>
    ENCYCLOPEDIA_MILESTONES.some((em) => em.id === m),
  ).length;

  const totalDiscovered =
    creaturesSeen +
    seedsDiscovered +
    solutionsDiscovered +
    itemsDiscovered +
    skillsDiscovered +
    zonesDiscovered +
    milestonesUnlocked;
  const totalPossible =
    creaturesTotal +
    seedsTotal +
    solutionsTotal +
    itemsTotal +
    skillsTotal +
    zonesTotal +
    milestonesTotal;

  const percent = totalPossible > 0 ? Math.round((totalDiscovered / totalPossible) * 100) : 0;

  return {
    creaturesSeen,
    creaturesObtained,
    creaturesTotal,
    seedsDiscovered,
    seedsTotal,
    solutionsDiscovered,
    solutionsTotal,
    itemsDiscovered,
    itemsTotal,
    skillsDiscovered,
    skillsTotal,
    recipesCount: progress.discoveredRecipes.length,
    zonesDiscovered,
    zonesTotal,
    milestonesUnlocked,
    milestonesTotal,
    totalDiscovered,
    totalPossible,
    percent,
  };
}
