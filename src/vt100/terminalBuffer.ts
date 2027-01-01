/**
 * Authentic 80x24 DEC VT52 (DECscope) text buffer & cursor state machine.
 */

export const VT_COLS = 80;
export const VT_ROWS = 24;

export interface TerminalState {
  lines: string[]; // Always length VT_ROWS (24), each string length VT_COLS (80)
  cursorRow: number; // 0..VT_ROWS-1
  cursorCol: number; // 0..VT_COLS-1
}

function emptyLine(): string {
  return ' '.repeat(VT_COLS);
}

function padLine(text: string): string {
  if (text.length >= VT_COLS) return text.slice(0, VT_COLS);
  return text + ' '.repeat(VT_COLS - text.length);
}

export function createEmptyBuffer(): TerminalState {
  return {
    lines: Array.from({ length: VT_ROWS }, emptyLine),
    cursorRow: 0,
    cursorCol: 0,
  };
}

export function createDemoBuffer(): TerminalState {
  const sampleLines = [
    'DEC VT52 DECSCOPE (1975) — yaPDP 3D Companion Terminal              [80x24 MODE]',
    '--------------------------------------------------------------------------------',
    '',
    '  PDP-11/40  ·  RT-11 / UNIX V6 / RSX-11M READY',
    '  INTERFACE: EIA RS-232C / 20mA CURRENT LOOP · 9600 BAUD · 8N1',
    '',
    '  123456789012345678901234567890123456789012345678901234567890123456789012345678',
    '  ESC A  Cursor Up        ESC H  Cursor Home       ESC P  PF1 (Gold/Red)',
    '  ESC B  Cursor Down      ESC J  Erase to EOS      ESC Q  PF2 (Teal)',
    '  ESC C  Cursor Right     ESC K  Erase to EOL      ESC R  PF3 (Red)',
    '  ESC D  Cursor Left      ESC Y  Direct Addressing',
    '',
    '  $ ./yapdp --terminal vt52 --glb dec-vt52-yapdp.glb',
    '  [OK] Loaded DECscope VT52 80x24 display buffer',
    '  [OK] Bound 68 physical key nodes (53 main + 15 keypad)',
    '  [OK] Serial line online at 9600 baud',
    '',
    '  > ',
  ];

  const lines = Array.from({ length: VT_ROWS }, (_, i) =>
    i < sampleLines.length ? padLine(sampleLines[i]) : emptyLine(),
  );

  const lastRow = sampleLines.length - 1;
  return {
    lines,
    cursorRow: lastRow,
    cursorCol: sampleLines[lastRow].length,
  };
}

function buildDemoBuffer(sampleLines: string[]): TerminalState {
  const lines = Array.from({ length: VT_ROWS }, (_, i) =>
    i < sampleLines.length ? padLine(sampleLines[i]) : emptyLine(),
  );

  const lastRow = sampleLines.length - 1;
  return {
    lines,
    cursorRow: lastRow,
    cursorCol: sampleLines[lastRow].length,
  };
}

export function createVT100DemoBuffer(): TerminalState {
  return buildDemoBuffer([
    'DEC VT100 (1978) — yaPDP 3D Companion Terminal                      [80x24 MODE]',
    '--------------------------------------------------------------------------------',
    '',
    '  PDP-11/70  ·  RT-11 / UNIX V6 / RSX-11M READY',
    '  INTERFACE: EIA RS-232C · 9600 BAUD · 8N1',
    '',
    '  123456789012345678901234567890123456789012345678901234567890123456789012345678',
    '  ESC [ A  Cursor Up      ESC [ H  Cursor Home     ESC [ J  Erase to EOS',
    '  ESC [ B  Cursor Down    ESC [ K  Erase to EOL    ESC [ m  SGR attributes',
    '  ESC [ C  Cursor Right   ESC [ r;cH Direct Addressing',
    '  ESC [ D  Cursor Left    DEC VT100 advanced video option',
    '',
    '  $ ./yapdp --terminal vt100 --glb dec-vt100-yapdp.glb',
    '  [OK] Loaded DEC VT100 80x24 display buffer',
    '  [OK] Bound 83 physical key nodes',
    '  [OK] Serial line online at 9600 baud',
    '',
    '  > ',
  ]);
}

export function createIE15DemoBuffer(): TerminalState {
  return buildDemoBuffer([
    'ЭЛЕКТРОНИКА 15ИЭ-00-013 — Терминал yaPDP (НАБОР КОМАНД №2 / VT52)    [80x24 КОИ]',
    '--------------------------------------------------------------------------------',
    '',
    '  PDP-11/70  ·  RT-11 / RSX-11M / ДЕМОС / UNIX V6 ГОТОВ',
    '  ИНТЕРФЕЙС: СТЫК С2 (RS-232) / ТОКОВАЯ ПЕТЛЯ · 9600 БОД · 8N1',
    '  ЭЛТ 31ЛМ7И: ЗЕЛЁНЫЙ ЛЮМИНОФОР · КЛАВИАТУРА 15ВВВ-97-006 (РУС/ЛАТ)',
    '',
    '  123456789012345678901234567890123456789012345678901234567890123456789012345678',
    '  ESC A  Курсор вверх     ESC H  Домой (Home)      АР1  ESC P (PF1)',
    '  ESC B  Курсор вниз      ESC K  СТС (до конца)    АР2  ESC Q (PF2)',
    '  ESC C  Курсор вправо    ESC J  ОЧС (очистка)     С1   ESC / спецкод',
    '  ESC D  Курсор влево     РУС/ЛАТ переключение     ПЧ/РЕД/СДВ/ПРД: ЕС ЭВМ',
    '',
    '  $ ./yapdp --terminal 15ie-00-013 --mode vt52',
    '  [OK] Буфер дисплея 80x24 загружен (КОИ-7 Н0/Н1)',
    '  [OK] Клавиши PDP-11 активны · клавиши ЕС ЭВМ заблокированы',
    '',
    '  > ',
  ]);
}

