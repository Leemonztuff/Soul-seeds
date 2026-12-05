import * as THREE from 'three';
import {
  computeHalfTexelInsetUVs,
  PixelCanvas,
  TRANSPARENT_INDEX,
} from '../core/pixelcanvas';
import { RAMPS, ROLES, type RampIndices } from '../core/palette';
import { mulberry32 } from '../core/rng';

export type CharAnimName =
  | 'idle'
  | 'walk'
  | 'run'
  | 'gather'
  | 'chop'
  | 'mine'
  | 'carry'
  | 'sitFire'
  | 'sleep';

export type CharDir = 'S' | 'N' | 'E';
export type HairStyle = 'bowl' | 'parted' | 'tuft';
export type NpcArchetype = 'ranger' | 'herbalist' | 'carpenter';

export type CritterKind =
  | 'fawn'
  | 'deer'
  | 'fox'
  | 'rabbit'
  | 'squirrel'
  | 'sparrow'
  | 'bluejay'
  | 'butterflyGold'
  | 'butterflyPink'
  | 'butterflyBlue'
  | 'dragonfly'
  | 'frog'
  | 'fishShadow';

export const CHAR_ANIM_SPECS: readonly { name: CharAnimName; count: number }[] = [
  { name: 'idle', count: 2 },
  { name: 'walk', count: 6 },
  { name: 'run', count: 6 },
  { name: 'gather', count: 4 },
  { name: 'chop', count: 4 },
  { name: 'mine', count: 4 },
  { name: 'carry', count: 3 },
  { name: 'sitFire', count: 2 },
  { name: 'sleep', count: 2 },
];

export const SKIN_RAMPS: Record<string, RampIndices> = {
  piel_clara: [49, 50, 55, 14] as const,
  piel_media: RAMPS.piel,
  piel_calida: [20, 48, 49, 50] as const,
  piel_bronce: [15, 16, 21, 17] as const,
};

export const HAIR_RAMPS: Record<string, RampIndices> = {
  castano: RAMPS.pelo,
  corteza: RAMPS.madera_cabana,
  otono: RAMPS.copa_naranja,
  dorado: RAMPS.copa_amarilla,
  plata: RAMPS.roca_lado,
  marfil: RAMPS.abedul,
};

export const OUTFIT_RAMPS: Record<string, RampIndices> = {
  azul: RAMPS.ropa_azul,
  tejas: RAMPS.tejas,
  pino: RAMPS.pino,
  ocre: RAMPS.madera_clara,
  rosa: RAMPS.copa_rosa,
  oro: RAMPS.copa_amarilla,
};

export const CRITTER_SPECIES: readonly CritterKind[] = [
  'fawn',
  'deer',
  'fox',
  'rabbit',
  'squirrel',
  'sparrow',
  'bluejay',
  'butterflyGold',
  'butterflyPink',
  'butterflyBlue',
  'dragonfly',
  'frog',
  'fishShadow',
];

export const SPRITE_CELL_CONTENT = 16;
export const SPRITE_EXTRUDE = 1;
export const SPRITE_GUTTER = 2;
export const SPRITE_CELL_STRIDE = SPRITE_CELL_CONTENT + SPRITE_EXTRUDE * 2 + SPRITE_GUTTER; // 20px

export interface SpriteBBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export interface SpriteFrameMeta {
  anim: string;
  dir: CharDir;
  frame: number;
  x: number;
  y: number;
  w: number;
  h: number;
  cellX: number;
  cellY: number;
  extrude: number;
  gutter: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  pivotX: number;
  pivotY: number;
  bbox: SpriteBBox;
}

export type SpriteFrameUV = Pick<SpriteFrameMeta, 'u0' | 'v0' | 'u1' | 'v1'>;

export interface CharacterParams {
  skinRamp: RampIndices;
  hairRamp: RampIndices;
  shirtRamp: RampIndices;
  hairStyle: HairStyle;
  accessory?: 'none' | 'rangerHat' | 'herbalistHood' | 'carpenterApron';
}

export interface CharacterSheetData {
  sheetPc: PixelCanvas;
  frames: SpriteFrameMeta[];
  cols: number;
  rows: number;
  cellSize: number;
  cellStride: number;
  sheetWidth: number;
  sheetHeight: number;
  params: CharacterParams;
  allIndices: Uint8Array;
  portraitPc: PixelCanvas;
}

