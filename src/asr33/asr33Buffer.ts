/**
 * Teletype Model 33 ASR printer buffer, overstrike engine, carriage margin jamming,
 * and 8-track paper tape reader/punch state matching yaPDP behavior.
 */

export const ASR33_COLS = 72;
export const ASR33_BELL_COL = 64; // Physical margin bell triggers at column 64
export const ASR33_VISIBLE_LINES = 26;
export const ASR33_MAX_HISTORY = 240;

export type ASR33LineMode = 'OFF' | 'LOCAL' | 'LINE';
export type ASR33Duplex = 'FDX' | 'HDX';
export type ASR33ReaderMode = 'STOP' | 'START' | 'AUTO' | 'FREE';

/**
 * Each cell on the roll paper supports true mechanical overstriking (up to 6 strikes),
 * matching nroff/man underlining and bolding on the Model 33 ASR.
 */
export interface PaperCell {
  /** Characters struck in this column position (oldest -> newest) */
  strikes: string[];
  /** Subtle deterministic mechanical ink density factor (0.72..1.0) */
  jitterY: number;
  ink: number;
}

export interface PaperLine {
  id: number;
  cells: (PaperCell | null)[];
}

export interface ASR33PaperState {
  lines: PaperLine[];
  /** Current horizontal typebox carriage column (0..71, clamped on margin jam) */
  col: number;
  /** True when the carriage hit column 71 and additional chars are overstriking col 71 */
  marginJammed: boolean;
  /** Incremented every time the brass mechanical BELL rings (0x07 or col 64) */
  bellCount: number;
  /** Last action type used to trigger matching 3D animations & audio */
  lastAction: 'init' | 'type' | 'cr' | 'lf' | 'bell' | 'clear';
  /** Monotonic line ID counter */
  nextLineId: number;
  /** Total characters physically struck on platen */
  totalStrikes: number;
  /** Whether last bell was triggered by margin warning vs CTRL+G */
  lastBellReason: 'none' | 'margin' | 'bel';
}

export interface SampleTape {
  id: string;
  label: string;
  description: string;
  bytes: Uint8Array;
}

function hashSeed(n: number): number {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Teletype Model 33 ASR maps lowercase ASCII to UPPERCASE on the physical typewheel.
 * Returns null for non-printing control codes handled separately.
 */
export function toASR33Glyph(byte: number): string | null {
  let c = byte & 0x7f;
  if (c >= 0x61 && c <= 0x7a) c -= 0x20; // lowercase -> UPPERCASE
  if (c >= 0x20 && c <= 0x5f) {
    return String.fromCharCode(c);
  }
  return null;
}

export function stringToTapeBytes(str: string): Uint8Array {
  const out: number[] = [];
  // Short blank leader with sprocket-only frames (0x00)
  for (let i = 0; i < 6; i++) out.push(0x00);
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i) & 0x7f;
    // Set even parity bit (bit 7 = 0x80) authentically like standard ASR-33 8-track tape
    out.push(withEvenParity(code));
  }
  // Trailer
  for (let i = 0; i < 6; i++) out.push(0x00);
  return new Uint8Array(out);
}

export function withEvenParity(byte7: number): number {
  const v = byte7 & 0x7f;
  let ones = 0;
  for (let b = 0; b < 7; b++) {
    if ((v >> b) & 1) ones += 1;
  }
  return ones % 2 === 1 ? v | 0x80 : v;
}

export function makeEmptyLine(id: number): PaperLine {
  return {
    id,
    cells: new Array<PaperCell | null>(ASR33_COLS).fill(null),
  };
}

export function createEmptyPaper(): ASR33PaperState {
  return {
    lines: [makeEmptyLine(1)],
    col: 0,
    marginJammed: false,
    bellCount: 0,
    lastAction: 'clear',
    nextLineId: 2,
    totalStrikes: 0,
    lastBellReason: 'none',
  };
}

/**
 * Applies a single 7-bit ASCII byte to the Model 33 ASR paper buffer with
 * true mechanical overstrike, CR without LF, margin bell at col 64, and
 * column-71 carriage margin jamming.
 */
