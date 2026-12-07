import * as THREE from 'three';
import { hash2f, mulberry32 } from './rng';
import {
  ACTIVE_PALETTE_COUNT,
  PALETTE_64,
  RAMPS,
  ROLES,
  type RampIndices,
} from './palette';

export const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
] as const;

export const BAYER_8X8 = [
  [0, 48, 12, 60, 3, 51, 15, 63],
  [32, 16, 44, 28, 35, 19, 47, 31],
  [8, 56, 4, 52, 11, 59, 7, 55],
  [40, 24, 36, 20, 43, 27, 39, 23],
  [2, 50, 14, 62, 1, 49, 13, 61],
  [34, 18, 46, 30, 33, 17, 45, 29],
  [10, 58, 6, 54, 9, 57, 5, 53],
  [42, 26, 38, 22, 41, 25, 37, 21],
] as const;

export const TRANSPARENT_INDEX = 255;

/**
 * Canvas 2D pixel-art basado exclusivamente en índices de paleta Uint8Array (0..62; 255 = transparente).
 */
export class PixelCanvas {
  readonly width: number;
  readonly height: number;
  readonly indices: Uint8Array;
  private ramp: RampIndices;

  constructor(width: number, height: number, defaultRamp: RampIndices = RAMPS.roca_lado) {
    this.width = width;
    this.height = height;
    this.indices = new Uint8Array(width * height).fill(TRANSPARENT_INDEX);
    this.ramp = defaultRamp;
  }

  setRamp(ramp: RampIndices): this {
    this.ramp = ramp;
    return this;
  }

  clear(): this {
    this.indices.fill(TRANSPARENT_INDEX);
    return this;
  }

  private resolveIndex(val: number, ramp?: RampIndices): number {
    if (val < 0 || val === TRANSPARENT_INDEX) return TRANSPARENT_INDEX;
    if (ramp) {
      const clamped = Math.max(0, Math.min(ramp.length - 1, Math.round(val)));
      const pIdx = ramp[clamped];
      return pIdx >= 0 && pIdx < ACTIVE_PALETTE_COUNT ? pIdx : TRANSPARENT_INDEX;
    }
    const pIdx = Math.round(val);
    return pIdx >= 0 && pIdx < ACTIVE_PALETTE_COUNT ? pIdx : TRANSPARENT_INDEX;
  }

  /**
   * Escribe un píxel. Si se pasa `ramp`, `val` es índice dentro de esa rampa (0..len-1).
   * Si `ramp` es undefined, `val` es índice directo de PALETTE_64 (0..62, o -1/255 transparente).
   */
  setPx(x: number, y: number, val: number, ramp?: RampIndices, wrap = false): void {
    let px = Math.round(x);
    let py = Math.round(y);
    if (wrap) {
      px = ((px % this.width) + this.width) % this.width;
      py = ((py % this.height) + this.height) % this.height;
    } else if (px < 0 || py < 0 || px >= this.width || py >= this.height) {
      return;
    }
    const i = py * this.width + px;
    this.indices[i] = this.resolveIndex(val, ramp);
  }

  /**
   * Escribe un índice directo de PALETTE_64 (0..62, o -1/255 transparente).
   */
  setIndex(x: number, y: number, paletteIdx: number, wrap = false): void {
    this.setPx(x, y, paletteIdx, undefined, wrap);
  }

  getPx(x: number, y: number, wrap = false): number {
    let px = Math.round(x);
    let py = Math.round(y);
    if (wrap) {
      px = ((px % this.width) + this.width) % this.width;
      py = ((py % this.height) + this.height) % this.height;
    } else if (px < 0 || py < 0 || px >= this.width || py >= this.height) {
      return TRANSPARENT_INDEX;
    }
    return this.indices[py * this.width + px];
  }

