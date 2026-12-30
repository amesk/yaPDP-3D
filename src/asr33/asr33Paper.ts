/**
 * High-resolution procedural CanvasTexture renderers for:
 *  1. 8.5-inch continuous friction-feed Teletype roll paper (72 columns, true overstrike ink!)
 *  2. 1-inch wide buff oiled 8-track paper tape (live punched data holes + center sprocket track!)
 */

import { ASR33_COLS, ASR33_VISIBLE_LINES, ASR33PaperState } from './asr33Buffer';

export type ASR33PaperStock = 'canary' | 'ivory' | 'white';

export const ASR33_PAPER_STOCKS: Record<
  ASR33PaperStock,
  { label: string; shortLabel: string; base: string; edgeShade: string; grain: string; ink: string }
> = {
  canary: {
    label: 'Желтоватая телетайпная',
    shortLabel: 'Жёлтая',
    base: '#f0e2a8',
    edgeShade: '#d8c785',
    grain: 'rgba(130, 108, 45, 0.045)',
    ink: '#1f1d1a',
  },
  ivory: {
    label: 'Слоновая кость (архивная)',
    shortLabel: 'Кремовая',
    base: '#ece3cd',
    edgeShade: '#d2c6a9',
    grain: 'rgba(110, 96, 70, 0.045)',
    ink: '#1e1c19',
  },
  white: {
    label: 'Белая рулонная',
    shortLabel: 'Белая',
    base: '#f2f1ec',
    edgeShade: '#dad7cd',
    grain: 'rgba(80, 78, 72, 0.035)',
    ink: '#181818',
  },
};

export const TAPE_CANVAS_COLS = 200;
export const TAPE_FRAME_PX = 10;
export const TAPE_FRAME_PITCH_M = 0.00254; // ANSI X3.6: 0.100 inch per character (10 CPI)
export const TAPE_WIDTH_M = 0.0254; // 1.000 inch wide oiled paper tape
export const TAPE_UV_SPAN_M = TAPE_CANVAS_COLS * TAPE_FRAME_PITCH_M; // 0.508 m exact!

export function createASR33PaperCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 2048;
  return c;
}

