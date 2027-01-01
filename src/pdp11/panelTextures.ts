import * as THREE from 'three';
import { ControlSwitchId } from './pdp11Machine';

/**
 * Shared normalized layout coordinates for the authentic PDP-11/70 (KB11-C / KY11-LB) faceplate
 * matching the close-up reference photo (0..1 across width & height, v=0 at top, v=1 at bottom).
 */
export const PANEL_FACE_W = 0.448;
export const PANEL_FACE_H = 0.172;

/** Iconic white spacer paddle dividing Switch Register [21..0] from the 7 control switches */
export const SPACER_SWITCH_U = 0.720;

/**
 * Exact horizontal U coordinates for the 22 Switch Register paddles (bit 21 left .. bit 0 right)
 * Packed tightly edge-to-edge like real DEC sculpted keys!
 */
export function getSrBitU(bit: number): number {
  const idx = 21 - bit; // 0 = bit 21 (leftmost), 21 = bit 0
  return 0.045 + idx * 0.0306;
}

export function getDataBitU(bit: number): number {
  return getSrBitU(bit);
}

/**
 * Exact authentic DEC PDP-11/70 color grouping from the reference photo:
 * [21] = red | [20,19,18] = plum | [17,16,15] = red | [14,13,12] = plum |
 * [11,10,9] = red | [8,7,6] = plum | [5,4,3] = red | [2,1,0] = plum
 */
export function getSrBitColor(bit: number): 'red' | 'plum' {
  if (bit === 21) return 'red';
  const group = Math.floor(bit / 3); // 0..6
  return group % 2 === 1 ? 'red' : 'plum';
}

/** Right-side 7 control switch specs, ordered left to right after the white divider spacer */
export const CONTROL_SWITCH_SPECS: Array<{
  id: ControlSwitchId;
  label: string;
  subLabel?: string;
  color: 'red' | 'plum';
  u: number;
  legendColor: 'red' | 'plum' | 'split';
}> = [
  { id: 'LOAD_ADRS', label: 'LOAD', subLabel: 'ADRS', color: 'red', u: 0.753, legendColor: 'red' },
  { id: 'EXAM', label: 'EXAM', color: 'red', u: 0.784, legendColor: 'plum' },
  { id: 'DEP', label: 'DEP', color: 'plum', u: 0.815, legendColor: 'plum' },
  { id: 'CONT', label: 'CONT', color: 'red', u: 0.846, legendColor: 'plum' },
  { id: 'ENABLE_HALT', label: 'ENABLE', subLabel: 'HALT', color: 'plum', u: 0.877, legendColor: 'split' },
  { id: 'S_INST', label: 'S INST', subLabel: 'S BUS\nCYCLE', color: 'red', u: 0.908, legendColor: 'plum' },
  { id: 'START', label: 'START', color: 'red', u: 0.939, legendColor: 'red' },
];

export const FACE_LED_V = {
  topStatusRow: 0.228,
  addrRow: 0.365,
  dataRow: 0.625,
  parityRow: 0.625,
};

export const FACE_KNOB_UV = {
  keylock: { u: 0.064, v: 0.605 },
  addrSelect: { u: 0.922, v: 0.355 },
  dataSelect: { u: 0.922, v: 0.665 },
};

/** Half width of one register LED slot in faceplate U units (13.3 mm wide slot). */
export const SLOT_HALF_W_U = 0.0148;

/** Lamp lens radius in faceplate U units: the 3.9 mm lens of the Night Shift scan. */
export const LAMP_RADIUS_U = 0.0039 / PANEL_FACE_W;

/**
 * Right border of the switch register: the right edge of the least significant
 * (bit 0) LED slot. The Night Shift scan ends the register bands and the top
 * status strip on this line — nothing is printed to the right of it.
 */
export const FACE_REGISTER_RIGHT_U = getSrBitU(0) + SLOT_HALF_W_U;

/**
 * Top status lamps above the addressing field. The "16 / 18 / 22" triple is
 * pushed against the register border so its last lens ends exactly on the right
 * edge of the least significant address LED.
 */
const ADDRESSING_LED_U = FACE_REGISTER_RIGHT_U - LAMP_RADIUS_U;
const ADDRESSING_LED_PITCH_U = 0.023;

export interface StatusLedSpec {
  id: string;
  label: string;
  u: number;
  v: number;
  subLabel?: string;
  /** Optional window group background */
  amber?: boolean;
}

