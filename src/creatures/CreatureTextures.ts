import * as THREE from 'three';
import { paletteColor } from '../core/palette';
import type { CreatureRigId } from './types';

const textureCache = new Map<string, THREE.CanvasTexture>();

function hash2d(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function fillPixel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  paletteIdx: number,
): void {
  const c = paletteColor(paletteIdx);
  ctx.fillStyle = c.hex;
  ctx.fillRect(x, y, 1, 1);
}

/**
 * Generates and caches crisp 32x32 pixel-art procedural textures strictly using PALETTE_64.
 * Returns null safely in headless Node.js test environments where DOM canvas is unavailable.
 */
export function getCreatureSkinTexture(
  rigId: CreatureRigId,
  paletteColors: readonly [number, number, number],
  layer: 'primary' | 'secondary' = 'primary',
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (rigId === 'lamia' && layer === 'secondary') return null;

  const key = `${rigId}_${layer}_${paletteColors[0]}_${paletteColors[1]}_${paletteColors[2]}`;
  const cached = textureCache.get(key);
  if (cached) return cached;

  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const [cPrimary, cSecondary, cAccent] = paletteColors;
  const baseIdx = layer === 'primary' ? cPrimary : cSecondary;
  const trimIdx = layer === 'primary' ? cSecondary : cAccent;
  const hiIdx = cAccent;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = hash2d(x, y, rigId.length * 31 + (layer === 'primary' ? 7 : 19));
      let chosen = baseIdx;

      if (rigId === 'emberling') {
        // Warm molten ember hide with glowing magma seams and spark flecks
        const vein = Math.abs(((x + y * 2) % 9) - 4);
        if (vein === 0 && n > 0.42) {
          chosen = hiIdx;
        } else if ((x + y) % 4 === 0 && n > 0.56) {
          chosen = trimIdx;
        } else if (n > 0.91) {
          chosen = hiIdx;
        }
      } else if (rigId === 'mossback') {
        // Bark vertical grain + rich mossy lichen tufts
        const grain = (x + Math.floor(Math.sin(y * 0.45) * 1.5)) % 5;
        if (grain === 0 && n > 0.3) {
          chosen = trimIdx;
        } else if (layer === 'secondary' && ((x >> 1) + (y >> 1)) % 3 === 0 && n > 0.42) {
          chosen = hiIdx;
        } else if (n > 0.82) {
          chosen = hiIdx;
        }
      } else if (rigId === 'aquafin') {
        // Overlapping stylized diamond fish scales with specular droplet sheen
        const row = y >> 2;
        const sx = (x + (row & 1) * 3) % 6;
        const sy = y % 4;
        const edge = sx === 0 || sy === 3 || (sx === 5 && sy >= 2);
        if (edge) {
          chosen = trimIdx;
        } else if (sx === 2 && sy === 1 && n > 0.28) {
          chosen = hiIdx;
        }
      } else if (rigId === 'stoneclaw') {
        // Faceted granite / mineral plates with beveled crystal rim and fracture seams
        const cellX = x % 8;
        const cellY = (y + ((x >> 3) & 1) * 4) % 8;
        if (cellX === 0 || cellY === 0) {
          chosen = trimIdx;
        } else if ((cellX === 1 || cellY === 1) && n > 0.35) {
          chosen = hiIdx;
        } else if (n > 0.88) {
          chosen = hiIdx;
        } else if (n < 0.16) {
          chosen = trimIdx;
        }
      } else if (rigId === 'wispkin') {
        // Mystic woven cloak with twin glowing rune stitch bands
        const isBand = (y >= 24 && y <= 27) || (y >= 8 && y <= 9);
        if (isBand && (x % 4 === 1 || (x % 4 === 2 && (y === 25 || y === 8)))) {
          chosen = hiIdx;
        } else if ((x + y) % 5 === 0 && n > 0.46) {
          chosen = trimIdx;
        } else if (n > 0.92) {
          chosen = hiIdx;
        }
      } else if (rigId === 'thornbeast') {
        // Bristled fur + bold diagonal bramble striping
        const stripe = (x * 2 + y) % 8;
        if (stripe <= 1 && n > 0.22) {
          chosen = trimIdx;
        } else if (stripe === 2 && n > 0.72) {
          chosen = hiIdx;
        } else if (y % 2 === 0 && n > 0.7) {
          chosen = trimIdx;
        }
      } else if (rigId === 'avian') {
        // Layered plumage chevron feathers with gilded tip sheen
        const row = y >> 2;
        const fx = (x + (row & 1) * 4) % 8;
        const fy = y % 4;
        if (fy === 3 || Math.abs(fx - 4) === 3) {
          chosen = trimIdx;
        } else if (fy === 1 && fx === 4 && n > 0.25) {
          chosen = hiIdx;
        }
      } else if (rigId === 'serpent') {
        // Ringed serpentine bands with glowing scale highlights
        const band = (y + Math.floor(Math.sin(x * 0.45) * 1.4)) % 7;
        if (band === 0 || band === 1) {
          chosen = trimIdx;
        } else if (band === 3 && (x + y) % 3 === 0 && n > 0.35) {
          chosen = hiIdx;
        }
      } else if (rigId === 'scarab') {
        // Segmented iridescent carapace plates with beveled rims
        const seamY = y % 8 === 0;
        const seamX = x === 15 || x === 16;
        if (seamY || seamX) {
          chosen = trimIdx;
        } else if ((x + y) % 6 === 0 && n > 0.45) {
          chosen = hiIdx;
        }
      } else if (rigId === 'lamia') {
        // Iridescent diamond serpent scales with deep plum outlines and rose/gold highlights
        const row = y >> 2;
        const sx = (x + (row & 1) * 3) % 6;
        const sy = y % 4;
        const ridge = sx === 0 || sy === 3;
        if (ridge) {
          chosen = 60; // ciruela-magenta deep scale border
        } else if (sx === 3 && sy === 1 && n > 0.32) {
          chosen = 62; // rosa-otono iridescent sheen
        } else if (sx === 2 && sy === 2 && n > 0.86) {
          chosen = hiIdx; // golden scale sparkle
        }
      } else {
        // Summoner woven cloak with double gold trim band
        if (y >= 25 && y <= 28) {
          chosen = y === 26 ? trimIdx : hiIdx;
        } else if ((x + y) % 4 === 0 && n > 0.6) {
          chosen = trimIdx;
        }
      }

      fillPixel(ctx, x, y, chosen);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;

  textureCache.set(key, tex);
  return tex;
}

export function disposeCreatureTextureCache(): void {
  for (const tex of textureCache.values()) {
    tex.dispose();
  }
  textureCache.clear();
}
