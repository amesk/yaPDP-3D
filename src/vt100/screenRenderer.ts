import { TerminalState, VT_COLS, VT_ROWS } from './terminalBuffer';

export type PhosphorType = 'p4-white' | 'p31-green' | 'p3-amber' | 'ie15-green';

export interface PhosphorPalette {
  id: PhosphorType;
  label: string;
  bgInner: string;
  bgOuter: string;
  fg: string;
  glow: string;
  dimGrid: string;
  cursorBg: string;
  cursorFg: string;
  scanlineAlpha: number;
}

export const PHOSPHORS: Record<PhosphorType, PhosphorPalette> = {
  'p4-white': {
    id: 'p4-white',
    label: 'P4 Белый',
    // Authentic smoky charcoal-blue P4 tube tint matching the VT52 reference photos!
    bgInner: '#2e3236',
    bgOuter: '#14171a',
    fg: '#edf3f8',
    glow: 'rgba(220, 236, 255, 0.45)',
    dimGrid: 'rgba(220, 235, 255, 0.08)',
    cursorBg: '#eef5fc',
    cursorFg: '#161a1e',
    scanlineAlpha: 0.14,
  },
  'p31-green': {
    id: 'p31-green',
    label: 'P31 Зелёный',
    bgInner: '#0c2313',
    bgOuter: '#050b06',
    fg: '#62ff88',
    glow: 'rgba(64, 255, 112, 0.52)',
    dimGrid: 'rgba(92, 255, 128, 0.08)',
    cursorBg: '#78ff96',
    cursorFg: '#061409',
    scanlineAlpha: 0.16,
  },
  'p3-amber': {
    id: 'p3-amber',
    label: 'P3 Янтарный',
    bgInner: '#261706',
    bgOuter: '#0b0602',
    fg: '#ffbe3d',
    glow: 'rgba(255, 174, 42, 0.54)',
    dimGrid: 'rgba(255, 190, 68, 0.08)',
    cursorBg: '#ffcc66',
    cursorFg: '#1c1002',
    scanlineAlpha: 0.16,
  },
  'ie15-green': {
    id: 'ie15-green',
    label: 'Зелёный 31ЛМ7И',
    // Authentic muted sage-green Soviet CRT phosphor background matching photos 1, 3 & 5.
    bgInner: '#1e3322',
    bgOuter: '#0d1910',
    fg: '#7dff8b',
    glow: 'rgba(105, 255, 122, 0.50)',
    dimGrid: 'rgba(120, 255, 140, 0.09)',
    cursorBg: '#92ffa0',
    cursorFg: '#0b190d',
    scanlineAlpha: 0.15,
  },
};

export const CRT_CANVAS_WIDTH = 1440;
export const CRT_CANVAS_HEIGHT = 1008;

// Active 80x24 raster centered inside the glass tube with clean overscan margin
const PAD_X = 80;
const PAD_Y = 120;
const ACTIVE_W = CRT_CANVAS_WIDTH - PAD_X * 2; // 1280px => 16px per column
const ACTIVE_H = CRT_CANVAS_HEIGHT - PAD_Y * 2; // 768px => 32px per row
const CELL_W = ACTIVE_W / VT_COLS; // 16
const CELL_H = ACTIVE_H / VT_ROWS; // 32

export function createCrtCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CRT_CANVAS_WIDTH;
  canvas.height = CRT_CANVAS_HEIGHT;
  return canvas;
}

export function renderCrtScreen(
  canvas: HTMLCanvasElement,
  state: TerminalState,
  phosphor: PhosphorType,
  cursorVisible: boolean,
  showGridGuide = false,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const pal = PHOSPHORS[phosphor];

  // Tinted curved CRT glass background gradient
  const grad = ctx.createRadialGradient(
    CRT_CANVAS_WIDTH / 2,
    CRT_CANVAS_HEIGHT / 2,
    CRT_CANVAS_HEIGHT * 0.08,
    CRT_CANVAS_WIDTH / 2,
    CRT_CANVAS_HEIGHT / 2,
    CRT_CANVAS_WIDTH * 0.62,
  );
  grad.addColorStop(0, pal.bgInner);
  grad.addColorStop(1, pal.bgOuter);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CRT_CANVAS_WIDTH, CRT_CANVAS_HEIGHT);

  // No drawn outline around the active raster: on a real CRT the characters sit
  // directly on the phosphor background without a rectangular frame.
  if (showGridGuide) {
    ctx.strokeStyle = pal.dimGrid;
    ctx.lineWidth = 1;
    for (let c = 0; c <= VT_COLS; c++) {
      const x = PAD_X + c * CELL_W;
      ctx.beginPath();
      ctx.moveTo(x, PAD_Y);
      ctx.lineTo(x, PAD_Y + ACTIVE_H);
      ctx.stroke();
    }
    for (let r = 0; r <= VT_ROWS; r++) {
      const y = PAD_Y + r * CELL_H;
      ctx.beginPath();
      ctx.moveTo(PAD_X, y);
      ctx.lineTo(PAD_X + ACTIVE_W, y);
      ctx.stroke();
    }
  }

  // Crisp high-contrast 80x24 characters
  ctx.font = '600 24px "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.save();
  ctx.shadowColor = pal.glow;
  ctx.shadowBlur = 6;
  ctx.fillStyle = pal.fg;

  for (let row = 0; row < VT_ROWS; row++) {
    const line = state.lines[row] ?? '';
    const cy = PAD_Y + row * CELL_H + CELL_H * 0.52;
    for (let col = 0; col < VT_COLS; col++) {
      const ch = line[col];
      if (!ch || ch === ' ') continue;
      const cx = PAD_X + col * CELL_W + CELL_W * 0.5;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(0.95, 1.14);
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    }
  }
  ctx.restore();

  // Blinking block cursor
  if (cursorVisible) {
    const cx = PAD_X + state.cursorCol * CELL_W;
    const cy = PAD_Y + state.cursorRow * CELL_H;
    ctx.save();
    ctx.shadowColor = pal.glow;
    ctx.shadowBlur = 10;
    ctx.fillStyle = pal.cursorBg;
    ctx.fillRect(cx + 1, cy + 3, CELL_W - 2, CELL_H - 6);
    ctx.restore();

    const chUnder = state.lines[state.cursorRow]?.[state.cursorCol] ?? ' ';
    if (chUnder !== ' ') {
      ctx.save();
      ctx.fillStyle = pal.cursorFg;
      ctx.translate(cx + CELL_W * 0.5, cy + CELL_H * 0.52);
      ctx.scale(0.95, 1.14);
      ctx.fillText(chUnder, 0, 0);
      ctx.restore();
    }
  }

  // Subtle horizontal CRT scanlines
  ctx.fillStyle = `rgba(0, 0, 0, ${pal.scanlineAlpha})`;
  for (let y = 0; y < CRT_CANVAS_HEIGHT; y += 3) {
    ctx.fillRect(0, y, CRT_CANVAS_WIDTH, 1);
  }

  // Tube glass corner vignette
  const vig = ctx.createRadialGradient(
    CRT_CANVAS_WIDTH / 2,
    CRT_CANVAS_HEIGHT / 2,
    CRT_CANVAS_HEIGHT * 0.36,
    CRT_CANVAS_WIDTH / 2,
    CRT_CANVAS_HEIGHT / 2,
    CRT_CANVAS_WIDTH * 0.65,
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(0.84, 'rgba(0,0,0,0.16)');
  vig.addColorStop(1, 'rgba(0,0,0,0.52)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, CRT_CANVAS_WIDTH, CRT_CANVAS_HEIGHT);
}
