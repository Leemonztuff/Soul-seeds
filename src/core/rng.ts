export type RNG = () => number;

/**
 * Deterministic 32-bit PRNG (Mulberry32).
 */
export function mulberry32(seed: number): RNG {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash1i(x: number, seed = 0): number {
  let h = Math.imul(x ^ seed, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}

export function hash2i(x: number, y: number, seed = 0): number {
  let h = (x | 0) * 374761393 + (y | 0) * 668265263 + (seed | 0) * 1442695041;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

export function hash3i(x: number, y: number, z: number, seed = 0): number {
  let h =
    (x | 0) * 374761393 +
    (y | 0) * 668265263 +
    (z | 0) * 2147483647 +
    (seed | 0) * 1442695041;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

export function hash2f(x: number, y: number, seed = 0): number {
  return hash2i(x, y, seed) / 4294967296;
}

export function hash3f(x: number, y: number, z: number, seed = 0): number {
  return hash3i(x, y, z, seed) / 4294967296;
}

export function randRange(rng: RNG, min: number, max: number): number {
  return min + rng() * (max - min);
}

export function randInt(rng: RNG, min: number, maxInclusive: number): number {
  return Math.floor(min + rng() * (maxInclusive - min + 1));
}

export function pick<T>(rng: RNG, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)];
}

export interface PoissonPoint {
  x: number;
  y: number;
}

/**
 * Deterministic Bridson Poisson-disc sampling inside [minX, maxX] x [minY, maxY].
 */
export function poissonDisc(
  seed: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  radius: number,
  k = 24,
  radiusFn?: (x: number, y: number) => number,
): PoissonPoint[] {
  const rng = mulberry32(seed);
  const width = maxX - minX;
  const height = maxY - minY;
  const cellSize = radius / Math.SQRT2;
  const cols = Math.max(1, Math.ceil(width / cellSize));
  const rows = Math.max(1, Math.ceil(height / cellSize));
  const grid = new Int32Array(cols * rows).fill(-1);
  const points: PoissonPoint[] = [];
  const active: number[] = [];

  const insert = (x: number, y: number) => {
    const idx = points.length;
    points.push({ x, y });
    active.push(idx);
    const gx = Math.min(cols - 1, Math.max(0, Math.floor((x - minX) / cellSize)));
    const gy = Math.min(rows - 1, Math.max(0, Math.floor((y - minY) / cellSize)));
    grid[gy * cols + gx] = idx;
  };

  insert(minX + width * 0.5 + (rng() - 0.5) * radius, minY + height * 0.5 + (rng() - 0.5) * radius);

  while (active.length > 0) {
    const activeIdx = Math.floor(rng() * active.length);
    const p = points[active[activeIdx]];
    const localRadius = radiusFn ? Math.max(radius * 0.65, radiusFn(p.x, p.y)) : radius;
    let found = false;

    for (let attempt = 0; attempt < k; attempt++) {
      const angle = rng() * Math.PI * 2;
      const dist = localRadius * (1 + rng());
      const nx = p.x + Math.cos(angle) * dist;
      const ny = p.y + Math.sin(angle) * dist;
      if (nx < minX || nx >= maxX || ny < minY || ny >= maxY) continue;

      const gx = Math.floor((nx - minX) / cellSize);
      const gy = Math.floor((ny - minY) / cellSize);
      const minR = radiusFn ? Math.max(radius * 0.65, radiusFn(nx, ny)) : radius;
      const searchCells = Math.ceil(minR / cellSize) + 1;
      let ok = true;

      for (let oy = -searchCells; oy <= searchCells && ok; oy++) {
        const cy = gy + oy;
        if (cy < 0 || cy >= rows) continue;
        for (let ox = -searchCells; ox <= searchCells; ox++) {
          const cx = gx + ox;
          if (cx < 0 || cx >= cols) continue;
          const neighborIdx = grid[cy * cols + cx];
          if (neighborIdx !== -1) {
            const np = points[neighborIdx];
            const dx = nx - np.x;
            const dy = ny - np.y;
            if (dx * dx + dy * dy < minR * minR) {
              ok = false;
              break;
            }
          }
        }
      }

      if (ok) {
        insert(nx, ny);
        found = true;
        break;
      }
    }

    if (!found) {
      active.splice(activeIdx, 1);
    }
  }

  return points;
}
