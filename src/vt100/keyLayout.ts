/**
 * Historically accurate 1978 DEC VT100 keyboard layout (83 individual keys).
 * Main block spans 16.5u wide (col 0..16.5); gap 1.25u; keypad spans 4.0u (col 17.75..21.75).
 * Total width: 21.75u * 0.018m = 0.3915m, centered inside 0.457m housing.
 */

export type KeyColorGroup = 'alpha' | 'modifier' | 'accent' | 'keypad';

export interface VT100KeyDef {
  id: string; // GLB node name: Key_<id>
  label: string; // Primary legend
  subLabel?: string; // Shift / secondary legend above primary
  col: number; // Horizontal start unit (0..21.75)
  row: number; // Vertical start row (0..4)
  w: number; // Width in units
  h: number; // Height in units (1 or 2 for RETURN / ENTER)
  group: KeyColorGroup;
  domCodes: string[]; // Browser KeyboardEvent.code mappings
  vtSequence: string; // Human-readable VT100 transmitted byte/ESC description
  char?: string; // Printable character when clicked on 3D keyboard
}

export const KEY_UNIT = 0.018; // 18.0 mm pitch
export const KEY_TOTAL_COLS = 21.75;
export const KEY_TOTAL_ROWS = 5;

const KP_COL = 17.75;

