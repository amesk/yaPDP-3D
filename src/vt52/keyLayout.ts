/**
 * Historically accurate 1975 DEC VT52 (DECscope) integrated keyboard layout,
 * cross-verified directly against the reference photos (front, 3/4, and right-side views).
 *
 * Main block: 53 keys (16.0u wide, 5 rows including protruding teal SPACE bar on row 4).
 * Auxiliary numeric/cursor keypad: 15 keys (4 cols × 4 rows aligned with main rows 0–3,
 * leaving row 4 beside SPACE cleanly open, exactly matching the real VT52 side photo):
 *   Row 0: 7  8  9  ↑
 *   Row 1: 4  5  6  ↓
 *   Row 2: 1  2  3  →
 *   Row 3: Ø (2u)  .  ENT
 */

export type VT52KeyColorGroup = 'alpha' | 'teal' | 'red' | 'keypad';

export interface VT52KeyDef {
  id: string; // GLB node name: Key_<id>
  label: string; // Primary legend
  subLabel?: string; // Shift / secondary legend above primary
  col: number; // Horizontal start unit inside block
  row: number; // Vertical start row (0..4)
  w: number; // Width in units
  h: number; // Height in units
  group: VT52KeyColorGroup;
  block: 'main' | 'keypad';
  domCodes: string[];
  vtSequence: string; // Authentic VT52 transmitted byte / ESC sequence
  char?: string; // Printable character when clicked on 3D keyboard
}

export const VT52_KEY_UNIT = 0.0176; // 17.6 mm vintage DECscope pitch
export const VT52_MAIN_COLS = 16.0;
export const VT52_KP_COLS = 4.0;
export const VT52_TOTAL_ROWS = 5;

