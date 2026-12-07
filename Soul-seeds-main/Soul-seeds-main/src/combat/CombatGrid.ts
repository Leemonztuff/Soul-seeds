import type { CombatUnit, GridTile } from './types';

export const DEFAULT_GRID_WIDTH = 9;
export const DEFAULT_GRID_HEIGHT = 7;

export function createArenaGrid(seed = 101): { width: number; height: number; tiles: GridTile[] } {
  const width = DEFAULT_GRID_WIDTH;
  const height = DEFAULT_GRID_HEIGHT;
  const tiles: GridTile[] = [];

  for (let gz = 0; gz < height; gz++) {
    for (let gx = 0; gx < width; gx++) {
      // Symmetric tactical obstacles & elevated flank tiles
      const isCenterPillar = (gx === 4 && (gz === 1 || gz === 5)) || ((gx === 2 || gx === 6) && gz === 3 && seed % 2 === 1);
      const isHighGround = (gx >= 3 && gx <= 5 && gz >= 2 && gz <= 4 && !isCenterPillar) || gz === 0 || gz === height - 1;
      const elevation = isCenterPillar ? 2 : isHighGround ? 1 : 0;
      const terrain = isCenterPillar ? 'blocked' : (gx + gz) % 2 === 0 ? 'arena' : 'stone';
      const cover = terrain === 'stone' ? 1 : elevation >= 2 && terrain !== 'blocked' ? 2 : 0;
      tiles.push({
        gx,
        gz,
        elevation,
        terrain,
        walkable: !isCenterPillar,
        cover,
      });
    }
  }

  return { width, height, tiles };
}

export function getTileAt(tiles: readonly GridTile[], width: number, height: number, gx: number, gz: number): GridTile | undefined {
  if (gx < 0 || gz < 0 || gx >= width || gz >= height) return undefined;
  return tiles[gz * width + gx];
}

export function manhattanDist(ax: number, az: number, bx: number, bz: number): number {
  return Math.abs(ax - bx) + Math.abs(az - bz);
}

export function isTileOccupied(units: readonly CombatUnit[], gx: number, gz: number, excludeUnitId?: string): boolean {
  return units.some((u) => u.alive && u.unitId !== excludeUnitId && u.gx === gx && u.gz === gz);
}

export function getReachableTiles(
  tiles: readonly GridTile[],
  width: number,
  height: number,
  units: readonly CombatUnit[],
  unit: CombatUnit,
): { gx: number; gz: number }[] {
  if (unit.hasMoved || !unit.alive) return [];
  const budget = unit.moveBudget;
  const visited = new Map<string, number>();
  const queue: { gx: number; gz: number; cost: number }[] = [{ gx: unit.gx, gz: unit.gz, cost: 0 }];
  visited.set(`${unit.gx},${unit.gz}`, 0);

  const reachable: { gx: number; gz: number }[] = [];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.cost > 0) {
      reachable.push({ gx: cur.gx, gz: cur.gz });
    }
    if (cur.cost >= budget) continue;

    for (const [dx, dz] of dirs) {
      const nx = cur.gx + dx;
      const nz = cur.gz + dz;
      const tile = getTileAt(tiles, width, height, nx, nz);
      if (!tile || !tile.walkable) continue;
      // Cannot pass through enemy units
      const occupant = units.find((u) => u.alive && u.gx === nx && u.gz === nz);
      if (occupant && occupant.team !== unit.team) continue;

      const nextCost = cur.cost + 1;
      const key = `${nx},${nz}`;
      const prev = visited.get(key);
      if (prev === undefined || nextCost < prev) {
        visited.set(key, nextCost);
        queue.push({ gx: nx, gz: nz, cost: nextCost });
      }
    }
  }

  // Filter out tiles occupied by allies as final destination
  return reachable.filter((p) => !isTileOccupied(units, p.gx, p.gz, unit.unitId));
}

export function getTilesInRange(
  width: number,
  height: number,
  originGx: number,
  originGz: number,
  range: number,
  includeSelf = false,
): { gx: number; gz: number }[] {
  const out: { gx: number; gz: number }[] = [];
  for (let gz = 0; gz < height; gz++) {
    for (let gx = 0; gx < width; gx++) {
      const d = manhattanDist(originGx, originGz, gx, gz);
      if (d <= range && (includeSelf || d > 0)) {
        out.push({ gx, gz });
      }
    }
  }
  return out;
}

/**
 * Devuelve las casillas dentro del radio de AoE alrededor del origen.
 * shape 'cross' = cruz Manhattan; shape 'square' = cuadrado Chebyshev.
 * Incluye el origen si includeSelf es true.
 */
export function getTilesInArea(
  width: number,
  height: number,
  originGx: number,
  originGz: number,
  radius: number,
  shape: 'cross' | 'square' = 'cross',
  includeSelf = false,
): { gx: number; gz: number }[] {
  const out: { gx: number; gz: number }[] = [];
  for (let gz = 0; gz < height; gz++) {
    for (let gx = 0; gx < width; gx++) {
      const d = manhattanDist(originGx, originGz, gx, gz);
      const dx = Math.abs(gx - originGx);
      const dz = Math.abs(gz - originGz);
      let inArea = false;
      if (shape === 'cross') {
        inArea = d <= radius;
      } else {
        inArea = dx <= radius && dz <= radius;
      }
      if (inArea && (includeSelf || d > 0)) {
        out.push({ gx, gz });
      }
    }
  }
  return out;
}

/**
 * Calcula si un atacante tiene ventaja de flanqueo sobre un objetivo:
 * hay al menos un aliado del atacante en casilla adyacente opuesta al objetivo.
 */
export function hasFlankingAdvantage(
  units: readonly CombatUnit[],
  attacker: CombatUnit,
  target: CombatUnit,
): boolean {
  const allies = units.filter((u) => u.alive && u.team === attacker.team && u.unitId !== attacker.unitId);
  const dirs = [
    { dx: 1, dz: 0 },
    { dx: -1, dz: 0 },
    { dx: 0, dz: 1 },
    { dx: 0, dz: -1 },
  ];
  for (const ally of allies) {
    const adjacentToTarget = dirs.some((d) => ally.gx === target.gx + d.dx && ally.gz === target.gz + d.dz);
    if (!adjacentToTarget) continue;
    const opposite = dirs.some((d) => attacker.gx === target.gx - d.dx && attacker.gz === target.gz - d.dz);
    if (opposite) return true;
  }
  return false;
}
