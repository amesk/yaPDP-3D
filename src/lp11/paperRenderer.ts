/**
 * Procedural HTML5 Canvas renderer for authentic continuous striped fanfold computer paper.
 * Renders alternating 3-line green/blue bands, perforation fold lines between 66-line forms,
 * left/right tractor sprocket pin holes, and sharp ribbon-ink monospace printout.
 */

import * as THREE from 'three';
import { LP_COLS, LP_LINES_PER_PAGE, PaperState } from './printerBuffer';

export type PaperStockType = 'green-bar' | 'blue-bar' | 'plain-ivory';

export interface PaperStockConfig {
  id: PaperStockType;
  label: string;
  shortLabel: string;
  base: string;
  stripe: string;
  stripeBorder: string;
  ink: string;
  inkSoft: string;
  perfColor: string;
  holeFill: string;
  holeRim: string;
  guideLine: string;
  marginRule: string;
}

export const PAPER_STOCKS: Record<PaperStockType, PaperStockConfig> = {
  'green-bar': {
    id: 'green-bar',
    label: 'Зелёная полоса',
    shortLabel: 'Зелёная',
    base: '#f4f2e8',
    stripe: '#cde4d0',
    stripeBorder: '#b8d4bc',
    ink: '#1f2321',
    inkSoft: 'rgba(31, 35, 33, 0.72)',
    perfColor: 'rgba(92, 110, 96, 0.55)',
    holeFill: '#24272c',
    holeRim: '#c6c2b4',
    guideLine: 'rgba(65, 118, 76, 0.20)',
    marginRule: 'rgba(130, 148, 132, 0.45)',
  },
  'blue-bar': {
    id: 'blue-bar',
    label: 'Голубая полоса',
    shortLabel: 'Голубая',
    base: '#f5f6f3',
    stripe: '#cde0ef',
    stripeBorder: '#b4cee2',
    ink: '#1d2229',
    inkSoft: 'rgba(29, 34, 41, 0.74)',
    perfColor: 'rgba(84, 102, 120, 0.55)',
    holeFill: '#24272c',
    holeRim: '#c2c8ce',
    guideLine: 'rgba(56, 106, 148, 0.22)',
    marginRule: 'rgba(120, 140, 160, 0.45)',
  },
  'plain-ivory': {
    id: 'plain-ivory',
    label: 'Белая бумага',
    shortLabel: 'Белая',
    base: '#f2eee2',
    stripe: '#f2eee2',
    stripeBorder: 'transparent',
    ink: '#201e1b',
    inkSoft: 'rgba(32, 30, 27, 0.72)',
    perfColor: 'rgba(116, 106, 90, 0.52)',
    holeFill: '#24272c',
    holeRim: '#c7c1b2',
    guideLine: 'rgba(110, 98, 82, 0.20)',
    marginRule: 'rgba(148, 138, 122, 0.40)',
  },
};

export const PAPER_CANVAS_W = 2048;
export const PAPER_CANVAS_H = 1536;

// Number of character lines spanning the full visible paper web canvas height
export const PAPER_WEB_LINES = 44;
export const PAPER_LINE_PX = PAPER_CANVAS_H / PAPER_WEB_LINES; // ~34.9 px per line

// Horizontal layout: tractor margins on left and right, 132 columns in center
const TRACTOR_MARGIN_PX = 104;
const CONTENT_PAD_PX = 28;
const TEXT_LEFT_PX = TRACTOR_MARGIN_PX + CONTENT_PAD_PX;
const TEXT_WIDTH_PX = PAPER_CANVAS_W - (TRACTOR_MARGIN_PX + CONTENT_PAD_PX) * 2;

// Position of the active steel print hammer line measured from BOTTOM of canvas (in lines)
// Bottom ~8 lines sit inside the dark platen/feed chute below the print line;
// Upper ~36 lines show the printed output rolling up out of the window and over the top rear chute!
export const PRINT_HEAD_LINE_OFFSET = 8.0;

let fiberPatternCanvas: HTMLCanvasElement | null = null;

function getFiberNoiseCanvas(): HTMLCanvasElement {
  if (fiberPatternCanvas) return fiberPatternCanvas;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  let seed = 197411;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 1800; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const w = 1 + rand() * 3.5;
    const h = 1;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(130, 118, 96, 0.035)' : 'rgba(255, 252, 244, 0.05)';
    ctx.fillRect(x, y, w, h);
  }
  fiberPatternCanvas = c;
  return c;
}

export function createPaperCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = PAPER_CANVAS_W;
  canvas.height = PAPER_CANVAS_H;
  return canvas;
}

/**
 * Renders the continuous fanfold paper web at the given continuous scroll line position.
 * `displayLine` corresponds to `state.currentLine` once feed animation settles.
 * `linesSpan` is how many paper rows the canvas covers. Horizontal layout, fonts and
 * line widths scale with the canvas size, so the same renderer paints both the main
 * print web and the longer rear drape sheet at the full 132 columns.
 */
