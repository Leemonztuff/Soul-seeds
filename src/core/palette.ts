import * as THREE from 'three';
import { hexToRgb, oklabDistSq, rgbToOklab, srgbChannelToLinear, type OKLab } from './color';

export interface PaletteEntry {
  readonly index: number;
  readonly name: string;
  readonly hex: string;
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly lr: number;
  readonly lg: number;
  readonly lb: number;
  readonly lab: OKLab;
}

const RAW_PALETTE_64: readonly [string, string][] = [
  // Fila 0 (0..15)
  ['noche-profunda', '#14111C'],
  ['ciruela-oscura', '#2A1F2D'],
  ['ocre', '#8A6A3B'],
  ['oro', '#E8B84A'],
  ['crema', '#F1E6C8'],
  ['aqua-vivo', '#5FE4D3'],
  ['violeta-vivo', '#9B6BFF'],
  ['frambuesa', '#C2234B'],
  ['rosa-chicle', '#FF8EB9'],
  ['negro', '#000000'],
  ['casi-negro', '#0B090E'],
  ['gris-ciruela', '#3D3242'],
  ['gris-malva', '#6B5C6F'],
  ['gris-lila', '#A79BA7'],
  ['marfil', '#FFF9EF'],
  ['cafe-oscuro', '#3B2B1B'],
  // Fila 1 (16..31)
  ['cafe', '#5C4227'],
  ['caramelo', '#A67F46'],
  ['miel', '#F4D072'],
  ['manteca', '#FCECB8'],
  ['oxido', '#6F3A1B'],
  ['madera', '#7A4F2D'],
  ['vino-oscuro', '#490B18'],
  ['rojo-teja', '#8F1B1D'],
  ['naranja-teja', '#E64E29'],
  ['naranja-calido', '#F59436'],
  ['ciruela-vino', '#702E38'],
  ['magenta', '#D03568'],
  ['coral-rosa', '#FF6183'],
  ['rosa-pastel', '#FFB7C8'],
  ['indigo-sombra', '#1B1931'],
  ['azul-noche', '#302875'],
  // Fila 2 (32..47)
  ['cobalto', '#4A54B8'],
  ['lavanda-azul', '#788EEA'],
  ['cielo-claro', '#AAC8F7'],
  ['marino-oscuro', '#131F44'],
  ['acero-agua', '#244075'],
  ['azul-rio', '#45779E'],
  ['pino-sombra', '#182E2D'],
  ['pino-oscuro', '#3D745E'],
  ['pino-medio', '#69AC8B'],
  ['pino-luz', '#A4D1A5'],
  ['bosque-profundo', '#1E4431'],
  ['musgo', '#487336'],
  ['pasto-vivo', '#72B13D'],
  ['lima-brillo', '#C5EB6B'],
  ['sombra-tronco', '#341E30'],
  ['terracota-oscura', '#5E342D'],
  // Fila 3 (48..63)
  ['terracota', '#C84D3D'],
  ['durazno', '#F28B5B'],
  ['piel', '#F5BB9C'],
  ['pizarra-calida', '#47323F'],
  ['tierra-oscura', '#80484D'],
  ['tierra-clara', '#A8766A'],
  ['arena', '#D6B098'],
  ['arena-luz', '#F4DDBB'],
  ['azul-lago', '#38629B'],
  ['azul-claro', '#548EC7'],
  ['celeste', '#82C2E3'],
  ['espuma', '#B2DCED'],
  ['ciruela-magenta', '#66235E'],
  ['orquidea', '#A53679'],
  ['rosa-otono', '#E86AB5'],
  ['reservado', '#000000'],
];

export const UI_BLACK_INDEX = 9;
export const RESERVED_PALETTE_INDEX = 63;
export const ACTIVE_PALETTE_COUNT = 63; // 0..62 active, 63 reserved

export const PALETTE_64: readonly PaletteEntry[] = RAW_PALETTE_64.map(([name, hex], index) => {
  const { r, g, b } = hexToRgb(hex);
  return {
    index,
    name,
    hex,
    r,
    g,
    b,
    lr: srgbChannelToLinear(r),
    lg: srgbChannelToLinear(g),
    lb: srgbChannelToLinear(b),
    lab: rgbToOklab(r, g, b),
  };
});

export const PALETTE_HEXES: readonly string[] = PALETTE_64.map((e) => e.hex);
export const PALETTE_SET_RGB_INT: ReadonlySet<number> = new Set(
  PALETTE_64.slice(0, ACTIVE_PALETTE_COUNT).map((e) => (e.r << 16) | (e.g << 8) | e.b),
);

export type RampIndices = readonly number[];

