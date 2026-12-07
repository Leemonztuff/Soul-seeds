import type { ContinentId, QuestProgress, ZoneId } from '../core/SaveManager';

export function createInitialQuests(): QuestProgress[] {
  return [
    {
      id: 'q_gather',
      title: 'Recolectar en el claro',
      description: 'Recoge al menos 1 semilla y 1 solución en el entorno.',
      completed: false,
      rewardCoins: 25,
      rewardSeedId: 'seed_ignis_ember',
    },
    {
      id: 'q_incubate',
      title: 'Primera incubación',
      description: 'Incuba una criatura en la Incubadora del pueblo.',
      completed: false,
      rewardCoins: 40,
    },
    {
      id: 'q_arena_1',
      title: 'Prueba de la Arena',
      description: 'Gana un combate táctico en la Arena para desbloquear la Senda del Bosque.',
      completed: false,
      rewardCoins: 75,
      rewardSeedId: 'seed_aqua_abyss',
    },
    {
      id: 'q_voyage_solsticio',
      title: 'Rumbo al Solsticio',
      description: 'Camina hacia el Muelle del Sur y embarca en el velero rumbo a Puerto Brisa.',
      completed: false,
      rewardCoins: 120,
      rewardSeedId: 'seed_ignis_phoenix',
    },
    {
      id: 'q_citadel_arena',
      title: 'Campeón de la Ciudadela',
      description: 'Atraviesa los biomas del nuevo continente y vence en la Arena de la Ciudadela del Sol.',
      completed: false,
      rewardCoins: 220,
      rewardSeedId: 'seed_sylva_emerald',
    },
  ];
}

export function getContinentDisplayName(continent: ContinentId): string {
  return continent === 'archipielago_solsticio' ? 'Continente Solsticio' : 'Valle Inicial';
}

export function getZoneDisplayName(zone: ZoneId): string {
  switch (zone) {
    case 'pueblo_central':
      return 'Pueblo Central';
    case 'pradera_rio':
      return 'Pradera del Río';
    case 'senda_bosque':
      return 'Senda del Bosque';
    case 'puerto_brisa':
      return 'Puerto Brisa';
    case 'meseta_basalto':
      return 'Meseta de Basalto';
    case 'selva_cristal':
      return 'Selva de Cristal';
    case 'ciudadela_sol':
      return 'Ciudadela del Sol';
  }
}

export function determineZoneFromCoords(
  x: number,
  z: number,
  unlockedZones: readonly ZoneId[],
  continent: ContinentId = 'valle_inicial',
): ZoneId {
  if (continent === 'archipielago_solsticio') {
    if (z >= 10.5) {
      return 'puerto_brisa';
    }
    if (z <= -8.5 && Math.abs(x) <= 13.5) {
      return 'ciudadela_sol';
    }
    if (x >= 4.0) {
      return 'meseta_basalto';
    }
    return 'selva_cristal';
  }

  if (x > 12.5) {
    return unlockedZones.includes('senda_bosque') ? 'senda_bosque' : 'pradera_rio';
  }
  if (z < -12.5 || z > 6.8 || x < -11.5) {
    return 'pradera_rio';
  }
  return 'pueblo_central';
}