export function applyByteToPaper(prev: ASR33PaperState, rawByte: number): ASR33PaperState {
  const b = rawByte & 0x7f;

  // NUL (0x00) or DEL/RUB OUT (0x7F): no print motion on mechanical Model 33
  if (b === 0x00 || b === 0x7f) {
    return prev;
  }

  // BEL (0x07) -> rings brass bell cup!
  if (b === 0x07) {
    return {
      ...prev,
      bellCount: prev.bellCount + 1,
      lastAction: 'bell',
      lastBellReason: 'bel',
    };
  }

  // CR (0x0D) -> carriage snaps back to column 0 WITHOUT advancing paper (allows overstrike!)
  if (b === 0x0d) {
    return {
      ...prev,
      col: 0,
      marginJammed: false,
      lastAction: 'cr',
    };
  }

  // LF (0x0A) -> platen advances 1 line WITHOUT resetting column (true Teletype behavior)
  if (b === 0x0a) {
    const nextLines = [...prev.lines, makeEmptyLine(prev.nextLineId)];
    if (nextLines.length > ASR33_MAX_HISTORY) {
      nextLines.splice(0, nextLines.length - ASR33_MAX_HISTORY);
    }
    return {
      ...prev,
      lines: nextLines,
      nextLineId: prev.nextLineId + 1,
      lastAction: 'lf',
    };
  }

  // BS (0x08) -> emulated optional back-step on modern input for overstrike demos
  if (b === 0x08) {
    return {
      ...prev,
      col: Math.max(0, prev.col - 1),
      marginJammed: false,
      lastAction: 'type',
    };
  }

  // HT (0x09) -> spaces to next 8-col tab stop (clamped at 71)
  if (b === 0x09) {
    const nextCol = Math.min(ASR33_COLS - 1, (Math.floor(prev.col / 8) + 1) * 8);
    return {
      ...prev,
      col: nextCol,
      marginJammed: nextCol === ASR33_COLS - 1,
      lastAction: 'type',
    };
  }

  const glyph = toASR33Glyph(b);
  if (!glyph) return prev;

  const lines = prev.lines.slice();
  const lastIdx = lines.length - 1;
  const line = lines[lastIdx];
  const cells = line.cells.slice();

  const strikeCol = prev.col;
  const seed = line.id * 131 + strikeCol * 17 + prev.totalStrikes;

  if (glyph !== ' ') {
    const existing = cells[strikeCol];
    if (existing) {
      const strikes = existing.strikes.length < 7 ? [...existing.strikes, glyph] : existing.strikes;
      cells[strikeCol] = {
        strikes,
        jitterY: existing.jitterY,
        ink: Math.min(1, existing.ink + 0.14),
      };
    } else {
      cells[strikeCol] = {
        strikes: [glyph],
        jitterY: (hashSeed(seed) - 0.5) * 1.4,
        ink: 0.78 + hashSeed(seed + 9) * 0.2,
      };
    }
  }

  lines[lastIdx] = { ...line, cells };

  let nextCol = prev.col + 1;
  let marginJammed = false;
  let bellCount = prev.bellCount;
  let lastBellReason = prev.lastBellReason;

  // Authentic column 64 mechanical margin bell
  if (prev.col < ASR33_BELL_COL && nextCol >= ASR33_BELL_COL) {
    bellCount += 1;
    lastBellReason = 'margin';
  }

  // Authentic column 71 carriage margin clamp (subsequent characters overstrike col 71!)
  if (nextCol >= ASR33_COLS) {
    nextCol = ASR33_COLS - 1;
    marginJammed = true;
  }

  return {
    ...prev,
    lines,
    col: nextCol,
    marginJammed,
    bellCount,
    lastAction: bellCount > prev.bellCount ? 'bell' : 'type',
    totalStrikes: prev.totalStrikes + 1,
    lastBellReason,
  };
}

export function applyTextToPaper(prev: ASR33PaperState, text: string): ASR33PaperState {
  let state = prev;
  for (let i = 0; i < text.length; i++) {
    state = applyByteToPaper(state, text.charCodeAt(i));
  }
  return state;
}

/**
 * Rich, historically authentic initial paper printout matching yaPDP's PDP-11/70 console.
 * Includes real overstruck bold/underline title lines!
 */
