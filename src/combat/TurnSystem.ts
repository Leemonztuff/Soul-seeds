import type { CombatUnit } from './types';

/**
 * Builds an agility-sorted turn queue.
 * Higher agility acts earlier; ties break deterministically by actionPower and unitId.
 */
export function buildTurnOrder(units: readonly CombatUnit[]): string[] {
  return units
    .filter((u) => u.alive)
    .slice()
    .sort((a, b) => {
      if (b.agility !== a.agility) return b.agility - a.agility;
      if (b.actionPower !== a.actionPower) return b.actionPower - a.actionPower;
      return a.unitId.localeCompare(b.unitId);
    })
    .map((u) => u.unitId);
}

export function getUpcomingTurnPreview(
  units: readonly CombatUnit[],
  currentQueue: readonly string[],
  count = 6,
): CombatUnit[] {
  const map = new Map(units.filter((u) => u.alive).map((u) => [u.unitId, u]));
  const result: CombatUnit[] = [];

  for (const id of currentQueue) {
    const u = map.get(id);
    if (u) result.push(u);
    if (result.length >= count) return result;
  }

  const nextRoundOrder = buildTurnOrder(units);
  if (nextRoundOrder.length === 0) return result;

  while (result.length < count) {
    for (const id of nextRoundOrder) {
      const u = map.get(id);
      if (u) result.push(u);
      if (result.length >= count) break;
    }
  }

  return result;
}