/**
 * Rampas oficiales de la paleta fija de 64 colores (índices ordenados de sombra a luz).
 */
export const RAMPS = {
  pasto: [42, 43, 44, 45] as const,
  pino: [38, 39, 40, 41] as const,
  copa_amarilla: [2, 3, 18, 19] as const,
  copa_naranja: [23, 24, 25, 18] as const,
  copa_rosa: [60, 61, 62, 29] as const,
  copa_lima: [42, 43, 44, 45] as const,
  roca_lado: [30, 11, 12, 13] as const,
  roca_top: [53, 54, 55, 18] as const,
  madera_cabana: [46, 15, 16, 21, 17] as const,
  madera_clara: [16, 21, 17, 18] as const,
  tejas: [22, 23, 24, 25] as const,
  tierra: [46, 52, 53, 54] as const,
  agua: [35, 36, 37, 57, 58] as const,
  espuma: [58, 59, 14] as const,
  fuego: [23, 24, 25, 3, 19] as const,
  piel: [48, 49, 50, 14] as const,
  pelo: [1, 47, 21, 17] as const,
  ropa_azul: [35, 31, 32, 33] as const,
  noche_cielo: [10, 0, 30, 31, 32] as const,
  ui_papel: [1, 21, 4, 14] as const,
  corazon: [26, 7, 28, 29] as const,
  xp: [31, 32, 33, 34] as const,
  moneda: [2, 3, 18, 19] as const,
  abedul: [12, 13, 4, 14] as const,
  campfireStone: [30, 31, 12, 54, 55] as const,
  playa: [52, 53, 54, 55] as const,
} as const;

export const ROLES = {
  grassShadow: 38,
  nightSky: 0,
  nightVoid: 10,
  morningFog: 34,
  lavenderFog: 33,
  goldenSun: 18,
  morningSun: 19,
  moonLight: 33,
  hemiDaySky: 59,
  hemiDayGround: 43,
  hemiNightSky: 31,
  hemiNightGround: 30,
  campfireLight: 25,
  lanternLight: 18,
  windowLit: 18,
  windowGlow: 25,
  sparkle: 14,
  starGlow: 19,
  mist: 59,
  outlineSprite: 1,
  outlineFoliagePine: 38,
  outlineFoliageWood: 46,
  uiInk: 1,
  uiBrown: 16,
  uiBrownDark: 15,
  uiCream: 4,
  uiCreamDark: 55,
  uiIvory: 14,
  uiTerracotta: 24,
  uiTerracottaDark: 23,
  uiOrange: 25,
  uiGold: 3,
  uiRed: 48,
  uiPink: 28,
  uiBlue: 57,
  uiMoss: 43,
  uiDisabled: 13,
  uiBackdrop: 0,
} as const;

/**
 * Huecos de paleta cubiertos mediante tramas Bayer 4x4 (pares de índices).
 */
export const BAYER_GAP_MIXES = {
  tejasSoleadas: [24, 25] as const,   // #E64E29 + #F59436
  luzPasto: [44, 45] as const,        // #72B13D + #C5EB6B
  naranjaQuemado: [20, 24] as const,  // #6F3A1B + #E64E29
  pinoCalido: [40, 44] as const,      // #69AC8B + #72B13D
} as const;

export function paletteColor(index: number): PaletteEntry {
  const safe = Math.max(0, Math.min(ACTIVE_PALETTE_COUNT - 1, index | 0));
  return PALETTE_64[safe];
}

export function paletteHex(index: number): string {
  return paletteColor(index).hex;
}

export function makePaletteThreeColor(index: number): THREE.Color {
  return new THREE.Color(paletteHex(index));
}