/** Authentic PDP-11/70 top status lamp strip + PARITY HIGH/LOW block */
export const STATUS_LED_SPECS: StatusLedSpec[] = [
  // Top strip above ADDRESS band (left-to-right exact order from reference!)
  { id: 'parErr', label: 'PAR', subLabel: 'ERR', u: 0.350, v: FACE_LED_V.topStatusRow, amber: true },
  { id: 'adrsErr', label: 'ADRS', subLabel: 'ERR', u: 0.381, v: FACE_LED_V.topStatusRow, amber: true },
  { id: 'run', label: 'RUN', u: 0.417, v: FACE_LED_V.topStatusRow },
  { id: 'pause', label: 'PAUSE', u: 0.449, v: FACE_LED_V.topStatusRow },
  { id: 'master', label: 'MASTER', u: 0.483, v: FACE_LED_V.topStatusRow },
  { id: 'user', label: 'USER', u: 0.517, v: FACE_LED_V.topStatusRow },
  { id: 'sup', label: 'SUPER', u: 0.549, v: FACE_LED_V.topStatusRow },
  { id: 'kernel', label: 'KERNEL', u: 0.583, v: FACE_LED_V.topStatusRow },
  { id: 'dataMode', label: 'DATA', u: 0.618, v: FACE_LED_V.topStatusRow },
  { id: 'addr16', label: '16', u: ADDRESSING_LED_U - 2 * ADDRESSING_LED_PITCH_U, v: FACE_LED_V.topStatusRow },
  { id: 'addr18', label: '18', u: ADDRESSING_LED_U - ADDRESSING_LED_PITCH_U, v: FACE_LED_V.topStatusRow },
  { id: 'addr22', label: '22', u: ADDRESSING_LED_U, v: FACE_LED_V.topStatusRow },
  // PARITY HIGH / LOW block beside keylock
  { id: 'parHigh', label: 'HIGH', u: 0.132, v: FACE_LED_V.parityRow, amber: true },
  { id: 'parLow', label: 'LOW', u: 0.163, v: FACE_LED_V.parityRow, amber: true },
];

/** Right-side illuminated selector matrix indicators aligned next to the two black fluted knobs */
export const ADDR_MATRIX_SPECS = [
  { key: 'USER_D', label: 'USER D', u: 0.785, v: 0.252 },
  { key: 'USER_I', label: 'USER I', u: 0.855, v: 0.252 },
  { key: 'SUP_D', label: 'SUPER D', u: 0.785, v: 0.312 },
  { key: 'SUP_I', label: 'SUPER I', u: 0.855, v: 0.312 },
  { key: 'KER_D', label: 'KERNEL D', u: 0.785, v: 0.372 },
  { key: 'KER_I', label: 'KERNEL I', u: 0.855, v: 0.372 },
  { key: 'CONS_PHY', label: 'CONS PHY', u: 0.785, v: 0.432 },
  { key: 'PROG_PHY', label: 'PROG PHY', u: 0.855, v: 0.432 },
];

export const DATA_MATRIX_SPECS = [
  { key: 'DATA_PATHS', label: 'DATA\nPATHS', u: 0.785, v: 0.618 },
  { key: 'MU_ADRS', label: 'μ ADRS\nFPP/CPU', u: 0.855, v: 0.618 },
  { key: 'BUS_REG', label: 'BUS REG', u: 0.785, v: 0.706 },
  { key: 'DISPLAY_REG', label: 'DISPLAY\nREGISTER', u: 0.855, v: 0.706 },
];

export function uvToFaceXY(u: number, v: number): [number, number] {
  return [(u - 0.5) * PANEL_FACE_W, (0.5 - v) * PANEL_FACE_H];
}

/** Fine tactile matte pebble grain texture for molded DEC bezels, faceplates & switches */
export function createMatteGrainBumpTexture(seedInit = 117033, repeat = 4): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  let seed = seedInit;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 16000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = Math.floor(96 + rand() * 68);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 1.5, 1.5);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  return tex;
}

