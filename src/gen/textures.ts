import * as THREE from 'three';
import { computeHalfTexelInsetUVs, PixelCanvas } from '../core/pixelcanvas';
import {
  BAYER_GAP_MIXES,
  RAMPS,
  ROLES,
  type RampIndices,
} from '../core/palette';
import { fbm2Periodic, worley2Periodic } from '../core/noise';
import { hash2f, mulberry32 } from '../core/rng';

export interface AtlasRegion {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  extrude: number;
  gutter: number;
  repeat: boolean;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

export interface GeneratedTextureTiles {
  atlasPc: PixelCanvas;
  atlasSize: number;
  regions: Record<string, AtlasRegion>;
  tiles: Record<string, PixelCanvas>;
}

export interface GeneratedTextures extends GeneratedTextureTiles {
  atlasCanvas: HTMLCanvasElement;
  atlasTexture: THREE.CanvasTexture;
  textures: Record<string, THREE.CanvasTexture>;
  toonGradient: THREE.DataTexture;
}

function makeGrassTile(seed: number, variant: number): PixelCanvas {
  const pc = new PixelCanvas(32, 32, RAMPS.pasto);
  const rng = mulberry32(seed + variant * 97);

  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const n = fbm2Periodic(x / 32, y / 32, 4, seed + variant * 31, 3);
      if (variant === 2 && n > 0.62) {
        pc.ditherPair(x, y, BAYER_GAP_MIXES.luzPasto, (n - 0.62) / 0.38);
      } else if (variant === 0 && n < 0.28) {
        pc.ditherPair(x, y, [RAMPS.pasto[0], RAMPS.pasto[1]], n / 0.28);
      } else {
        let idx = 1;
        if (n < 0.34) idx = 0;
        else if (n > 0.56) idx = 2;
        if (variant === 2 && n > 0.82) idx = 3;
        pc.setPx(x, y, idx, RAMPS.pasto);
      }
    }
  }

  // 2-3px grass tufts with shadowed root and crisp sun-kissed tips
  const tuftCount = 16 + variant * 4;
  for (let i = 0; i < tuftCount; i++) {
    const tx = Math.floor(rng() * 32);
    const ty = Math.floor(rng() * 32);
    pc.setPx(tx, ty, 0, RAMPS.pasto, true);
    pc.setPx(tx, ty - 1, 2, RAMPS.pasto, true);
    if (rng() > 0.32) {
      pc.setPx(tx + 1, ty - 1, 3, RAMPS.pasto, true);
    }
  }

  // Clover / moss micro-clusters for rich ground readability
  const cloverCount = variant === 1 ? 5 : 3;
  for (let i = 0; i < cloverCount; i++) {
    const cx = Math.floor(rng() * 32);
    const cy = Math.floor(rng() * 32);
    pc.setIndex(cx, cy, RAMPS.pino[1], true);
    pc.setIndex(cx + 1, cy, RAMPS.pino[2], true);
  }

  // Sporadic yellow, pink or cream wildflowers from palette
  const flowerCount = variant === 1 ? 5 : variant === 2 ? 3 : 1;
  for (let i = 0; i < flowerCount; i++) {
    const fx = Math.floor(rng() * 32);
    const fy = Math.floor(rng() * 32);
    const roll = rng();
    const colorIdx =
      roll > 0.55 ? RAMPS.copa_amarilla[2] : roll > 0.2 ? RAMPS.copa_rosa[3] : ROLES.uiCream;
    pc.setPx(fx, fy, 0, RAMPS.pasto, true);
    pc.setIndex(fx, fy - 1, colorIdx, true);
  }

  return pc;
}

