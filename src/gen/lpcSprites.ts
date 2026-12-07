import * as THREE from 'three';
import { paletteHex, RAMPS } from '../core/palette';
import { computeHalfTexelInsetUVs } from '../core/pixelcanvas';
import { CHAR_ANIM_SPECS, type CharAnimName, type CharDir, type SpriteFrameUV } from './sprites';

export type LpcCharacterId = 'player' | 'mentor' | 'merchant' | 'arena';
export type LpcDir = CharDir | 'W';

export interface LpcCharacterSheet {
  texture: THREE.CanvasTexture;
  frames: Map<string, SpriteFrameUV>;
}

type SpriteAnimation = 'idle' | 'walk';
type SpriteLayer = 'body' | 'pants' | 'boots' | 'shirt' | 'head' | 'hair';

interface SpriteStyle {
  shirt: string;
  hair: string;
}

type LpcLayers = Record<SpriteLayer, Record<SpriteAnimation, HTMLImageElement>>;

const SPRITE_SIZE = 64;
const SPRITE_LAYERS: readonly SpriteLayer[] = ['body', 'pants', 'boots', 'shirt', 'head', 'hair'];

/**
 * Orden canónico de filas en hojas LPC Revised (64×64 por celda, 4 filas × 256 px):
 * 0 = Norte (espalda), 1 = Oeste (perfil izq.), 2 = Sur (frente), 3 = Este (perfil der.).
 */
export const LPC_DIRECTION_ROWS: Record<LpcDir, number> = {
  N: 0,
  W: 1,
  S: 2,
  E: 3,
};

const DIRECTIONS: readonly { dir: LpcDir; row: number }[] = [
  { dir: 'N', row: LPC_DIRECTION_ROWS.N },
  { dir: 'W', row: LPC_DIRECTION_ROWS.W },
  { dir: 'S', row: LPC_DIRECTION_ROWS.S },
  { dir: 'E', row: LPC_DIRECTION_ROWS.E },
];

const STYLES: Record<LpcCharacterId, SpriteStyle> = {
  player: { shirt: paletteHex(RAMPS.pino[1]), hair: paletteHex(RAMPS.madera_cabana[3]) },
  mentor: { shirt: paletteHex(48), hair: paletteHex(49) },
  merchant: { shirt: paletteHex(RAMPS.moneda[1]), hair: paletteHex(12) },
  arena: { shirt: paletteHex(32), hair: paletteHex(11) },
};

const ASSET_PATHS: Record<SpriteLayer, Record<SpriteAnimation, string>> = {
  body: {
    idle: '/assets/characters/lpc/body-idle.png',
    walk: '/assets/characters/lpc/body-walk.png',
  },
  pants: {
    idle: '/assets/characters/lpc/pants-idle.png',
    walk: '/assets/characters/lpc/pants-walk.png',
  },
  boots: {
    idle: '/assets/characters/lpc/boots-idle.png',
    walk: '/assets/characters/lpc/boots-walk.png',
  },
  shirt: {
    idle: '/assets/characters/lpc/shirt-idle.png',
    walk: '/assets/characters/lpc/shirt-walk.png',
  },
  head: {
    idle: '/assets/characters/lpc/head-idle.png',
    walk: '/assets/characters/lpc/head-walk.png',
  },
  hair: {
    idle: '/assets/characters/lpc/hair-idle.png',
    walk: '/assets/characters/lpc/hair-walk.png',
  },
};