export function renderPaperWeb(
  canvas: HTMLCanvasElement,
  state: PaperState,
  displayLine: number,
  stockType: PaperStockType,
  showGridGuide: boolean,
  linesSpan = PAPER_WEB_LINES,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const stock = PAPER_STOCKS[stockType];
  const W = canvas.width;
  const H = canvas.height;
  const lineH = H / Math.max(1, linesSpan);
  // Horizontal design scale relative to the reference 2048 px wide web canvas.
  const sx = W / PAPER_CANVAS_W;
  const marginPx = TRACTOR_MARGIN_PX * sx;
  const textLeftPx = (TRACTOR_MARGIN_PX + CONTENT_PAD_PX) * sx;
  const textWidthPx = W - (TRACTOR_MARGIN_PX + CONTENT_PAD_PX) * 2 * sx;
  const charW = textWidthPx / LP_COLS;
  const creaseR = lineH * 0.46;

  // 1) Base paper color
  ctx.fillStyle = stock.base;
  ctx.fillRect(0, 0, W, H);

  // Determine exact world line index at the top edge of the canvas
  // Bottom edge (y = H) corresponds to line (displayLine + PRINT_HEAD_LINE_OFFSET).
  // Wait: paper moves UP when `displayLine` increases!
  // So line `k` is drawn at:
  //   y(k) = H - (displayLine + PRINT_HEAD_LINE_OFFSET - k) * lineH
  // Verify: when k === displayLine - 1 (last printed line), y = H - (PRINT_HEAD_LINE_OFFSET + 1) * lineH (just above print head!).
  // When displayLine increases by +1, y(k) shifts UP by -lineH!
  const topLineFloat = displayLine + PRINT_HEAD_LINE_OFFSET - linesSpan;
  const firstLineIdx = Math.floor(topLineFloat) - 2;
  const lastLineIdx = Math.ceil(displayLine + PRINT_HEAD_LINE_OFFSET) + 2;

  const lineY = (k: number) => H - (displayLine + PRINT_HEAD_LINE_OFFSET - k) * lineH;

  // 2) Alternating 1-line green/blue bars locked to absolute line index.
  // Each stripe is exactly one text row tall and coincides with a printed line,
  // alternating "through one" with a blank row.
  if (stockType !== 'plain-ivory') {
    for (let k = firstLineIdx; k <= lastLineIdx; k++) {
      const mod = ((k % 2) + 2) % 2;
      if (mod === 0) {
        const y = lineY(k);
        const stripeX = marginPx - 12 * sx;
        ctx.fillStyle = stock.stripe;
        ctx.fillRect(stripeX, y, W - stripeX * 2, lineH + 0.6);

        // Subtle crisp top edge on each striped row
        ctx.fillStyle = stock.stripeBorder;
        ctx.fillRect(stripeX, y, W - stripeX * 2, Math.max(1, 1.5 * sx));
      }
    }
  }

  // 3) Subtle recycled paper fiber grain overlay
  const fiber = getFiberNoiseCanvas();
  const pat = ctx.createPattern(fiber, 'repeat');
  if (pat) {
    ctx.save();
    const scrollPxY = -(((displayLine * lineH) % 256) + 256) % 256;
    ctx.translate(0, scrollPxY);
    ctx.fillStyle = pat;
    ctx.fillRect(0, -256, W, H + 512);
    ctx.restore();
  }

  // 4) Vertical tear-off micro-perforation lines inside both tractor margins
  ctx.save();
  ctx.strokeStyle = stock.marginRule;
  ctx.lineWidth = Math.max(1, 2 * sx);
  ctx.setLineDash([7 * sx, 7 * sx]);
  ctx.lineDashOffset = (displayLine * lineH) % (14 * sx);
  ctx.beginPath();
  ctx.moveTo(marginPx, 0);
  ctx.lineTo(marginPx, H);
  ctx.moveTo(W - marginPx, 0);
  ctx.lineTo(W - marginPx, H);
  ctx.stroke();
  ctx.restore();

  // 5) Optional 132-column ruler / grid overlay
  if (showGridGuide) {
    ctx.save();
    ctx.strokeStyle = stock.guideLine;
    ctx.lineWidth = Math.max(1, 1.5 * sx);
    for (let c = 0; c <= LP_COLS; c += 10) {
      const gx = textLeftPx + c * charW;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, H);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 6) Horizontal page fold & perforation seams every 66 lines (11-inch fanfold page!)
  for (let k = firstLineIdx; k <= lastLineIdx; k++) {
    if (k % LP_LINES_PER_PAGE === 0) {
      const y = lineY(k);
      // Soft crease shadow above and bright crease highlight below
      const creaseGrad = ctx.createLinearGradient(0, y - creaseR, 0, y + creaseR);
      creaseGrad.addColorStop(0, 'rgba(60, 56, 48, 0)');
      creaseGrad.addColorStop(0.45, 'rgba(60, 56, 48, 0.14)');
      creaseGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.35)');
      creaseGrad.addColorStop(1, 'rgba(60, 56, 48, 0)');
      ctx.fillStyle = creaseGrad;
      ctx.fillRect(0, y - creaseR, W, creaseR * 2);

      // Dashed perforation line across entire width
      ctx.save();
      ctx.strokeStyle = stock.perfColor;
      ctx.lineWidth = Math.max(1, 2.5 * sx);
      ctx.setLineDash([14 * sx, 10 * sx]);
      ctx.beginPath();
      ctx.moveTo(10 * sx, y);
      ctx.lineTo(W - 10 * sx, y);
      ctx.stroke();
      ctx.restore();

      // Subtle printed form-edge page marker
      const pageNum = Math.floor(k / LP_LINES_PER_PAGE) + 1;
      if (pageNum >= 1 && showGridGuide) {
        ctx.fillStyle = stock.inkSoft;
        ctx.font = `600 ${Math.max(6, lineH * 0.46).toFixed(1)}px "IBM Plex Mono", monospace`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillText(
          `FORM #${String(pageNum).padStart(2, '0')} · TOP`,
          W - marginPx - 14 * sx,
          y + 6 * sx,
        );
      }
    }
  }

  // 7) Optional faint ruler header row every 10 lines when guide active
  if (showGridGuide) {
    ctx.fillStyle = stock.inkSoft;
    ctx.font = `600 ${Math.max(5, lineH * 0.37).toFixed(1)}px "IBM Plex Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const rulerY = lineY(displayLine - 0.1);
    if (rulerY > 20 && rulerY < H - 10) {
      for (let c = 10; c <= 130; c += 10) {
        const rx = textLeftPx + (c - 0.5) * charW;
        ctx.fillText(String(c), rx, rulerY);
      }
    }
  }

  // 8) Crisp ribbon-ink monospace printout text (scaled cleanly to 132 cols — super legible!)
  // Slightly bold IBM Plex Mono / Courier fallback matching real LP11 drum/hammer strike weight
  ctx.font = `700 ${Math.max(6, lineH * 0.645).toFixed(1)}px "IBM Plex Mono", "Courier New", monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  for (let k = firstLineIdx; k <= lastLineIdx; k++) {
    if (k < 0 || k >= state.lines.length) continue;
    const text = state.lines[k];
    if (!text || text.trim().length === 0) continue;

    const y = lineY(k) + lineH * 0.52;
    if (y < -lineH || y > H + lineH) continue;

    // Subtle vintage ribbon ink variation across lines
    const inkShade = 0.88 + (((k * 37) % 13) / 13) * 0.12;
    ctx.save();
    ctx.globalAlpha = inkShade;
    ctx.fillStyle = stock.ink;

    // Slight double-pass horizontal micro-spread mimics fabric ribbon impact softness
    const drawLen = Math.min(text.length, LP_COLS);
    for (let c = 0; c < drawLen; c++) {
      const ch = text[c];
      if (ch === ' ') continue;
      const x = textLeftPx + c * charW;
      ctx.fillText(ch, x, y);
    }
    ctx.restore();
  }

  // 9) Subtle active line index indicator in the margin when grid guide is on
  if (showGridGuide) {
    const py = lineY(state.currentLine);
    ctx.strokeStyle = 'rgba(186, 56, 40, 0.55)';
    ctx.lineWidth = Math.max(1, 2 * sx);
    ctx.beginPath();
    ctx.moveTo(marginPx + 4 * sx, py + lineH);
    ctx.lineTo(W - marginPx - 4 * sx, py + lineH);
    ctx.stroke();
  }

  // 10) Left & right continuous tractor feed sprocket pin holes.
  // One hole per text row (pitch = one line height); hole diameter is 0.6 of a line
  // so it stays smaller than a character cell.
  const holeRadius = lineH * 0.3;
  const holeRimRadius = holeRadius * 1.25;
  const leftHoleX = marginPx * 0.48;
  const rightHoleX = W - marginPx * 0.48;
  for (let k = firstLineIdx; k <= lastLineIdx; k++) {
    const hy = lineY(k) + lineH * 0.5;
    if (hy < -holeRimRadius * 2 || hy > H + holeRimRadius * 2) continue;

    for (const hx of [leftHoleX, rightHoleX]) {
      // Embossed paper rim around punched hole
      ctx.fillStyle = stock.holeRim;
      ctx.beginPath();
      ctx.arc(hx, hy + 1, holeRimRadius, 0, Math.PI * 2);
      ctx.fill();

      // Punched dark void
      ctx.fillStyle = stock.holeFill;
      ctx.beginPath();
      ctx.arc(hx, hy, holeRadius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/**
 * Generates a tileable side-edge fanfold texture showing stacked alternating green-bar layers.
 */
export function createStackedPaperEdgeTexture(stockType: PaperStockType): THREE.CanvasTexture {
  const stock = PAPER_STOCKS[stockType];
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = stock.base;
  ctx.fillRect(0, 0, 256, 256);

  // Horizontal individual sheet lines alternating slightly with subtle folded shadow
  for (let y = 0; y < 256; y += 3) {
    const isStripe = Math.floor(y / 12) % 2 === 1 && stockType !== 'plain-ivory';
    ctx.fillStyle = isStripe ? 'rgba(154, 198, 162, 0.55)' : 'rgba(196, 190, 174, 0.35)';
    ctx.fillRect(0, y, 256, 1.5);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.fillRect(0, y + 2, 256, 1);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}