export const VT100_KEYS: VT100KeyDef[] = [
  // Row 0 — Main (sum = 16.50)
  { id: 'ESC', label: 'ESC', col: 0, row: 0, w: 1, h: 1, group: 'modifier', domCodes: ['Escape'], vtSequence: '0x1B ESC' },
  { id: '1', label: '1', subLabel: '!', col: 1, row: 0, w: 1, h: 1, group: 'alpha', domCodes: ['Digit1'], vtSequence: '0x31 "1"', char: '1' },
  { id: '2', label: '2', subLabel: '@', col: 2, row: 0, w: 1, h: 1, group: 'alpha', domCodes: ['Digit2'], vtSequence: '0x32 "2"', char: '2' },
  { id: '3', label: '3', subLabel: '#', col: 3, row: 0, w: 1, h: 1, group: 'alpha', domCodes: ['Digit3'], vtSequence: '0x33 "3"', char: '3' },
  { id: '4', label: '4', subLabel: '$', col: 4, row: 0, w: 1, h: 1, group: 'alpha', domCodes: ['Digit4'], vtSequence: '0x34 "4"', char: '4' },
  { id: '5', label: '5', subLabel: '%', col: 5, row: 0, w: 1, h: 1, group: 'alpha', domCodes: ['Digit5'], vtSequence: '0x35 "5"', char: '5' },
  { id: '6', label: '6', subLabel: '^', col: 6, row: 0, w: 1, h: 1, group: 'alpha', domCodes: ['Digit6'], vtSequence: '0x36 "6"', char: '6' },
  { id: '7', label: '7', subLabel: '&', col: 7, row: 0, w: 1, h: 1, group: 'alpha', domCodes: ['Digit7'], vtSequence: '0x37 "7"', char: '7' },
  { id: '8', label: '8', subLabel: '*', col: 8, row: 0, w: 1, h: 1, group: 'alpha', domCodes: ['Digit8'], vtSequence: '0x38 "8"', char: '8' },
  { id: '9', label: '9', subLabel: '(', col: 9, row: 0, w: 1, h: 1, group: 'alpha', domCodes: ['Digit9'], vtSequence: '0x39 "9"', char: '9' },
  { id: '0', label: '0', subLabel: ')', col: 10, row: 0, w: 1, h: 1, group: 'alpha', domCodes: ['Digit0'], vtSequence: '0x30 "0"', char: '0' },
  { id: 'MINUS', label: '-', subLabel: '_', col: 11, row: 0, w: 1, h: 1, group: 'alpha', domCodes: ['Minus'], vtSequence: '0x2D "-"', char: '-' },
  { id: 'EQUAL', label: '=', subLabel: '+', col: 12, row: 0, w: 1, h: 1, group: 'alpha', domCodes: ['Equal'], vtSequence: '0x3D "="', char: '=' },
  { id: 'GRAVE', label: '`', subLabel: '~', col: 13, row: 0, w: 1, h: 1, group: 'alpha', domCodes: ['Backquote'], vtSequence: '0x60 "`"', char: '`' },
  { id: 'BACKSPACE', label: 'BACK\nSPACE', col: 14, row: 0, w: 1.25, h: 1, group: 'modifier', domCodes: ['Backspace'], vtSequence: '0x08 BS', char: '\b' },
  { id: 'BREAK', label: 'BREAK', col: 15.25, row: 0, w: 1.25, h: 1, group: 'accent', domCodes: ['Pause'], vtSequence: 'LINE BREAK' },

  // Row 1 — Main (sum = 14.5 + tall RETURN 2.0 = 16.50)
  { id: 'TAB', label: 'TAB', col: 0, row: 1, w: 1.5, h: 1, group: 'modifier', domCodes: ['Tab'], vtSequence: '0x09 HT', char: '\t' },
  { id: 'Q', label: 'Q', col: 1.5, row: 1, w: 1, h: 1, group: 'alpha', domCodes: ['KeyQ'], vtSequence: '0x51 "Q"', char: 'Q' },
  { id: 'W', label: 'W', col: 2.5, row: 1, w: 1, h: 1, group: 'alpha', domCodes: ['KeyW'], vtSequence: '0x57 "W"', char: 'W' },
  { id: 'E', label: 'E', col: 3.5, row: 1, w: 1, h: 1, group: 'alpha', domCodes: ['KeyE'], vtSequence: '0x45 "E"', char: 'E' },
  { id: 'R', label: 'R', col: 4.5, row: 1, w: 1, h: 1, group: 'alpha', domCodes: ['KeyR'], vtSequence: '0x52 "R"', char: 'R' },
  { id: 'T', label: 'T', col: 5.5, row: 1, w: 1, h: 1, group: 'alpha', domCodes: ['KeyT'], vtSequence: '0x54 "T"', char: 'T' },
  { id: 'Y', label: 'Y', col: 6.5, row: 1, w: 1, h: 1, group: 'alpha', domCodes: ['KeyY'], vtSequence: '0x59 "Y"', char: 'Y' },
  { id: 'U', label: 'U', col: 7.5, row: 1, w: 1, h: 1, group: 'alpha', domCodes: ['KeyU'], vtSequence: '0x55 "U"', char: 'U' },
  { id: 'I', label: 'I', col: 8.5, row: 1, w: 1, h: 1, group: 'alpha', domCodes: ['KeyI'], vtSequence: '0x49 "I"', char: 'I' },
  { id: 'O', label: 'O', col: 9.5, row: 1, w: 1, h: 1, group: 'alpha', domCodes: ['KeyO'], vtSequence: '0x4F "O"', char: 'O' },
  { id: 'P', label: 'P', col: 10.5, row: 1, w: 1, h: 1, group: 'alpha', domCodes: ['KeyP'], vtSequence: '0x50 "P"', char: 'P' },
  { id: 'LBRACKET', label: '[', subLabel: '{', col: 11.5, row: 1, w: 1, h: 1, group: 'alpha', domCodes: ['BracketLeft'], vtSequence: '0x5B "["', char: '[' },
  { id: 'RBRACKET', label: ']', subLabel: '}', col: 12.5, row: 1, w: 1, h: 1, group: 'alpha', domCodes: ['BracketRight'], vtSequence: '0x5D "]"', char: ']' },
  { id: 'DELETE', label: 'DEL', col: 13.5, row: 1, w: 1, h: 1, group: 'modifier', domCodes: ['Delete'], vtSequence: '0x7F DEL', char: '\b' },
  { id: 'RETURN', label: 'RETURN', col: 14.5, row: 1, w: 2.0, h: 2.0, group: 'modifier', domCodes: ['Enter'], vtSequence: '0x0D CR', char: '\n' },

  // Row 2 — Main (sum = 14.5 + occupied by tall RETURN 2.0 = 16.50)
  { id: 'CTRL', label: 'CTRL', col: 0, row: 2, w: 1.25, h: 1, group: 'modifier', domCodes: ['ControlLeft', 'ControlRight'], vtSequence: 'CTRL MOD' },
  { id: 'CAPSLOCK', label: 'CAPS\nLOCK', col: 1.25, row: 2, w: 1.25, h: 1, group: 'modifier', domCodes: ['CapsLock'], vtSequence: 'CAPS TOGGLE' },
  { id: 'A', label: 'A', col: 2.5, row: 2, w: 1, h: 1, group: 'alpha', domCodes: ['KeyA'], vtSequence: '0x41 "A"', char: 'A' },
  { id: 'S', label: 'S', col: 3.5, row: 2, w: 1, h: 1, group: 'alpha', domCodes: ['KeyS'], vtSequence: '0x53 "S"', char: 'S' },
  { id: 'D', label: 'D', col: 4.5, row: 2, w: 1, h: 1, group: 'alpha', domCodes: ['KeyD'], vtSequence: '0x44 "D"', char: 'D' },
  { id: 'F', label: 'F', col: 5.5, row: 2, w: 1, h: 1, group: 'alpha', domCodes: ['KeyF'], vtSequence: '0x46 "F"', char: 'F' },
  { id: 'G', label: 'G', col: 6.5, row: 2, w: 1, h: 1, group: 'alpha', domCodes: ['KeyG'], vtSequence: '0x47 "G"', char: 'G' },
  { id: 'H', label: 'H', col: 7.5, row: 2, w: 1, h: 1, group: 'alpha', domCodes: ['KeyH'], vtSequence: '0x48 "H"', char: 'H' },
  { id: 'J', label: 'J', col: 8.5, row: 2, w: 1, h: 1, group: 'alpha', domCodes: ['KeyJ'], vtSequence: '0x4A "J"', char: 'J' },
  { id: 'K', label: 'K', col: 9.5, row: 2, w: 1, h: 1, group: 'alpha', domCodes: ['KeyK'], vtSequence: '0x4B "K"', char: 'K' },
  { id: 'L', label: 'L', col: 10.5, row: 2, w: 1, h: 1, group: 'alpha', domCodes: ['KeyL'], vtSequence: '0x4C "L"', char: 'L' },
  { id: 'SEMICOLON', label: ';', subLabel: ':', col: 11.5, row: 2, w: 1, h: 1, group: 'alpha', domCodes: ['Semicolon'], vtSequence: '0x3B ";"', char: ';' },
  { id: 'QUOTE', label: "'", subLabel: '"', col: 12.5, row: 2, w: 1, h: 1, group: 'alpha', domCodes: ['Quote'], vtSequence: "0x27 \"'\"", char: "'" },
  { id: 'BACKSLASH', label: '\\', subLabel: '|', col: 13.5, row: 2, w: 1, h: 1, group: 'alpha', domCodes: ['Backslash'], vtSequence: '0x5C "\\"', char: '\\' },

  // Row 3 — Main (sum = 16.50)
  { id: 'NOSCROLL', label: 'NO\nSCROLL', col: 0, row: 3, w: 1.25, h: 1, group: 'modifier', domCodes: ['ScrollLock'], vtSequence: 'XOFF/XON' },
  { id: 'LSHIFT', label: 'SHIFT', col: 1.25, row: 3, w: 1.75, h: 1, group: 'modifier', domCodes: ['ShiftLeft'], vtSequence: 'SHIFT L' },
  { id: 'Z', label: 'Z', col: 3.0, row: 3, w: 1, h: 1, group: 'alpha', domCodes: ['KeyZ'], vtSequence: '0x5A "Z"', char: 'Z' },
  { id: 'X', label: 'X', col: 4.0, row: 3, w: 1, h: 1, group: 'alpha', domCodes: ['KeyX'], vtSequence: '0x58 "X"', char: 'X' },
  { id: 'C', label: 'C', col: 5.0, row: 3, w: 1, h: 1, group: 'alpha', domCodes: ['KeyC'], vtSequence: '0x43 "C"', char: 'C' },
  { id: 'V', label: 'V', col: 6.0, row: 3, w: 1, h: 1, group: 'alpha', domCodes: ['KeyV'], vtSequence: '0x56 "V"', char: 'V' },
  { id: 'B', label: 'B', col: 7.0, row: 3, w: 1, h: 1, group: 'alpha', domCodes: ['KeyB'], vtSequence: '0x42 "B"', char: 'B' },
  { id: 'N', label: 'N', col: 8.0, row: 3, w: 1, h: 1, group: 'alpha', domCodes: ['KeyN'], vtSequence: '0x4E "N"', char: 'N' },
  { id: 'M', label: 'M', col: 9.0, row: 3, w: 1, h: 1, group: 'alpha', domCodes: ['KeyM'], vtSequence: '0x4D "M"', char: 'M' },
  { id: 'COMMA', label: ',', subLabel: '<', col: 10.0, row: 3, w: 1, h: 1, group: 'alpha', domCodes: ['Comma'], vtSequence: '0x2C ","', char: ',' },
  { id: 'PERIOD', label: '.', subLabel: '>', col: 11.0, row: 3, w: 1, h: 1, group: 'alpha', domCodes: ['Period'], vtSequence: '0x2E "."', char: '.' },
  { id: 'SLASH', label: '/', subLabel: '?', col: 12.0, row: 3, w: 1, h: 1, group: 'alpha', domCodes: ['Slash'], vtSequence: '0x2F "/"', char: '/' },
  { id: 'RSHIFT', label: 'SHIFT', col: 13.0, row: 3, w: 1.75, h: 1, group: 'modifier', domCodes: ['ShiftRight'], vtSequence: 'SHIFT R' },
  { id: 'LINEFEED', label: 'LINE\nFEED', col: 14.75, row: 3, w: 1.75, h: 1, group: 'modifier', domCodes: [], vtSequence: '0x0A LF', char: '\n' },

  // Row 4 — Main (SET-UP, SPACE, 4 Arrow keys = 16.50)
  { id: 'SETUP', label: 'SET-UP', col: 0, row: 4, w: 1.5, h: 1, group: 'accent', domCodes: ['F9'], vtSequence: 'LOCAL SET-UP' },
  { id: 'SPACE', label: '', col: 2.5, row: 4, w: 9.0, h: 1, group: 'alpha', domCodes: ['Space'], vtSequence: '0x20 SP', char: ' ' },
  { id: 'LEFT', label: '←', col: 12.5, row: 4, w: 1, h: 1, group: 'modifier', domCodes: ['ArrowLeft'], vtSequence: 'ESC [ D' },
  { id: 'DOWN', label: '↓', col: 13.5, row: 4, w: 1, h: 1, group: 'modifier', domCodes: ['ArrowDown'], vtSequence: 'ESC [ B' },
  { id: 'UP', label: '↑', col: 14.5, row: 4, w: 1, h: 1, group: 'modifier', domCodes: ['ArrowUp'], vtSequence: 'ESC [ A' },
  { id: 'RIGHT', label: '→', col: 15.5, row: 4, w: 1, h: 1, group: 'modifier', domCodes: ['ArrowRight'], vtSequence: 'ESC [ C' },

  // Numeric Keypad (col 17.75 .. 21.75)
  { id: 'PF1', label: 'PF1', col: KP_COL + 0, row: 0, w: 1, h: 1, group: 'accent', domCodes: ['F1'], vtSequence: 'ESC O P' },
  { id: 'PF2', label: 'PF2', col: KP_COL + 1, row: 0, w: 1, h: 1, group: 'accent', domCodes: ['F2'], vtSequence: 'ESC O Q' },
  { id: 'PF3', label: 'PF3', col: KP_COL + 2, row: 0, w: 1, h: 1, group: 'accent', domCodes: ['F3'], vtSequence: 'ESC O R' },
  { id: 'PF4', label: 'PF4', col: KP_COL + 3, row: 0, w: 1, h: 1, group: 'accent', domCodes: ['F4'], vtSequence: 'ESC O S' },

  { id: 'KP7', label: '7', col: KP_COL + 0, row: 1, w: 1, h: 1, group: 'keypad', domCodes: ['Numpad7'], vtSequence: '0x37 "7"', char: '7' },
  { id: 'KP8', label: '8', col: KP_COL + 1, row: 1, w: 1, h: 1, group: 'keypad', domCodes: ['Numpad8'], vtSequence: '0x38 "8"', char: '8' },
  { id: 'KP9', label: '9', col: KP_COL + 2, row: 1, w: 1, h: 1, group: 'keypad', domCodes: ['Numpad9'], vtSequence: '0x39 "9"', char: '9' },
  { id: 'KP_MINUS', label: '-', col: KP_COL + 3, row: 1, w: 1, h: 1, group: 'keypad', domCodes: ['NumpadSubtract'], vtSequence: '0x2D "-"', char: '-' },

  { id: 'KP4', label: '4', col: KP_COL + 0, row: 2, w: 1, h: 1, group: 'keypad', domCodes: ['Numpad4'], vtSequence: '0x34 "4"', char: '4' },
  { id: 'KP5', label: '5', col: KP_COL + 1, row: 2, w: 1, h: 1, group: 'keypad', domCodes: ['Numpad5'], vtSequence: '0x35 "5"', char: '5' },
  { id: 'KP6', label: '6', col: KP_COL + 2, row: 2, w: 1, h: 1, group: 'keypad', domCodes: ['Numpad6'], vtSequence: '0x36 "6"', char: '6' },
  { id: 'KP_COMMA', label: ',', col: KP_COL + 3, row: 2, w: 1, h: 1, group: 'keypad', domCodes: ['NumpadAdd'], vtSequence: '0x2C ","', char: ',' },

  { id: 'KP1', label: '1', col: KP_COL + 0, row: 3, w: 1, h: 1, group: 'keypad', domCodes: ['Numpad1'], vtSequence: '0x31 "1"', char: '1' },
  { id: 'KP2', label: '2', col: KP_COL + 1, row: 3, w: 1, h: 1, group: 'keypad', domCodes: ['Numpad2'], vtSequence: '0x32 "2"', char: '2' },
  { id: 'KP3', label: '3', col: KP_COL + 2, row: 3, w: 1, h: 1, group: 'keypad', domCodes: ['Numpad3'], vtSequence: '0x33 "3"', char: '3' },
  { id: 'KP_ENTER', label: 'ENT\nER', col: KP_COL + 3, row: 3, w: 1, h: 2, group: 'modifier', domCodes: ['NumpadEnter'], vtSequence: '0x0D CR', char: '\n' },

  { id: 'KP0', label: '0', col: KP_COL + 0, row: 4, w: 2, h: 1, group: 'keypad', domCodes: ['Numpad0'], vtSequence: '0x30 "0"', char: '0' },
  { id: 'KP_PERIOD', label: '.', col: KP_COL + 2, row: 4, w: 1, h: 1, group: 'keypad', domCodes: ['NumpadDecimal'], vtSequence: '0x2E "."', char: '.' },
];

export const KEY_BY_DOM_CODE = new Map<string, VT100KeyDef>();
export const KEY_BY_ID = new Map<string, VT100KeyDef>();

for (const k of VT100_KEYS) {
  KEY_BY_ID.set(k.id, k);
  for (const code of k.domCodes) {
    KEY_BY_DOM_CODE.set(code, k);
  }
}