export interface GeneratedCharacterSheet extends CharacterSheetData {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  portraitDataUrl: string;
}

export interface CritterSheetData {
  kind: CritterKind;
  sheetPc: PixelCanvas;
  frames: SpriteFrameMeta[];
  cols: number;
  rows: number;
  cellSize: number;
  cellStride: number;
  sheetWidth: number;
  sheetHeight: number;
  allIndices: Uint8Array;
}

export interface GeneratedCritterSheet extends CritterSheetData {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
}

export function defaultCharacterParams(seed: number): CharacterParams {
  if (seed === 101 || seed === 0) {
    return {
      skinRamp: SKIN_RAMPS.piel_media,
      hairRamp: HAIR_RAMPS.castano,
      shirtRamp: OUTFIT_RAMPS.azul,
      hairStyle: 'bowl',
      accessory: 'none',
    };
  }
  const rng = mulberry32(seed);
  const skinChoices = Object.values(SKIN_RAMPS);
  const hairChoices = Object.values(HAIR_RAMPS);
  const shirtChoices = Object.values(OUTFIT_RAMPS);
  const styles: HairStyle[] = ['bowl', 'parted', 'tuft'];
  return {
    skinRamp: skinChoices[Math.floor(rng() * skinChoices.length)],
    hairRamp: hairChoices[Math.floor(rng() * hairChoices.length)],
    shirtRamp: shirtChoices[Math.floor(rng() * shirtChoices.length)],
    hairStyle: styles[Math.floor(rng() * styles.length)],
    accessory: 'none',
  };
}

export function npcCharacterParams(archetype: NpcArchetype): CharacterParams {
  if (archetype === 'ranger') {
    return {
      skinRamp: SKIN_RAMPS.piel_calida,
      hairRamp: HAIR_RAMPS.corteza,
      shirtRamp: OUTFIT_RAMPS.pino,
      hairStyle: 'parted',
      accessory: 'rangerHat',
    };
  }
  if (archetype === 'herbalist') {
    return {
      skinRamp: SKIN_RAMPS.piel_clara,
      hairRamp: HAIR_RAMPS.otono,
      shirtRamp: OUTFIT_RAMPS.rosa,
      hairStyle: 'parted',
      accessory: 'herbalistHood',
    };
  }
  return {
    skinRamp: SKIN_RAMPS.piel_bronce,
    hairRamp: HAIR_RAMPS.castano,
    shirtRamp: OUTFIT_RAMPS.ocre,
    hairStyle: 'tuft',
    accessory: 'carpenterApron',
  };
}