export function scrollUp(state: TerminalState): TerminalState {
  const nextLines = state.lines.slice(1);
  nextLines.push(emptyLine());
  return {
    lines: nextLines,
    cursorRow: VT_ROWS - 1,
    cursorCol: state.cursorCol,
  };
}

export function newLine(state: TerminalState): TerminalState {
  if (state.cursorRow < VT_ROWS - 1) {
    return {
      lines: state.lines,
      cursorRow: state.cursorRow + 1,
      cursorCol: 0,
    };
  }
  const scrolled = scrollUp(state);
  return {
    lines: scrolled.lines,
    cursorRow: VT_ROWS - 1,
    cursorCol: 0,
  };
}

export function writeChar(state: TerminalState, ch: string): TerminalState {
  if (ch === '\r' || ch === '\n') {
    return newLine(state);
  }
  if (ch === '\b') {
    return backspace(state);
  }
  if (ch === '\t') {
    let s = state;
    const nextStop = Math.min(VT_COLS - 1, (Math.floor(s.cursorCol / 8) + 1) * 8);
    const spaces = Math.max(1, nextStop - s.cursorCol);
    for (let i = 0; i < spaces; i++) {
      s = writeChar(s, ' ');
    }
    return s;
  }

  const code = ch.charCodeAt(0);
  if (code < 32 && ch !== ' ') {
    return state;
  }

  let { lines, cursorRow, cursorCol } = state;
  const rowStr = lines[cursorRow];
  const updatedRow = rowStr.slice(0, cursorCol) + ch + rowStr.slice(cursorCol + 1);
  const nextLines = lines.slice();
  nextLines[cursorRow] = updatedRow;

  cursorCol += 1;
  if (cursorCol >= VT_COLS) {
    return newLine({ lines: nextLines, cursorRow, cursorCol: 0 });
  }

  return {
    lines: nextLines,
    cursorRow,
    cursorCol,
  };
}

export function writeText(state: TerminalState, text: string): TerminalState {
  let s = state;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\r' && text[i + 1] === '\n') {
      s = newLine(s);
      i += 1;
    } else {
      s = writeChar(s, ch);
    }
  }
  return s;
}

export function backspace(state: TerminalState): TerminalState {
  let { lines, cursorRow, cursorCol } = state;
  const nextLines = lines.slice();

  if (cursorCol > 0) {
    cursorCol -= 1;
    const rowStr = nextLines[cursorRow];
    nextLines[cursorRow] = rowStr.slice(0, cursorCol) + ' ' + rowStr.slice(cursorCol + 1);
  } else if (cursorRow > 0) {
    cursorRow -= 1;
    const trimmedLen = nextLines[cursorRow].replace(/\s+$/, '').length;
    cursorCol = Math.min(VT_COLS - 1, trimmedLen);
  }

  return {
    lines: nextLines,
    cursorRow,
    cursorCol,
  };
}

export function moveCursor(
  state: TerminalState,
  dRow: number,
  dCol: number,
): TerminalState {
  return {
    lines: state.lines,
    cursorRow: Math.max(0, Math.min(VT_ROWS - 1, state.cursorRow + dRow)),
    cursorCol: Math.max(0, Math.min(VT_COLS - 1, state.cursorCol + dCol)),
  };
}

export function homeCursor(state: TerminalState): TerminalState {
  return {
    lines: state.lines,
    cursorRow: 0,
    cursorCol: 0,
  };
}

/** VT52 ESC K (СТС): erase from cursor to end of current line. */
export function eraseToEOL(state: TerminalState): TerminalState {
  const nextLines = state.lines.slice();
  const rowStr = nextLines[state.cursorRow];
  nextLines[state.cursorRow] = rowStr.slice(0, state.cursorCol) + ' '.repeat(VT_COLS - state.cursorCol);
  return {
    lines: nextLines,
    cursorRow: state.cursorRow,
    cursorCol: state.cursorCol,
  };
}

/** VT52 ESC J (ОЧС): erase from cursor to end of screen. */
export function eraseToEOS(state: TerminalState): TerminalState {
  const nextLines = state.lines.slice();
  const rowStr = nextLines[state.cursorRow];
  nextLines[state.cursorRow] = rowStr.slice(0, state.cursorCol) + ' '.repeat(VT_COLS - state.cursorCol);
  for (let r = state.cursorRow + 1; r < VT_ROWS; r++) {
    nextLines[r] = emptyLine();
  }
  return {
    lines: nextLines,
    cursorRow: state.cursorRow,
    cursorCol: state.cursorCol,
  };
}
