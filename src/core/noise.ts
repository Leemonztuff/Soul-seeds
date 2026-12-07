import { hash2f, hash3f } from './rng';

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

/**
 * 2D Value Noise in [0, 1].
 */
export function valueNoise2(x: number, y: number, seed = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const u = smoothstep(xf);
  const v = smoothstep(yf);

  const a = hash2f(xi, yi, seed);
  const b = hash2f(xi + 1, yi, seed);
  const c = hash2f(xi, yi + 1, seed);
  const d = hash2f(xi + 1, yi + 1, seed);

  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

/**
 * Periodic (tileable) 2D Value Noise over [0, period) x [0, period).
 */
export function valueNoise2Periodic(
  x: number,
  y: number,
  periodX: number,
  periodY: number,
  seed = 0,
): number {
  const px = Math.max(1, Math.round(periodX));
  const py = Math.max(1, Math.round(periodY));
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const u = smoothstep(xf);
  const v = smoothstep(yf);

  const x0 = mod(xi, px);
  const x1 = mod(xi + 1, px);
  const y0 = mod(yi, py);
  const y1 = mod(yi + 1, py);

  const a = hash2f(x0, y0, seed);
  const b = hash2f(x1, y0, seed);
  const c = hash2f(x0, y1, seed);
  const d = hash2f(x1, y1, seed);

  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}

/**
 * 3D Value Noise in [0, 1].
 */
export function valueNoise3(x: number, y: number, z: number, seed = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const xf = x - xi;
  const yf = y - yi;
  const zf = z - zi;

  const u = smoothstep(xf);
  const v = smoothstep(yf);
  const w = smoothstep(zf);

  const c000 = hash3f(xi, yi, zi, seed);
  const c100 = hash3f(xi + 1, yi, zi, seed);
  const c010 = hash3f(xi, yi + 1, zi, seed);
  const c110 = hash3f(xi + 1, yi + 1, zi, seed);
  const c001 = hash3f(xi, yi, zi + 1, seed);
  const c101 = hash3f(xi + 1, yi, zi + 1, seed);
  const c011 = hash3f(xi, yi + 1, zi + 1, seed);
  const c111 = hash3f(xi + 1, yi + 1, zi + 1, seed);

  const x00 = lerp(c000, c100, u);
  const x10 = lerp(c010, c110, u);
  const x01 = lerp(c001, c101, u);
  const x11 = lerp(c011, c111, u);

  return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}

/**
 * Fast 2D Simplex-like gradient noise in [-1, 1] mapped to [0, 1].
 */
const GRAD2 = [
  [1, 1], [-1, 1], [1, -1], [-1, -1],
  [1, 0], [-1, 0], [0, 1], [0, -1],
];

export function simplex2(x: number, y: number, seed = 0): number {
  const F2 = 0.5 * (Math.sqrt(3) - 1);
  const G2 = (3 - Math.sqrt(3)) / 6;

  const s = (x + y) * F2;
  const i = Math.floor(x + s);
  const j = Math.floor(y + s);
  const t = (i + j) * G2;
  const x0 = x - (i - t);
  const y0 = y - (j - t);

  const i1 = x0 > y0 ? 1 : 0;
  const j1 = x0 > y0 ? 0 : 1;

  const x1 = x0 - i1 + G2;
  const y1 = y0 - j1 + G2;
  const x2 = x0 - 1 + 2 * G2;
  const y2 = y0 - 1 + 2 * G2;

  const contrib = (gx: number, gy: number, px: number, py: number) => {
    let t0 = 0.5 - px * px - py * py;
    if (t0 < 0) return 0;
    t0 *= t0;
    return t0 * t0 * (gx * px + gy * py);
  };

  const g0 = GRAD2[Math.floor(hash2f(i, j, seed) * 8) & 7];
  const g1 = GRAD2[Math.floor(hash2f(i + i1, j + j1, seed) * 8) & 7];
  const g2 = GRAD2[Math.floor(hash2f(i + 1, j + 1, seed) * 8) & 7];

  const n = 70 * (contrib(g0[0], g0[1], x0, y0) + contrib(g1[0], g1[1], x1, y1) + contrib(g2[0], g2[1], x2, y2));
  return Math.max(0, Math.min(1, n * 0.5 + 0.5));
}

/**
 * Fractal Brownian Motion 2D in [0, 1].
 */
export function fbm2(
  x: number,
  y: number,
  seed = 0,
  octaves = 4,
  lacunarity = 2.0,
  gain = 0.5,
): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;

  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise2(x * freq, y * freq, seed + o * 101);
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }

  return sum / norm;
}