function drawHairAndHead(
  pc: PixelCanvas,
  dir: CharDir,
  headY: number,
  p: CharacterParams,
): void {
  if (dir === 'S') {
    pc.rect(4, headY + 2, 8, 5, 2, p.skinRamp);
    pc.rect(5, headY + 6, 6, 1, 1, p.skinRamp);
    pc.rect(5, headY + 4, 1, 2, ROLES.outlineSprite);
    pc.rect(10, headY + 4, 1, 2, ROLES.outlineSprite);

    if (p.hairStyle === 'bowl') {
      pc.rect(4, headY, 8, 3, 2, p.hairRamp);
      pc.rect(3, headY + 1, 10, 3, 2, p.hairRamp);
      pc.rect(4, headY + 3, 2, 1, 2, p.hairRamp);
      pc.rect(10, headY + 3, 2, 1, 2, p.hairRamp);
      pc.setPx(7, headY + 3, 1, p.hairRamp);
    } else if (p.hairStyle === 'parted') {
      pc.rect(4, headY, 8, 2, 2, p.hairRamp);
      pc.rect(3, headY + 1, 3, 5, 2, p.hairRamp);
      pc.rect(10, headY + 1, 3, 5, 2, p.hairRamp);
      pc.setPx(6, headY + 2, 2, p.hairRamp);
      pc.setPx(9, headY + 2, 2, p.hairRamp);
    } else {
      // 'tuft'
      pc.rect(5, headY, 6, 2, 2, p.hairRamp);
      pc.rect(4, headY + 1, 8, 2, 2, p.hairRamp);
      pc.setPx(7, Math.max(1, headY - 1), 3, p.hairRamp);
      pc.setPx(8, Math.max(1, headY - 1), 2, p.hairRamp);
    }
    pc.rect(5, headY + 1, 2, 1, 3, p.hairRamp);
  } else if (dir === 'N') {
    pc.rect(4, headY, 8, 7, 2, p.hairRamp);
    pc.rect(3, headY + 1, 10, 5, 2, p.hairRamp);
    pc.rect(5, headY + 1, 5, 2, 3, p.hairRamp);
    pc.rect(4, headY + 6, 8, 1, 1, p.hairRamp);
    if (p.hairStyle === 'tuft') {
      pc.setPx(7, Math.max(1, headY - 1), 3, p.hairRamp);
    }
  } else {
    pc.rect(4, headY + 1, 8, 6, 2, p.skinRamp);
    pc.rect(10, headY + 4, 1, 2, ROLES.outlineSprite);
    pc.rect(3, headY, 9, 3, 2, p.hairRamp);
    pc.rect(3, headY + 1, 4, 6, 2, p.hairRamp);
    if (p.hairStyle === 'parted') {
      pc.rect(3, headY + 5, 3, 2, 1, p.hairRamp);
    } else if (p.hairStyle === 'tuft') {
      pc.setPx(7, Math.max(1, headY - 1), 3, p.hairRamp);
      pc.setPx(8, Math.max(1, headY - 1), 2, p.hairRamp);
    } else {
      pc.rect(7, headY + 2, 3, 2, 2, p.hairRamp);
    }
    pc.rect(5, headY + 1, 3, 1, 3, p.hairRamp);
  }

  // NPC Accessories layered cleanly within [1..14]
  if (p.accessory === 'rangerHat') {
    pc.rect(2, headY + 1, 12, 1, 1, RAMPS.madera_cabana);
    pc.rect(4, headY, 8, 1, 2, RAMPS.madera_cabana);
    pc.setPx(10, headY, 2, RAMPS.copa_naranja);
  } else if (p.accessory === 'herbalistHood') {
    pc.rect(3, headY, 10, 2, 1, RAMPS.pino);
    pc.rect(3, headY + 1, 1, 5, 0, RAMPS.pino);
    if (dir !== 'E') pc.rect(12, headY + 1, 1, 5, 0, RAMPS.pino);
  }
}