/** Embossed recessed cream/putty `digital` logo badge for the upper-left outer bezel */
export function createBezelDigitalBadgeTexture(maxAniso: number): THREE.CanvasTexture {
  const W = 512;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d4d0c6';
  ctx.fillRect(0, 0, W, H);

  const letters = 'digital';
  const boxW = 62;
  const gap = 8;
  const startX = (W - (letters.length * boxW + (letters.length - 1) * gap)) / 2;
  for (let i = 0; i < letters.length; i++) {
    const bx = startX + i * (boxW + gap);
    ctx.strokeStyle = '#9a968d';
    ctx.lineWidth = 4;
    ctx.strokeRect(bx, 18, boxW, 92);
    ctx.fillStyle = '#8b877e';
    ctx.font = '600 64px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letters[i], bx + boxW / 2, 66);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function drawRoundedTopRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}

export function createPDP11FaceplateTexture(maxAniso: number): THREE.CanvasTexture {
  const W = 2048;
  const H = 786;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  // Matte deep warm charcoal-plum background matching the real PDP-11/70 reference photo
  ctx.fillStyle = '#251c20';
  ctx.fillRect(0, 0, W, H);

  // Subtle matte frosted micro-grain directly on faceplate albedo
  let seed = 117070;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 24000; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const bright = rand() > 0.5;
    ctx.fillStyle = bright ? 'rgba(255,244,246,0.018)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(x, y, 2, 2);
  }

  const BRIGHT_RED = '#d12645';
  const DEEP_PLUM = '#7f2141';
  const DARK_WINDOW = '#120d10';
  const CREAM_INK = '#f2ede6';

  // --- 1. Top-Left `pdp11/70` Signature Wordmark (inside dark faceplate!) ---
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = CREAM_INK;
  ctx.font = '700 84px "DM Sans", sans-serif';
  ctx.fillText('pdp', 0.042 * W, 0.148 * H);
  ctx.font = '400 82px "DM Sans", sans-serif';
  ctx.fillText('11/70', 0.114 * W, 0.148 * H);

  // --- 2. Top Status Lamp Strip (exact boxes: PAR/ADRS ERR | RUN/PAUSE/MASTER | USER/SUPER/KERNEL | DATA / ADDRESSING 16 18 22) ---
  const statusWindowY = 0.155 * H;
  const statusWindowH = 0.130 * H;

  const drawStatusBox = (x0U: number, x1U: number) => {
    ctx.fillStyle = DARK_WINDOW;
    ctx.fillRect(x0U * W, statusWindowY, (x1U - x0U) * W, statusWindowH);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x0U * W, statusWindowY, (x1U - x0U) * W, statusWindowH);
  };

  drawStatusBox(0.334, 0.398);
  drawStatusBox(0.400, 0.500);
  drawStatusBox(0.502, 0.600);
  // DATA shares the rightmost window with ADDRESSING 16/18/22, closing on the bit 0 border.
  drawStatusBox(0.602, FACE_REGISTER_RIGHT_U);

  // Header label "ADDRESSING" above 16 · 18 · 22
  ctx.textAlign = 'center';
  ctx.fillStyle = CREAM_INK;
  ctx.font = '700 13px "DM Sans", sans-serif';
  ctx.fillText('ADDRESSING', ((0.636 + FACE_REGISTER_RIGHT_U) / 2) * W, statusWindowY + 14);

  STATUS_LED_SPECS.forEach((spec) => {
    if (spec.id === 'parHigh' || spec.id === 'parLow') return;
    const x = spec.u * W;
    const yLabel = spec.id === 'addr16' || spec.id === 'addr18' || spec.id === 'addr22'
      ? statusWindowY + 30
      : statusWindowY + 18;
    ctx.fillStyle = CREAM_INK;
    ctx.font = '700 13px "DM Sans", sans-serif';
    ctx.fillText(spec.label, x, yLabel);
    if (spec.subLabel) {
      ctx.fillText(spec.subLabel, x, yLabel + 14);
    }
  });

  // --- 3. Address & Data Register Bands (colored triad header bars + dark smoked slots) ---
  // Both bands stop on the bit 0 column: the scan has no extra field, title bar or
  // blank cavity to the right of the least significant LED.
  const drawRegisterBand = (hiBit: number, loBit: number, rowCenterV: number) => {
    const barY = (rowCenterV - 0.088) * H;
    const barH = 0.044 * H;
    const slotY = barY + barH;
    const slotH = 0.134 * H;
    const slotHalfW = SLOT_HALF_W_U * W;

    // Octal grouping bars
    const groups: Array<[number, number, 'red' | 'plum']> =
      hiBit === 21
        ? [
            [21, 21, 'red'],
            [20, 18, 'plum'],
            [17, 15, 'red'],
            [14, 12, 'plum'],
            [11, 9, 'red'],
            [8, 6, 'plum'],
            [5, 3, 'red'],
            [2, 0, 'plum'],
          ]
        : [
            [15, 15, 'red'],
            [14, 12, 'plum'],
            [11, 9, 'red'],
            [8, 6, 'plum'],
            [5, 3, 'red'],
            [2, 0, 'plum'],
          ];

    groups.forEach(([hi, lo, col]) => {
      const gx0 = getSrBitU(hi) * W - slotHalfW;
      const gx1 = getSrBitU(lo) * W + slotHalfW;
      ctx.fillStyle = col === 'red' ? BRIGHT_RED : DEEP_PLUM;
      ctx.fillRect(gx0, barY, gx1 - gx0 - 2, barH);
    });

    // Individual vertical smoked dark indicator slots under each header bit
    for (let bit = hiBit; bit >= loBit; bit--) {
      const bx = getSrBitU(bit) * W - slotHalfW;
      ctx.fillStyle = DARK_WINDOW;
      ctx.fillRect(bx + 1, slotY, slotHalfW * 2 - 2, slotH);
    }
  };

  drawRegisterBand(21, 0, FACE_LED_V.addrRow);
  drawRegisterBand(15, 0, FACE_LED_V.dataRow);

  // --- 4. Keylock Ring Markings (POWER / LOCK / OFF) ---
  const kx = FACE_KNOB_UV.keylock.u * W;
  const ky = FACE_KNOB_UV.keylock.v * H;
  ctx.textAlign = 'center';
  ctx.fillStyle = CREAM_INK;
  ctx.font = '700 13px "DM Sans", sans-serif';
  ctx.fillText('POWER', kx - 26, ky - 56);
  ctx.fillText('LOCK', kx + 28, ky - 56);
  ctx.fillText('OFF', kx, ky + 56);

  // --- 5. PARITY HIGH / LOW Block ---
  const px0 = 0.114 * W;
  const py0 = 0.518 * H;
  ctx.fillStyle = CREAM_INK;
  ctx.font = '700 15px "DM Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PARITY', 0.1475 * W, py0);
  ctx.font = '700 13px "DM Sans", sans-serif';
  ctx.fillText('HIGH', 0.132 * W, py0 + 22);
  ctx.fillText('LOW', 0.163 * W, py0 + 22);
  ctx.fillStyle = DARK_WINDOW;
  ctx.fillRect(px0, py0 + 34, 0.067 * W, 0.148 * H);

  // --- 6. Right-Side Selector Word Matrices (ADDR SELECT & DATA SELECT — NOT round tick dials!) ---
  const drawWordMatrixBox = (y0V: number, y1V: number) => {
    ctx.fillStyle = '#181215';
    ctx.fillRect(0.736 * W, y0V * H, 0.228 * W, (y1V - y0V) * H);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0.736 * W, y0V * H, 0.228 * W, (y1V - y0V) * H);
  };

  drawWordMatrixBox(0.205, 0.485);
  drawWordMatrixBox(0.555, 0.770);

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(242,237,230,0.82)';
  ctx.font = '700 15px "DM Sans", sans-serif';
  ADDR_MATRIX_SPECS.forEach((m) => {
    ctx.fillText(m.label, m.u * W, m.v * H);
  });

  DATA_MATRIX_SPECS.forEach((m) => {
    const lines = m.label.split('\n');
    const base = m.v * H - (lines.length > 1 ? 8 : 0);
    lines.forEach((line, i) => {
      ctx.fillText(line, m.u * W, base + i * 17);
    });
  });

  // --- 7. Bottom Rounded-Top Colored Number Legend Tiles (21..0) ---
  const tileY = 0.858 * H;
  const tileH = 0.105 * H;
  const tileW = 0.0278 * W;

  for (let bit = 21; bit >= 0; bit--) {
    const cx = getSrBitU(bit) * W;
    const isRed = getSrBitColor(bit) === 'red';
    ctx.fillStyle = isRed ? BRIGHT_RED : DEEP_PLUM;
    drawRoundedTopRect(ctx, cx - tileW / 2, tileY, tileW, tileH, 9);
    ctx.fill();

    ctx.fillStyle = CREAM_INK;
    ctx.font = '700 22px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(bit), cx, tileY + tileH * 0.56);
  }

  // Right-side 7 Control Switch Legend Tiles
  CONTROL_SWITCH_SPECS.forEach((sw) => {
    const cx = sw.u * W;
    if (sw.legendColor === 'split') {
      // Split ENABLE (bright red top) / HALT (plum bottom)
      ctx.fillStyle = BRIGHT_RED;
      drawRoundedTopRect(ctx, cx - tileW / 2, tileY, tileW, tileH * 0.5, 8);
      ctx.fill();
      ctx.fillStyle = DEEP_PLUM;
      ctx.fillRect(cx - tileW / 2, tileY + tileH * 0.5, tileW, tileH * 0.5);

      ctx.fillStyle = CREAM_INK;
      ctx.font = '700 11px "DM Sans", sans-serif';
      ctx.fillText('ENABLE', cx, tileY + tileH * 0.27);
      ctx.fillText('HALT', cx, tileY + tileH * 0.76);
    } else {
      ctx.fillStyle = sw.legendColor === 'red' ? BRIGHT_RED : DEEP_PLUM;
      drawRoundedTopRect(ctx, cx - tileW / 2, tileY, tileW, tileH, 8);
      ctx.fill();

      ctx.fillStyle = CREAM_INK;
      if (sw.subLabel) {
        const subLines = sw.subLabel.split('\n');
        ctx.font = '700 10px "DM Sans", sans-serif';
        ctx.fillText(sw.label, cx, tileY + tileH * 0.30);
        subLines.forEach((ln, li) => {
          ctx.fillText(ln, cx, tileY + tileH * (0.58 + li * 0.21));
        });
      } else {
        ctx.font = '700 12px "DM Sans", sans-serif';
        ctx.fillText(sw.label, cx, tileY + tileH * 0.55);
      }
    }
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

/** Authentic DEC H960 crimson-magenta top marquee header */
export function createDECHeaderTexture(
  baySubtitle: string,
  maxAniso: number,
  showBrand = true,
): THREE.CanvasTexture {
  const W = 1024;
  const H = 192;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#c73a62');
  grad.addColorStop(0.55, '#b62a50');
  grad.addColorStop(1, '#7f1f3d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#f2e8dc';
  ctx.fillRect(0, 0, W, 8);
  ctx.fillRect(0, H - 10, W, 10);

  if (showBrand) {
    const letters = 'digital';
    for (let i = 0; i < letters.length; i++) {
      const bx = 54 + i * 42;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.strokeRect(bx, 42, 36, 54);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 38px "DM Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(letters[i], bx + 18, 70);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 62px "DM Sans", sans-serif';
    ctx.fillText('pdp11/70', 402, 70);

    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '500 20px "DM Sans", sans-serif';
    ctx.fillText('digital equipment corporation  ·  maynard massachusetts', 54, 132);
  } else {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = '600 34px "DM Sans", sans-serif';
    ctx.fillText(baySubtitle, W - 48, 86);
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.font = '500 18px "IBM Plex Mono", monospace';
    ctx.fillText('H960 CABINET SYSTEM', W - 48, 132);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/** DEC dark charcoal pebble / crinkle enamel finish + bump map */
export function createCrinkleTextures(): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const cc = document.createElement('canvas');
  const bc = document.createElement('canvas');
  cc.width = bc.width = size;
  cc.height = bc.height = size;
  const cctx = cc.getContext('2d')!;
  const bctx = bc.getContext('2d')!;

  cctx.fillStyle = '#252629';
  cctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  let seed = 117000;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.8 + rand() * 1.4;
    const v = rand();
    cctx.fillStyle = v > 0.5 ? 'rgba(255,252,248,0.035)' : 'rgba(0,0,0,0.12)';
    cctx.fillRect(x, y, r, r);

    const b = Math.floor(85 + v * 90);
    bctx.fillStyle = `rgb(${b},${b},${b})`;
    bctx.fillRect(x, y, r, r);
  }

  const colorMap = new THREE.CanvasTexture(cc);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(2, 2);

  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);

  return { colorMap, bumpMap };
}

/**
 * Raised-floor tile albedo texture: authentic 1970s / Soviet computing-center
 * light grey-beige anti-static HPL terrazzo panels (2x2 tiles per repeat,
 * matching roomFloorGrilles alignment), dark vinyl edge trims and subtle
 * per-tile shade variation.
 */
export function createServerFloorTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 1024;
  const tile = size / 2;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  let seed = 701170;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Subtle shade variation across the 4 removable panels in each repeat block.
  const panelTones = ['#9a9b93', '#92948e', '#96968d', '#8f928d'];
  for (let ty = 0; ty < 2; ty += 1) {
    for (let tx = 0; tx < 2; tx += 1) {
      const x0 = tx * tile;
      const y0 = ty * tile;
      ctx.fillStyle = panelTones[ty * 2 + tx];
      ctx.fillRect(x0, y0, tile, tile);

      // Faint inner vignette so each removable panel seats into its trim frame.
      const g = ctx.createRadialGradient(
        x0 + tile * 0.5,
        y0 + tile * 0.5,
        tile * 0.25,
        x0 + tile * 0.5,
        y0 + tile * 0.5,
        tile * 0.72,
      );
      g.addColorStop(0, 'rgba(255,253,246,0.06)');
      g.addColorStop(1, 'rgba(28,32,36,0.11)');
      ctx.fillStyle = g;
      ctx.fillRect(x0, y0, tile, tile);
    }
  }

  // Broad mottled HPL / linoleum variation (soft mineral patches).
  for (let i = 0; i < 420; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 8 + rand() * 24;
    ctx.fillStyle =
      rand() < 0.5 ? 'rgba(235,232,222,0.045)' : 'rgba(58,60,56,0.045)';
    ctx.fillRect(x - r * 0.5, y - r * 0.5, r, r);
  }

  // Layered anti-static terrazzo / quartz speckle characteristic of classic
  // computing-center floor tiles.
  for (let i = 0; i < 28000; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const s = 1 + rand() * 3.0;
    const v = rand();
    if (v < 0.34) {
      ctx.fillStyle = 'rgba(238,236,228,0.22)';
    } else if (v < 0.62) {
      ctx.fillStyle = 'rgba(52,55,58,0.22)';
    } else if (v < 0.84) {
      ctx.fillStyle = 'rgba(136,126,112,0.18)';
    } else {
      ctx.fillStyle = 'rgba(24,26,29,0.26)';
    }
    ctx.fillRect(x, y, s, s * (0.7 + rand() * 0.6));
  }

  // Crisp bevel highlights, dark neoprene/vinyl trim frames, and recessed joints
  // strictly aligned to the 2x2 grid (tile boundaries at 0, size/2, size).
  for (let ty = 0; ty < 2; ty += 1) {
    for (let tx = 0; tx < 2; tx += 1) {
      const x0 = tx * tile;
      const y0 = ty * tile;

      // Subtle inner chamfer catch-line around the tile face.
      ctx.strokeStyle = 'rgba(238,236,226,0.28)';
      ctx.lineWidth = 3;
      ctx.strokeRect(x0 + 8.5, y0 + 8.5, tile - 17, tile - 17);

      // Dark vinyl/neoprene perimeter trim framing each removable panel.
      ctx.strokeStyle = 'rgba(34,37,42,0.88)';
      ctx.lineWidth = 6;
      ctx.strokeRect(x0 + 4.5, y0 + 4.5, tile - 9, tile - 9);

      // Deep shadowed gap between neighbouring tiles.
      ctx.strokeStyle = 'rgba(10,12,15,0.96)';
      ctx.lineWidth = 4;
      ctx.strokeRect(x0, y0, tile, tile);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(12, 12);
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Matching tangent-space normal map for the 2x2 raised-floor tile texture:
 * deep recessed joints, slightly sunken neoprene edge trims, chamfered lips,
 * subtle per-tile height variance, and pebbled HPL surface micro-relief.
 */
export function createServerFloorNormalTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 512;
  const tile = size / 2;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  if (ctx && typeof ctx.createImageData === 'function') {
    const height = new Float32Array(size * size);

    // Deterministic hash noise for seamless pebbled anti-static grain.
    const hash = (ix: number, iy: number): number => {
      let n = (ix * 374761393 + iy * 668265263) ^ 0x5bf03635;
      n = (n ^ (n >>> 13)) * 1274126177;
      return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    };

    const panelHeights = [0.0, -0.06, 0.04, -0.02];
    for (let y = 0; y < size; y += 1) {
      const ty = Math.floor(y / tile);
      const ly = y - ty * tile;
      const dy = Math.min(ly, tile - 1 - ly);
      for (let x = 0; x < size; x += 1) {
        const tx = Math.floor(x / tile);
        const lx = x - tx * tile;
        const dx = Math.min(lx, tile - 1 - lx);
        const edge = Math.min(dx, dy);

        let h = 1.0 + panelHeights[ty * 2 + tx];
        if (edge < 1.5) {
          h = 0.0; // deep open seam between tiles
        } else if (edge < 4.5) {
          h = 0.42; // recessed neoprene/vinyl trim band
        } else if (edge < 7.5) {
          const t = (edge - 4.5) / 3.0;
          h = 0.42 + t * (0.58 + panelHeights[ty * 2 + tx]); // crisp chamfer lip
        }

        // Two-octave pebble relief (stronger on the panel face than in the seam).
        const fine = (hash(x, y) - 0.5) * 0.16;
        const coarse = (hash(x >> 1, y >> 1) - 0.5) * 0.14;
        const faceMask = edge < 4.5 ? 0.15 : 1.0;
        height[y * size + x] = h + (fine + coarse) * faceMask;
      }
    }

    const img = ctx.createImageData(size, size);
    const strength = 2.6;
    for (let y = 0; y < size; y += 1) {
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      for (let x = 0; x < size; x += 1) {
        const xm = (x - 1 + size) % size;
        const xp = (x + 1) % size;
        const dX = (height[y * size + xp] - height[y * size + xm]) * strength;
        const dY = (height[yp * size + x] - height[ym * size + x]) * strength;
        const nx = -dX;
        const ny = -dY;
        const nz = 1.0;
        const inv = 1.0 / Math.hypot(nx, ny, nz);
        const idx = (y * size + x) * 4;
        img.data[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
        img.data[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
        img.data[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(12, 12);
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * 600 mm fissured mineral-fibre lay-in ceiling tile (Night Shift Watch palette).
 * Mapped 0..1 per tile, so the shadowed lay-in edge lands on every tile border.
 */
export function createAcousticTileTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#cfc9ba';
  ctx.fillRect(0, 0, size, size);

  let seed = 600600;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Mineral wool pits.
  for (let i = 0; i < 2600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const s = 0.8 + rand() * 1.8;
    ctx.fillStyle = rand() < 0.5 ? 'rgba(120,112,96,0.16)' : 'rgba(246,242,230,0.16)';
    ctx.fillRect(x, y, s, s);
  }

  // Classic needle fissures across the tile face.
  ctx.lineCap = 'round';
  for (let i = 0; i < 260; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 4 + rand() * 11;
    const ang = rand() * Math.PI;
    ctx.strokeStyle = rand() < 0.6 ? 'rgba(112,104,88,0.20)' : 'rgba(250,247,236,0.22)';
    ctx.lineWidth = 0.8 + rand() * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  // Shadow gap where the tile rests on the T-bar grid.
  ctx.strokeStyle = 'rgba(88,80,66,0.24)';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, size - 6, size - 6);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

/** Opal prismatic diffuser of a recessed 1200 x 600 fluorescent troffer (2:1, like the fixture) */
export function createTrofferDiffuserTexture(maxAniso: number): THREE.CanvasTexture {
  const width = 192;
  const height = 96;
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;

  const glow = ctx.createRadialGradient(
    width / 2,
    height / 2,
    6,
    width / 2,
    height / 2,
    width * 0.62,
  );
  glow.addColorStop(0, '#fffdf2');
  glow.addColorStop(0.62, '#f6f1e2');
  glow.addColorStop(1, '#ddd8c8');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Prismatic micro-louvre pattern.
  ctx.strokeStyle = 'rgba(168,178,188,0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= width; x += 8) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, height);
  }
  for (let y = 0; y <= height; y += 8) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(width, y + 0.5);
  }
  ctx.stroke();

  // Frame lip shadow inside the troffer opening.
  ctx.strokeStyle = 'rgba(96,92,80,0.34)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, width - 4, height - 4);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

/** Museum-accurate RK05 DECpack lower control strip (matches image_9ca7cb73.png & image_ebcca795.png) */
export function createRK05LabelTexture(unitIndex: number, maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 224;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, 1024, 224);
  ctx.strokeStyle = '#d4cec2';
  ctx.lineWidth = 5;
  ctx.strokeRect(5, 5, 1014, 214);

  // Authentic `decpack` white outlined badge on left
  ctx.strokeStyle = '#e8e4da';
  ctx.lineWidth = 3;
  ctx.strokeRect(32, 28, 220, 60);
  ctx.fillStyle = '#f0ece2';
  ctx.font = '700 36px "DM Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('decpack', 142, 58);

  ctx.fillStyle = '#b9b4aa';
  ctx.font = '600 22px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`RK05  UNIT ${unitIndex}`, 34, 114);

  // Clean dark recessed backing slot behind the real 3D louvered air intake grille.
  ctx.fillStyle = '#090a0d';
  ctx.fillRect(28, 146, 968, 56);
  ctx.strokeStyle = '#6f747d';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 146, 968, 56);

  // Subtle framed bezel recess around the right-side 2x4 illuminated button matrix.
  ctx.fillStyle = '#0e0f13';
  ctx.fillRect(706, 14, 280, 118);
  ctx.strokeStyle = '#5a5e66';
  ctx.lineWidth = 2;
  ctx.strokeRect(706, 14, 280, 118);

  // Right-side 2x4 button matrix fallback labels (aligned under real 3D backlit caps).
  const labels = ['PWR', 'RDY', 'ON CYL', 'WT PRT', 'LOAD', 'WT', 'RD', 'FAULT'];
  labels.forEach((lbl, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const bx = 716 + col * 68;
    const by = 24 + row * 56;
    ctx.fillStyle = '#181a1f';
    ctx.fillRect(bx, by, 56, 42);
    ctx.strokeStyle = '#2e3138';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, 56, 42);
    ctx.fillStyle = '#9aa0a8';
    ctx.font = '700 11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(lbl, bx + 28, by + 22);
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/** Crisp TU56 dual DECtape upper switch strip decal (matches image_5f136d3a.png) */
export function createTU56HeaderTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1b1c20';
  ctx.fillRect(0, 0, 1024, 128);
  ctx.strokeStyle = '#c8c3b8';
  ctx.lineWidth = 3;
  ctx.strokeRect(3, 3, 1018, 122);

  // Center divider between drive 5 and drive 6
  ctx.fillStyle = '#33353b';
  ctx.fillRect(508, 0, 8, 128);

  for (let side = 0; side < 2; side++) {
    const ox = side * 512;
    ctx.strokeStyle = '#6c7078';
    ctx.lineWidth = 2;
    ctx.strokeRect(ox + 28, 18, 456, 92);

    ctx.fillStyle = '#ebe6da';
    ctx.font = '700 18px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('WRITE', ox + 48, 46);
    ctx.fillText('LOCK', ox + 48, 86);

    ctx.textAlign = 'center';
    ctx.fillText('REMOTE', ox + 256, 46);
    ctx.fillText('LOCAL', ox + 256, 86);

    ctx.textAlign = 'right';
    ctx.fillText('FWD', ox + 464, 46);
    ctx.fillText('REV', ox + 464, 86);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/** Authentic dark-slate recessed RL02 horizontal control fascia decal with `digital RL02` branding. */
export function createRL02FaceTexture(maxAniso: number, unitIndex = 0): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 152;
  const ctx = c.getContext('2d')!;

  // Dark brushed graphite fascia sitting inset between the putty-cream upper & lower panels.
  ctx.fillStyle = '#23252a';
  ctx.fillRect(0, 0, 1024, 152);
  ctx.strokeStyle = '#3c4048';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 1020, 148);

  // Subtle horizontal accent rule across the strip.
  ctx.fillStyle = '#474c56';
  ctx.fillRect(26, 124, 972, 3);

  // Classic DEC `digital` white block logo on left.
  const letters = 'digital';
  for (let i = 0; i < letters.length; i++) {
    const bx = 36 + i * 32;
    ctx.fillStyle = '#e8e4da';
    ctx.fillRect(bx, 46, 27, 40);
    ctx.fillStyle = '#181a1e';
    ctx.font = '700 26px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letters[i], bx + 13.5, 67);
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f0ece2';
  ctx.font = '700 40px "DM Sans", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('RL02', 284, 67);

  ctx.fillStyle = '#b4b9c2';
  ctx.font = '600 20px "IBM Plex Mono", monospace';
  ctx.fillText(`UNIT ${unitIndex}`, 396, 68);

  // Subtle dark recessed bezel framing the right-side 4-button illuminated status cluster.
  ctx.fillStyle = '#14161a';
  ctx.fillRect(682, 24, 304, 88);
  ctx.strokeStyle = '#5a606b';
  ctx.lineWidth = 3;
  ctx.strokeRect(682, 24, 304, 88);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/** TE16 / TU10 vertical operator control strip backing decal with recessed wells for 3D buttons */
export function createTE16StatusTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 768;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1e2025';
  ctx.fillRect(0, 0, 128, 768);
  ctx.strokeStyle = '#5c626d';
  ctx.lineWidth = 3;
  ctx.strokeRect(3, 3, 122, 762);

  // Subtle divider line beneath micro-header
  ctx.fillStyle = '#b4b9c2';
  ctx.font = '700 13px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CONTROL', 64, 24);
  ctx.fillStyle = '#474c56';
  ctx.fillRect(16, 36, 96, 2);

  // Dark molded button wells matching the 8 3D backlit caps (no painted duplicate legends)
  for (let idx = 0; idx < 8; idx++) {
    const y = 44 + idx * 84;
    ctx.fillStyle = '#101215';
    ctx.fillRect(22, y - 4, 84, 60);
    ctx.strokeStyle = '#383d46';
    ctx.lineWidth = 2;
    ctx.strokeRect(22, y - 4, 84, 60);
  }

  // Lower subtle accent bar
  ctx.fillStyle = '#474c56';
  ctx.fillRect(16, 718, 96, 2);
  ctx.fillStyle = '#8b9099';
  ctx.font = '600 11px "IBM Plex Mono", monospace';
  ctx.fillText('800/1600', 64, 738);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/** Crisp dark-graphite TE16 top eyebrow badge matching the DEC RL02 decal style */
export function createTE16EyebrowTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 112;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#1f2126';
  ctx.fillRect(0, 0, 1024, 112);
  ctx.strokeStyle = '#3c4048';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 1020, 108);

  // Classic DEC white block logo
  const letters = 'digital';
  for (let i = 0; i < letters.length; i++) {
    const bx = 30 + i * 31;
    ctx.fillStyle = '#e8e4da';
    ctx.fillRect(bx, 34, 26, 40);
    ctx.fillStyle = '#181a1e';
    ctx.font = '700 25px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letters[i], bx + 13, 55);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f0ece2';
  ctx.font = '700 38px "DM Sans", sans-serif';
  ctx.fillText('TE16', 274, 56);

  ctx.fillStyle = '#9fa5af';
  ctx.font = '600 18px "IBM Plex Mono", monospace';
  ctx.fillText('9-TRACK MAGTAPE TRANSPORT', 392, 57);

  ctx.fillStyle = '#474c56';
  ctx.fillRect(26, 92, 972, 3);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/** Dark-graphite decal for the rackmount PC11 (PTR11 optical reader + PTP11 punch) unit */
export function createPTR11FaceTexture(maxAniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#202227';
  ctx.fillRect(0, 0, 1024, 512);
  ctx.strokeStyle = '#474c56';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 1016, 504);

  // Top brand strip
  const letters = 'digital';
  for (let i = 0; i < letters.length; i++) {
    const bx = 34 + i * 30;
    ctx.fillStyle = '#e8e4da';
    ctx.fillRect(bx, 28, 25, 38);
    ctx.fillStyle = '#181a1e';
    ctx.font = '700 24px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letters[i], bx + 12.5, 48);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f0ece2';
  ctx.font = '700 36px "DM Sans", sans-serif';
  ctx.fillText('PC11', 268, 48);
  ctx.fillStyle = '#9fa5af';
  ctx.font = '600 18px "IBM Plex Mono", monospace';
  ctx.fillText('PTR11 / PTP11  HIGH-SPEED PAPER TAPE', 384, 49);

  ctx.fillStyle = '#4a505a';
  ctx.fillRect(28, 86, 968, 3);

  // Section divider between reader (left) and punch (right)
  ctx.fillStyle = '#383d46';
  ctx.fillRect(546, 104, 3, 378);

  ctx.fillStyle = '#c8c4b8';
  ctx.font = '700 20px "IBM Plex Mono", monospace';
  ctx.fillText('OPTICAL READER', 44, 120);
  ctx.fillText('TAPE PUNCH', 580, 120);

  // Subtle recessed dark bezel framing the 4-button status cluster (bottom right)
  ctx.fillStyle = '#121418';
  ctx.fillRect(584, 358, 396, 102);
  ctx.strokeStyle = '#5a606b';
  ctx.lineWidth = 3;
  ctx.strokeRect(584, 358, 396, 102);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/** Dark-slate recessed fascia decal for DEC RA81 456 MB MSCP disk drive */
export function createRA81FaceTexture(maxAniso: number, unitIndex = 0): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 176;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#22242a';
  ctx.fillRect(0, 0, 1024, 176);
  ctx.strokeStyle = '#424752';
  ctx.lineWidth = 3;
  ctx.strokeRect(3, 3, 1018, 170);

  const letters = 'digital';
  for (let i = 0; i < letters.length; i++) {
    const bx = 34 + i * 32;
    ctx.fillStyle = '#e8e4da';
    ctx.fillRect(bx, 50, 27, 42);
    ctx.fillStyle = '#181a1e';
    ctx.font = '700 26px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letters[i], bx + 13.5, 72);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f0ece2';
  ctx.font = '700 44px "DM Sans", sans-serif';
  ctx.fillText('RA81', 284, 72);
  ctx.fillStyle = '#b4b9c2';
  ctx.font = '600 18px "IBM Plex Mono", monospace';
  ctx.fillText(`456 MB MSCP · UNIT ${unitIndex}`, 34, 128);

  // Subtle dark bezel well for the 4-button right-side operator cluster
  ctx.fillStyle = '#121418';
  ctx.fillRect(654, 34, 336, 104);
  ctx.strokeStyle = '#5a606b';
  ctx.lineWidth = 3;
  ctx.strokeRect(654, 34, 336, 104);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/** Crisp dark-graphite front control bezel decal for freestanding DEC RP06 disk drives */
export function createRP06ControlTexture(maxAniso: number, unitIndex = 0): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 192;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#1f2228';
  ctx.fillRect(0, 0, 1024, 192);
  ctx.strokeStyle = '#474c56';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, 1018, 186);

  // Accent bar in DEC slate-blue echoing the RP06 Massbus trim
  ctx.fillStyle = '#3b6ca8';
  ctx.fillRect(24, 148, 976, 8);

  const letters = 'digital';
  for (let i = 0; i < letters.length; i++) {
    const bx = 34 + i * 31;
    ctx.fillStyle = '#e8e4da';
    ctx.fillRect(bx, 42, 26, 40);
    ctx.fillStyle = '#181a1e';
    ctx.font = '700 25px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(letters[i], bx + 13, 63);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f0ece2';
  ctx.font = '700 46px "DM Sans", sans-serif';
  ctx.fillText('RP06', 274, 64);

  ctx.fillStyle = '#b8bec7';
  ctx.font = '600 20px "IBM Plex Mono", monospace';
  ctx.fillText(`MASSBUS DISK DRIVE · UNIT ${unitIndex} · 176 MB`, 34, 118);

  // Button bezel recess
  ctx.fillStyle = '#101216';
  ctx.fillRect(646, 30, 344, 102);
  ctx.strokeStyle = '#5c626d';
  ctx.lineWidth = 3;
  ctx.strokeRect(646, 30, 344, 102);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/** Radial soft contact shadow grounding texture */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.49,
  );
  grad.addColorStop(0, 'rgba(0,0,0,0.72)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.34)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}
