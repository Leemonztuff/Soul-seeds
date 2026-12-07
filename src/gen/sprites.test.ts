import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { makeTwoSidedCardGeometry } from '../core/geometry';
import { ACTIVE_PALETTE_COUNT } from '../core/palette';
import { TRANSPARENT_INDEX, type PixelCanvas } from '../core/pixelcanvas';
import {
  applySpriteFrameUVs,
  buildCharacterSheetData,
  buildCritterSheetData,
  buildNpcSheetData,
  CRITTER_SPECIES,
  HAIR_RAMPS,
  OUTFIT_RAMPS,
  SKIN_RAMPS,
  SPRITE_CELL_STRIDE,
} from './sprites';
import { buildFlameSheetData, buildProceduralIconCanvases } from './props';
import { generateAllTextureTiles } from './textures';
import {
  buildAntlerLogoCanvas,
  buildCircleBtn9SliceCanvas,
  buildPanel9SliceCanvas,
  buildPill9SliceCanvas,
  buildSpeechTailCanvas,
  buildTouchCircleCanvas,
} from './hudArt';

function assertPaletteAndBinaryAlpha(pc: PixelCanvas, label: string): void {
  const rgba = pc.toRgbaBytes();
  for (let i = 0; i < pc.indices.length; i++) {
    const idx = pc.indices[i];
    if (idx !== TRANSPARENT_INDEX) {
      assert.ok(
        idx >= 0 && idx < ACTIVE_PALETTE_COUNT,
        `${label}: invalid palette index ${idx} at pixel ${i}`,
      );
    }
    const a = rgba[i * 4 + 3];
    assert.ok(a === 0 || a === 255, `${label}: non-binary alpha ${a} at pixel ${i}`);
  }
}

function assertCellGutterEmpty(
  sheet: PixelCanvas,
  cellX: number,
  cellY: number,
  cellW: number,
  cellH: number,
  label: string,
): void {
  for (let x = cellX; x < cellX + cellW; x++) {
    assert.equal(sheet.getPx(x, cellY), TRANSPARENT_INDEX, `${label}: bleed at top gutter (${x},${cellY})`);
    assert.equal(
      sheet.getPx(x, cellY + cellH - 1),
      TRANSPARENT_INDEX,
      `${label}: bleed at bottom gutter (${x},${cellY + cellH - 1})`,
    );
  }
  for (let y = cellY; y < cellY + cellH; y++) {
    assert.equal(sheet.getPx(cellX, y), TRANSPARENT_INDEX, `${label}: bleed at left gutter (${cellX},${y})`);
    assert.equal(
      sheet.getPx(cellX + cellW - 1, y),
      TRANSPARENT_INDEX,
      `${label}: bleed at right gutter (${cellX + cellW - 1},${y})`,
    );
  }
}