export function drawCharacterFrame(
  anim: CharAnimName,
  dir: CharDir,
  frame: number,
  p: CharacterParams,
): PixelCanvas {
  const pc = new PixelCanvas(SPRITE_CELL_CONTENT, SPRITE_CELL_CONTENT, p.hairRamp);

  // Special pose: Sleep (lying sideways grounded on row 14)
  if (anim === 'sleep') {
    const breathe = frame === 1 ? -1 : 0;
    pc.rect(2, 12, 12, 3, 1, p.shirtRamp);
    pc.rect(5, 11 + breathe, 7, 3, 2, p.shirtRamp);
    pc.rect(2, 10, 4, 4, 2, p.skinRamp);
    pc.rect(1, 10, 3, 4, 2, p.hairRamp);
    pc.rect(12, 13, 2, 2, 0, p.shirtRamp);
    pc.selectiveOutline(ROLES.outlineSprite);
    return pc;
  }

  // Special pose: Sit by campfire (crouched/seated grounded on row 14)
  if (anim === 'sitFire') {
    const sway = frame === 1 ? 1 : 0;
    pc.rect(4, 13, 8, 2, 1, RAMPS.madera_cabana); // log seat
    pc.rect(5, 12, 2, 2, 0, p.shirtRamp);
    pc.rect(9, 12, 2, 2, 0, p.shirtRamp);
    pc.rect(5, 9, 6, 4, 2, p.shirtRamp);
    pc.rect(4, 10, 1, 2, 2, p.skinRamp);
    pc.rect(11, 10, 1, 2, 2, p.skinRamp);
    drawHairAndHead(pc, dir, 2 + sway, p);
    pc.selectiveOutline(ROLES.outlineSprite);
    return pc;
  }

  const breathY = anim === 'idle' && frame === 1 ? 1 : 0;
  const walkBounce = (anim === 'walk' || anim === 'run') && (frame === 1 || frame === 4) ? -1 : 0;
  const actionSwing =
    anim === 'gather' || anim === 'chop' || anim === 'mine'
      ? frame === 1
        ? -1
        : frame === 2
          ? 2
          : 0
      : 0;
  const carryCrouch = anim === 'carry' && frame >= 1 ? 1 : 0;
  const carryY = anim === 'carry' ? (frame === 0 ? 0 : -1) : 0;

  const baseY = 1 + breathY + walkBounce + carryCrouch;
  const legLeftY = (anim === 'walk' || anim === 'run') && (frame === 1 || frame === 2) ? 12 : 13;
  const legRightY = (anim === 'walk' || anim === 'run') && (frame === 4 || frame === 5) ? 12 : 13;

  // 1. Legs / boots grounded at row 13..14 (outline row 15)
  if (dir === 'E') {
    const strideAmp = anim === 'run' ? 2 : 1;
    const stride = anim === 'walk' || anim === 'run' ? ((frame % 3) - 1) * strideAmp : 0;
    pc.rect(Math.max(4, Math.min(10, 7 - stride)), legLeftY, 2, 2, 0, p.shirtRamp);
    pc.rect(Math.max(4, Math.min(10, 7 + stride)), legRightY, 2, 2, 1, p.shirtRamp);
  } else {
    pc.rect(5, legLeftY, 2, 2, 0, p.shirtRamp);
    pc.rect(9, legRightY, 2, 2, 0, p.shirtRamp);
  }

  // 2. Torso
  const torsoY = Math.min(10, baseY + 8);
  pc.rect(5, torsoY, 6, 4, 2, p.shirtRamp);
  pc.rect(5, torsoY + 3, 6, 1, 1, p.shirtRamp);
  if (dir === 'S') {
    pc.rect(7, torsoY, 2, 1, 3, p.shirtRamp);
  }
  if (p.accessory === 'carpenterApron') {
    pc.rect(6, torsoY + 1, 4, 3, 2, RAMPS.roca_top);
  }

  // 3. Arms + hands
  const armSwing =
    anim === 'walk' || anim === 'run'
      ? Math.round(Math.sin((frame / 6) * Math.PI * 2) * (anim === 'run' ? 2 : 1))
      : 0;
  if (dir === 'S' || dir === 'N') {
    const lArmY = torsoY + (anim === 'carry' ? -2 + carryY : armSwing);
    const rArmY = torsoY + (anim === 'carry' ? -2 + carryY : -armSwing + actionSwing);
    pc.rect(4, Math.max(2, lArmY), 1, 3, 2, p.shirtRamp);
    pc.setPx(4, Math.min(14, Math.max(2, lArmY + 2)), 2, p.skinRamp);
    pc.rect(11, Math.max(2, rArmY), 1, 3, 2, p.shirtRamp);
    pc.setPx(11, Math.min(14, Math.max(2, rArmY + 2)), 2, p.skinRamp);
  } else {
    const armX = Math.max(4, Math.min(10, 7 + armSwing + actionSwing));
    pc.rect(armX, torsoY + (anim === 'carry' ? -2 : 1), 2, 2, 3, p.shirtRamp);
    pc.setPx(armX + 1, torsoY + (anim === 'carry' ? -1 : 2), 2, p.skinRamp);
  }

  // 4. Head + Hair + Accessory
  const headY = Math.max(2, baseY + 1);
  drawHairAndHead(pc, dir, headY, p);

  // 5. Tools / carried item inside [1..14]
  if ((anim === 'gather' || anim === 'chop' || anim === 'mine') && frame >= 1 && frame <= 2) {
    pc.line(12, torsoY + 1, 14, Math.max(2, torsoY - 2 + frame), 2, RAMPS.madera_clara);
    if (anim === 'chop') {
      pc.rect(13, Math.max(1, torsoY - 3 + frame), 2, 2, 2, RAMPS.tejas);
    } else if (anim === 'mine') {
      pc.line(12, Math.max(2, torsoY - 3 + frame), 14, Math.max(1, torsoY - 2 + frame), 3, RAMPS.roca_lado);
    } else {
      pc.rect(13, Math.max(1, torsoY - 3 + frame), 2, 2, 3, RAMPS.roca_lado);
    }
  } else if (anim === 'carry' && frame >= 1) {
    pc.rect(6, 1, 4, 2, 2, RAMPS.madera_cabana);
    pc.rect(6, 1, 4, 1, 3, RAMPS.madera_clara);
  }

  pc.selectiveOutline(ROLES.outlineSprite);
  return pc;
}

