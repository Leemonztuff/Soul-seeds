import type { CombatEncounterConfig } from '../combat/types';
import type { WorldEnemySpawn } from '../core/GameState';
import type { ContinentId } from '../core/SaveManager';
import { getAbsoluteGameHours, normalizeHours } from './dayNight';

export type SpawnSchedule = 'always' | 'day' | 'twilight' | 'night';

export interface WildSpawnDefinition {
  readonly continent: ContinentId;
  readonly schedule: SpawnSchedule;
  readonly patrolRadius: number;
  readonly patrolSpeed: number;
  readonly spawn: WorldEnemySpawn;
  readonly encounter: CombatEncounterConfig;
}

export const WILD_RESPAWN_GAME_HOURS = 6;

export function matchesSpawnSchedule(schedule: SpawnSchedule, hours: number): boolean {
  const h = normalizeHours(hours);
  switch (schedule) {
    case 'always':
      return true;
    case 'day':
      return h >= 6.0 && h < 18.5;
    case 'twilight':
      return (h >= 5.0 && h < 8.5) || (h >= 17.0 && h < 20.5);
    case 'night':
      return h >= 18.5 || h < 6.0;
  }
}

export function getScheduleLabel(schedule: SpawnSchedule): string {
  switch (schedule) {
    case 'always':
      return 'Patrulla continua';
    case 'day':
      return 'Diurno';
    case 'twilight':
      return 'Crepuscular';
    case 'night':
      return 'Nocturno';
  }
}

export function isWildEncounterAvailable(
  def: Pick<WildSpawnDefinition, 'schedule' | 'encounter'>,
  day: number,
  timeHours: number,
  wildCooldownUntilHours: Readonly<Record<string, number>>,
): boolean {
  if (!matchesSpawnSchedule(def.schedule, timeHours)) return false;
  const readyAt = wildCooldownUntilHours[def.encounter.encounterId];
  if (typeof readyAt === 'number' && getAbsoluteGameHours(day, timeHours) < readyAt) {
    return false;
  }
  return true;
}