function makeDirtTile(seed: number): PixelCanvas {
  const pc = new PixelCanvas(32, 32, RAMPS.tierra);
  const rng = mulberry32(seed);

  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const n = fbm2Periodic(x / 32, y / 32, 4, seed, 3);
      if (n > 0.7) {
        pc.ditherPair(x, y, BAYER_GAP_MIXES.naranjaQuemado, 0.35);
      } else {
        const idx = n < 0.42 ? 1 : 2;
        pc.setPx(x, y, idx, RAMPS.tierra);
      }
    }
  }

  // Cracks
  for (let i = 0; i < 4; i++) {
    let cx = Math.floor(rng() * 32);
    let cy = Math.floor(rng() * 32);
    for (let s = 0; s < 5; s++) {
      pc.setPx(cx, cy, 0, RAMPS.tierra, true);
      cx += rng() > 0.5 ? 1 : 0;
      cy += rng() > 0.35 ? 1 : -1;
    }
  }

  // 2-3px pebbles
  for (let i = 0; i < 8; i++) {
    const px = Math.floor(rng() * 32);
    const py = Math.floor(rng() * 32);
    pc.setPx(px, py, 3, RAMPS.tierra, true);
    pc.setPx(px + 1, py, 2, RAMPS.tierra, true);
    pc.setPx(px + 1, py + 1, 0, RAMPS.tierra, true);
    pc.setPx(px, py + 1, 1, RAMPS.tierra, true);
  }

  return pc;
}

function makeFlagstoneTile(seed: number): PixelCanvas {
  const pc = new PixelCanvas(32, 32, RAMPS.tierra);
  const stonePalette = [
    RAMPS.tierra[2],
    RAMPS.playa[1],
    RAMPS.playa[2],
    RAMPS.abedul[2],
    RAMPS.playa[3],
  ];
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const w = worley2Periodic(x / 32, y / 32, 4, seed, 0.78);
      if (w.edge < 0.13) {
        const grassPeek = hash2f(x, y, seed + 55) > 0.64;
        pc.setIndex(x, y, grassPeek ? RAMPS.pasto[1] : RAMPS.madera_cabana[2]);
      } else {
        const toneBias = w.cellId > 0.55 ? 1 : 0;
        const topRim = w.edge < 0.22 && (x + y) % 2 === 0;
        const glint = w.f1 < 0.16 && w.cellId > 0.7;
        const idx = glint ? 4 : topRim ? 3 : 1 + toneBias;
        pc.setIndex(x, y, stonePalette[idx]);
      }
    }
  }
  return pc;
}

function makeStoneWallTile(seed: number): PixelCanvas {
  const pc = new PixelCanvas(32, 32, RAMPS.roca_lado);
  const rng = mulberry32(seed);
  pc.rect(0, 0, 32, 32, RAMPS.roca_lado[0]);

  const rowHeights = [8, 8, 8, 8];
  let cy = 0;
  rowHeights.forEach((rh, rowIdx) => {
    let cx = rowIdx % 2 === 0 ? 0 : -5;
    while (cx < 32) {
      const bw = 7 + Math.floor(rng() * 6);
      const tone = 1 + Math.floor(rng() * 2);
      const warmStone = rng() > 0.74;
      for (let py = 1; py < rh - 1; py++) {
        for (let px = 1; px < bw - 1; px++) {
          if ((px === 1 || px === bw - 2) && (py === 1 || py === rh - 2)) continue;
          let idx = tone;
          if (py === 1 || px === 1) idx = Math.min(3, tone + 1);
          else if (py === rh - 2 || px === bw - 2) idx = Math.max(0, tone - 1);
          if (warmStone && idx >= 2) {
            pc.setIndex(cx + px, cy + py, RAMPS.roca_top[idx - 1], true);
          } else {
            pc.setPx(cx + px, cy + py, idx, RAMPS.roca_lado, true);
          }
        }
      }
      if (rng() > 0.85) {
        pc.setIndex(cx + 2, cy + rh - 2, RAMPS.pasto[0], true);
      }
      cx += bw;
    }
    cy += rh;
  });

  return pc;
}