export function buildCharacterSheetData(
  seed = 101,
  customParams?: Partial<CharacterParams>,
): CharacterSheetData {
  const params: CharacterParams = { ...defaultCharacterParams(seed), ...customParams };
  const dirs: CharDir[] = ['S', 'N', 'E'];

  const cellSize = SPRITE_CELL_CONTENT;
  const cellStride = SPRITE_CELL_STRIDE;
  const cols = 6;
  const rows = CHAR_ANIM_SPECS.length * dirs.length;
  const sheetWidth = cols * cellStride;
  const sheetHeight = rows * cellStride;

  const sheetPc = new PixelCanvas(sheetWidth, sheetHeight, RAMPS.pelo);
  const frames: SpriteFrameMeta[] = [];

  let rowIdx = 0;
  for (const anim of CHAR_ANIM_SPECS) {
    for (const dir of dirs) {
      for (let f = 0; f < anim.count; f++) {
        const framePc = drawCharacterFrame(anim.name, dir, f, params);
        const cellX = f * cellStride;
        const cellY = rowIdx * cellStride;
        const contentOffset = SPRITE_EXTRUDE + Math.floor(SPRITE_GUTTER / 2); // 2
        const x = cellX + contentOffset;
        const y = cellY + contentOffset;
        sheetPc.stampExtruded(framePc, x, y, SPRITE_EXTRUDE, false);
        const uv = computeHalfTexelInsetUVs(x, y, cellSize, cellSize, sheetWidth, sheetHeight);
        frames.push({
          anim: anim.name,
          dir,
          frame: f,
          x,
          y,
          w: cellSize,
          h: cellSize,
          cellX,
          cellY,
          extrude: SPRITE_EXTRUDE,
          gutter: SPRITE_GUTTER,
          ...uv,
          pivotX: 0.5,
          pivotY: 0,
          bbox: framePc.computeContentBBox(),
        });
      }
      rowIdx++;
    }
  }

  const headFrame = drawCharacterFrame('idle', 'S', 0, params);
  const portraitPc = new PixelCanvas(16, 16, RAMPS.ui_papel);
  portraitPc.rect(0, 0, 16, 16, ROLES.uiCreamDark);
  for (let y = 0; y < 14; y++) {
    for (let x = 2; x < 14; x++) {
      const idx = headFrame.getPx(x, y);
      if (idx !== TRANSPARENT_INDEX) {
        portraitPc.setIndex(x, y + 2, idx);
      }
    }
  }

  return {
    sheetPc,
    frames,
    cols,
    rows,
    cellSize,
    cellStride,
    sheetWidth,
    sheetHeight,
    params,
    allIndices: sheetPc.indices,
    portraitPc,
  };
}

export function buildNpcSheetData(archetype: NpcArchetype, seed = 202): CharacterSheetData {
  return buildCharacterSheetData(seed, npcCharacterParams(archetype));
}

function toNearestCanvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.anisotropy = 1;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

export function generateCharacterSpritesheet(
  seed = 101,
  customParams?: Partial<CharacterParams>,
): GeneratedCharacterSheet {
  const data = buildCharacterSheetData(seed, customParams);
  const canvas = data.sheetPc.toCanvas(1);
  return {
    ...data,
    canvas,
    texture: toNearestCanvasTexture(canvas),
    portraitDataUrl: data.portraitPc.toDataURL(2),
  };
}

export function generateNpcSpritesheet(archetype: NpcArchetype, seed = 202): GeneratedCharacterSheet {
  return generateCharacterSpritesheet(seed, npcCharacterParams(archetype));
}