export const WILD_SPAWN_DEFINITIONS: readonly WildSpawnDefinition[] = [
  // Valle Inicial — Diurnos, Crepusculares, Continuos y Nocturnos
  {
    continent: 'valle_inicial',
    schedule: 'day',
    patrolRadius: 1.8,
    patrolSpeed: 1.05,
    spawn: {
      id: 'wild_1',
      encounterId: 'wild_meadow_frog',
      name: 'Aquafin Salvaje',
      speciesId: 'aquafin',
      level: 2,
      x: 6.8,
      z: -10.4,
      zone: 'pradera_rio',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_meadow_frog',
      title: 'Encuentro en Pradera del Río',
      isArenaBattle: false,
      enemyMonsters: [{ speciesId: 'aquafin', name: 'Aquafin Salvaje', level: 2, gx: 6, gz: 3, order: 'attack' }],
      rewardCoins: 35,
      rewardXp: 55,
      rewardSeedId: 'seed_aqua_dew',
      rewardSolutionId: 'sol_agilidad',
    },
  },
  {
    continent: 'valle_inicial',
    schedule: 'day',
    patrolRadius: 2.2,
    patrolSpeed: 1.25,
    spawn: {
      id: 'wild_2',
      encounterId: 'wild_south_fox',
      name: 'Thornbeast Errante',
      speciesId: 'thornbeast',
      level: 2,
      x: -2.4,
      z: 8.8,
      zone: 'pradera_rio',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_south_fox',
      title: 'Claro Sur · Thornbeast',
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: 'thornbeast', name: 'Thornbeast', level: 2, gx: 6, gz: 2, order: 'attack' },
        { speciesId: 'wispkin', name: 'Wispkin Silvestre', level: 1, gx: 7, gz: 4, order: 'hold' },
      ],
      rewardCoins: 45,
      rewardXp: 70,
      rewardSeedId: 'seed_ignis_solar',
      rewardSolutionId: 'sol_atk_fis',
    },
  },
  {
    continent: 'valle_inicial',
    schedule: 'always',
    patrolRadius: 1.6,
    patrolSpeed: 0.85,
    spawn: {
      id: 'wild_3',
      encounterId: 'wild_forest_guardian',
      name: 'Stoneclaw del Bosque',
      speciesId: 'stoneclaw',
      level: 3,
      x: 17.8,
      z: 3.6,
      zone: 'senda_bosque',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_forest_guardian',
      title: 'Senda del Bosque · Guardián Mineral',
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: 'stoneclaw', name: 'Stoneclaw Antiguo', level: 3, gx: 6, gz: 3, order: 'defend' },
        { speciesId: 'wispkin', name: 'Wispkin del Claro', level: 2, gx: 7, gz: 1, order: 'focus_target' },
      ],
      rewardCoins: 80,
      rewardXp: 110,
      rewardSeedId: 'seed_sylva_ancient',
      rewardSolutionId: 'sol_mental',
    },
  },
  {
    continent: 'valle_inicial',
    schedule: 'day',
    patrolRadius: 2.5,
    patrolSpeed: 1.4,
    spawn: {
      id: 'wild_4',
      encounterId: 'wild_west_gale',
      name: 'Halcón Alisio',
      speciesId: 'galehawk',
      level: 2,
      x: -11.5,
      z: 6.5,
      zone: 'pradera_rio',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_west_gale',
      title: 'Pradera Oeste · Vuelo Alisio',
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: 'galehawk', name: 'Halcón Alisio', level: 2, gx: 6, gz: 2, order: 'focus_target' },
        { speciesId: 'fernviper', name: 'Víbora Helecho', level: 2, gx: 7, gz: 4, order: 'attack' },
      ],
      rewardCoins: 60,
      rewardXp: 85,
      rewardSeedId: 'seed_sylva_gale',
      rewardSolutionId: 'sol_agilidad',
    },
  },
  {
    continent: 'valle_inicial',
    schedule: 'always',
    patrolRadius: 2.0,
    patrolSpeed: 0.9,
    spawn: {
      id: 'wild_5',
      encounterId: 'wild_coast_reef',
      name: 'Cangrejo Perla',
      speciesId: 'pearlcrab',
      level: 3,
      x: -12.5,
      z: 24.5,
      zone: 'pradera_rio',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_coast_reef',
      title: 'Costa del Faro · Arrecife Vivo',
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: 'pearlcrab', name: 'Cangrejo Perla', level: 3, gx: 6, gz: 3, order: 'defend' },
        { speciesId: 'kelptoad', name: 'Sapo Alga', level: 2, gx: 7, gz: 5, order: 'hold' },
        { speciesId: 'glacierwing', name: 'Ala Glaciar', level: 2, gx: 8, gz: 2, order: 'attack' },
      ],
      rewardCoins: 90,
      rewardXp: 120,
      rewardSeedId: 'seed_aqua_glacier',
      rewardSolutionId: 'sol_def_men',
    },
  },
  {
    continent: 'valle_inicial',
    schedule: 'day',
    patrolRadius: 2.0,
    patrolSpeed: 1.2,
    spawn: {
      id: 'wild_6',
      encounterId: 'wild_forest_embers',
      name: 'Sierpe Brasa',
      speciesId: 'cinderwyrm',
      level: 3,
      x: 18.5,
      z: -4.2,
      zone: 'senda_bosque',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_forest_embers',
      title: 'Senda del Bosque · Paso Ígneo',
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: 'cinderwyrm', name: 'Sierpe Brasa', level: 3, gx: 6, gz: 2, order: 'attack' },
        { speciesId: 'ashjackal', name: 'Chacal Ceniza', level: 3, gx: 7, gz: 4, order: 'advance' },
      ],
      rewardCoins: 95,
      rewardXp: 130,
      rewardSeedId: 'seed_ignis_forge',
      rewardSolutionId: 'sol_actuacion',
    },
  },
  {
    continent: 'valle_inicial',
    schedule: 'always',
    patrolRadius: 2.1,
    patrolSpeed: 1.15,
    spawn: {
      id: 'wild_7',
      encounterId: 'wild_deep_sanctum',
      name: 'Sierpe Abisal',
      speciesId: 'tidalwyrm',
      level: 4,
      x: 22.0,
      z: 7.5,
      zone: 'senda_bosque',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_deep_sanctum',
      title: 'Claro Profundo · Custodios Antiguos',
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: 'forgebeetle', name: 'Escarabajo Forja', level: 4, gx: 6, gz: 2, order: 'defend' },
        { speciesId: 'tidalwyrm', name: 'Sierpe Abisal', level: 4, gx: 7, gz: 4, order: 'focus_target' },
        { speciesId: 'petalwisp', name: 'Ninfa Pétalo', level: 3, gx: 8, gz: 3, order: 'hold' },
      ],
      rewardCoins: 130,
      rewardXp: 165,
      rewardSeedId: 'seed_sylva_emerald',
      rewardSolutionId: 'sol_elemental',
    },
  },
  {
    continent: 'valle_inicial',
    schedule: 'twilight',
    patrolRadius: 2.4,
    patrolSpeed: 1.15,
    spawn: {
      id: 'wild_8',
      encounterId: 'wild_meadow_lamia',
      name: 'Lamia Encantadora',
      speciesId: 'lamia',
      level: 3,
      x: -6.4,
      z: 16.5,
      zone: 'pradera_rio',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_meadow_lamia',
      title: 'Ribera Sur · Lamia Crepuscular',
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: 'lamia', name: 'Lamia Encantadora', level: 3, gx: 6, gz: 3, order: 'focus_target' },
        { speciesId: 'fernviper', name: 'Víbora Helecho', level: 2, gx: 7, gz: 5, order: 'attack' },
      ],
      rewardCoins: 85,
      rewardXp: 115,
      rewardSeedId: 'seed_sylva_emerald',
      rewardSolutionId: 'sol_elemental',
    },
  },
  // Nuevas criaturas nocturnas de Valle Inicial (18:30 - 06:00)
  {
    continent: 'valle_inicial',
    schedule: 'night',
    patrolRadius: 2.5,
    patrolSpeed: 1.3,
    spawn: {
      id: 'wild_night_1',
      encounterId: 'wild_night_mossowl',
      name: 'Búho Musgo Nocturno',
      speciesId: 'mossowl',
      level: 2,
      x: -4.5,
      z: 10.5,
      zone: 'pradera_rio',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_night_mossowl',
      title: 'Pradera Nocturna · Acecho del Búho',
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: 'mossowl', name: 'Búho Musgo', level: 2, gx: 6, gz: 2, order: 'focus_target' },
        { speciesId: 'sproutimp', name: 'Duende Brote', level: 2, gx: 7, gz: 4, order: 'attack' },
      ],
      rewardCoins: 65,
      rewardXp: 90,
      rewardSeedId: 'seed_sylva_gale',
      rewardSolutionId: 'sol_mental',
    },
  },
  {
    continent: 'valle_inicial',
    schedule: 'night',
    patrolRadius: 2.4,
    patrolSpeed: 1.2,
    spawn: {
      id: 'wild_night_2',
      encounterId: 'wild_night_lighthouse_wisp',
      name: 'Wispkin del Faro',
      speciesId: 'wispkin',
      level: 3,
      x: -15.5,
      z: 28.0,
      zone: 'pradera_rio',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_night_lighthouse_wisp',
      title: 'Cabo del Faro · Fuegos Fatuos',
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: 'wispkin', name: 'Wispkin Estelar', level: 3, gx: 6, gz: 3, order: 'hold' },
        { speciesId: 'glacierwing', name: 'Ala Glaciar', level: 3, gx: 7, gz: 2, order: 'focus_target' },
      ],
      rewardCoins: 95,
      rewardXp: 125,
      rewardSeedId: 'seed_aqua_stream',
      rewardSolutionId: 'sol_elemental',
    },
  },
  {
    continent: 'valle_inicial',
    schedule: 'night',
    patrolRadius: 2.5,
    patrolSpeed: 1.45,
    spawn: {
      id: 'wild_night_3',
      encounterId: 'wild_night_ashjackal',
      name: 'Chacal Ceniza Lunar',
      speciesId: 'ashjackal',
      level: 3,
      x: -12.8,
      z: -8.5,
      zone: 'pradera_rio',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_night_ashjackal',
      title: 'Claro Norte · Manada de Medianoche',
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: 'ashjackal', name: 'Chacal Ceniza', level: 3, gx: 6, gz: 2, order: 'advance' },
        { speciesId: 'cindefox', name: 'Zorro Ascua', level: 2, gx: 7, gz: 4, order: 'attack' },
      ],
      rewardCoins: 85,
      rewardXp: 115,
      rewardSeedId: 'seed_ignis_ember',
      rewardSolutionId: 'sol_agilidad',
    },
  },
  {
    continent: 'valle_inicial',
    schedule: 'night',
    patrolRadius: 2.1,
    patrolSpeed: 1.2,
    spawn: {
      id: 'wild_night_4',
      encounterId: 'wild_night_forest_djinn',
      name: 'Genio Crisol Nocturno',
      speciesId: 'lampdjinn',
      level: 4,
      x: 20.2,
      z: -1.2,
      zone: 'senda_bosque',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_night_forest_djinn',
      title: 'Bosque de Medianoche · Llama Errante',
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: 'lampdjinn', name: 'Genio Crisol', level: 4, gx: 6, gz: 3, order: 'focus_target' },
        { speciesId: 'fernviper', name: 'Víbora Helecho', level: 3, gx: 7, gz: 5, order: 'attack' },
      ],
      rewardCoins: 120,
      rewardXp: 155,
      rewardSeedId: 'seed_aqua_abyss',
      rewardSolutionId: 'sol_actuacion',
    },
  },
  // Continente del Solsticio (Selva de Cristal & Meseta de Basalto)
  {
    continent: 'archipielago_solsticio',
    schedule: 'twilight',
    patrolRadius: 2.0,
    patrolSpeed: 1.15,
    spawn: {
      id: 'wild_sol_1',
      encounterId: 'wild_sol_crystal_lamia',
      name: 'Lamia de la Laguna',
      speciesId: 'lamia',
      level: 4,
      x: -10.5,
      z: 7.2,
      zone: 'selva_cristal',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_sol_crystal_lamia',
      title: 'Selva de Cristal · Lamia de la Laguna',
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: 'lamia', name: 'Lamia de la Laguna', level: 4, gx: 6, gz: 3, order: 'focus_target' },
        { speciesId: 'coralwisp', name: 'Sílfide Coral', level: 4, gx: 7, gz: 5, order: 'hold' },
      ],
      rewardCoins: 145,
      rewardXp: 185,
      rewardSeedId: 'seed_aqua_abyss',
      rewardSolutionId: 'sol_elemental',
    },
  },
  {
    continent: 'archipielago_solsticio',
    schedule: 'day',
    patrolRadius: 2.2,
    patrolSpeed: 1.25,
    spawn: {
      id: 'wild_sol_2',
      encounterId: 'wild_sol_crystal_nymph',
      name: 'Ninfa de Cristal',
      speciesId: 'petalwisp',
      level: 4,
      x: -18.0,
      z: -4.2,
      zone: 'selva_cristal',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_sol_crystal_nymph',
      title: 'Selva de Cristal · Claro Luminoso',
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: 'petalwisp', name: 'Ninfa Pétalo', level: 4, gx: 6, gz: 2, order: 'hold' },
        { speciesId: 'barkscarab', name: 'Escaraba Roble', level: 4, gx: 7, gz: 4, order: 'defend' },
      ],
      rewardCoins: 150,
      rewardXp: 190,
      rewardSeedId: 'seed_sylva_emerald',
      rewardSolutionId: 'sol_vital',
    },
  },
  {
    continent: 'archipielago_solsticio',
    schedule: 'day',
    patrolRadius: 1.8,
    patrolSpeed: 1.15,
    spawn: {
      id: 'wild_sol_3',
      encounterId: 'wild_sol_lagoon_sylph',
      name: 'Sílfide Turquesa',
      speciesId: 'coralwisp',
      level: 4,
      x: -9.5,
      z: -2.6,
      zone: 'selva_cristal',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_sol_lagoon_sylph',
      title: 'Orilla Turquesa · Espíritus del Prisma',
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: 'coralwisp', name: 'Sílfide Coral', level: 4, gx: 6, gz: 3, order: 'focus_target' },
        { speciesId: 'abyssshell', name: 'Coraza Abisal', level: 4, gx: 7, gz: 2, order: 'defend' },
      ],
      rewardCoins: 160,
      rewardXp: 205,
      rewardSeedId: 'seed_aqua_glacier',
      rewardSolutionId: 'sol_def_men',
    },
  },
  {
    continent: 'archipielago_solsticio',
    schedule: 'always',
    patrolRadius: 1.8,
    patrolSpeed: 0.9,
    spawn: {
      id: 'wild_sol_4',
      encounterId: 'wild_sol_basalt_tusk',
      name: 'Colmillo Basalto',
      speciesId: 'basaltusk',
      level: 5,
      x: 13.8,
      z: 4.4,
      zone: 'meseta_basalto',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_sol_basalt_tusk',
      title: 'Meseta de Basalto · Titán de Obsidiana',
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: 'basaltusk', name: 'Colmillo Basalto', level: 5, gx: 6, gz: 3, order: 'defend' },
        { speciesId: 'ashjackal', name: 'Chacal Ceniza', level: 4, gx: 7, gz: 1, order: 'attack' },
      ],
      rewardCoins: 175,
      rewardXp: 225,
      rewardSeedId: 'seed_ignis_solar',
      rewardSolutionId: 'sol_atk_fis',
    },
  },
  {
    continent: 'archipielago_solsticio',
    schedule: 'day',
    patrolRadius: 1.8,
    patrolSpeed: 0.95,
    spawn: {
      id: 'wild_sol_5',
      encounterId: 'wild_sol_magma_colossus',
      name: 'Gólem Magma',
      speciesId: 'magmagolem',
      level: 5,
      x: 19.2,
      z: -4.6,
      zone: 'meseta_basalto',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_sol_magma_colossus',
      title: 'Meseta Alta · Coloso Volcánico',
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: 'magmagolem', name: 'Gólem Magma', level: 5, gx: 6, gz: 2, order: 'defend' },
        { speciesId: 'cinderwyrm', name: 'Sierpe Brasa', level: 5, gx: 7, gz: 4, order: 'focus_target' },
        { speciesId: 'suncrest', name: 'Cresta Solar', level: 4, gx: 8, gz: 3, order: 'advance' },
      ],
      rewardCoins: 210,
      rewardXp: 260,
      rewardSeedId: 'seed_ignis_phoenix',
      rewardSolutionId: 'sol_actuacion',
    },
  },
  {
    continent: 'archipielago_solsticio',
    schedule: 'night',
    patrolRadius: 2.3,
    patrolSpeed: 1.3,
    spawn: {
      id: 'wild_sol_6',
      encounterId: 'wild_sol_crucible_djinn',
      name: 'Genio Crisol Nocturno',
      speciesId: 'lampdjinn',
      level: 5,
      x: 11.8,
      z: -8.8,
      zone: 'meseta_basalto',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_sol_crucible_djinn',
      title: 'Paso del Sol · Genio del Crisol',
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: 'lampdjinn', name: 'Genio Crisol', level: 5, gx: 6, gz: 3, order: 'focus_target' },
        { speciesId: 'auradrake', name: 'Draco Áureo', level: 5, gx: 7, gz: 5, order: 'attack' },
      ],
      rewardCoins: 220,
      rewardXp: 270,
      rewardSeedId: 'seed_ignis_phoenix',
      rewardSolutionId: 'sol_mental',
    },
  },
  // Nuevas criaturas nocturnas del Continente del Solsticio (18:30 - 06:00)
  {
    continent: 'archipielago_solsticio',
    schedule: 'night',
    patrolRadius: 2.2,
    patrolSpeed: 1.05,
    spawn: {
      id: 'wild_sol_night_1',
      encounterId: 'wild_sol_night_abyss',
      name: 'Coraza Abisal Lunar',
      speciesId: 'abyssshell',
      level: 5,
      x: -12.2,
      z: 12.8,
      zone: 'selva_cristal',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_sol_night_abyss',
      title: 'Costa Cristalina · Marea Nocturna',
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: 'abyssshell', name: 'Coraza Abisal', level: 5, gx: 6, gz: 3, order: 'defend' },
        { speciesId: 'tidalwyrm', name: 'Sierpe Abisal', level: 5, gx: 7, gz: 4, order: 'attack' },
      ],
      rewardCoins: 190,
      rewardXp: 240,
      rewardSeedId: 'seed_aqua_abyss',
      rewardSolutionId: 'sol_def_men',
    },
  },
  {
    continent: 'archipielago_solsticio',
    schedule: 'night',
    patrolRadius: 2.4,
    patrolSpeed: 1.4,
    spawn: {
      id: 'wild_sol_night_2',
      encounterId: 'wild_sol_night_auradrake',
      name: 'Draco Áureo Nocturno',
      speciesId: 'auradrake',
      level: 6,
      x: 16.4,
      z: 8.6,
      zone: 'meseta_basalto',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_sol_night_auradrake',
      title: 'Mirador Basáltico · Vuelo Nocturno',
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: 'auradrake', name: 'Draco Áureo', level: 6, gx: 6, gz: 2, order: 'focus_target' },
        { speciesId: 'cinderwyrm', name: 'Sierpe Brasa', level: 5, gx: 7, gz: 4, order: 'attack' },
      ],
      rewardCoins: 245,
      rewardXp: 300,
      rewardSeedId: 'seed_ignis_phoenix',
      rewardSolutionId: 'sol_elemental',
    },
  },
  {
    continent: 'archipielago_solsticio',
    schedule: 'night',
    patrolRadius: 2.2,
    patrolSpeed: 1.35,
    spawn: {
      id: 'wild_sol_night_3',
      encounterId: 'wild_sol_night_mossowl',
      name: 'Búho Cristalino',
      speciesId: 'mossowl',
      level: 4,
      x: -20.5,
      z: -1.5,
      zone: 'selva_cristal',
      defeated: false,
    },
    encounter: {
      encounterId: 'wild_sol_night_mossowl',
      title: 'Selva de Cristal · Vigía Nocturno',
      isArenaBattle: false,
      enemyMonsters: [
        { speciesId: 'mossowl', name: 'Búho Cristalino', level: 4, gx: 6, gz: 2, order: 'focus_target' },
        { speciesId: 'glacierwing', name: 'Ala Glaciar', level: 4, gx: 7, gz: 4, order: 'attack' },
      ],
      rewardCoins: 170,
      rewardXp: 215,
      rewardSeedId: 'seed_sylva_emerald',
      rewardSolutionId: 'sol_agilidad',
    },
  },
];