function makeRoofTiles(seed: number): PixelCanvas {
  const pc = new PixelCanvas(32, 32, RAMPS.tejas);
  const rng = mulberry32(seed);
  const rows = 5;
  const rowH = 6;

  pc.rect(0, 0, 32, 32, 0, RAMPS.tejas);

  for (let r = 0; r < rows + 1; r++) {
    const y0 = r * rowH;
    const xOffset = (r % 2) * 4;
    for (let c = -1; c < 5; c++) {
      const x0 = c * 8 + xOffset;
      const baseTone = 1 + (rng() > 0.65 ? 1 : rng() < 0.25 ? -1 : 0);
      const hasMoss = rng() > 0.86;
      const sunLit = rng() > 0.55;
      for (let py = 0; py < rowH; py++) {
        for (let px = 0; px < 8; px++) {
          const isBottomCorner = py === rowH - 1 && (px === 0 || px === 7);
          if (isBottomCorner) continue;
          if (px === 0) {
            pc.setPx(x0 + px, y0 + py, 1, RAMPS.tejas, true);
            continue;
          }
          if (py === rowH - 1) {
            pc.setPx(x0 + px, y0 + py, 0, RAMPS.tejas, true);
            continue;
          }
          if (hasMoss && py < 3 && px > 2 && px < 6) {
            pc.setIndex(x0 + px, y0 + py, RAMPS.pasto[1], true);
          } else if (sunLit && py === 0) {
            pc.ditherPair(x0 + px, y0 + py, BAYER_GAP_MIXES.tejasSoleadas, 0.6, true);
          } else {
            const idx = py === 0 ? Math.min(3, baseTone + 1) : baseTone;
            pc.setPx(x0 + px, y0 + py, idx, RAMPS.tejas, true);
          }
        }
      }
    }
  }
  return pc;
}

function makeWoodTile(seed: number, withCross = false): PixelCanvas {
  const pc = new PixelCanvas(32, 32, RAMPS.madera_cabana);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const plank = Math.floor(x / 4);
      const localX = x % 4;
      if (localX === 0) {
        pc.setPx(x, y, 0, RAMPS.madera_cabana);
      } else {
        const grain = fbm2Periodic((x + plank * 3) / 32, y / 64, 4, seed + plank * 13, 2);
        const idx = grain > 0.58 ? 3 : grain < 0.35 ? 1 : 2;
        pc.setPx(x, y, idx, RAMPS.madera_cabana);
      }
    }
  }

  for (let p = 0; p < 8; p++) {
    pc.setPx(p * 4 + 2, 2, 0, RAMPS.madera_cabana);
    pc.setPx(p * 4 + 2, 29, 0, RAMPS.madera_cabana);
  }

  if (withCross) {
    pc.rect(0, 0, 32, 3, 3, RAMPS.madera_clara);
    pc.rect(0, 29, 32, 3, 1, RAMPS.madera_clara);
    pc.rect(0, 0, 3, 32, 3, RAMPS.madera_clara);
    pc.rect(29, 0, 3, 32, 1, RAMPS.madera_clara);
    for (let i = 3; i < 29; i++) {
      pc.setPx(i, i, 3, RAMPS.madera_clara);
      pc.setPx(i + 1, i, 2, RAMPS.madera_clara);
      pc.setPx(31 - i, i, 2, RAMPS.madera_clara);
      pc.setPx(30 - i, i, 1, RAMPS.madera_clara);
    }
    pc.rect(2, 2, 28, 1, 0, RAMPS.madera_cabana);
  }

  return pc;
}

function makeBarkTile(seed: number): PixelCanvas {
  const pc = new PixelCanvas(16, 16, RAMPS.madera_cabana);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const n = fbm2Periodic(x / 8, y / 32, 4, seed, 3);
      const idx = n < 0.3 ? 0 : n < 0.55 ? 1 : n < 0.8 ? 2 : 3;
      pc.setPx(x, y, idx, RAMPS.madera_cabana);
    }
  }
  return pc;
}

function makeBirchBarkTile(seed: number): PixelCanvas {
  const pc = new PixelCanvas(16, 16, RAMPS.abedul);
  const rng = mulberry32(seed);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const n = fbm2Periodic(x / 16, y / 16, 3, seed, 2);
      const idx = n > 0.65 ? 3 : n > 0.35 ? 2 : 1;
      pc.setPx(x, y, idx, RAMPS.abedul);
    }
  }
  for (let i = 0; i < 6; i++) {
    const lx = Math.floor(rng() * 16);
    const ly = 1 + i * 2 + Math.floor(rng() * 2);
    const len = 2 + Math.floor(rng() * 3);
    for (let dx = 0; dx < len; dx++) {
      pc.setPx(lx + dx, ly, 0, RAMPS.abedul, true);
    }
  }
  return pc;
}

