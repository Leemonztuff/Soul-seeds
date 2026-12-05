import { PixelCanvas, TRANSPARENT_INDEX } from '../core/pixelcanvas';
import { RAMPS, ROLES } from '../core/palette';

const PIXEL_GLYPHS: Record<string, readonly string[]> = {
  F: [
    '11111',
    '10000',
    '11110',
    '10000',
    '10000',
    '10000',
    '10000',
  ],
  a: [
    '00000',
    '00000',
    '01110',
    '00001',
    '01111',
    '10001',
    '01111',
  ],
  w: [
    '00000',
    '00000',
    '10001',
    '10001',
    '10101',
    '11011',
    '10001',
  ],
  n: [
    '00000',
    '00000',
    '11110',
    '10001',
    '10001',
    '10001',
    '10001',
  ],
  d: [
    '00001',
    '00001',
    '01111',
    '10001',
    '10001',
    '10001',
    '01111',
  ],
  e: [
    '00000',
    '00000',
    '01110',
    '10001',
    '11111',
    '10000',
    '01111',
  ],
  l: [
    '110',
    '010',
    '010',
    '010',
    '010',
    '010',
    '111',
  ],
};

export function buildAntlerLogoCanvas(): PixelCanvas {
  const pc = new PixelCanvas(96, 34, RAMPS.ui_papel);

  // Left & right symmetric pixel antlers (in top region, framing "Fawndell")
  const drawAntler = (cx: number, dir: -1 | 1) => {
    const segs: [number, number, number, number][] = [
      [cx, 13, cx + dir * 8, 5],
      [cx + dir * 4, 9, cx + dir * 4, 3],
      [cx + dir * 6, 7, cx + dir * 11, 6],
      [cx + dir * 2, 11, cx + dir * 1, 5],
      [cx + dir * 8, 5, cx + dir * 10, 2],
    ];
    for (const [x0, y0, x1, y1] of segs) {
      pc.line(x0, y0, x1, y1, ROLES.uiCream);
      pc.line(x0, y0 + 1, x1, y1 + 1, ROLES.uiCreamDark);
    }
    // Highlight antler tips
    pc.setIndex(cx + dir * 4, 3, ROLES.uiIvory);
    pc.setIndex(cx + dir * 10, 2, ROLES.uiIvory);
    pc.setIndex(cx + dir * 11, 6, ROLES.uiIvory);
  };

  drawAntler(24, -1);
  drawAntler(71, 1);

  // Hand-pixeled "Fawndell" wordmark
  const word = 'Fawndell';
  const charWidths = [...word].map((ch) => PIXEL_GLYPHS[ch][0].length);
  const totalW = charWidths.reduce((a, b) => a + b, 0) + (word.length - 1) * 2;
  let penX = Math.floor((96 - totalW) * 0.5);
  const penY = 17;

  // Draw body + subtle cream-ivory top shine
  for (let ci = 0; ci < word.length; ci++) {
    const glyph = PIXEL_GLYPHS[word[ci]];
    const gw = glyph[0].length;
    for (let gy = 0; gy < glyph.length; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        if (glyph[gy][gx] === '1') {
          const idx = gy <= 2 ? ROLES.uiIvory : gy >= 5 ? ROLES.uiCreamDark : ROLES.uiCream;
          pc.setIndex(penX + gx, penY + gy, idx);
        }
      }
    }
    penX += gw + 2;
  }

  // Stepped 1px plum-dark outline around antlers + lettering
  pc.selectiveOutline(ROLES.uiInk);
  return pc;
}

export function buildPill9SliceCanvas(): PixelCanvas {
  // 12x12 logical pixels -> upscaled 2x = 24x24, slice 8px (4 logical px per corner)
  const pc = new PixelCanvas(12, 12, RAMPS.ui_papel);
  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 12; x++) {
      const cornerDist =
        (x < 2 && y < 2 && x + y < 2) ||
        (x > 9 && y < 2 && 11 - x + y < 2) ||
        (x < 2 && y > 9 && x + (11 - y) < 2) ||
        (x > 9 && y > 9 && 11 - x + (11 - y) < 2);
      if (cornerDist) continue;
      pc.setIndex(x, y, ROLES.uiCream);
    }
  }
  // Stepped inner highlight & shadow
  pc.line(2, 1, 9, 1, ROLES.uiIvory);
  pc.line(2, 10, 9, 10, ROLES.uiCreamDark);

  // 1px outer border in uiInk
  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 12; x++) {
      if (pc.getPx(x, y) === TRANSPARENT_INDEX) continue;
      const isEdge =
        x === 0 ||
        x === 11 ||
        y === 0 ||
        y === 11 ||
        pc.getPx(x - 1, y) === TRANSPARENT_INDEX ||
        pc.getPx(x + 1, y) === TRANSPARENT_INDEX ||
        pc.getPx(x, y - 1) === TRANSPARENT_INDEX ||
        pc.getPx(x, y + 1) === TRANSPARENT_INDEX;
      if (isEdge) {
        pc.setIndex(x, y, ROLES.uiInk);
      }
    }
  }
  return pc;
}

