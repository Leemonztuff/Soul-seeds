export type DayPhase = 'dawn' | 'day' | 'dusk' | 'night';

export interface DayPhaseInfo {
  phase: DayPhase;
  label: string;
  isNight: boolean;
  isTwilight: boolean;
}

/**
 * 0.08 game hours per real second -> 1 game hour every 12.5 s, full 24h cycle in 5 real minutes.
 */
export const GAME_HOURS_PER_REAL_SECOND = 0.08;

export function normalizeHours(hours: number): number {
  const wrapped = ((hours % 24) + 24) % 24;
  return wrapped === 24 ? 0 : wrapped;
}

export function getDayPhaseInfo(hours: number): DayPhaseInfo {
  const h = normalizeHours(hours);
  if (h >= 5.5 && h < 8.0) {
    return { phase: 'dawn', label: 'Alba', isNight: false, isTwilight: true };
  }
  if (h >= 8.0 && h < 17.5) {
    return { phase: 'day', label: 'Día', isNight: false, isTwilight: false };
  }
  if (h >= 17.5 && h < 20.0) {
    return { phase: 'dusk', label: 'Ocaso', isNight: false, isTwilight: true };
  }
  return { phase: 'night', label: 'Noche', isNight: true, isTwilight: false };
}

export function getAbsoluteGameHours(day: number, timeHours: number): number {
  return (Math.max(1, day) - 1) * 24 + normalizeHours(timeHours);
}

export function computeClockAdvance(
  day: number,
  timeHours: number,
  deltaHours: number,
): { day: number; timeHours: number; crossedMidnight: boolean } {
  const total = normalizeHours(timeHours) + deltaHours;
  const dayDelta = Math.floor(total / 24);
  return {
    day: Math.max(1, day + dayDelta),
    timeHours: normalizeHours(total),
    crossedMidnight: dayDelta > 0,
  };
}

export function getNextRestTarget(
  day: number,
  timeHours: number,
): { nextDay: number; targetHours: number; targetLabel: string } {
  const h = normalizeHours(timeHours);
  if (h >= 5.5 && h < 19.0) {
    return {
      nextDay: day,
      targetHours: 20.25,
      targetLabel: 'anochecer',
    };
  }
  return {
    nextDay: h >= 19.0 ? day + 1 : day,
    targetHours: 6.5,
    targetLabel: 'alba',
  };
}

export function getDayPhaseTransitionMessage(phase: DayPhase): string {
  switch (phase) {
    case 'dawn':
      return 'Rompe el alba: el claro despierta y las criaturas crepusculares recorren la orilla.';
    case 'day':
      return 'Llega el día pleno: las especies diurnas salen a patrullar praderas y bosques.';
    case 'dusk':
      return 'Cae el ocaso: el cielo se tiñe de ámbar y asoman monstruos del crepúsculo.';
    case 'night':
      return 'Llega la noche: se encienden el faro y los faroles mientras emergen criaturas nocturnas.';
  }
}