export function nearestPaletteIndexOKLab(
  r8: number,
  g8: number,
  b8: number,
  allowBlack9 = false,
): number {
  const target = rgbToOklab(r8, g8, b8);
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < ACTIVE_PALETTE_COUNT; i++) {
    if (!allowBlack9 && i === UI_BLACK_INDEX) continue;
    const d = oklabDistSq(target, PALETTE_64[i].lab);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Precalcula SHADOW_LUT[64]: desplazando cada color hacia sombra fría índigo (#1B1931 / #302875)
 * en espacio OKLab (L reducido y b desplazado hacia negativo/azul).
 */
export function generateShadowLutOKLab(): Uint8Array {
  const lut = new Uint8Array(64);
  const coolIndigo = PALETTE_64[30].lab; // #1B1931 indigo-sombra
  for (let i = 0; i < ACTIVE_PALETTE_COUNT; i++) {
    const src = PALETTE_64[i].lab;
    const target: OKLab = {
      L: Math.max(0.06, src.L * 0.62),
      a: src.a * 0.65 + coolIndigo.a * 0.35,
      b: src.b * 0.55 + coolIndigo.b * 0.45 - 0.035,
    };
    let bestIdx = 30;
    let bestDist = Infinity;
    for (let j = 0; j < ACTIVE_PALETTE_COUNT; j++) {
      if (j === UI_BLACK_INDEX) continue;
      const d = oklabDistSq(target, PALETTE_64[j].lab);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = j;
      }
    }
    lut[i] = bestIdx;
  }
  lut[RESERVED_PALETTE_INDEX] = 30;
  return lut;
}

export const SHADOW_LUT: Uint8Array = generateShadowLutOKLab();

export interface Lut64Data {
  rgba: Uint8Array;
  indices: Uint8Array;
}

/**
 * Construye una LUT 3D de 64×64×64 en espacio OKLab que mapea sRGB [0..63]^3
 * al índice más cercano de PALETTE_64[0..62], garantizando que cada color de la paleta
 * se mapea exactamente a sí mismo en su celda correspondiente.
 */
export function buildOKLabLut64(allowBlack9InWorld = false): Lut64Data {
  const size = 64;
  const total = size * size * size;
  const rgba = new Uint8Array(total * 4);
  const indices = new Uint8Array(total);

  // Precompute palette OKLab arrays for hot loop
  const count = ACTIVE_PALETTE_COUNT;
  const pL = new Float32Array(count);
  const pa = new Float32Array(count);
  const pb = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pL[i] = PALETTE_64[i].lab.L;
    pa[i] = PALETTE_64[i].lab.a;
    pb[i] = PALETTE_64[i].lab.b;
  }

  // Linear lookup table for 0..63 grid steps
  const linTable = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const s = i / 63;
    linTable[i] = s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }

  let ptr = 0;
  for (let iz = 0; iz < size; iz++) {
    const bLin = linTable[iz];
    for (let iy = 0; iy < size; iy++) {
      const gLin = linTable[iy];
      for (let ix = 0; ix < size; ix++) {
        const rLin = linTable[ix];

        const l_ = Math.cbrt(0.4122214708 * rLin + 0.5363325363 * gLin + 0.0514459929 * bLin);
        const m_ = Math.cbrt(0.2119034982 * rLin + 0.6806995451 * gLin + 0.1073969566 * bLin);
        const s_ = Math.cbrt(0.0883024619 * rLin + 0.2817188376 * gLin + 0.6299787005 * bLin);

        const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
        const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
        const b = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

        let bestIdx = 0;
        let bestDist = 1e9;
        for (let p = 0; p < count; p++) {
          if (!allowBlack9InWorld && p === UI_BLACK_INDEX) continue;
          const dL = L - pL[p];
          const da = a - pa[p];
          const db = b - pb[p];
          const d = dL * dL + da * da + db * db;
          if (d < bestDist) {
            bestDist = d;
            bestIdx = p;
          }
        }

        const cellIdx = ptr >> 2;
        indices[cellIdx] = bestIdx;
        const entry = PALETTE_64[bestIdx];
        rgba[ptr] = entry.r;
        rgba[ptr + 1] = entry.g;
        rgba[ptr + 2] = entry.b;
        rgba[ptr + 3] = 255;
        ptr += 4;
      }
    }
  }

  // Exact identity pinning for every active color 0..62
  for (let i = 0; i < count; i++) {
    const e = PALETTE_64[i];
    const ix = Math.round((e.r / 255) * 63);
    const iy = Math.round((e.g / 255) * 63);
    const iz = Math.round((e.b / 255) * 63);
    const cellIdx = (iz * 64 + iy) * 64 + ix;
    indices[cellIdx] = i;
    const p = cellIdx * 4;
    rgba[p] = e.r;
    rgba[p + 1] = e.g;
    rgba[p + 2] = e.b;
    rgba[p + 3] = 255;
  }

  return { rgba, indices };
}

export function createOKLabLut3DTexture(lutData?: Lut64Data): THREE.Data3DTexture {
  const data = lutData ?? buildOKLabLut64(false);
  const tex = new THREE.Data3DTexture(data.rgba, 64, 64, 64);
  tex.format = THREE.RGBAFormat;
  tex.type = THREE.UnsignedByteType;
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.wrapR = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

export function applyCssPaletteVars(target?: HTMLElement): void {
  if (typeof document === 'undefined') return;
  const el = target ?? document.documentElement;
  for (let i = 0; i < 64; i++) {
    el.style.setProperty(`--c${i}`, PALETTE_64[i].hex);
  }
}