  rect(x: number, y: number, w: number, h: number, val: number, ramp?: RampIndices, wrap = false): this {
    const x0 = Math.round(x);
    const y0 = Math.round(y);
    const x1 = x0 + Math.round(w);
    const y1 = y0 + Math.round(h);
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        this.setPx(px, py, val, ramp, wrap);
      }
    }
    return this;
  }

  line(x0: number, y0: number, x1: number, y1: number, val: number, ramp?: RampIndices): this {
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = -Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx + dy;

    while (true) {
      this.setPx(ix0, iy0, val, ramp);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        ix0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        iy0 += sy;
      }
    }
    return this;
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, val: number, ramp?: RampIndices): this {
    const x0 = Math.floor(cx - rx);
    const x1 = Math.ceil(cx + rx);
    const y0 = Math.floor(cy - ry);
    const y1 = Math.ceil(cy + ry);
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const dx = (px - cx) / Math.max(0.5, rx);
        const dy = (py - cy) / Math.max(0.5, ry);
        if (dx * dx + dy * dy <= 1.0) {
          this.setPx(px, py, val, ramp);
        }
      }
    }
    return this;
  }

  fillPolygon(points: readonly [number, number][], val: number, ramp?: RampIndices): this {
    if (points.length < 3) return this;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [, y] of points) {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const yStart = Math.max(0, Math.floor(minY));
    const yEnd = Math.min(this.height - 1, Math.ceil(maxY));

    for (let y = yStart; y <= yEnd; y++) {
      const intersections: number[] = [];
      for (let i = 0; i < points.length; i++) {
        const [x1, y1] = points[i];
        const [x2, y2] = points[(i + 1) % points.length];
        if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
          const t = (y - y1) / (y2 - y1);
          intersections.push(x1 + t * (x2 - x1));
        }
      }
      intersections.sort((a, b) => a - b);
      for (let i = 0; i < intersections.length - 1; i += 2) {
        const xs = Math.ceil(intersections[i]);
        const xe = Math.floor(intersections[i + 1]);
        for (let x = xs; x <= xe; x++) {
          this.setPx(x, y, val, ramp);
        }
      }
    }
    return this;
  }

  blob(
    cx: number,
    cy: number,
    r: number,
    seed: number,
    val: number,
    ramp?: RampIndices,
    irregularity = 0.25,
  ): this {
    const rng = mulberry32(seed);
    const p1 = rng() * Math.PI * 2;
    const p2 = rng() * Math.PI * 2;
    const p3 = rng() * Math.PI * 2;
    const rMax = Math.ceil(r * (1 + irregularity + 0.1));

    for (let dy = -rMax; dy <= rMax; dy++) {
      for (let dx = -rMax; dx <= rMax; dx++) {
        const dist = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        const wobble =
          Math.sin(angle * 3 + p1) * 0.45 +
          Math.cos(angle * 5 + p2) * 0.35 +
          Math.sin(angle * 7 + p3) * 0.2;
        const limit = r * (1 + wobble * irregularity);
        if (dist <= limit) {
          this.setPx(cx + dx, cy + dy, val, ramp);
        }
      }
    }
    return this;
  }

  stamp(src: PixelCanvas, dx: number, dy: number, flipX = false, wrap = false): this {
    for (let sy = 0; sy < src.height; sy++) {
      for (let sx = 0; sx < src.width; sx++) {
        const readX = flipX ? src.width - 1 - sx : sx;
        const pIdx = src.getPx(readX, sy);
        if (pIdx !== TRANSPARENT_INDEX) {
          this.setIndex(dx + sx, dy + sy, pIdx, wrap);
        }
      }
    }
    return this;
  }

  /**
   * Estampa `src` en (dx, dy) con un borde extruido de `extrude` px alrededor para evitar sangrado
   * entre celdas de atlas/spritesheet. Si `wrapExtrude` es true (tiles repetibles), extruye del borde opuesto;
   * si es false (sprites/cartas/decals), duplica el borde adyacente.
   */
  stampExtruded(
    src: PixelCanvas,
    dx: number,
    dy: number,
    extrude = 1,
    wrapExtrude = false,
  ): this {
    const w = src.width;
    const h = src.height;
    for (let sy = -extrude; sy < h + extrude; sy++) {
      for (let sx = -extrude; sx < w + extrude; sx++) {
        let rx: number;
        let ry: number;
        if (wrapExtrude) {
          rx = ((sx % w) + w) % w;
          ry = ((sy % h) + h) % h;
        } else {
          rx = Math.max(0, Math.min(w - 1, sx));
          ry = Math.max(0, Math.min(h - 1, sy));
        }
        const pIdx = src.getPx(rx, ry);
        if (pIdx !== TRANSPARENT_INDEX) {
          this.setIndex(dx + sx, dy + sy, pIdx, false);
        }
      }
    }
    return this;
  }

  computeContentBBox(): {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
  } {
    let minX = this.width;
    let minY = this.height;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.indices[y * this.width + x] !== TRANSPARENT_INDEX) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) {
      return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
    }
    return {
      minX,
      minY,
      maxX,
      maxY,
      width: maxX - minX + 1,
      height: maxY - minY + 1,
    };
  }

  floodFill(sx: number, sy: number, val: number, ramp?: RampIndices): this {
    const startX = Math.round(sx);
    const startY = Math.round(sy);
    if (startX < 0 || startY < 0 || startX >= this.width || startY >= this.height) return this;
    const targetIdx = this.getPx(startX, startY);
    const resolved = this.resolveIndex(val, ramp);
    if (targetIdx === resolved) return this;

    const stack: [number, number][] = [[startX, startY]];
    while (stack.length > 0) {
      const [x, y] = stack.pop()!;
      if (x < 0 || y < 0 || x >= this.width || y >= this.height) continue;
      if (this.getPx(x, y) !== targetIdx) continue;
      this.indices[y * this.width + x] = resolved;
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    return this;
  }

  /**
   * Selective outline de 8 vecinos usando índices de PALETTE_64 (ej. 1 ciruela-oscura, 38 pino-sombra, 46 sombra-tronco).
   */
  selectiveOutline(outlinePaletteIdx: number = ROLES.outlineSprite): this {
    const safeOutline = this.resolveIndex(outlinePaletteIdx);
    const out = new Uint8Array(this.width * this.height).fill(TRANSPARENT_INDEX);
    const dirs = [
      [1, 0], [-1, 0], [0, 1], [0, -1],
      [1, 1], [1, -1], [-1, 1], [-1, -1],
    ];

    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const i = y * this.width + x;
        if (this.indices[i] !== TRANSPARENT_INDEX) continue;
        for (const [ox, oy] of dirs) {
          const nx = x + ox;
          const ny = y + oy;
          if (nx < 0 || ny < 0 || nx >= this.width || ny >= this.height) continue;
          const ni = ny * this.width + nx;
          if (this.indices[ni] !== TRANSPARENT_INDEX) {
            out[i] = safeOutline;
            break;
          }
        }
      }
    }

    for (let i = 0; i < out.length; i++) {
      if (out[i] !== TRANSPARENT_INDEX) {
        this.indices[i] = out[i];
      }
    }
    return this;
  }

  ditherBayer(
    scalarFn: (x: number, y: number) => number,
    ramp: RampIndices,
    matrixSize: 4 | 8 = 4,
    spread = 0.22,
  ): this {
    const mat = matrixSize === 4 ? BAYER_4X4 : BAYER_8X8;
    const denom = matrixSize * matrixSize;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const base = scalarFn(x, y);
        const threshold = mat[y % matrixSize][x % matrixSize] / denom - 0.5;
        const shifted = Math.max(0, Math.min(0.999, base + threshold * spread));
        const idx = Math.floor(shifted * ramp.length);
        this.setPx(x, y, idx, ramp);
      }
    }
    return this;
  }

  /**
   * Trama Bayer 4x4 entre dos índices de paleta (hueco de rampa).
   */
  ditherPair(x: number, y: number, pair: readonly [number, number], ratio = 0.5, wrap = false): void {
    const px = ((Math.round(x) % 4) + 4) % 4;
    const py = ((Math.round(y) % 4) + 4) % 4;
    const threshold = (BAYER_4X4[py][px] + 0.5) / 16;
    const chosen = ratio > threshold ? pair[1] : pair[0];
    this.setIndex(x, y, chosen, wrap);
  }

  wrapShift(dx: number, dy: number): this {
    const copy = new Uint8Array(this.indices);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const sx = (((x - dx) % this.width) + this.width) % this.width;
        const sy = (((y - dy) % this.height) + this.height) % this.height;
        this.indices[y * this.width + x] = copy[sy * this.width + sx];
      }
    }
    return this;
  }

  jitterRamp(seed: number, ramp: RampIndices, probability = 0.12): this {
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const i = y * this.width + x;
        const cur = this.indices[i];
        if (cur === TRANSPARENT_INDEX) continue;
        const posInRamp = ramp.indexOf(cur);
        if (posInRamp === -1) continue;
        const r = hash2f(x, y, seed);
        if (r < probability) {
          const delta = r < probability * 0.5 ? -1 : 1;
          const next = Math.max(0, Math.min(ramp.length - 1, posInRamp + delta));
          this.indices[i] = ramp[next];
        }
      }
    }
    return this;
  }

  /**
   * Devuelve un buffer RGBA Uint8ClampedArray usando PALETTE_64.
   */
  toRgbaBytes(): Uint8ClampedArray {
    const data = new Uint8ClampedArray(this.width * this.height * 4);
    for (let i = 0; i < this.indices.length; i++) {
      const idx = this.indices[i];
      if (idx === TRANSPARENT_INDEX || idx >= ACTIVE_PALETTE_COUNT) continue;
      const entry = PALETTE_64[idx];
      const p = i * 4;
      data[p] = entry.r;
      data[p + 1] = entry.g;
      data[p + 2] = entry.b;
      data[p + 3] = 255;
    }
    return data;
  }

  usedPaletteIndices(): Set<number> {
    const set = new Set<number>();
    for (let i = 0; i < this.indices.length; i++) {
      const idx = this.indices[i];
      if (idx !== TRANSPARENT_INDEX) set.add(idx);
    }
    return set;
  }

  toCanvas(scale = 1): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = this.width * scale;
    canvas.height = this.height * scale;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    const img = ctx.createImageData(this.width, this.height);
    img.data.set(this.toRgbaBytes());

    if (scale === 1) {
      ctx.putImageData(img, 0, 0);
    } else {
      const tmp = document.createElement('canvas');
      tmp.width = this.width;
      tmp.height = this.height;
      tmp.getContext('2d')!.putImageData(img, 0, 0);
      ctx.drawImage(tmp, 0, 0, canvas.width, canvas.height);
    }

    return canvas;
  }

  toDataURL(scale = 1): string {
    return this.toCanvas(scale).toDataURL('image/png');
  }

  toTexture(repeat = false): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(this.toCanvas(1));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.anisotropy = 1;
    tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  }
}

export function computeHalfTexelInsetUVs(
  x: number,
  y: number,
  w: number,
  h: number,
  sheetW: number,
  sheetH: number,
): { u0: number; v0: number; u1: number; v1: number } {
  return {
    u0: (x + 0.5) / sheetW,
    v0: 1 - (y + h - 0.5) / sheetH,
    u1: (x + w - 0.5) / sheetW,
    v1: 1 - (y + 0.5) / sheetH,
  };
}