function drawCritterFrame(kind: CritterKind, frame: number): PixelCanvas {
  const pc = new PixelCanvas(SPRITE_CELL_CONTENT, SPRITE_CELL_CONTENT, RAMPS.madera_clara);
  const step = frame % 2;

  if (kind === 'fawn' || kind === 'deer' || kind === 'fox') {
    const coat = kind === 'fox' ? RAMPS.tejas : kind === 'deer' ? RAMPS.madera_cabana : RAMPS.madera_clara;
    const bodyW = kind === 'deer' ? 8 : 7;
    const headY = kind === 'deer' ? 4 : 6;
    pc.rect(4, 9, bodyW, 4, 1, coat);
    pc.rect(5, 9, bodyW - 2, 1, 2, coat);
    if (kind === 'fawn') {
      pc.setPx(6, 10, 3, coat);
      pc.setPx(8, 11, 3, coat);
    } else if (kind === 'fox') {
      pc.rect(1, 8, 3, 2, 2, coat);
      pc.setIndex(1, 8, ROLES.uiCream);
    } else {
      // Antlers on adult deer
      pc.line(10, 2, 10, 4, 2, RAMPS.roca_top);
      pc.line(12, 2, 12, 4, 2, RAMPS.roca_top);
      pc.setPx(9, 2, 3, RAMPS.roca_top);
      pc.setPx(13, 2, 3, RAMPS.roca_top);
    }
    pc.rect(10, headY, 3, 4, 1, coat);
    pc.setPx(10, headY - 1, 2, coat);
    pc.setPx(12, headY - 1, 2, coat);
    pc.setIndex(12, headY + 1, ROLES.outlineSprite);
    pc.rect(4 + step, 13, 1, 2, 0, coat);
    pc.rect(9 - step, 13, 1, 2, 0, coat);
    pc.selectiveOutline(ROLES.outlineSprite);
    return pc;
  }

  if (kind === 'rabbit') {
    const hop = step === 1 ? -1 : 0;
    pc.rect(5, 10 + hop, 5, 4, 2, RAMPS.abedul);
    pc.rect(9, 7 + hop, 3, 3, 3, RAMPS.abedul);
    pc.rect(9, 4 + hop, 1, 3, 2, RAMPS.abedul);
    pc.rect(11, 4 + hop, 1, 3, 2, RAMPS.abedul);
    pc.setPx(4, 11 + hop, 3, RAMPS.abedul);
    pc.setIndex(11, 8 + hop, ROLES.uiPink);
    pc.rect(6, 13, 2, 2, 1, RAMPS.abedul);
    pc.rect(9, 13, 2, 2, 1, RAMPS.abedul);
    pc.selectiveOutline(ROLES.outlineSprite);
    return pc;
  }

  if (kind === 'squirrel') {
    pc.rect(6, 10, 5, 3, 2, RAMPS.copa_naranja);
    pc.rect(10, 7, 3, 3, 2, RAMPS.copa_naranja);
    pc.setPx(10, 6, 3, RAMPS.copa_naranja);
    pc.setIndex(12, 8, ROLES.outlineSprite);
    pc.rect(2, 6 - step, 4, 5, 1, RAMPS.copa_naranja);
    pc.rect(3, 6 - step, 2, 3, 2, RAMPS.copa_naranja);
    pc.rect(6 + step, 13, 1, 2, 0, RAMPS.copa_naranja);
    pc.rect(9 - step, 13, 1, 2, 0, RAMPS.copa_naranja);
    pc.selectiveOutline(ROLES.outlineSprite);
    return pc;
  }

  if (kind === 'frog') {
    const hop = step === 1 ? -1 : 0;
    pc.ellipse(8, 12 + hop, 3.5, 2.2, 2, RAMPS.pasto);
    pc.setPx(6, 10 + hop, 3, RAMPS.pasto);
    pc.setPx(10, 10 + hop, 3, RAMPS.pasto);
    pc.setIndex(6, 9 + hop, ROLES.outlineSprite);
    pc.setIndex(10, 9 + hop, ROLES.outlineSprite);
    pc.rect(5, 13, 2, 2, 1, RAMPS.pasto);
    pc.rect(9, 13, 2, 2, 1, RAMPS.pasto);
    pc.selectiveOutline(ROLES.outlineSprite);
    return pc;
  }

  if (kind === 'sparrow' || kind === 'bluejay') {
    const featherRamp = kind === 'bluejay' ? RAMPS.agua : RAMPS.madera_clara;
    const wingY = step === 0 ? 6 : 9;
    pc.ellipse(8, 9, 3.5, 2.5, 2, featherRamp);
    pc.rect(10, 7, 3, 2, 3, featherRamp);
    pc.setIndex(13, 8, ROLES.uiGold);
    pc.rect(5, wingY, 4, 2, 1, featherRamp);
    pc.line(3, 9, 5, 9, 0, featherRamp);
    pc.selectiveOutline(ROLES.outlineSprite);
    return pc;
  }

  if (kind === 'butterflyGold' || kind === 'butterflyPink' || kind === 'butterflyBlue') {
    const wingRamp =
      kind === 'butterflyGold'
        ? RAMPS.copa_amarilla
        : kind === 'butterflyPink'
          ? RAMPS.copa_rosa
          : RAMPS.agua;
    const spread = step === 0 ? 4 : 2;
    pc.rect(7, 6, 2, 5, 0, RAMPS.madera_cabana);
    pc.rect(7 - spread, 5, spread, 3, 2, wingRamp);
    pc.rect(9, 5, spread, 3, 2, wingRamp);
    pc.rect(7 - Math.max(1, spread - 1), 8, Math.max(1, spread - 1), 2, 1, wingRamp);
    pc.rect(9, 8, Math.max(1, spread - 1), 2, 1, wingRamp);
    pc.selectiveOutline(ROLES.outlineSprite);
    return pc;
  }

  if (kind === 'dragonfly') {
    pc.line(4, 8, 12, 8, 3, RAMPS.agua);
    const wingSpan = step === 0 ? 4 : 2;
    pc.rect(7, 8 - wingSpan, 3, wingSpan, 2, RAMPS.espuma);
    pc.rect(7, 9, 3, wingSpan - 1, 2, RAMPS.espuma);
    pc.selectiveOutline(ROLES.outlineSprite);
    return pc;
  }

  // fishShadow
  pc.ellipse(9, 8, 4, 2, 0, RAMPS.agua);
  pc.fillPolygon([[3, 6 + step], [5, 8], [3, 10 - step]], 1, RAMPS.agua);
  return pc;
}