function makeSlateRoofTiles(seed: number): PixelCanvas {
  const pc = new PixelCanvas(32, 32, RAMPS.roca_lado);
  const rng = mulberry32(seed);
  pc.rect(0, 0, 32, 32, 0, RAMPS.roca_lado);
  const rowH = 8;
  for (let r = 0; r < 4; r++) {
    const y0 = r * rowH;
    const xOff = (r % 2) * 4;
    for (let c = -1; c < 5; c++) {
      const x0 = c * 8 + xOff;
      const tone = 1 + (rng() > 0.5 ? 1 : 0);
      for (let py = 0; py < rowH - 1; py++) {
        for (let px = 1; px < 7; px++) {
          const idx = py === 0 ? Math.min(3, tone + 1) : tone;
          pc.setPx(x0 + px, y0 + py, idx, RAMPS.roca_lado, true);
        }
      }
      if (rng() > 0.85) {
        pc.setIndex(x0 + 3, y0 + 2, RAMPS.pasto[1], true);
      }
    }
  }
  return pc;
}

function makeRockTile(seed: number, ramp: RampIndices): PixelCanvas {
  const pc = new PixelCanvas(16, 16, ramp);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const n = fbm2Periodic(x / 16, y / 16, 3, seed, 3);
      const crack = worley2Periodic(x / 16, y / 16, 3, seed + 21, 0.8).edge < 0.08;
      const idx = crack ? 0 : n > 0.64 ? 3 : n < 0.32 ? 1 : 2;
      pc.setPx(x, y, idx, ramp);
    }
  }
  return pc;
}

function makeRiverBedTile(seed: number): PixelCanvas {
  const pc = new PixelCanvas(32, 32, RAMPS.roca_lado);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const w = worley2Periodic(x / 32, y / 32, 6, seed, 0.9);
      const idx = w.f1 < 0.28 ? 2 : w.edge < 0.12 ? 0 : 1;
      pc.setPx(x, y, idx, RAMPS.roca_lado);
    }
  }
  return pc;
}

function makeBeachTile(seed: number): PixelCanvas {
  const pc = new PixelCanvas(32, 32, RAMPS.playa);
  const rng = mulberry32(seed);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const n = fbm2Periodic(x / 32, y / 32, 5, seed, 3);
      const idx = n > 0.72 ? 3 : n > 0.48 ? 2 : n > 0.24 ? 1 : 0;
      pc.setPx(x, y, idx, RAMPS.playa);
    }
  }
  for (let i = 0; i < 20; i++) {
    const x = Math.floor(rng() * 32);
    const y = Math.floor(rng() * 32);
    pc.setIndex(x, y, rng() > 0.5 ? RAMPS.roca_lado[1] : RAMPS.roca_top[1], true);
  }
  return pc;
}

function makeSandstoneTile(seed: number): PixelCanvas {
  const pc = new PixelCanvas(32, 32, RAMPS.roca_top);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const w = worley2Periodic(x / 32, y / 32, 4, seed, 0.8);
      if (w.edge < 0.11) {
        pc.setIndex(x, y, RAMPS.madera_clara[0]);
      } else {
        const idx = w.f1 < 0.2 ? 3 : w.cellId > 0.55 ? 2 : 1;
        pc.setPx(x, y, idx, RAMPS.roca_top);
      }
    }
  }
  return pc;
}

function makeMesaOchreTile(seed: number): PixelCanvas {
  const pc = new PixelCanvas(32, 32, RAMPS.tierra);
  const rng = mulberry32(seed);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const n = fbm2Periodic(x / 32, y / 32, 4, seed, 3);
      if (n > 0.68) {
        pc.ditherPair(x, y, BAYER_GAP_MIXES.naranjaQuemado, 0.45);
      } else {
        const idx = n < 0.3 ? 0 : n < 0.52 ? 1 : 2;
        pc.setPx(x, y, idx, RAMPS.tejas);
      }
    }
  }
  for (let i = 0; i < 10; i++) {
    const px = Math.floor(rng() * 32);
    const py = Math.floor(rng() * 32);
    pc.setIndex(px, py, RAMPS.roca_top[1], true);
  }
  return pc;
}

function makeBasaltStoneTile(seed: number): PixelCanvas {
  const pc = new PixelCanvas(32, 32, RAMPS.noche_cielo);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const w = worley2Periodic(x / 32, y / 32, 5, seed, 0.85);
      if (w.edge < 0.1) {
        pc.setIndex(x, y, RAMPS.fuego[1]);
      } else {
        const idx = w.cellId > 0.65 ? 2 : w.f1 < 0.28 ? 1 : 0;
        pc.setPx(x, y, idx, RAMPS.roca_lado);
      }
    }
  }
  return pc;
}