export function renderASR33Paper(
  canvas: HTMLCanvasElement,
  state: ASR33PaperState,
  stockId: ASR33PaperStock,
  showMarginGuide = false,
  paperWidthM = 0.214,
  paperWebLengthM = 0.543,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  const stock = ASR33_PAPER_STOCKS[stockId];

  // Physical pixel density along X (width) vs Y (uniform arc-length along curve!)
  // Compensate vertical text scale so EVERY character keeps exact 1:1 undistorted proportions
  // everywhere from the platen strike line all the way up over the rear display shield!
  const pxPerMmX = w / (paperWidthM * 1000);
  const pxPerMmY = h / (paperWebLengthM * 1000);
  const textScaleY = pxPerMmY / pxPerMmX;

  // Warm paper roll base
  ctx.fillStyle = stock.base;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal cylindrical curl shading along left & right edges
  const sideGrad = ctx.createLinearGradient(0, 0, w, 0);
  sideGrad.addColorStop(0, stock.edgeShade);
  sideGrad.addColorStop(0.055, 'rgba(255,255,255,0)');
  sideGrad.addColorStop(0.945, 'rgba(255,255,255,0)');
  sideGrad.addColorStop(1, stock.edgeShade);
  ctx.fillStyle = sideGrad;
  ctx.fillRect(0, 0, w, h);

  // Very subtle paper fiber lines
  ctx.fillStyle = stock.grain;
  for (let y = 0; y < h; y += 8) {
    if ((y * 17) % 11 === 0) {
      ctx.fillRect(0, y, w, 1);
    }
  }

  // Layout geometry: 8.5-inch paper width -> 72 columns @ 10 CPI (~7.2 inches printed area)
  const marginX = 68;
  const printW = w - marginX * 2;
  const charW = printW / ASR33_COLS;
  // Uniform physical line spacing (~5.8 mm, close to authentic 6 LPI = 4.23 mm & sharp from 3/4 view)
  const lineH = Math.round(5.8 * pxPerMmY);
  // Active strike line sits on the front-top face of the platen (~9.4% along uniform arc length)
  const bottomPrintY = Math.round(h * (1 - 0.094));

  if (showMarginGuide) {
    ctx.save();
    ctx.strokeStyle = 'rgba(180, 68, 42, 0.24)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    const bellX = marginX + 64 * charW;
    ctx.beginPath();
    ctx.moveTo(bellX, 16);
    ctx.lineTo(bellX, h - 16);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(155, 38, 38, 0.35)';
    const endX = marginX + ASR33_COLS * charW;
    ctx.beginPath();
    ctx.moveTo(endX, 16);
    ctx.lineTo(endX, h - 16);
    ctx.stroke();
    ctx.restore();
  }

  // Light subtle platen shadow crease near strike line
  const crease = ctx.createLinearGradient(0, bottomPrintY - 12, 0, bottomPrintY + 32);
  crease.addColorStop(0, 'rgba(0,0,0,0)');
  crease.addColorStop(0.5, 'rgba(60,50,35,0.06)');
  crease.addColorStop(1, 'rgba(0,0,0,0.09)');
  ctx.fillStyle = crease;
  ctx.fillRect(0, bottomPrintY - 12, w, 44);

  // Render all lines that fit physically up the visible roll web with identical undistorted glyph size
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.font = '700 20px "IBM Plex Mono", "Courier New", monospace';

  const total = state.lines.length;
  const maxVisibleRows = Math.max(ASR33_VISIBLE_LINES, Math.ceil(bottomPrintY / lineH) + 2);
  const firstIdx = Math.max(0, total - maxVisibleRows);

  for (let li = firstIdx; li < total; li++) {
    const line = state.lines[li];
    const rowFromBottom = total - 1 - li;
    const py = bottomPrintY - rowFromBottom * lineH;
    if (py < -lineH || py > h + lineH) continue;

    for (let ci = 0; ci < ASR33_COLS; ci++) {
      const cell = line.cells[ci];
      if (!cell || cell.strikes.length === 0) continue;

      const px = marginX + ci * charW + charW * 0.5;
      const baseY = py + cell.jitterY * textScaleY;

      // Draw every struck glyph on top of each other for genuine mechanical overstrike!
      for (let si = 0; si < cell.strikes.length; si++) {
        const ch = cell.strikes[si];
        // Slight offset on repeated strikes gives real inked ribbon boldness
        const microDx = si > 0 ? ((si % 2 === 0 ? -1 : 1) * 0.55) : 0;
        const alpha = Math.min(0.95, si === 0 ? cell.ink : 0.78);
        ctx.save();
        ctx.translate(px + microDx, baseY);
        ctx.scale(1, textScaleY);
        ctx.fillStyle = stock.ink;
        ctx.globalAlpha = alpha;
        ctx.fillText(ch, 0, 0);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
  }

  // Subtle translucent graphite carriage target marker under active column on platen line
  const curX = marginX + state.col * charW;
  ctx.fillStyle = state.marginJammed ? 'rgba(186, 46, 36, 0.55)' : 'rgba(65, 60, 50, 0.25)';
  ctx.fillRect(curX, bottomPrintY + Math.round(12 * textScaleY), charW, 3);
}

/**
 * Creates a crisp 1-inch wide buff oiled 8-track paper tape strip CanvasTexture.
 * Exact 1:1 square-pixel physical mapping:
 *   Width = 2000 px (200 frames × 10 px = 0.508 m @ 0.100 in pitch)
 *   Height = 100 px (10 × 10 px = 0.0254 m = 1.000 in width)
 *   1 pixel X === 1 pixel Y === 0.254 mm → punched holes are mathematically circular!
 */
export function createTapeStripCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = TAPE_CANVAS_COLS * TAPE_FRAME_PX; // 2000 px
  c.height = 10 * TAPE_FRAME_PX; // 100 px
  return c;
}

export function renderTapeStrip(
  canvas: HTMLCanvasElement,
  bytes: number[] | Uint8Array,
  cursorIndex: number,
  color: 'buff' | 'pink' = 'buff',
  mode: 'punch' | 'reader' = 'punch',
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;

  // Classic oiled Teletype paper tape stock (warm buff yellow-tan)
  ctx.fillStyle = color === 'buff' ? '#dfd08e' : '#e4bdb9';
  ctx.fillRect(0, 0, w, h);

  // Subtle oily edge sheen
  const edge = ctx.createLinearGradient(0, 0, 0, h);
  edge.addColorStop(0, 'rgba(95,78,34,0.22)');
  edge.addColorStop(0.10, 'rgba(255,255,255,0)');
  edge.addColorStop(0.90, 'rgba(255,255,255,0)');
  edge.addColorStop(1, 'rgba(95,78,34,0.22)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, w, h);

  const visibleCols = TAPE_CANVAS_COLS;
  const colStep = w / visibleCols; // exact 10 px = 2.54 mm!
  // Exact ANSI X3.6 diameters scaled at 0.254 mm/px:
  //   Data hole = 0.072 in (1.83 mm) -> radius = 0.915 / 0.254 = 3.60 px
  //   Sprocket  = 0.046 in (1.17 mm) -> radius = 0.585 / 0.254 = 2.30 px
  const holeR = 3.6;
  const sprocketR = 2.3;

  // Exact 0.100 in (10 px) center-to-center track spacing across 1.000 in (100 px) tape:
  //   Tracks 0, 1, 2 | sprocket | Tracks 3, 4, 5, 6, 7
  const trackY = [
    h * 0.10, // bit 0
    h * 0.20, // bit 1
    h * 0.30, // bit 2
    // sprocket at h * 0.40
    h * 0.50, // bit 3
    h * 0.60, // bit 4
    h * 0.70, // bit 5
    h * 0.80, // bit 6
    h * 0.90, // bit 7 (parity)
  ];
  const sprocketY = h * 0.40;

  // U = 0 (left side of canvas) sits at the machine exit slot (TOP of hanging tape).
  // Increasing U travels DOWNWARD along the hanging tape!
  for (let i = 0; i < visibleCols; i++) {
    const cx = i * colStep + colStep * 0.5;
    let dataIdx = -1;
    if (mode === 'punch') {
      // Newest punched byte at slot (i = 0); older bytes move DOWNWARD (higher i).
      dataIdx = bytes.length - 1 - i;
    } else {
      // Reader: active/next unread byte sits at slot (i = 0); remaining tail sits below (higher i).
      // As cursorIndex advances, bytes pull out/downward and trailing tail shortens!
      dataIdx = cursorIndex + i;
    }

    if (dataIdx < 0 || dataIdx >= bytes.length) continue;

    // Subtle highlight right at the active punch/read frame (i === 0)
    if (i === 0) {
      ctx.fillStyle = 'rgba(180, 62, 34, 0.18)';
      ctx.fillRect(cx - colStep * 0.45, 0, colStep * 0.9, h);
    }

    // Center sprocket feed hole is always punched on valid tape frames
    ctx.fillStyle = '#22211d';
    ctx.beginPath();
    ctx.arc(cx, sprocketY, sprocketR, 0, Math.PI * 2);
    ctx.fill();

    const b = bytes[dataIdx] & 0xff;
    for (let bit = 0; bit < 8; bit++) {
      if ((b >> bit) & 1) {
        ctx.fillStyle = '#1b1a16';
        ctx.beginPath();
        ctx.arc(cx, trackY[bit], holeR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

/**
 * Renders a 2D miniature preview strip of punched 8-track tape inside the React control dock.
 */
export function renderDockTapePreview(
  canvas: HTMLCanvasElement,
  bytes: number[] | Uint8Array,
  activeIndex: number,
  showAscii = true,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#dfd08e';
  ctx.fillRect(0, 0, w, h);

  const visibleCols = Math.min(34, Math.floor(w / 14));
  const colStep = w / visibleCols;
  const start = Math.max(0, activeIndex - Math.floor(visibleCols * 0.65));

  const bandH = showAscii ? h - 13 : h;
  const sprocketY = bandH * 0.42;
  const trackY = [
    bandH * 0.13,
    bandH * 0.225,
    bandH * 0.32,
    bandH * 0.52,
    bandH * 0.615,
    bandH * 0.71,
    bandH * 0.805,
    bandH * 0.9,
  ];

  ctx.font = '600 9px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < visibleCols; i++) {
    const idx = start + i;
    const cx = i * colStep + colStep * 0.5;
    if (idx === activeIndex && idx < bytes.length) {
      ctx.fillStyle = 'rgba(182, 60, 32, 0.24)';
      ctx.fillRect(cx - colStep * 0.48, 0, colStep * 0.96, h);
    }

    ctx.fillStyle = '#24221d';
    ctx.beginPath();
    ctx.arc(cx, sprocketY, 1.3, 0, Math.PI * 2);
    ctx.fill();

    if (idx >= 0 && idx < bytes.length) {
      const b = bytes[idx] & 0xff;
      for (let bit = 0; bit < 8; bit++) {
        if ((b >> bit) & 1) {
          ctx.fillStyle = '#181713';
          ctx.beginPath();
          ctx.arc(cx, trackY[bit], 2.0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (showAscii) {
        const c7 = b & 0x7f;
        const lbl = c7 >= 0x20 && c7 <= 0x5f ? String.fromCharCode(c7) : c7 === 0x0d ? 'CR' : c7 === 0x0a ? 'LF' : c7 === 0x07 ? 'BL' : c7 === 0x7f ? 'RO' : '·';
        ctx.fillStyle = '#3b3319';
        ctx.fillText(lbl, cx, h - 6);
      }
    }
  }
}
