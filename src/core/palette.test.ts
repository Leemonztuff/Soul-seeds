import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ACTIVE_PALETTE_COUNT,
  buildOKLabLut64,
  generateShadowLutOKLab,
  nearestPaletteIndexOKLab,
  PALETTE_64,
  PALETTE_SET_RGB_INT,
  RAMPS,
  RESERVED_PALETTE_INDEX,
  ROLES,
  SHADOW_LUT,
  UI_BLACK_INDEX,
} from './palette';
import { PixelCanvas, TRANSPARENT_INDEX } from './pixelcanvas';

test('PALETTE_64 has 64 entries with UI black at 9 and reserved at 63', () => {
  assert.equal(PALETTE_64.length, 64);
  assert.equal(ACTIVE_PALETTE_COUNT, 63);
  assert.equal(PALETTE_64[UI_BLACK_INDEX].hex, '#000000');
  assert.equal(PALETTE_64[RESERVED_PALETTE_INDEX].hex, '#000000');
  assert.equal(PALETTE_SET_RGB_INT.size, 63);
});

test('all RAMPS and ROLES point strictly to active palette indices 0..62 (never 63)', () => {
  for (const [name, ramp] of Object.entries(RAMPS)) {
    for (const idx of ramp) {
      assert.ok(idx >= 0 && idx < ACTIVE_PALETTE_COUNT, `Ramp ${name} has invalid index ${idx}`);
    }
  }
  for (const [role, idx] of Object.entries(ROLES)) {
    assert.ok(idx >= 0 && idx < ACTIVE_PALETTE_COUNT, `Role ${role} has invalid index ${idx}`);
  }
});

test('buildOKLabLut64 maps every active color 0..62 to itself and never outputs index 63 or 9', () => {
  const lut = buildOKLabLut64(false);
  assert.equal(lut.indices.length, 64 * 64 * 64);

  for (let i = 0; i < lut.indices.length; i++) {
    const idx = lut.indices[i];
    assert.ok(idx >= 0 && idx < ACTIVE_PALETTE_COUNT, `LUT cell ${i} has reserved/out-of-range index ${idx}`);
  }

  for (let i = 0; i < ACTIVE_PALETTE_COUNT; i++) {
    const e = PALETTE_64[i];
    const ix = Math.round((e.r / 255) * 63);
    const iy = Math.round((e.g / 255) * 63);
    const iz = Math.round((e.b / 255) * 63);
    const cellIdx = (iz * 64 + iy) * 64 + ix;
    assert.equal(lut.indices[cellIdx], i, `Palette color ${i} (${e.name}) did not map to itself in 64^3 LUT`);
  }
});

test('SHADOW_LUT never returns 9 or 63 and shifts light colors darker', () => {
  const lut = generateShadowLutOKLab();
  assert.equal(lut.length, 64);
  assert.equal(SHADOW_LUT.length, 64);
  for (let i = 0; i < 64; i++) {
    const sh = SHADOW_LUT[i];
    assert.ok(sh >= 0 && sh < ACTIVE_PALETTE_COUNT && sh !== UI_BLACK_INDEX, `Invalid shadow index ${sh} for ${i}`);
  }
  // Crema (4) and Pasto-vivo (44) should become noticeably darker in shadow
  assert.ok(PALETTE_64[SHADOW_LUT[4]].lab.L < PALETTE_64[4].lab.L);
  assert.ok(PALETTE_64[SHADOW_LUT[44]].lab.L < PALETTE_64[44].lab.L);
});

test('nearestPaletteIndexOKLab recovers exact palette entries', () => {
  for (let i = 0; i < ACTIVE_PALETTE_COUNT; i++) {
    if (i === UI_BLACK_INDEX) continue;
    const e = PALETTE_64[i];
    assert.equal(nearestPaletteIndexOKLab(e.r, e.g, e.b, false), i);
  }
});

test('PixelCanvas stores strictly palette indices and outputs pure PALETTE_64 RGBA bytes', () => {
  const pc = new PixelCanvas(16, 16, RAMPS.pasto);
  pc.rect(2, 2, 12, 12, 2, RAMPS.pasto);
  pc.ditherPair(2, 2, [44, 45], 0.5);
  pc.selectiveOutline(ROLES.outlineSprite);

  const used = pc.usedPaletteIndices();
  assert.ok(used.size >= 2);
  for (const idx of used) {
    assert.ok(idx >= 0 && idx < ACTIVE_PALETTE_COUNT);
    assert.notEqual(idx, RESERVED_PALETTE_INDEX);
  }

  const rgba = pc.toRgbaBytes();
  for (let p = 0; p < rgba.length; p += 4) {
    const a = rgba[p + 3];
    if (a === 0) continue;
    assert.equal(a, 255);
    const rgbInt = (rgba[p] << 16) | (rgba[p + 1] << 8) | rgba[p + 2];
    assert.ok(PALETTE_SET_RGB_INT.has(rgbInt), `Pixel RGB ${rgbInt.toString(16)} outside PALETTE_64`);
  }
  assert.equal(pc.getPx(0, 0), TRANSPARENT_INDEX);
});

test('zero color literals (#hex, rgb/rgba/hsl, 0xRRGGBB) exist outside src/core/palette.ts', () => {
  const root = process.cwd();
  const files: string[] = [path.join(root, 'index.html')];

  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if ((entry.name.endsWith('.ts') || entry.name.endsWith('.css')) && !entry.name.endsWith('.test.ts')) {
        files.push(full);
      }
    }
  };
  walk(path.join(root, 'src'));

  const paletteFile = path.resolve(root, 'src/core/palette.ts');
  const rngFile = path.resolve(root, 'src/core/rng.ts');
  const colorRegex = /#[0-9A-Fa-f]{3,8}\b|\b(?:rgba?|hsla?)\s*\(|0x[0-9A-Fa-f]{6,8}\b/g;

  const violations: string[] = [];
  for (const file of files) {
    const resolved = path.resolve(file);
    if (resolved === paletteFile || resolved === rngFile) continue;
    const content = fs.readFileSync(resolved, 'utf8');
    const lines = content.split(/\r?\n/);
    lines.forEach((line, idx) => {
      const matches = line.match(colorRegex);
      if (matches) {
        violations.push(`${path.relative(root, resolved)}:${idx + 1}: ${matches.join(', ')}`);
      }
    });
  }

  assert.deepEqual(violations, [], `Color literal violations found:\n${violations.join('\n')}`);
});