export function buildPanel9SliceCanvas(): PixelCanvas {
  // 12x12 chamfered pixel box -> upscaled 2x = 24x24, slice 8px
  const pc = new PixelCanvas(12, 12, RAMPS.ui_papel);
  pc.rect(0, 0, 12, 12, ROLES.uiCream);
  pc.setIndex(0, 0, TRANSPARENT_INDEX);
  pc.setIndex(11, 0, TRANSPARENT_INDEX);
  pc.setIndex(0, 11, TRANSPARENT_INDEX);
  pc.setIndex(11, 11, TRANSPARENT_INDEX);

  // Outer plum-dark frame
  pc.line(1, 0, 10, 0, ROLES.uiInk);
  pc.line(1, 11, 10, 11, ROLES.uiInk);
  pc.line(0, 1, 0, 10, ROLES.uiInk);
  pc.line(11, 1, 11, 10, ROLES.uiInk);
  pc.setIndex(1, 1, ROLES.uiInk);
  pc.setIndex(10, 1, ROLES.uiInk);
  pc.setIndex(1, 10, ROLES.uiInk);
  pc.setIndex(10, 10, ROLES.uiInk);

  // Inner warm trim
  pc.line(2, 1, 9, 1, ROLES.uiIvory);
  pc.line(2, 10, 9, 10, ROLES.uiCreamDark);
  return pc;
}

export function buildCircleBtn9SliceCanvas(fillIdx: number = ROLES.uiCream): PixelCanvas {
  // 16x16 chamfered pixel octagon -> upscaled 2x = 32x32, slice 10px
  const pc = new PixelCanvas(16, 16, RAMPS.ui_papel);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const dx = Math.abs(x - 7.5);
      const dy = Math.abs(y - 7.5);
      if (dx + dy <= 10.6 && dx <= 7.5 && dy <= 7.5) {
        pc.setIndex(x, y, fillIdx);
      }
    }
  }
  if (fillIdx === ROLES.uiCream) {
    pc.line(4, 1, 11, 1, ROLES.uiIvory);
    pc.line(4, 14, 11, 14, ROLES.uiCreamDark);
  } else {
    pc.line(4, 1, 11, 1, ROLES.uiOrange);
    pc.line(4, 14, 11, 14, ROLES.uiTerracottaDark);
  }

  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      if (pc.getPx(x, y) === TRANSPARENT_INDEX) continue;
      const isEdge =
        x === 0 ||
        x === 15 ||
        y === 0 ||
        y === 15 ||
        pc.getPx(x - 1, y) === TRANSPARENT_INDEX ||
        pc.getPx(x + 1, y) === TRANSPARENT_INDEX ||
        pc.getPx(x, y - 1) === TRANSPARENT_INDEX ||
        pc.getPx(x, y + 1) === TRANSPARENT_INDEX;
      if (isEdge) pc.setIndex(x, y, ROLES.uiInk);
    }
  }
  return pc;
}

export function buildSpeechTailCanvas(): PixelCanvas {
  // 9x6 downward pixel speech tail -> upscaled 2x = 18x12
  const pc = new PixelCanvas(9, 6, RAMPS.ui_papel);
  for (let y = 0; y < 5; y++) {
    const hw = 4 - y;
    for (let x = 4 - hw; x <= 4 + hw; x++) {
      const isBorder = y > 0 && (x === 4 - hw || x === 4 + hw);
      pc.setIndex(x, y, isBorder ? ROLES.uiInk : ROLES.uiCream);
    }
  }
  pc.setIndex(4, 5, ROLES.uiInk);
  return pc;
}

export function buildTouchCircleCanvas(): PixelCanvas {
  // 32x32 pixel ring -> upscaled 2x = 64x64
  const pc = new PixelCanvas(32, 32, RAMPS.ui_papel);
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const d = Math.hypot(x - 15.5, y - 15.5);
      if (d >= 12.2 && d <= 14.0) {
        pc.setIndex(x, y, ROLES.uiCream);
      } else if (d > 14.0 && d <= 15.1) {
        pc.setIndex(x, y, ROLES.uiInk);
      }
    }
  }
  return pc;
}

export interface HudPixelArtAssets {
  logoUrl: string;
  logoW: number;
  logoH: number;
  pill9SliceUrl: string;
  panel9SliceUrl: string;
  circleBtn9SliceUrl: string;
  circleBtnActive9SliceUrl: string;
  speechTailUrl: string;
  touchCircleUrl: string;
}

export function generateHudPixelArt(): HudPixelArtAssets {
  const logo = buildAntlerLogoCanvas();
  return {
    logoUrl: logo.toDataURL(3),
    logoW: logo.width * 3,
    logoH: logo.height * 3,
    pill9SliceUrl: buildPill9SliceCanvas().toDataURL(2),
    panel9SliceUrl: buildPanel9SliceCanvas().toDataURL(2),
    circleBtn9SliceUrl: buildCircleBtn9SliceCanvas(ROLES.uiCream).toDataURL(2),
    circleBtnActive9SliceUrl: buildCircleBtn9SliceCanvas(ROLES.uiTerracotta).toDataURL(2),
    speechTailUrl: buildSpeechTailCanvas().toDataURL(2),
    touchCircleUrl: buildTouchCircleCanvas().toDataURL(2),
  };
}