function makeJungleMossTile(seed: number): PixelCanvas {
  const pc = new PixelCanvas(32, 32, RAMPS.pino);
  const rng = mulberry32(seed);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const n = fbm2Periodic(x / 32, y / 32, 4, seed, 3);
      if (n > 0.64) {
        pc.ditherPair(x, y, BAYER_GAP_MIXES.pinoCalido, 0.5);
      } else {
        const idx = n < 0.34 ? 0 : n < 0.56 ? 1 : 2;
        pc.setPx(x, y, idx, RAMPS.pino);
      }
    }
  }
  for (let i = 0; i < 6; i++) {
    const fx = Math.floor(rng() * 32);
    const fy = Math.floor(rng() * 32);
    pc.setIndex(fx, fy, rng() > 0.5 ? RAMPS.agua[3] : RAMPS.copa_rosa[2], true);
  }
  return pc;
}

function makeCoralSandTile(seed: number): PixelCanvas {
  const pc = new PixelCanvas(32, 32, RAMPS.playa);
  const rng = mulberry32(seed);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const n = fbm2Periodic(x / 32, y / 32, 5, seed, 3);
      const idx = n > 0.58 ? 3 : n > 0.3 ? 2 : 1;
      pc.setPx(x, y, idx, RAMPS.playa);
    }
  }
  for (let i = 0; i < 12; i++) {
    const sx = Math.floor(rng() * 32);
    const sy = Math.floor(rng() * 32);
    pc.setIndex(sx, sy, rng() > 0.5 ? RAMPS.copa_rosa[3] : ROLES.uiIvory, true);
  }
  return pc;
}

function makeCrystalTile(seed: number): PixelCanvas {
  const pc = new PixelCanvas(32, 32, RAMPS.agua);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const w = worley2Periodic(x / 32, y / 32, 4, seed, 0.9);
      const idx = w.edge < 0.14 ? 4 : w.cellId > 0.5 ? 3 : 2;
      pc.setPx(x, y, idx, RAMPS.agua);
    }
  }
  return pc;
}

function makeWaterWavesTile(seed: number): PixelCanvas {
  const pc = new PixelCanvas(32, 32, RAMPS.agua);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const n = fbm2Periodic(x / 32, y / 32, 4, seed, 3);
      const w = worley2Periodic(x / 32, y / 32, 4, seed + 17, 0.72);
      const v = n * 0.65 + (1 - w.f1) * 0.35;
      const idx = v > 0.68 ? 4 : v > 0.56 ? 3 : v > 0.42 ? 2 : v > 0.26 ? 1 : 0;
      pc.setPx(x, y, idx, RAMPS.agua);
    }
  }
  return pc;
}

function makeWaterFlowTile(seed: number): PixelCanvas {
  const pc = new PixelCanvas(32, 32, RAMPS.agua);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const n = fbm2Periodic(x / 16, y / 64, 4, seed, 3);
      const idx = n > 0.64 ? 4 : n > 0.5 ? 3 : n > 0.36 ? 2 : 1;
      pc.setPx(x, y, idx, RAMPS.agua);
    }
  }
  return pc;
}

function makeFoamMaskTile(seed: number): PixelCanvas {
  const pc = new PixelCanvas(32, 32, RAMPS.espuma);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const n = fbm2Periodic(x / 32, y / 32, 5, seed, 3);
      const w = worley2Periodic(x / 32, y / 32, 5, seed + 19, 0.85);
      const val = n * 0.65 + (1 - w.f1) * 0.35;
      if (val > 0.64) pc.setPx(x, y, 2, RAMPS.espuma);
      else if (val > 0.48) pc.setPx(x, y, 1, RAMPS.espuma);
      else if (val > 0.32) pc.setPx(x, y, 0, RAMPS.espuma);
      else pc.setIndex(x, y, RAMPS.agua[1]);
    }
  }
  return pc;
}