export function createDemoPaper(): ASR33PaperState {
  let st = createEmptyPaper();
  const banner = [
    '\r\n',
    'YAPDP PDP-11/70 CONSOLE  --  TELETYPE MODEL 33 ASR (110 BAUD)\r',
    'YAPDP PDP-11/70 CONSOLE\r\n', // Overstruck bold prefix!
    '__________________________________________________\r',
    'DEC RSX-11M V3.2 / UNIX V6 COMPATIBLE TTY0: 20MA\r\n',
    '\r\n',
    '10 REM BASIC-11 OVERSTRIKE & PAPER TAPE DEMO\r\n',
    '20 FOR I = 1 TO 3\r\n',
    '30 PRINT "HELLO FROM YAPDP ASR-33 #"; I\r\n',
    '40 NEXT I\r\n',
    '50 END\r\n',
    'RUN\r\n',
    'HELLO FROM YAPDP ASR-33 # 1\r\n',
    'HELLO FROM YAPDP ASR-33 # 2\r\n',
    'HELLO FROM YAPDP ASR-33 # 3\r\n',
    '\r\n',
    'READY\r\n',
    '$ ',
  ];
  for (const chunk of banner) {
    st = applyTextToPaper(st, chunk);
  }
  return { ...st, lastAction: 'init' };
}

export const OVERSTRIKE_DEMO_SEQUENCE =
  '\r\n_________\rMAN(1)     YAPDP MANUAL     _________\rOVERSTRIKE\r\n' +
  'BOLD:  TEXT\rTEXT\r\n' +
  'STRIKE: WRONG\r-----\r\n' +
  'MARGIN: 1234567890123456789012345678901234567890123456789012345678901234567890\r\n$ ';

export const SAMPLE_TAPES: SampleTape[] = [
  {
    id: 'basic-hello',
    label: 'BASIC-11 DEMO',
    description: 'Короткая программа на BASIC-11 с запуском',
    bytes: stringToTapeBytes(
      '10 PRINT "TELETYPE MODEL 33 ASR"\r\n' +
        '20 PRINT "110 BAUD / 10 CPS / 8-TRACK"\r\n' +
        '30 END\r\n' +
        'RUN\r\n',
    ),
  },
  {
    id: 'pdp11-boot',
    label: 'PDP-11 LOADER',
    description: 'Восьмеричный листинг загрузчика Absolute Loader',
    bytes: stringToTapeBytes(
      'ABS LOADER PDP-11/70\r\n' +
        '177560: 000200 012700 177560\r\n' +
        '177564: 105710 100376 005200\r\n' +
        'LOAD OK\r\n',
    ),
  },
  {
    id: 'nroff-overstrike',
    label: 'OVERSTRIKE TEST',
    description: 'Тест наложения символов (подчёркивание, жирный, BELL)',
    bytes: stringToTapeBytes(
      '________\rTITLE 33\r\n' +
        'DEC PDP-11\rDEC PDP-11\r\n' +
        'RING BELL\x07!\r\n',
    ),
  },
];

/**
 * Simple deterministic simulated PDP-11/70 host echo responder when LINE mode is active.
 */
export function buildHostResponse(commandLine: string): string {
  const cmd = commandLine.trim().toUpperCase();
  if (!cmd) return '\r\n$ ';
  if (cmd === 'HELP') {
    return (
      '\r\nCOMMANDS: HELP  WHO  DATE  BASIC  OVERSTRIKE  BELL  VER\r\n' +
      'LOCAL TAPE: USE PUNCH ON/OFF & READER START/STOP/AUTO\r\n$ '
    );
  }
  if (cmd === 'WHO') {
    return '\r\nTTY0   CONSOLE   ASR-33   110B  20MA  YAPDP\r\n$ ';
  }
  if (cmd === 'DATE') {
    return '\r\n19-OCT-76  14:22:08\r\n$ ';
  }
  if (cmd === 'VER') {
    return '\r\nYAPDP PDP-11/70 EMULATOR COMPATIBLE CONSOLE\r\n$ ';
  }
  if (cmd === 'BELL') {
    return '\r\n\x07DING!\r\n$ ';
  }
  if (cmd === 'OVERSTRIKE') {
    return OVERSTRIKE_DEMO_SEQUENCE;
  }
  if (cmd === 'BASIC' || cmd === 'RUN') {
    return (
      '\r\nBASIC-11 V2.0\r\n' +
      'READY\r\n' +
      'PRINT 2+2*10\r\n' +
      ' 22\r\n$ '
    );
  }
  return `\r\n?${cmd} - UNKNOWN (TRY HELP)\r\n$ `;
}

export function formatTapePreviewHex(bytes: number[] | Uint8Array): string {
  const slice = Array.from(bytes).slice(-10);
  return slice.map((v) => (v & 0xff).toString(16).toUpperCase().padStart(2, '0')).join(' ');
}
