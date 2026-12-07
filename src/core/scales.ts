import type { CreatureRigId } from '../creatures/types';

/**
 * Sistema normalizado de unidades métricas del mundo:
 * 1 unidad Three.js = 1 metro = 16 texeles en superficie estándar (32px tile = 2.0 m).
 */
export const WORLD_UNIT_METERS = 1.0;
export const WORLD_TEXELS_PER_UNIT = 16;
export const WORLD_TEXEL_SIZE = 1 / WORLD_TEXELS_PER_UNIT;

/** Altura canónica de referencia humana (1.72 m). */
export const HUMAN_HEIGHT_M = 1.72;

/** Métricas reales medidas en las hojas LPC de 64×64 px (botas en y=61, coronilla en y=15). */
export const LPC_CELL_PX = 64;
export const LPC_OPAQUE_HEIGHT_PX = 47;
export const LPC_BOTTOM_PAD_PX = 2;

/** Tamaño de carta billboard para que el personaje LPC mida exactamente 1.72 m de altura visual. */
export const LPC_CARD_SIZE_U = Number(
  (HUMAN_HEIGHT_M * (LPC_CELL_PX / LPC_OPAQUE_HEIGHT_PX)).toFixed(3),
); // ~2.340 m
export const LPC_GROUND_OFFSET_U = Number(
  (-(LPC_BOTTOM_PAD_PX / LPC_CELL_PX) * LPC_CARD_SIZE_U).toFixed(4),
); // ~-0.0731 m

/** Carta de respaldo procedural (16×16 px con 15 px visibles desde y=1..15). */
export const PROCEDURAL_CHAR_CARD_SIZE_U = Number((HUMAN_HEIGHT_M * (16 / 15)).toFixed(3)); // ~1.835 m

/**
 * Factores de escala por especie/rig para normalizar las alturas sin escalar
 * respecto al referente humano de 1.72 m.
 */
export const CREATURE_BASE_SCALE: Record<CreatureRigId, number> = {
  summoner: 1.18,    // 1.46 * 1.18 = 1.72 m (coincide con sprite LPC)
  emberling: 0.94,   // 1.17 * 0.94 = 1.10 m (diablillo ágil)
  aquafin: 0.92,     // 1.10 * 0.92 = 1.01 m (anfibio compacto)
  mossback: 1.14,    // 1.16 * 1.14 = 1.32 m (guardián musgoso)
  thornbeast: 1.18,  // 1.05 * 1.18 = 1.24 m (bestia cuadrúpeda robusta)
  wispkin: 1.04,     // 1.42 * 1.04 = 1.48 m (espíritu flotante)
  stoneclaw: 1.34,   // 1.18 * 1.34 = 1.58 m (gólem acorazado ancho)
};

export const CREATURE_CONTEXT_MULTIPLIER = {
  overworldFollower: 0.86,
  wildEnemy: 1.02,
  combat: 1.0,
  incubatorShowcase: 1.12,
} as const;

export function getNormalizedCreatureScale(
  rigId: CreatureRigId,
  context: keyof typeof CREATURE_CONTEXT_MULTIPLIER,
): number {
  return Number((CREATURE_BASE_SCALE[rigId] * CREATURE_CONTEXT_MULTIPLIER[context]).toFixed(3));
}

/** Dimensiones máximas normalizadas (metros) para edificios y monumentos GLB. */
export const BUILDING_TARGET_MAX_DIM = {
  cabin: 5.4,
  northResidence: 5.2,
  eastForge: 5.0,
  eastSoulTrainer: 4.9,
  southLantern: 2.85,
  coastalLighthouse: 9.0,
} as const;

export const COMBAT_GRID_METRICS = {
  tileStep: 1.55,
  elevStep: 0.42,
} as const;

export const PICKUP_WORLD_SCALE = 1.12;