function makePineNeedleCard(seed: number): PixelCanvas {
  const pc = new PixelCanvas(16, 16, RAMPS.pino);
  const rng = mulberry32(seed);
  for (let y = 1; y < 15; y++) {
    const t = y / 14;
    const halfW = Math.max(1, Math.round(Math.sin(t * Math.PI * 0.85) * 6.5));
    for (let dx = -halfW; dx <= halfW; dx++) {
      const jagged = Math.abs(dx) === halfW && ((y + Math.abs(dx)) % 2 === 0 || rng() < 0.25);
      if (jagged && y > 3) continue;
      if (y > 10 && Math.abs(dx) <= 3 && (y + dx) % 2 === 0) {
        pc.ditherPair(8 + dx, y, BAYER_GAP_MIXES.pinoCalido, 0.45);
      } else {
        let idx = 2;
        if (y < 4) idx = 0;
        else if (y > 11) idx = 3;
        pc.setPx(8 + dx, y, idx, RAMPS.pino);
      }
    }
  }
  pc.selectiveOutline(ROLES.outlineFoliagePine);
  return pc;
}

function makeLeafClusterCard(seed: number, ramp: RampIndices): PixelCanvas {
  const pc = new PixelCanvas(24, 24, ramp);
  pc.blob(12, 13, 8.5, seed, 0, ramp, 0.24);
  pc.blob(11, 11, 7.2, seed + 7, 1, ramp, 0.22);
  pc.blob(10, 9, 5.2, seed + 13, 2, ramp, 0.2);
  pc.blob(9, 8, 2.8, seed + 29, 3, ramp, 0.18);
  pc.selectiveOutline(ROLES.outlineFoliageWood);
  return pc;
}

function makeFernFrondCard(seed: number): PixelCanvas {
  const pc = new PixelCanvas(24, 24, RAMPS.pino);
  const fronds = 8;
  for (let i = 0; i < fronds; i++) {
    const angle = (i / fronds) * Math.PI * 2 + (hash2f(i, 0, seed) - 0.5) * 0.2;
    const len = 8 + hash2f(i, 1, seed) * 3;
    for (let r = 1; r <= len; r++) {
      const px = Math.round(12 + Math.cos(angle) * r);
      const py = Math.round(12 + Math.sin(angle) * r);
      const idx = r < 3 ? 1 : r < 6 ? 2 : 3;
      pc.setPx(px, py, idx, RAMPS.pino);
      if (r > 2 && r < len - 1) {
        const perpX = Math.round(-Math.sin(angle));
        const perpY = Math.round(Math.cos(angle));
        pc.setPx(px + perpX, py + perpY, Math.min(3, idx + 1), RAMPS.pino);
        pc.setPx(px - perpX, py - perpY, idx, RAMPS.pino);
      }
    }
  }
  pc.selectiveOutline(ROLES.outlineFoliagePine);
  return pc;
}

function makeIvyCard(seed: number): PixelCanvas {
  const pc = new PixelCanvas(16, 16, RAMPS.pasto);
  const rng = mulberry32(seed);
  pc.line(8, 0, 7, 15, 0, RAMPS.pasto);
  for (let i = 0; i < 6; i++) {
    const lx = 4 + Math.floor(rng() * 8);
    const ly = 2 + i * 2;
    pc.blob(lx, ly, 2.3, seed + i * 11, 1 + (i % 2), RAMPS.pasto, 0.2);
  }
  pc.selectiveOutline(ROLES.outlineFoliagePine);
  return pc;
}

function makeReedCard(seed: number): PixelCanvas {
  const pc = new PixelCanvas(16, 24, RAMPS.pino);
  const stems = [4, 8, 11];
  stems.forEach((sx, i) => {
    const lean = i === 0 ? -1 : i === 2 ? 1 : 0;
    const hTop = 5 + (i % 2) * 2;
    pc.line(sx, 23, sx + lean, hTop, i === 1 ? 2 : 1, RAMPS.pino);
    // Cattail brown head
    pc.rect(sx + lean, hTop + 1, 2, 4, 2, RAMPS.madera_cabana);
    pc.setPx(sx + lean, hTop + 1, 3, RAMPS.madera_cabana);
  });
  pc.line(6, 23, 3, 12, 2, RAMPS.pino);
  pc.line(10, 23, 13, 13, 2, RAMPS.pino);
  void seed;
  pc.selectiveOutline(ROLES.outlineFoliagePine);
  return pc;
}