describe('Phase 3 & 4: Sprites 2D, NPCs, Fauna, Icons, and Atlas Packing', () => {
  it('packs 9-animation character paper-doll spritesheet with zero bleed and grounded feet', () => {
    const data = buildCharacterSheetData(101);
    assertPaletteAndBinaryAlpha(data.sheetPc, 'charSheet');
    assertPaletteAndBinaryAlpha(data.portraitPc, 'charPortrait');
    assert.equal(data.frames.length, 99); // (2 + 6 + 6 + 4 + 4 + 4 + 3 + 2 + 2) * 3 dirs

    const byAnimDir = new Map<string, typeof data.frames>();
    for (const f of data.frames) {
      assertCellGutterEmpty(
        data.sheetPc,
        f.cellX,
        f.cellY,
        SPRITE_CELL_STRIDE,
        SPRITE_CELL_STRIDE,
        `${f.anim}:${f.dir}:${f.frame}`,
      );
      assert.equal(f.pivotX, 0.5);
      assert.equal(f.pivotY, 0);
      assert.equal(f.bbox.maxY, 15, `${f.anim}:${f.dir}:${f.frame} feet must touch row 15`);

      assert.ok(f.u0 > f.x / data.sheetWidth);
      assert.ok(f.u1 < (f.x + f.w) / data.sheetWidth);
      assert.ok(f.v0 > 1 - (f.y + f.h) / data.sheetHeight);
      assert.ok(f.v1 < 1 - f.y / data.sheetHeight);

      const key = `${f.anim}:${f.dir}`;
      if (!byAnimDir.has(key)) byAnimDir.set(key, []);
      byAnimDir.get(key)!.push(f);
    }

    for (const [key, list] of byAnimDir) {
      const hs = list.map((f) => f.bbox.height);
      const minH = Math.min(...hs);
      const maxH = Math.max(...hs);
      assert.ok(maxH - minH <= 1, `${key}: height variance ${maxH - minH} exceeds ±1px`);
    }

    const card = makeTwoSidedCardGeometry(1, 1, { offsetY: 0.5 });
    const sample = data.frames[0];
    applySpriteFrameUVs(card, sample, true);
    const uv = card.attributes.uv;
    assert.ok(Math.abs(uv.getX(0) - sample.u1) < 1e-6);
    assert.ok(Math.abs(uv.getX(1) - sample.u0) < 1e-6);
    assert.ok(Math.abs(uv.getX(6) - sample.u0) < 1e-6);
    assert.ok(Math.abs(uv.getX(7) - sample.u1) < 1e-6);
    card.dispose();
  });

  it('supports 4 skins, 3 hair styles, 6 outfits, and 3 distinct NPC archetypes', () => {
    assert.equal(Object.keys(SKIN_RAMPS).length, 4);
    assert.ok(Object.keys(HAIR_RAMPS).length >= 4);
    assert.ok(Object.keys(OUTFIT_RAMPS).length >= 6);

    for (const hairStyle of ['bowl', 'parted', 'tuft'] as const) {
      for (const skinRamp of Object.values(SKIN_RAMPS)) {
        const sheet = buildCharacterSheetData(101, {
          hairStyle,
          skinRamp,
          shirtRamp: OUTFIT_RAMPS.tejas,
        });
        assertPaletteAndBinaryAlpha(sheet.sheetPc, `custom_${hairStyle}`);
      }
    }

    for (const arch of ['ranger', 'herbalist', 'carpenter'] as const) {
      const npc = buildNpcSheetData(arch, 202);
      assertPaletteAndBinaryAlpha(npc.sheetPc, `npc_${arch}`);
      assert.equal(npc.frames.length, 99);
    }
  });

  it('packs 13 fauna species and flame spritesheets with zero bleed and valid palette indices', () => {
    assert.ok(CRITTER_SPECIES.length >= 10);
    const grounded = new Set(['fawn', 'deer', 'fox', 'rabbit', 'squirrel', 'frog']);
    for (const kind of CRITTER_SPECIES) {
      const critter = buildCritterSheetData(kind, 777);
      assertPaletteAndBinaryAlpha(critter.sheetPc, `critter_${kind}`);
      assert.equal(critter.frames.length, 2);
      for (const f of critter.frames) {
        assertCellGutterEmpty(critter.sheetPc, f.cellX, f.cellY, SPRITE_CELL_STRIDE, SPRITE_CELL_STRIDE, `${kind}:${f.frame}`);
        if (grounded.has(kind)) {
          assert.equal(f.bbox.maxY, 15, `${kind}:${f.frame} should touch row 15`);
        }
      }
    }

    const flame = buildFlameSheetData(303);
    assertPaletteAndBinaryAlpha(flame.sheetPc, 'flameSheet');
    assert.equal(flame.frames.length, 8);
    for (const f of flame.frames) {
      assertCellGutterEmpty(flame.sheetPc, f.cellX, f.cellY, 20, 28, `flame:${f.frame}`);
      assert.ok(f.u0 > f.x / flame.sheetWidth);
      assert.ok(f.u1 < (f.x + f.w) / flame.sheetWidth);
    }
  });

  it('builds >= 40 procedural 16x16 icons strictly inside PALETTE_64[0..62] with binary alpha', () => {
    const icons = buildProceduralIconCanvases();
    const names = Object.keys(icons);
    assert.ok(names.length >= 40, `Expected >= 40 icons, got ${names.length}`);
    for (const name of names) {
      assertPaletteAndBinaryAlpha(icons[name as keyof typeof icons], `icon_${name}`);
    }
  });

  it('packs 512x512 texture atlas with 1px extrude, 2px gutter separation, and zero overlaps', () => {
    const atlas = generateAllTextureTiles(101);
    assertPaletteAndBinaryAlpha(atlas.atlasPc, 'textureAtlas');
    assert.equal(atlas.atlasSize, 512);

    const regions = Object.values(atlas.regions);
    assert.ok(regions.length >= 30);

    for (let i = 0; i < regions.length; i++) {
      const a = regions[i];
      const ax0 = a.x - a.extrude;
      const ay0 = a.y - a.extrude;
      const ax1 = a.x + a.w + a.extrude;
      const ay1 = a.y + a.h + a.extrude;
      assert.ok(ax0 >= a.gutter && ay0 >= a.gutter);
      assert.ok(ax1 <= atlas.atlasSize - a.gutter && ay1 <= atlas.atlasSize - a.gutter);
      assert.ok(a.u0 > a.x / atlas.atlasSize && a.u1 < (a.x + a.w) / atlas.atlasSize);
      assert.ok(a.v0 > 1 - (a.y + a.h) / atlas.atlasSize && a.v1 < 1 - a.y / atlas.atlasSize);

      for (let j = i + 1; j < regions.length; j++) {
        const b = regions[j];
        const bx0 = b.x - b.extrude;
        const by0 = b.y - b.extrude;
        const bx1 = b.x + b.w + b.extrude;
        const by1 = b.y + b.h + b.extrude;
        const separated = ax1 + 2 <= bx0 || bx1 + 2 <= ax0 || ay1 + 2 <= by0 || by1 + 2 <= ay0;
        assert.ok(separated, `Atlas regions ${a.name} and ${b.name} lack 2px gutter separation`);
      }
    }
  });

  it('builds procedural HUD pixel art strictly inside PALETTE_64[0..62] with binary alpha', () => {
    assertPaletteAndBinaryAlpha(buildAntlerLogoCanvas(), 'hudLogo');
    assertPaletteAndBinaryAlpha(buildPill9SliceCanvas(), 'hudPill9');
    assertPaletteAndBinaryAlpha(buildPanel9SliceCanvas(), 'hudPanel9');
    assertPaletteAndBinaryAlpha(buildCircleBtn9SliceCanvas(), 'hudCircle9');
    assertPaletteAndBinaryAlpha(buildSpeechTailCanvas(), 'hudSpeechTail');
    assertPaletteAndBinaryAlpha(buildTouchCircleCanvas(), 'hudTouchCircle');
  });
});
