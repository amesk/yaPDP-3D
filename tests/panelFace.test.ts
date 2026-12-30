import assert from 'node:assert/strict';
import test from 'node:test';

/**
 * Faceplate texture regression tests. The texture is painted on a 2D canvas, so a
 * recording context captures every filled rectangle and lets us assert the panel
 * layout without a browser.
 */
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  style: string;
}

const rects: Rect[] = [];
const strokes: Rect[] = [];

function installRecordingCanvas(): void {
  const gradient = { addColorStop() {} };
  const context = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({ x, y, w, h, style: String(context.fillStyle) });
    },
    strokeRect(x: number, y: number, w: number, h: number) {
      strokes.push({ x, y, w, h, style: String(context.strokeStyle) });
    },
    fillText() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    closePath() {},
    fill() {},
    stroke() {},
    createRadialGradient: () => gradient,
    createLinearGradient: () => gradient,
  };
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => context }),
  };
}

installRecordingCanvas();
const {
  FACE_LED_V,
  FACE_REGISTER_RIGHT_U,
  LAMP_RADIUS_U,
  PANEL_FACE_W,
  SLOT_HALF_W_U,
  STATUS_LED_SPECS,
  createPDP11FaceplateTexture,
  getSrBitU,
} = await import('../src/pdp11/panelTextures');

/** Texture width used by createPDP11FaceplateTexture. */
const TEXTURE_W = 2048;
const TEXTURE_H = 786;

test('register border is the right edge of the least significant LED slot', () => {
  assert.ok(
    Math.abs(FACE_REGISTER_RIGHT_U - (getSrBitU(0) + SLOT_HALF_W_U)) < 1e-12,
    'register border must sit on the bit 0 slot edge',
  );
  // ~3.9 mm lens on a 448 mm faceplate; keeps the lamp/layout scale auditable.
  assert.ok(Math.abs(LAMP_RADIUS_U - 0.0039 / PANEL_FACE_W) < 1e-12);
});

test('addressing lamps end on the register border, not past it', () => {
  const topRow = STATUS_LED_SPECS.filter((spec) => spec.v === FACE_LED_V.topStatusRow);
  const addressing = topRow.filter((spec) =>
    spec.id === 'addr16' || spec.id === 'addr18' || spec.id === 'addr22',
  );
  assert.equal(addressing.length, 3, 'the 16 / 18 / 22 triple must exist');

  const last = addressing[addressing.length - 1];
  assert.ok(
    Math.abs(last.u + LAMP_RADIUS_U - FACE_REGISTER_RIGHT_U) < 1e-9,
    `rightmost addressing lamp ends at ${(last.u + LAMP_RADIUS_U).toFixed(4)}, want ${FACE_REGISTER_RIGHT_U.toFixed(4)}`,
  );
  for (const spec of topRow) {
    assert.ok(
      spec.u + LAMP_RADIUS_U <= FACE_REGISTER_RIGHT_U + 1e-9,
      `${spec.id} sticks past the register border`,
    );
  }
});

test('faceplate has no dark field right of the register bands', () => {
  rects.length = 0;
  strokes.length = 0;
  createPDP11FaceplateTexture(1);

  const borderX = FACE_REGISTER_RIGHT_U * TEXTURE_W;
  assert.ok(rects.length > 50, 'the faceplate painter must have drawn something');

  // Vertical spans of the two register bands (header bars plus their LED slots).
  const bandTop = (row: number) => (row - 0.088) * TEXTURE_H;
  const bandBottom = (row: number) => (row - 0.088 + 0.044 + 0.134) * TEXTURE_H;
  const bands: Array<[number, number]> = [
    [bandTop(FACE_LED_V.addrRow), bandBottom(FACE_LED_V.addrRow)],
    [bandTop(FACE_LED_V.dataRow), bandBottom(FACE_LED_V.dataRow)],
  ];
  // The selector matrices sit further right and are not part of the register.
  const matrixLeft = 0.72 * TEXTURE_W;

  for (const rect of rects) {
    if (rect.w >= TEXTURE_W - 1e-6) continue; // Full-canvas faceplate background.
    if (rect.w < 4) continue; // 2 px matte grain speckles cover the whole sheet.
    const inBand = bands.some(([y0, y1]) => rect.y < y1 && rect.y + rect.h > y0);
    if (!inBand || rect.x >= matrixLeft) continue;
    const right = rect.x + rect.w;
    assert.ok(
      right <= borderX + 1e-6,
      `fill ${rect.style} runs to ${right.toFixed(1)}px past the register border ${borderX.toFixed(1)}px`,
    );
  }
});

test('top status strip closes on the register border and groups DATA with ADDRESSING', () => {
  rects.length = 0;
  createPDP11FaceplateTexture(1);

  const statusTop = 0.155 * TEXTURE_H;
  const statusH = 0.130 * TEXTURE_H;
  const statusWindows = rects.filter(
    (rect) => Math.abs(rect.y - statusTop) < 1e-6 && Math.abs(rect.h - statusH) < 1e-6,
  );
  assert.equal(statusWindows.length, 4, 'the status strip is drawn as 4 separate windows');

  const findWindow = (id: string) => {
    const spec = STATUS_LED_SPECS.find((s) => s.id === id);
    assert.ok(spec, `missing status LED spec for ${id}`);
    const x = spec.u * TEXTURE_W;
    const win = statusWindows.find((rect) => x >= rect.x && x <= rect.x + rect.w);
    assert.ok(win, `${id} must sit inside a status window`);
    return { spec, win };
  };

  const modeGroup = ['user', 'sup', 'kernel'].map(findWindow);
  for (const entry of modeGroup) {
    assert.equal(entry.win, modeGroup[0].win, 'USER, SUPER, and KERNEL must share one window');
  }

  const addrGroup = ['dataMode', 'addr16', 'addr18', 'addr22'].map(findWindow);
  for (const entry of addrGroup) {
    assert.equal(entry.win, addrGroup[0].win, 'DATA, 16, 18, and 22 must share one window');
  }
  assert.notEqual(addrGroup[0].win, modeGroup[0].win, 'DATA must not be in the USER/SUPER/KERNEL window');
  assert.ok(
    addrGroup[0].spec.u < addrGroup[1].spec.u,
    'DATA must be placed to the left of ADDRESSING 16/18/22',
  );

  const rightMost = Math.max(...statusWindows.map((rect) => rect.x + rect.w));
  assert.ok(
    Math.abs(rightMost - FACE_REGISTER_RIGHT_U * TEXTURE_W) < 1e-6,
    `status strip ends at ${rightMost.toFixed(1)}px, want ${(FACE_REGISTER_RIGHT_U * TEXTURE_W).toFixed(1)}px`,
  );
});