/**
 * Periodic (tileable) Fractal Brownian Motion 2D in [0, 1].
 */
export function fbm2Periodic(
  u: number,
  v: number,
  basePeriod: number,
  seed = 0,
  octaves = 4,
  lacunarity = 2,
  gain = 0.5,
): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;

  for (let o = 0; o < octaves; o++) {
    const p = Math.max(1, Math.round(basePeriod * freq));
    sum += amp * valueNoise2Periodic(u * p, v * p, p, p, seed + o * 101);
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }

  return sum / norm;
}

/**
 * 3D Fractal Brownian Motion in [0, 1].
 */
export function fbm3(
  x: number,
  y: number,
  z: number,
  seed = 0,
  octaves = 3,
  lacunarity = 2.0,
  gain = 0.5,
): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;

  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise3(x * freq, y * freq, z * freq, seed + o * 131);
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }

  return sum / norm;
}

export interface WorleySample {
  f1: number;
  f2: number;
  edge: number;
  cellId: number;
}

/**
 * Worley / Voronoi 2D noise. Returns F1, F2, edge distance (F2 - F1), and cell hash.
 */
export function worley2(x: number, y: number, seed = 0, jitter = 0.85): WorleySample {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let f1 = 999;
  let f2 = 999;
  let cellId = 0;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = xi + dx;
      const cy = yi + dy;
      const rx = hash2f(cx, cy, seed);
      const ry = hash2f(cx, cy, seed + 7919);
      const px = cx + 0.5 + (rx - 0.5) * jitter;
      const py = cy + 0.5 + (ry - 0.5) * jitter;
      const d = Math.hypot(x - px, y - py);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        cellId = rx;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }

  return { f1, f2, edge: f2 - f1, cellId };
}

/**
 * Periodic (tileable) Worley / Voronoi 2D over [0, period) x [0, period).
 */
export function worley2Periodic(
  u: number,
  v: number,
  period: number,
  seed = 0,
  jitter = 0.85,
): WorleySample {
  const p = Math.max(1, Math.round(period));
  const x = u * p;
  const y = v * p;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let f1 = 999;
  let f2 = 999;
  let cellId = 0;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = xi + dx;
      const cy = yi + dy;
      const wx = mod(cx, p);
      const wy = mod(cy, p);
      const rx = hash2f(wx, wy, seed);
      const ry = hash2f(wx, wy, seed + 7919);
      const px = cx + 0.5 + (rx - 0.5) * jitter;
      const py = cy + 0.5 + (ry - 0.5) * jitter;
      const d = Math.hypot(x - px, y - py);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        cellId = rx;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }

  return { f1, f2, edge: f2 - f1, cellId };
}

/**
 * Domain-warped 2D fBm for organic patches.
 */
export function domainWarp2(
  x: number,
  y: number,
  seed = 0,
  warpStrength = 1.6,
  octaves = 4,
): number {
  const wx = fbm2(x, y, seed + 17, 2) - 0.5;
  const wy = fbm2(x + 5.2, y + 1.3, seed + 53, 2) - 0.5;
  return fbm2(x + wx * warpStrength, y + wy * warpStrength, seed, octaves);
}