export function buildCritterSheetData(kind: CritterKind, seed = 777): CritterSheetData {
  const cols = 2;
  const rows = 1;
  const cellSize = SPRITE_CELL_CONTENT;
  const cellStride = SPRITE_CELL_STRIDE;
  const sheetWidth = cols * cellStride;
  const sheetHeight = rows * cellStride;
  const sheetPc = new PixelCanvas(sheetWidth, sheetHeight, RAMPS.madera_clara);
  const frames: SpriteFrameMeta[] = [];
  void seed;

  for (let f = 0; f < 2; f++) {
    const pc = drawCritterFrame(kind, f);
    const cellX = f * cellStride;
    const cellY = 0;
    const contentOffset = SPRITE_EXTRUDE + Math.floor(SPRITE_GUTTER / 2);
    const x = cellX + contentOffset;
    const y = cellY + contentOffset;
    sheetPc.stampExtruded(pc, x, y, SPRITE_EXTRUDE, false);
    const uv = computeHalfTexelInsetUVs(x, y, cellSize, cellSize, sheetWidth, sheetHeight);
    frames.push({
      anim: 'walk',
      dir: 'E',
      frame: f,
      x,
      y,
      w: cellSize,
      h: cellSize,
      cellX,
      cellY,
      extrude: SPRITE_EXTRUDE,
      gutter: SPRITE_GUTTER,
      ...uv,
      pivotX: 0.5,
      pivotY: 0,
      bbox: pc.computeContentBBox(),
    });
  }

  return {
    kind,
    sheetPc,
    frames,
    cols,
    rows,
    cellSize,
    cellStride,
    sheetWidth,
    sheetHeight,
    allIndices: sheetPc.indices,
  };
}

export function generateCritterSpritesheet(kind: CritterKind, seed = 777): GeneratedCritterSheet {
  const data = buildCritterSheetData(kind, seed);
  const canvas = data.sheetPc.toCanvas(1);
  return {
    ...data,
    canvas,
    texture: toNearestCanvasTexture(canvas),
  };
}

export function applySpriteFrameUVs(
  geo: THREE.BufferGeometry,
  frame: SpriteFrameUV,
  flipX = false,
): void {
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute | undefined;
  if (!uvAttr) return;
  const uLeft = flipX ? frame.u1 : frame.u0;
  const uRight = flipX ? frame.u0 : frame.u1;
  const vBot = frame.v0;
  const vTop = frame.v1;

  for (let base = 0; base + 11 < uvAttr.count; base += 12) {
    uvAttr.setXY(base + 0, uLeft, vBot);
    uvAttr.setXY(base + 1, uRight, vBot);
    uvAttr.setXY(base + 2, uRight, vTop);
    uvAttr.setXY(base + 3, uLeft, vBot);
    uvAttr.setXY(base + 4, uRight, vTop);
    uvAttr.setXY(base + 5, uLeft, vTop);
    uvAttr.setXY(base + 6, uRight, vBot);
    uvAttr.setXY(base + 7, uLeft, vBot);
    uvAttr.setXY(base + 8, uLeft, vTop);
    uvAttr.setXY(base + 9, uRight, vBot);
    uvAttr.setXY(base + 10, uLeft, vTop);
    uvAttr.setXY(base + 11, uRight, vTop);
  }
  uvAttr.needsUpdate = true;
}