let layersPromise: Promise<LpcLayers> | null = null;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Unable to load temporary sprite asset: ${src}`));
    image.src = src;
  });
}

async function loadLayers(): Promise<LpcLayers> {
  const [
    bodyIdle,
    bodyWalk,
    pantsIdle,
    pantsWalk,
    bootsIdle,
    bootsWalk,
    shirtIdle,
    shirtWalk,
    headIdle,
    headWalk,
    hairIdle,
    hairWalk,
  ] = await Promise.all([
    loadImage(ASSET_PATHS.body.idle),
    loadImage(ASSET_PATHS.body.walk),
    loadImage(ASSET_PATHS.pants.idle),
    loadImage(ASSET_PATHS.pants.walk),
    loadImage(ASSET_PATHS.boots.idle),
    loadImage(ASSET_PATHS.boots.walk),
    loadImage(ASSET_PATHS.shirt.idle),
    loadImage(ASSET_PATHS.shirt.walk),
    loadImage(ASSET_PATHS.head.idle),
    loadImage(ASSET_PATHS.head.walk),
    loadImage(ASSET_PATHS.hair.idle),
    loadImage(ASSET_PATHS.hair.walk),
  ]);
  const layers: LpcLayers = {
    body: { idle: bodyIdle, walk: bodyWalk },
    pants: { idle: pantsIdle, walk: pantsWalk },
    boots: { idle: bootsIdle, walk: bootsWalk },
    shirt: { idle: shirtIdle, walk: shirtWalk },
    head: { idle: headIdle, walk: headWalk },
    hair: { idle: hairIdle, walk: hairWalk },
  };

  for (const animation of ['idle', 'walk'] as const) {
    const expectedWidth = animation === 'idle' ? 192 : 512;
    for (const layer of SPRITE_LAYERS) {
      const image = layers[layer][animation];
      if (image.naturalWidth !== expectedWidth || image.naturalHeight !== 256) {
        throw new Error(
          `Unexpected LPC ${layer} ${animation} sprite dimensions: ${image.naturalWidth}x${image.naturalHeight}`,
        );
      }
    }
  }
  return layers;
}

function getLayers(): Promise<LpcLayers> {
  layersPromise ??= loadLayers();
  return layersPromise;
}

function parseHexColor(hex: string): readonly [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

function drawTintedLayer(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  tint: string,
): void {
  const layerCanvas = document.createElement('canvas');
  layerCanvas.width = image.naturalWidth;
  layerCanvas.height = image.naturalHeight;
  const layerCtx = layerCanvas.getContext('2d', { willReadFrequently: true });
  if (!layerCtx) throw new Error('Unable to create a canvas for the temporary sprite palette.');

  layerCtx.drawImage(image, 0, 0);
  const imageData = layerCtx.getImageData(0, 0, layerCanvas.width, layerCanvas.height);
  const [red, green, blue] = parseHexColor(tint);
  for (let i = 0; i < imageData.data.length; i += 4) {
    if (imageData.data[i + 3] === 0) continue;
    const luminance =
      (imageData.data[i] * 0.299 + imageData.data[i + 1] * 0.587 + imageData.data[i + 2] * 0.114) /
      255;
    const shade = 0.25 + luminance * 0.75;
    imageData.data[i] = Math.round(red * shade);
    imageData.data[i + 1] = Math.round(green * shade);
    imageData.data[i + 2] = Math.round(blue * shade);
  }
  layerCtx.putImageData(imageData, 0, 0);
  ctx.drawImage(layerCanvas, 0, 0);
}

function createAnimationCanvas(
  layers: LpcLayers,
  animation: SpriteAnimation,
  style: SpriteStyle,
): HTMLCanvasElement {
  const base = layers.body[animation];
  const canvas = document.createElement('canvas');
  canvas.width = base.naturalWidth;
  canvas.height = base.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create a canvas for the temporary LPC sprites.');

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(layers.body[animation], 0, 0);
  ctx.drawImage(layers.pants[animation], 0, 0);
  ctx.drawImage(layers.boots[animation], 0, 0);
  drawTintedLayer(ctx, layers.shirt[animation], style.shirt);
  ctx.drawImage(layers.head[animation], 0, 0);
  drawTintedLayer(ctx, layers.hair[animation], style.hair);

  return canvas;
}

function createTexture(layers: LpcLayers, style: SpriteStyle): THREE.CanvasTexture {
  const idleCanvas = createAnimationCanvas(layers, 'idle', style);
  const walkCanvas = createAnimationCanvas(layers, 'walk', style);
  const canvas = document.createElement('canvas');
  canvas.width = idleCanvas.width + walkCanvas.width;
  canvas.height = idleCanvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create a canvas for the temporary LPC spritesheet.');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(idleCanvas, 0, 0);
  ctx.drawImage(walkCanvas, idleCanvas.width, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.anisotropy = 1;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

function addFrames(
  frames: Map<string, SpriteFrameUV>,
  animation: CharAnimName,
  dir: LpcDir,
  row: number,
  count: number,
  sourceAnimation: SpriteAnimation,
): void {
  for (let frame = 0; frame < count; frame++) {
    const sourceFrame = sourceAnimation === 'idle' ? frame % 3 : frame % 8;
    const x = (sourceAnimation === 'walk' ? 192 : 0) + sourceFrame * SPRITE_SIZE;
    const y = row * SPRITE_SIZE;
    const uv = computeHalfTexelInsetUVs(x, y, SPRITE_SIZE, SPRITE_SIZE, 704, 256);
    frames.set(`${animation}:${dir}:${frame}`, uv);
  }
}

export function buildLpcSpriteFrameMap(): Map<string, SpriteFrameUV> {
  const frames = new Map<string, SpriteFrameUV>();
  const idleAnimations = CHAR_ANIM_SPECS.filter(
    ({ name }) => name !== 'idle' && name !== 'walk' && name !== 'run',
  );
  for (const { dir, row } of DIRECTIONS) {
    addFrames(frames, 'idle', dir, row, 3, 'idle');
    addFrames(frames, 'walk', dir, row, 8, 'walk');
    addFrames(frames, 'run', dir, row, 8, 'walk');
    for (const { name, count } of idleAnimations) {
      addFrames(frames, name, dir, row, count, 'idle');
    }
  }
  return frames;
}

export async function loadLpcCharacterSheets(): Promise<Record<LpcCharacterId, LpcCharacterSheet>> {
  const layers = await getLayers();
  const frames = buildLpcSpriteFrameMap();
  const createSheet = (id: LpcCharacterId): LpcCharacterSheet => ({
    texture: createTexture(layers, STYLES[id]),
    frames: new Map(frames),
  });
  return {
    player: createSheet('player'),
    mentor: createSheet('mentor'),
    merchant: createSheet('merchant'),
    arena: createSheet('arena'),
  };
}