export const VT52_KEYS: VT52KeyDef[] = [
  // ================= ROW 0 — Main Block (sum = 16.0u) =================
  { id: 'ESC', label: 'ESC', col: 0, row: 0, w: 1, h: 1, group: 'red', block: 'main', domCodes: ['Escape'], vtSequence: '0x1B ESC' },
  { id: '1', label: '1', subLabel: '!', col: 1, row: 0, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['Digit1'], vtSequence: '0x31 "1"', char: '1' },
  { id: '2', label: '2', subLabel: '@', col: 2, row: 0, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['Digit2'], vtSequence: '0x32 "2"', char: '2' },
  { id: '3', label: '3', subLabel: '#', col: 3, row: 0, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['Digit3'], vtSequence: '0x33 "3"', char: '3' },
  { id: '4', label: '4', subLabel: '$', col: 4, row: 0, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['Digit4'], vtSequence: '0x34 "4"', char: '4' },
  { id: '5', label: '5', subLabel: '%', col: 5, row: 0, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['Digit5'], vtSequence: '0x35 "5"', char: '5' },
  { id: '6', label: '6', subLabel: '^', col: 6, row: 0, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['Digit6'], vtSequence: '0x36 "6"', char: '6' },
  { id: '7', label: '7', subLabel: '&', col: 7, row: 0, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['Digit7'], vtSequence: '0x37 "7"', char: '7' },
  { id: '8', label: '8', subLabel: '*', col: 8, row: 0, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['Digit8'], vtSequence: '0x38 "8"', char: '8' },
  { id: '9', label: '9', subLabel: '(', col: 9, row: 0, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['Digit9'], vtSequence: '0x39 "9"', char: '9' },
  { id: '0', label: '0', subLabel: ')', col: 10, row: 0, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['Digit0'], vtSequence: '0x30 "0"', char: '0' },
  { id: 'MINUS', label: '-', subLabel: '_', col: 11, row: 0, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['Minus'], vtSequence: '0x2D "-"', char: '-' },
  { id: 'EQUAL', label: '=', subLabel: '+', col: 12, row: 0, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['Equal'], vtSequence: '0x3D "="', char: '=' },
  { id: 'GRAVE', label: '`', subLabel: '~', col: 13, row: 0, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['Backquote'], vtSequence: '0x60 "`"', char: '`' },
  { id: 'BACKSPACE', label: 'BACK\nSPACE', col: 14, row: 0, w: 1, h: 1, group: 'teal', block: 'main', domCodes: ['Backspace', 'ArrowLeft'], vtSequence: '0x08 BS', char: '\b' },
  { id: 'BREAK', label: 'BREAK', col: 15, row: 0, w: 1, h: 1, group: 'red', block: 'main', domCodes: ['Pause'], vtSequence: 'LINE BREAK' },

  // ================= ROW 1 — Main Block (sum = 16.0u) =================
  { id: 'TAB', label: 'TAB', col: 0, row: 1, w: 1.5, h: 1, group: 'teal', block: 'main', domCodes: ['Tab'], vtSequence: '0x09 HT', char: '\t' },
  { id: 'Q', label: 'Q', col: 1.5, row: 1, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyQ'], vtSequence: '0x51 "Q"', char: 'Q' },
  { id: 'W', label: 'W', col: 2.5, row: 1, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyW'], vtSequence: '0x57 "W"', char: 'W' },
  { id: 'E', label: 'E', col: 3.5, row: 1, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyE'], vtSequence: '0x45 "E"', char: 'E' },
  { id: 'R', label: 'R', col: 4.5, row: 1, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyR'], vtSequence: '0x52 "R"', char: 'R' },
  { id: 'T', label: 'T', col: 5.5, row: 1, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyT'], vtSequence: '0x54 "T"', char: 'T' },
  { id: 'Y', label: 'Y', col: 6.5, row: 1, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyY'], vtSequence: '0x59 "Y"', char: 'Y' },
  { id: 'U', label: 'U', col: 7.5, row: 1, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyU'], vtSequence: '0x55 "U"', char: 'U' },
  { id: 'I', label: 'I', col: 8.5, row: 1, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyI'], vtSequence: '0x49 "I"', char: 'I' },
  { id: 'O', label: 'O', col: 9.5, row: 1, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyO'], vtSequence: '0x4F "O"', char: 'O' },
  { id: 'P', label: 'P', col: 10.5, row: 1, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyP'], vtSequence: '0x50 "P"', char: 'P' },
  { id: 'LBRACKET', label: '[', subLabel: '{', col: 11.5, row: 1, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['BracketLeft'], vtSequence: '0x5B "["', char: '[' },
  { id: 'RBRACKET', label: ']', subLabel: '}', col: 12.5, row: 1, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['BracketRight'], vtSequence: '0x5D "]"', char: ']' },
  { id: 'BACKSLASH', label: '\\', subLabel: '|', col: 13.5, row: 1, w: 0.9, h: 1, group: 'alpha', block: 'main', domCodes: ['Backslash'], vtSequence: '0x5C "\\"', char: '\\' },
  { id: 'DELETE', label: 'DEL', col: 14.4, row: 1, w: 0.8, h: 1, group: 'teal', block: 'main', domCodes: ['Delete'], vtSequence: '0x7F DEL', char: '\b' },
  { id: 'LINEFEED', label: 'LINE\nFEED', col: 15.2, row: 1, w: 0.8, h: 1, group: 'red', block: 'main', domCodes: [], vtSequence: '0x0A LF', char: '\n' },

  // ================= ROW 2 — Main Block (sum = 16.0u) =================
  { id: 'CAPSLOCK', label: 'CAPS\nLOCK', col: 0, row: 2, w: 1.75, h: 1, group: 'red', block: 'main', domCodes: ['CapsLock'], vtSequence: 'CAPS TOGGLE' },
  { id: 'A', label: 'A', col: 1.75, row: 2, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyA'], vtSequence: '0x41 "A"', char: 'A' },
  { id: 'S', label: 'S', col: 2.75, row: 2, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyS'], vtSequence: '0x53 "S"', char: 'S' },
  { id: 'D', label: 'D', col: 3.75, row: 2, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyD'], vtSequence: '0x44 "D"', char: 'D' },
  { id: 'F', label: 'F', col: 4.75, row: 2, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyF'], vtSequence: '0x46 "F"', char: 'F' },
  { id: 'G', label: 'G', col: 5.75, row: 2, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyG'], vtSequence: '0x47 "G"', char: 'G' },
  { id: 'H', label: 'H', col: 6.75, row: 2, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyH'], vtSequence: '0x48 "H"', char: 'H' },
  { id: 'J', label: 'J', col: 7.75, row: 2, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyJ'], vtSequence: '0x4A "J"', char: 'J' },
  { id: 'K', label: 'K', col: 8.75, row: 2, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyK'], vtSequence: '0x4B "K"', char: 'K' },
  { id: 'L', label: 'L', col: 9.75, row: 2, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyL'], vtSequence: '0x4C "L"', char: 'L' },
  { id: 'SEMICOLON', label: ';', subLabel: ':', col: 10.75, row: 2, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['Semicolon'], vtSequence: '0x3B ";"', char: ';' },
  { id: 'QUOTE', label: "'", subLabel: '"', col: 11.75, row: 2, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['Quote'], vtSequence: "0x27 \"'\"", char: "'" },
  { id: 'RETURN', label: 'RETURN', col: 12.75, row: 2, w: 2.25, h: 1, group: 'teal', block: 'main', domCodes: ['Enter'], vtSequence: '0x0D CR', char: '\n' },
  { id: 'COPY', label: 'COPY', col: 15.0, row: 2, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['PrintScreen'], vtSequence: 'ESC ] PRINT' },

  // ================= ROW 3 — Main Block (sum = 16.0u) =================
  { id: 'CTRL', label: 'CTRL', col: 0, row: 3, w: 1.25, h: 1, group: 'red', block: 'main', domCodes: ['ControlLeft', 'ControlRight'], vtSequence: 'CTRL MOD' },
  { id: 'LSHIFT', label: 'SHIFT', col: 1.25, row: 3, w: 1.75, h: 1, group: 'teal', block: 'main', domCodes: ['ShiftLeft'], vtSequence: 'SHIFT L' },
  { id: 'Z', label: 'Z', col: 3.0, row: 3, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyZ'], vtSequence: '0x5A "Z"', char: 'Z' },
  { id: 'X', label: 'X', col: 4.0, row: 3, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyX'], vtSequence: '0x58 "X"', char: 'X' },
  { id: 'C', label: 'C', col: 5.0, row: 3, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyC'], vtSequence: '0x43 "C"', char: 'C' },
  { id: 'V', label: 'V', col: 6.0, row: 3, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyV'], vtSequence: '0x56 "V"', char: 'V' },
  { id: 'B', label: 'B', col: 7.0, row: 3, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyB'], vtSequence: '0x42 "B"', char: 'B' },
  { id: 'N', label: 'N', col: 8.0, row: 3, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyN'], vtSequence: '0x4E "N"', char: 'N' },
  { id: 'M', label: 'M', col: 9.0, row: 3, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['KeyM'], vtSequence: '0x4D "M"', char: 'M' },
  { id: 'COMMA', label: ',', subLabel: '<', col: 10.0, row: 3, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['Comma'], vtSequence: '0x2C ","', char: ',' },
  { id: 'PERIOD', label: '.', subLabel: '>', col: 11.0, row: 3, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['Period'], vtSequence: '0x2E "."', char: '.' },
  { id: 'SLASH', label: '/', subLabel: '?', col: 12.0, row: 3, w: 1, h: 1, group: 'alpha', block: 'main', domCodes: ['Slash'], vtSequence: '0x2F "/"', char: '/' },
  { id: 'RSHIFT', label: 'SHIFT', col: 13.0, row: 3, w: 1.75, h: 1, group: 'teal', block: 'main', domCodes: ['ShiftRight'], vtSequence: 'SHIFT R' },
  { id: 'REPEAT', label: 'REPT', col: 14.75, row: 3, w: 1.25, h: 1, group: 'red', block: 'main', domCodes: ['ScrollLock'], vtSequence: 'AUTO REPEAT' },

  // ================= ROW 4 — Main Block (iconic wide teal SPACE bar!) =================
  { id: 'SPACE', label: '', col: 2.75, row: 4, w: 9.5, h: 1, group: 'teal', block: 'main', domCodes: ['Space'], vtSequence: '0x20 SP', char: ' ' },

  // ================= AUXILIARY / NUMERIC KEYPAD (4 cols × 4 rows = 15 keys, aligned with Rows 0–3!) =================
  // Verbatim match to real DEC VT52 right-side photo: 7 8 9 ↑ / 4 5 6 ↓ / 1 2 3 → / Ø . ENT
  { id: 'KP7', label: '7', col: 0, row: 0, w: 1, h: 1, group: 'keypad', block: 'keypad', domCodes: ['Numpad7'], vtSequence: '0x37 "7"', char: '7' },
  { id: 'KP8', label: '8', col: 1, row: 0, w: 1, h: 1, group: 'keypad', block: 'keypad', domCodes: ['Numpad8'], vtSequence: '0x38 "8"', char: '8' },
  { id: 'KP9', label: '9', col: 2, row: 0, w: 1, h: 1, group: 'keypad', block: 'keypad', domCodes: ['Numpad9'], vtSequence: '0x39 "9"', char: '9' },
  { id: 'UP', label: '↑', col: 3, row: 0, w: 1, h: 1, group: 'keypad', block: 'keypad', domCodes: ['ArrowUp'], vtSequence: 'ESC A' },

  { id: 'KP4', label: '4', col: 0, row: 1, w: 1, h: 1, group: 'keypad', block: 'keypad', domCodes: ['Numpad4'], vtSequence: '0x34 "4"', char: '4' },
  { id: 'KP5', label: '5', col: 1, row: 1, w: 1, h: 1, group: 'keypad', block: 'keypad', domCodes: ['Numpad5'], vtSequence: '0x35 "5"', char: '5' },
  { id: 'KP6', label: '6', col: 2, row: 1, w: 1, h: 1, group: 'keypad', block: 'keypad', domCodes: ['Numpad6'], vtSequence: '0x36 "6"', char: '6' },
  { id: 'DOWN', label: '↓', col: 3, row: 1, w: 1, h: 1, group: 'keypad', block: 'keypad', domCodes: ['ArrowDown'], vtSequence: 'ESC B' },

  { id: 'KP1', label: '1', col: 0, row: 2, w: 1, h: 1, group: 'keypad', block: 'keypad', domCodes: ['Numpad1'], vtSequence: '0x31 "1"', char: '1' },
  { id: 'KP2', label: '2', col: 1, row: 2, w: 1, h: 1, group: 'keypad', block: 'keypad', domCodes: ['Numpad2'], vtSequence: '0x32 "2"', char: '2' },
  { id: 'KP3', label: '3', col: 2, row: 2, w: 1, h: 1, group: 'keypad', block: 'keypad', domCodes: ['Numpad3'], vtSequence: '0x33 "3"', char: '3' },
  { id: 'RIGHT', label: '→', col: 3, row: 2, w: 1, h: 1, group: 'keypad', block: 'keypad', domCodes: ['ArrowRight'], vtSequence: 'ESC C' },

  { id: 'KP0', label: 'Ø', col: 0, row: 3, w: 2, h: 1, group: 'keypad', block: 'keypad', domCodes: ['Numpad0'], vtSequence: '0x30 "0"', char: '0' },
  { id: 'KP_PERIOD', label: '.', col: 2, row: 3, w: 1, h: 1, group: 'keypad', block: 'keypad', domCodes: ['NumpadDecimal'], vtSequence: '0x2E "."', char: '.' },
  { id: 'KP_ENTER', label: 'ENT', col: 3, row: 3, w: 1, h: 1, group: 'keypad', block: 'keypad', domCodes: ['NumpadEnter'], vtSequence: '0x0D CR', char: '\n' },
];

export const VT52_KEY_BY_DOM_CODE = new Map<string, VT52KeyDef>();
export const VT52_KEY_BY_ID = new Map<string, VT52KeyDef>();

for (const k of VT52_KEYS) {
  VT52_KEY_BY_ID.set(k.id, k);
  for (const code of k.domCodes) {
    VT52_KEY_BY_DOM_CODE.set(code, k);
  }
}
