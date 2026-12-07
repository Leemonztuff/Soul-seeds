import type { QuestProgress, ZoneId } from '../core/SaveManager';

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
  ];
}

export function getZoneDisplayName(zone: ZoneId): string {
  switch (zone) {
    case 'pueblo_central':
      return 'Pueblo Central';
    case 'pradera_rio':
      return 'Pradera del Río';
    case 'senda_bosque':
      return 'Senda del Bosque';
  }
}

export function determineZoneFromCoords(x: number, z: number, unlockedZones: readonly ZoneId[]): ZoneId {
  if (x > 9.5) {
    return unlockedZones.includes('senda_bosque') ? 'senda_bosque' : 'pradera_rio';
  }
  if (z < -7.5 || z > 6.8 || x < -9.5) {
    return 'pradera_rio';
  }
  return 'pueblo_central';
}
