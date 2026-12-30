/**
 * Continuous fanfold paper buffer model for the historical DEC LP11 line printer.
 * Authentic 66-line per page (11-inch form at 6 LPI), 132-column wide carriage.
 */

export const LP_COLS = 132;
export const LP_LINES_PER_PAGE = 66;
export const LP_VISIBLE_WINDOW_LINES = 34;

export interface PaperState {
  /** Zero-indexed absolute printed lines history (line 0 = top of page 1). */
  lines: string[];
  /** Absolute cursor line index where the next print or LF lands. */
  currentLine: number;
  /** Total number of lines actually printed with ink (non-blank). */
  printedCount: number;
  /** Sequence counter incremented on every mechanical paper feed operation. */
  feedSeq: number;
  /** Kind of last operation for sound/animation choreography. */
  lastAction: 'init' | 'print' | 'lf' | 'ff' | 'clear';
  /** Number of lines advanced in the last feed step. */
  lastAdvance: number;
}

export function getPageNumber(lineIndex: number): number {
  return Math.floor(Math.max(0, lineIndex) / LP_LINES_PER_PAGE) + 1;
}

export function getLineInPage(lineIndex: number): number {
  return (Math.max(0, lineIndex) % LP_LINES_PER_PAGE) + 1;
}

function padRight(text: string, width: number): string {
  return text.length >= width ? text.slice(0, width) : text + ' '.repeat(width - text.length);
}

/**
 * Formats a line to fit within the LP11 132-column print line.
 * Expands tabs to standard 8-column stops like DEC PDP-11 print spoolers.
 */
export function formatPrinterLine(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\t') {
      const nextStop = out.length + (8 - (out.length % 8));
      out += ' '.repeat(Math.max(1, nextStop - out.length));
    } else if (ch === '\r' || ch === '\n') {
      continue;
    } else {
      out += ch;
    }
    if (out.length >= LP_COLS) {
      return out.slice(0, LP_COLS);
    }
  }
  return out;
}

/**
 * Ensures the backing line array covers up to `targetLen` entries.
 */
function ensureCapacity(lines: string[], targetIdx: number): string[] {
  if (targetIdx < lines.length) return lines;
  const copy = lines.slice();
  while (copy.length <= targetIdx) {
    copy.push('');
  }
  return copy;
}

export function createEmptyPaper(): PaperState {
  // Start at line 6 on page 1 so the top margin and green-bar header band are nicely framed
  const lines = ensureCapacity([], 0);
  return {
    lines,
    currentLine: 0,
    printedCount: 0,
    feedSeq: 0,
    lastAction: 'clear',
    lastAdvance: 0,
  };
}

export function createDemoPaper(): PaperState {
  const demoLines: string[] = [
    '  ====================================================================================================',
    '   DIGITAL EQUIPMENT CORPORATION     LP11 LINE PRINTER DIAGNOSTIC & LISTING          PAGE   1',
    '   SYSTEM: PDP-11/70  RSX-11M V4.1   DEVICE: LP0:  [132 COL / 300 LPM]               28-DEC-74  15:42',
    '  ====================================================================================================',
    '',
    '  >DIR SY:[1,54]',
    '',
    '  LPDRV.TSK;1         14.      C  12-OCT-74 09:14   LP11 UNIBUS LINE PRINTER DRIVER',
    '  SPOOL.TSK;3         26.         18-NOV-74 14:22   BATCH OUTPUT DESPOOLER',
    '  HELLO.FTN;1          3.         28-DEC-74 15:30   FORTRAN IV TEST PROGRAM',
    '  HELLO.LST;1          5.         28-DEC-74 15:31   COMPILER LISTING',
    '',
    '  TOTAL OF 48./142. BLOCKS IN 4. FILES',
    '',
    '  ----------------------------------------------------------------------------------------------------',
    '   0001       PROGRAM HELLO',
    '   0002 C     DEC LP11-BA GREEN-BAR OUTPUT TEST FOR YAPDP',
    '   0003       DO 10 I = 1, 5',
    '   0004         WRITE(6, 100) I, I*I, I**3',
    '   0005   10  CONTINUE',
    '   0006  100  FORMAT(2X, \'N=\', I2, 4X, \'N^2=\', I3, 4X, \'N^3=\', I4)',
    '   0007       END',
    '  ----------------------------------------------------------------------------------------------------',
    '',
    '  N= 1    N^2=  1    N^3=   1          *** READY FOR OPERATOR INPUT ***',
    '  N= 2    N^2=  4    N^3=   8',
    '  N= 3    N^2=  9    N^3=  27',
    '  N= 4    N^2= 16    N^3=  64',
    '  N= 5    N^2= 25    N^3= 125',
    padRight('  STATUS: ONLINE   FORM LENGTH: 66 LPP   MARGIN: 132 COLS   FEED: TRACTOR PIN', LP_COLS).trimEnd(),
  ];

  return {
    lines: demoLines,
    currentLine: demoLines.length,
    printedCount: demoLines.filter((l) => l.trim().length > 0).length,
    feedSeq: 1,
    lastAction: 'init',
    lastAdvance: 0,
  };
}

/**
 * Prints a line of text at `currentLine` and automatically advances the paper by 1 line (CRLF).
 */
export function printLine(state: PaperState, rawText: string): PaperState {
  const formatted = formatPrinterLine(rawText);
  const lines = ensureCapacity(state.lines, state.currentLine);
  lines[state.currentLine] = formatted;
  const nextLine = state.currentLine + 1;

  // Keep history trimmed neatly to max 1000 lines (shifting? no, just cap gracefully)
  return {
    lines,
    currentLine: nextLine,
    printedCount: state.printedCount + (formatted.trim().length > 0 ? 1 : 0),
    feedSeq: state.feedSeq + 1,
    lastAction: 'print',
    lastAdvance: 1,
  };
}

/**
 * Advances the continuous fanfold paper by exactly 1 blank line (LINE FEED).
 */
export function lineFeed(state: PaperState): PaperState {
  const lines = ensureCapacity(state.lines, state.currentLine);
  const nextLine = state.currentLine + 1;
  return {
    lines,
    currentLine: nextLine,
    printedCount: state.printedCount,
    feedSeq: state.feedSeq + 1,
    lastAction: 'lf',
    lastAdvance: 1,
  };
}

/**
 * Advances the continuous fanfold paper to the top of the next 66-line form/page (FORM FEED).
 * If already at line 0 of a page, advances a full 66-line page (classic LP11 FF behavior).
 */
export function formFeed(state: PaperState): PaperState {
  const lineInPage = state.currentLine % LP_LINES_PER_PAGE;
  const advance = lineInPage === 0 ? LP_LINES_PER_PAGE : LP_LINES_PER_PAGE - lineInPage;
  const nextLine = state.currentLine + advance;
  const lines = ensureCapacity(state.lines, Math.min(nextLine, state.lines.length + advance));
  return {
    lines,
    currentLine: nextLine,
    printedCount: state.printedCount,
    feedSeq: state.feedSeq + 1,
    lastAction: 'ff',
    lastAdvance: advance,
  };
}
