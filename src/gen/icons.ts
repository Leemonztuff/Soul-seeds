import { PixelCanvas } from '../core/pixelcanvas';
import { RAMPS, ROLES } from '../core/palette';

export type ProceduralIconName =
  | 'stone'
  | 'mushroom'
  | 'branch'
  | 'axe'
  | 'wood'
  | 'coin'
  | 'flame'
  | 'bolt'
  | 'flag'
  | 'bell'
  | 'fastForward'
  | 'pause'
  | 'play'
  | 'heart'
  | 'heartEmpty'
  | 'heartFrame'
  | 'craftTools'
  | 'hammer'
  | 'wrench'
  | 'plus'
  | 'clock'
  | 'pickaxe'
  | 'shovel'
  | 'fishingRod'
  | 'lantern'
  | 'torch'
  | 'acorn'
  | 'pinecone'
  | 'berry'
  | 'apple'
  | 'bread'
  | 'soup'
  | 'plank'
  | 'rope'
  | 'bucket'
  | 'key'
  | 'feather'
  | 'flower'
  | 'leaf'
  | 'fish'
  | 'compass'
  | 'backpack'
  | 'campfire'
  | 'tent';

export function buildProceduralIconCanvases(): Record<ProceduralIconName, PixelCanvas> {
  const make = (draw: (pc: PixelCanvas) => void): PixelCanvas => {
    const pc = new PixelCanvas(16, 16, RAMPS.roca_lado);
    draw(pc);
    return pc;
  };

  return {
    stone: make((pc) => {
      pc.fillPolygon([[4, 11], [3, 8], [6, 5], [10, 5], [13, 8], [12, 12], [6, 13]], 2, RAMPS.roca_lado);
      pc.fillPolygon([[5, 7], [7, 5], [10, 5], [11, 7], [7, 8]], 3, RAMPS.roca_lado);
      pc.rect(6, 10, 5, 2, 1, RAMPS.roca_lado);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    mushroom: make((pc) => {
      pc.rect(6, 9, 4, 4, ROLES.uiCream);
      pc.rect(6, 12, 4, 1, ROLES.uiCreamDark);
      pc.ellipse(8, 6, 5, 3, 2, RAMPS.tejas);
      pc.rect(4, 5, 8, 1, 3, RAMPS.tejas);
      pc.setIndex(6, 5, ROLES.uiCream);
      pc.setIndex(10, 6, ROLES.uiCream);
      pc.setIndex(8, 4, ROLES.uiCream);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    branch: make((pc) => {
      pc.line(3, 12, 12, 4, 2, RAMPS.madera_clara);
      pc.line(3, 13, 12, 5, 1, RAMPS.madera_clara);
      pc.line(8, 8, 11, 10, 2, RAMPS.madera_clara);
      pc.setPx(11, 4, 3, RAMPS.madera_clara);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    axe: make((pc) => {
      pc.line(3, 13, 11, 5, 2, RAMPS.madera_clara);
      pc.line(4, 13, 12, 5, 1, RAMPS.madera_clara);
      pc.fillPolygon([[9, 2], [13, 4], [12, 8], [8, 6]], 2, RAMPS.roca_lado);
      pc.line(12, 4, 12, 7, 3, RAMPS.roca_lado);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    wood: make((pc) => {
      pc.rect(3, 4, 10, 8, 2, RAMPS.madera_cabana);
      pc.rect(3, 4, 10, 2, 3, RAMPS.madera_cabana);
      pc.line(3, 8, 12, 8, 1, RAMPS.madera_cabana);
      pc.setPx(5, 6, 0, RAMPS.madera_cabana);
      pc.setPx(10, 10, 0, RAMPS.madera_cabana);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    coin: make((pc) => {
      pc.ellipse(8, 8, 5, 5, 1, RAMPS.moneda);
      pc.ellipse(8, 7, 4, 4, 2, RAMPS.moneda);
      pc.rect(7, 5, 2, 6, 1, RAMPS.moneda);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    flame: make((pc) => {
      pc.ellipse(8, 10, 4, 4, 2, RAMPS.fuego);
      pc.fillPolygon([[8, 2], [5, 8], [11, 8]], 2, RAMPS.fuego);
      pc.ellipse(8, 10, 2, 3, 3, RAMPS.fuego);
      pc.rect(7, 9, 2, 3, 4, RAMPS.fuego);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    bolt: make((pc) => {
      pc.fillPolygon([[9, 2], [4, 9], [8, 9], [6, 14], [12, 7], [8, 7]], 3, RAMPS.fuego);
      pc.setPx(8, 4, 4, RAMPS.fuego);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    flag: make((pc) => {
      pc.rect(4, 3, 2, 11, ROLES.uiBrown);
      pc.fillPolygon([[6, 3], [13, 5], [6, 8]], 2, RAMPS.tejas);
      pc.setPx(8, 5, 3, RAMPS.tejas);
    }),
    bell: make((pc) => {
      pc.fillPolygon([[8, 3], [5, 5], [4, 11], [12, 11], [11, 5]], ROLES.uiBrown);
      pc.rect(6, 12, 4, 1, ROLES.uiBrown);
      pc.setIndex(7, 5, ROLES.uiGold);
    }),
    fastForward: make((pc) => {
      pc.fillPolygon([[2, 4], [7, 8], [2, 12]], ROLES.uiBrown);
      pc.fillPolygon([[8, 4], [13, 8], [8, 12]], ROLES.uiBrown);
    }),
    pause: make((pc) => {
      pc.rect(4, 4, 3, 8, ROLES.uiBrown);
      pc.rect(9, 4, 3, 8, ROLES.uiBrown);
    }),
    play: make((pc) => {
      pc.fillPolygon([[5, 3], [13, 8], [5, 13]], ROLES.uiBrown);
    }),
    heart: make((pc) => {
      pc.ellipse(5, 6, 2.5, 2.5, 2, RAMPS.corazon);
      pc.ellipse(11, 6, 2.5, 2.5, 2, RAMPS.corazon);
      pc.fillPolygon([[3, 7], [13, 7], [8, 13]], 2, RAMPS.corazon);
      pc.setPx(5, 5, 3, RAMPS.corazon);
    }),
    heartEmpty: make((pc) => {
      pc.ellipse(5, 6, 2.5, 2.5, ROLES.uiDisabled);
      pc.ellipse(11, 6, 2.5, 2.5, ROLES.uiDisabled);
      pc.fillPolygon([[3, 7], [13, 7], [8, 13]], ROLES.uiDisabled);
    }),
    heartFrame: make((pc) => {
      pc.rect(2, 2, 12, 12, ROLES.uiCreamDark);
      pc.rect(3, 3, 10, 10, ROLES.uiCream);
      pc.ellipse(6, 7, 2, 2, 2, RAMPS.corazon);
      pc.ellipse(10, 7, 2, 2, 2, RAMPS.corazon);
      pc.fillPolygon([[4, 7], [12, 7], [8, 12]], 2, RAMPS.corazon);
    }),
    craftTools: make((pc) => {
      pc.line(3, 12, 12, 3, ROLES.uiBrown);
      pc.line(12, 12, 3, 3, ROLES.uiBrown);
      pc.rect(2, 2, 4, 2, 2, RAMPS.roca_lado);
      pc.rect(10, 2, 4, 2, 2, RAMPS.tejas);
    }),
    hammer: make((pc) => {
      pc.line(4, 12, 10, 6, 2, RAMPS.madera_cabana);
      pc.line(5, 12, 11, 6, 1, RAMPS.madera_cabana);
      pc.rect(7, 2, 6, 4, 2, RAMPS.roca_lado);
      pc.rect(7, 2, 6, 1, 3, RAMPS.roca_lado);
    }),
    wrench: make((pc) => {
      pc.line(4, 12, 11, 5, ROLES.uiBrown);
      pc.rect(10, 2, 4, 4, ROLES.uiBrown);
      pc.setIndex(12, 3, ROLES.uiCream);
    }),
    plus: make((pc) => {
      pc.rect(7, 3, 2, 10, ROLES.uiBrown);
      pc.rect(3, 7, 10, 2, ROLES.uiBrown);
    }),
    clock: make((pc) => {
      pc.ellipse(8, 8, 5, 5, ROLES.uiBrown);
      pc.ellipse(8, 8, 3.8, 3.8, ROLES.uiCream);
      pc.line(8, 8, 8, 5, ROLES.uiTerracotta);
      pc.line(8, 8, 10, 9, ROLES.uiBrown);
    }),
    pickaxe: make((pc) => {
      pc.line(3, 13, 11, 5, 2, RAMPS.madera_clara);
      pc.line(6, 3, 13, 6, 2, RAMPS.roca_lado);
      pc.line(7, 3, 12, 5, 3, RAMPS.roca_lado);
      pc.setPx(13, 7, 2, RAMPS.roca_lado);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    shovel: make((pc) => {
      pc.line(4, 12, 10, 6, 2, RAMPS.madera_clara);
      pc.fillPolygon([[9, 4], [13, 3], [12, 7]], 3, RAMPS.roca_lado);
      pc.rect(3, 11, 2, 2, 1, RAMPS.madera_cabana);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    fishingRod: make((pc) => {
      pc.line(3, 13, 11, 3, 2, RAMPS.madera_clara);
      pc.line(11, 3, 12, 10, ROLES.uiCream);
      pc.setPx(12, 11, 2, RAMPS.agua);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    lantern: make((pc) => {
      pc.rect(6, 2, 4, 2, 1, RAMPS.roca_lado);
      pc.rect(5, 4, 6, 7, 3, RAMPS.fuego);
      pc.rect(6, 5, 4, 5, 4, RAMPS.fuego);
      pc.rect(5, 11, 6, 2, 1, RAMPS.roca_lado);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    torch: make((pc) => {
      pc.line(4, 13, 9, 8, 2, RAMPS.madera_cabana);
      pc.ellipse(10, 5, 2.5, 3, 2, RAMPS.fuego);
      pc.rect(9, 4, 2, 3, 4, RAMPS.fuego);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    acorn: make((pc) => {
      pc.ellipse(8, 9, 3.2, 3.6, 2, RAMPS.madera_clara);
      pc.ellipse(8, 5, 4.2, 2.2, 1, RAMPS.madera_cabana);
      pc.rect(7, 2, 2, 2, 0, RAMPS.madera_cabana);
      pc.setPx(7, 8, 3, RAMPS.madera_clara);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    pinecone: make((pc) => {
      pc.ellipse(8, 8, 3.6, 4.6, 1, RAMPS.madera_cabana);
      pc.setPx(7, 5, 3, RAMPS.madera_cabana);
      pc.setPx(9, 7, 3, RAMPS.madera_cabana);
      pc.setPx(6, 9, 3, RAMPS.madera_cabana);
      pc.setPx(9, 10, 3, RAMPS.madera_cabana);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    berry: make((pc) => {
      pc.ellipse(6, 9, 2.6, 2.6, 2, RAMPS.corazon);
      pc.ellipse(10, 10, 2.5, 2.5, 1, RAMPS.corazon);
      pc.ellipse(8, 6, 2.6, 2.6, 2, RAMPS.corazon);
      pc.rect(7, 3, 3, 2, 2, RAMPS.pasto);
      pc.setPx(6, 8, 3, RAMPS.corazon);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    apple: make((pc) => {
      pc.ellipse(8, 9, 4.2, 3.8, 2, RAMPS.tejas);
      pc.setPx(6, 7, 3, RAMPS.tejas);
      pc.rect(8, 3, 1, 3, 1, RAMPS.madera_cabana);
      pc.rect(9, 4, 3, 2, 2, RAMPS.pasto);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    bread: make((pc) => {
      pc.ellipse(8, 9, 5, 3, 2, RAMPS.madera_clara);
      pc.ellipse(8, 7, 4, 2, 3, RAMPS.madera_clara);
      pc.line(6, 6, 7, 8, 1, RAMPS.madera_cabana);
      pc.line(9, 6, 10, 8, 1, RAMPS.madera_cabana);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    soup: make((pc) => {
      pc.ellipse(8, 10, 5, 3.2, 2, RAMPS.roca_top);
      pc.rect(4, 7, 8, 2, 2, RAMPS.fuego);
      pc.setPx(6, 4, 2, RAMPS.espuma);
      pc.setPx(10, 3, 2, RAMPS.espuma);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    plank: make((pc) => {
      pc.fillPolygon([[2, 10], [11, 4], [14, 6], [5, 12]], 2, RAMPS.madera_clara);
      pc.line(3, 10, 11, 5, 3, RAMPS.madera_clara);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    rope: make((pc) => {
      pc.ellipse(8, 8, 4.5, 4.5, 2, RAMPS.roca_top);
      pc.ellipse(8, 8, 2.2, 2.2, 0, RAMPS.madera_cabana);
      pc.line(5, 5, 11, 11, 1, RAMPS.madera_clara);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    bucket: make((pc) => {
      pc.fillPolygon([[4, 6], [12, 6], [11, 13], [5, 13]], 2, RAMPS.madera_cabana);
      pc.rect(5, 7, 6, 1, 2, RAMPS.agua);
      pc.line(4, 6, 8, 3, 2, RAMPS.roca_lado);
      pc.line(12, 6, 8, 3, 2, RAMPS.roca_lado);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    key: make((pc) => {
      pc.ellipse(5, 6, 2.5, 2.5, 2, RAMPS.moneda);
      pc.line(7, 8, 13, 13, 2, RAMPS.moneda);
      pc.setPx(11, 13, 3, RAMPS.moneda);
      pc.setPx(13, 11, 3, RAMPS.moneda);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    feather: make((pc) => {
      pc.line(3, 13, 12, 3, ROLES.uiCream);
      pc.fillPolygon([[5, 9], [11, 3], [13, 6], [8, 11]], 2, RAMPS.copa_naranja);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    flower: make((pc) => {
      pc.rect(7, 8, 2, 5, 1, RAMPS.pasto);
      pc.ellipse(8, 5, 3.4, 3.2, 2, RAMPS.copa_rosa);
      pc.rect(7, 4, 2, 2, 2, RAMPS.copa_amarilla);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    leaf: make((pc) => {
      pc.fillPolygon([[4, 11], [6, 4], [12, 4], [11, 10]], 2, RAMPS.copa_naranja);
      pc.line(3, 12, 10, 5, 1, RAMPS.madera_cabana);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    fish: make((pc) => {
      pc.ellipse(9, 8, 4.2, 2.6, 2, RAMPS.agua);
      pc.fillPolygon([[2, 5], [5, 8], [2, 11]], 3, RAMPS.agua);
      pc.setIndex(11, 7, ROLES.uiCream);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    compass: make((pc) => {
      pc.ellipse(8, 8, 5, 5, 2, RAMPS.moneda);
      pc.ellipse(8, 8, 3.6, 3.6, ROLES.uiCream);
      pc.line(6, 10, 10, 6, 2, RAMPS.tejas);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    backpack: make((pc) => {
      pc.rect(4, 5, 8, 8, 2, RAMPS.madera_cabana);
      pc.rect(4, 5, 8, 4, 3, RAMPS.madera_clara);
      pc.rect(6, 3, 4, 2, 1, RAMPS.madera_cabana);
      pc.rect(7, 8, 2, 2, 2, RAMPS.moneda);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    campfire: make((pc) => {
      pc.line(3, 12, 12, 10, 2, RAMPS.madera_cabana);
      pc.line(4, 10, 13, 12, 2, RAMPS.madera_cabana);
      pc.ellipse(8, 7, 3, 3.5, 2, RAMPS.fuego);
      pc.rect(7, 6, 2, 3, 4, RAMPS.fuego);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
    tent: make((pc) => {
      pc.fillPolygon([[2, 13], [8, 3], [14, 13]], 2, RAMPS.copa_naranja);
      pc.fillPolygon([[6, 13], [8, 8], [10, 13]], 0, RAMPS.madera_cabana);
      pc.selectiveOutline(ROLES.outlineSprite);
    }),
  };
}

export function generateProceduralIcons(): Record<ProceduralIconName, string> {
  const canvases = buildProceduralIconCanvases();
  const out = {} as Record<ProceduralIconName, string>;
  for (const [k, pc] of Object.entries(canvases)) {
    out[k as ProceduralIconName] = pc.toDataURL(1);
  }
  return out;
}