function makeTallGrassCard(seed: number): PixelCanvas {
  const pc = new PixelCanvas(16, 16, RAMPS.pasto);
  const rng = mulberry32(seed);
  for (let b = 0; b < 5; b++) {
    const bx = 3 + b * 2;
    const topX = Math.max(1, Math.min(14, bx + Math.round((rng() - 0.5) * 3)));
    const topY = 3 + Math.floor(rng() * 4);
    pc.line(bx, 14, topX, topY, 1, RAMPS.pasto);
    pc.setPx(topX, topY, 2, RAMPS.pasto);
  }
  pc.selectiveOutline(ROLES.outlineFoliagePine);
  return pc;
}

function makeDecalLeaf(seed: number, ramp: RampIndices): PixelCanvas {
  const pc = new PixelCanvas(16, 16, ramp);
  pc.blob(8, 8, 3.6, seed, 1, ramp, 0.25);
  pc.setPx(7, 7, 3, ramp);
  pc.setPx(11, 11, 0, ramp);
  return pc;
}

function makeCampfireGlowDecal(): PixelCanvas {
  const pc = new PixelCanvas(32, 32, RAMPS.fuego);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const d = Math.hypot(x - 15.5, y - 15.5) / 15.5;
      if (d > 0.88) continue;
      if (d < 0.28) pc.setPx(x, y, 4, RAMPS.fuego);
      else if (d < 0.52) pc.setPx(x, y, 3, RAMPS.fuego);
      else if (d < 0.72) pc.setPx(x, y, 2, RAMPS.fuego);
      else if ((x + y) % 2 === 0) pc.setIndex(x, y, RAMPS.madera_clara[2]);
    }
  }
  return pc;
}

function makeSparkDecal(): PixelCanvas {
  const pc = new PixelCanvas(8, 8, RAMPS.fuego);
  pc.rect(3, 2, 2, 4, 3, RAMPS.fuego);
  pc.rect(2, 3, 4, 2, 4, RAMPS.fuego);
  return pc;
}

function makeStarDecal(): PixelCanvas {
  const pc = new PixelCanvas(8, 8, RAMPS.xp);
  pc.setIndex(4, 1, RAMPS.xp[2]);
  pc.setIndex(4, 6, RAMPS.xp[2]);
  pc.setIndex(1, 4, RAMPS.xp[2]);
  pc.setIndex(6, 4, RAMPS.xp[2]);
  pc.rect(3, 3, 2, 2, ROLES.starGlow);
  return pc;
}

export function makeToonGradient(steps = 4): THREE.DataTexture {
  const data = new Uint8Array(steps * 4);
  const vals = steps === 3 ? [154, 208, 255] : [148, 192, 228, 255];
  for (let i = 0; i < steps; i++) {
    const v = vals[i];
    data[i * 4] = i === 0 ? Math.max(0, v - 4) : v;
    data[i * 4 + 1] = i === 0 ? Math.min(255, v + 2) : v;
    data[i * 4 + 2] = Math.min(255, v + (i === 0 ? 8 : i === 1 ? 3 : 0));
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, steps, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export function isTileRepeatable(name: string): boolean {
  return (
    !name.includes('Card') &&
    !name.includes('Cluster') &&
    !name.includes('Frond') &&
    !name.includes('Decal') &&
    !name.startsWith('fallenLeaf') &&
    name !== 'pineNeedle' &&
    name !== 'campfireGlow' &&
    name !== 'spark' &&
    name !== 'star'
  );
}

export function generateAllTextureTiles(seed: number): GeneratedTextureTiles {
  const tiles: Record<string, PixelCanvas> = {
    grass0: makeGrassTile(seed + 11, 0),
    grass1: makeGrassTile(seed + 22, 1),
    grass2: makeGrassTile(seed + 33, 2),
    dirt: makeDirtTile(seed + 44),
    flagstone: makeFlagstoneTile(seed + 55),
    stoneWall: makeStoneWallTile(seed + 66),
    tiles: makeRoofTiles(seed + 77),
    slateRoof: makeSlateRoofTiles(seed + 79),
    wood: makeWoodTile(seed + 88, false),
    crateX: makeWoodTile(seed + 99, true),
    bark: makeBarkTile(seed + 101),
    birchBark: makeBirchBarkTile(seed + 105),
    rockTop: makeRockTile(seed + 112, RAMPS.roca_top),
    rockSide: makeRockTile(seed + 123, RAMPS.roca_lado),
    riverBed: makeRiverBedTile(seed + 134),
    beach: makeBeachTile(seed + 139),
    waterWaves: makeWaterWavesTile(seed + 145),
    waterFlow: makeWaterFlowTile(seed + 156),
    foamMask: makeFoamMaskTile(seed + 167),
    pineNeedle: makePineNeedleCard(seed + 178),
    leafClusterYellow: makeLeafClusterCard(seed + 189, RAMPS.copa_amarilla),
    leafClusterOrange: makeLeafClusterCard(seed + 190, RAMPS.copa_naranja),
    leafClusterPink: makeLeafClusterCard(seed + 191, RAMPS.copa_rosa),
    fernFrond: makeFernFrondCard(seed + 201),
    reedFrond: makeReedCard(seed + 205),
    tallGrassCard: makeTallGrassCard(seed + 209),
    ivyCard: makeIvyCard(seed + 212),
    fallenLeaf: makeDecalLeaf(seed + 223, RAMPS.copa_naranja),
    fallenLeafYellow: makeDecalLeaf(seed + 227, RAMPS.copa_amarilla),
    fallenLeafPink: makeDecalLeaf(seed + 231, RAMPS.copa_rosa),
    campfireGlow: makeCampfireGlowDecal(),
    spark: makeSparkDecal(),
    star: makeStarDecal(),
    sandstone: makeSandstoneTile(seed + 241),
    mesaOchre: makeMesaOchreTile(seed + 251),
    basaltStone: makeBasaltStoneTile(seed + 263),
    jungleMoss: makeJungleMossTile(seed + 271),
    coralSand: makeCoralSandTile(seed + 281),
    crystalTile: makeCrystalTile(seed + 293),
  };

  // Pack into 512x512 atlas with 1px edge extrusion + 2px gutter between cells
  const atlasSize = 512;
  const extrude = 1;
  const gutter = 2;
  const atlasPc = new PixelCanvas(atlasSize, atlasSize, RAMPS.roca_lado);
  const regions: Record<string, AtlasRegion> = {};

  let cursorX = gutter;
  let cursorY = gutter;
  let rowH = 0;

  for (const [name, pc] of Object.entries(tiles)) {
    const cellSpanW = pc.width + extrude * 2;
    const cellSpanH = pc.height + extrude * 2;
    if (cursorX + cellSpanW + gutter > atlasSize) {
      cursorX = gutter;
      cursorY += rowH + gutter;
      rowH = 0;
    }

    const contentX = cursorX + extrude;
    const contentY = cursorY + extrude;
    const repeat = isTileRepeatable(name);
    atlasPc.stampExtruded(pc, contentX, contentY, extrude, repeat);

    const uv = computeHalfTexelInsetUVs(contentX, contentY, pc.width, pc.height, atlasSize, atlasSize);
    regions[name] = {
      name,
      x: contentX,
      y: contentY,
      w: pc.width,
      h: pc.height,
      extrude,
      gutter,
      repeat,
      ...uv,
    };

    rowH = Math.max(rowH, cellSpanH);
    cursorX += cellSpanW + gutter;
  }

  return { atlasPc, atlasSize, regions, tiles };
}

export function generateAllTextures(seed: number): GeneratedTextures {
  const base = generateAllTextureTiles(seed);
  const atlasCanvas = base.atlasPc.toCanvas(1);
  const textures: Record<string, THREE.CanvasTexture> = {};

  for (const [name, pc] of Object.entries(base.tiles)) {
    textures[name] = pc.toTexture(isTileRepeatable(name));
  }

  const atlasTexture = new THREE.CanvasTexture(atlasCanvas);
  atlasTexture.colorSpace = THREE.SRGBColorSpace;
  atlasTexture.minFilter = THREE.NearestFilter;
  atlasTexture.magFilter = THREE.NearestFilter;
  atlasTexture.generateMipmaps = false;
  atlasTexture.anisotropy = 1;
  atlasTexture.needsUpdate = true;

  return {
    ...base,
    atlasCanvas,
    atlasTexture,
    textures,
    toonGradient: makeToonGradient(4),
  };
}
