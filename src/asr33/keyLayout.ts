/**
 * Authentic Teletype Model 33 ASR bit-paired ASCII keyboard layout.
 * 4 staggered rows matching the 1963–1977 cylindrical keycap array.
 */

export type ASR33KeyGroup = 'alpha' | 'num' | 'special' | 'break' | 'space';

export interface ASR33KeyDef {
  /** Unique identifier used for 3D node name (`Key_<id>`) and raycasting */
  id: string;
  /** Row index 0 (top) .. 4 (spacebar) */
  row: number;
  /** Horizontal start position in key units */
  x: number;
  /** Width in key units (1.0 = standard cylindrical key) */
  w: number;
  /** Main unshifted legend */
  label: string;
  /** Shifted legend (above main legend) */
  shiftLabel?: string;
  /** Printed CTRL legend (rarely on cap front/top in small type, e.g. XON, XOFF, WRU, BELL) */
  ctrlLabel?: string;
  /** Visual material group */
  group: ASR33KeyGroup;
  /** Unshifted ASCII byte (if character key) */
  ascii?: number;
  /** Shifted ASCII byte */
  shiftAscii?: number;
  /** Control ASCII byte (when CTRL held) */
  ctrlAscii?: number;
  /** Browser KeyboardEvent.code mapping for physical typing animation */
  code?: string;
}

export const ASR33_KEY_PITCH = 0.0192; // 19.2 mm center-to-center (slightly roomier than modern 19.05)

export const ASR33_KEYS: ASR33KeyDef[] = [
  // ================= ROW 0: Digits + Bit-Paired Symbols + Escape / Rub Out =================
  { id: 'ESC', row: 0, x: 0.0, w: 1.0, label: 'ALT\nMODE', group: 'special', ascii: 0x1b, code: 'Escape' },
  { id: '1', row: 0, x: 1.0, w: 1.0, label: '1', shiftLabel: '!', group: 'num', ascii: 0x31, shiftAscii: 0x21, code: 'Digit1' },
  { id: '2', row: 0, x: 2.0, w: 1.0, label: '2', shiftLabel: '"', group: 'num', ascii: 0x32, shiftAscii: 0x22, code: 'Digit2' },
  { id: '3', row: 0, x: 3.0, w: 1.0, label: '3', shiftLabel: '#', group: 'num', ascii: 0x33, shiftAscii: 0x23, code: 'Digit3' },
  { id: '4', row: 0, x: 4.0, w: 1.0, label: '4', shiftLabel: '$', group: 'num', ascii: 0x34, shiftAscii: 0x24, code: 'Digit4' },
  { id: '5', row: 0, x: 5.0, w: 1.0, label: '5', shiftLabel: '%', group: 'num', ascii: 0x35, shiftAscii: 0x25, code: 'Digit5' },
  { id: '6', row: 0, x: 6.0, w: 1.0, label: '6', shiftLabel: '&', group: 'num', ascii: 0x36, shiftAscii: 0x26, code: 'Digit6' },
  { id: '7', row: 0, x: 7.0, w: 1.0, label: '7', shiftLabel: "'", group: 'num', ascii: 0x37, shiftAscii: 0x27, code: 'Digit7' },
  { id: '8', row: 0, x: 8.0, w: 1.0, label: '8', shiftLabel: '(', group: 'num', ascii: 0x38, shiftAscii: 0x28, code: 'Digit8' },
  { id: '9', row: 0, x: 9.0, w: 1.0, label: '9', shiftLabel: ')', group: 'num', ascii: 0x39, shiftAscii: 0x29, code: 'Digit9' },
  { id: '0', row: 0, x: 10.0, w: 1.0, label: '0', group: 'num', ascii: 0x30, shiftAscii: 0x30, code: 'Digit0' },
  { id: 'COLON', row: 0, x: 11.0, w: 1.0, label: ':', shiftLabel: '*', group: 'num', ascii: 0x3a, shiftAscii: 0x2a, code: 'Minus' },
  { id: 'MINUS', row: 0, x: 12.0, w: 1.0, label: '-', shiftLabel: '=', group: 'num', ascii: 0x2d, shiftAscii: 0x3d, code: 'Equal' },
  { id: 'RUBOUT', row: 0, x: 13.0, w: 1.15, label: 'RUB\nOUT', group: 'special', ascii: 0x7f, code: 'Backspace' },

  // ================= ROW 1: QWERTY + Authentic ASR-33 O(←), P(@), LF, CR =================
  { id: 'TAB', row: 1, x: 0.25, w: 1.0, label: 'HERE\nIS', group: 'special', code: 'Tab' },
  { id: 'Q', row: 1, x: 1.25, w: 1.0, label: 'Q', ctrlLabel: 'X-ON', group: 'alpha', ascii: 0x51, shiftAscii: 0x51, ctrlAscii: 0x11, code: 'KeyQ' },
  { id: 'W', row: 1, x: 2.25, w: 1.0, label: 'W', group: 'alpha', ascii: 0x57, shiftAscii: 0x57, ctrlAscii: 0x17, code: 'KeyW' },
  { id: 'E', row: 1, x: 3.25, w: 1.0, label: 'E', ctrlLabel: 'WRU', group: 'alpha', ascii: 0x45, shiftAscii: 0x45, ctrlAscii: 0x05, code: 'KeyE' },
  { id: 'R', row: 1, x: 4.25, w: 1.0, label: 'R', group: 'alpha', ascii: 0x52, shiftAscii: 0x52, ctrlAscii: 0x12, code: 'KeyR' },
  { id: 'T', row: 1, x: 5.25, w: 1.0, label: 'T', group: 'alpha', ascii: 0x54, shiftAscii: 0x54, ctrlAscii: 0x14, code: 'KeyT' },
  { id: 'Y', row: 1, x: 6.25, w: 1.0, label: 'Y', group: 'alpha', ascii: 0x59, shiftAscii: 0x59, ctrlAscii: 0x19, code: 'KeyY' },
  { id: 'U', row: 1, x: 7.25, w: 1.0, label: 'U', group: 'alpha', ascii: 0x55, shiftAscii: 0x55, ctrlAscii: 0x15, code: 'KeyU' },
  { id: 'I', row: 1, x: 8.25, w: 1.0, label: 'I', group: 'alpha', ascii: 0x49, shiftAscii: 0x49, ctrlAscii: 0x09, code: 'KeyI' },
  { id: 'O', row: 1, x: 9.25, w: 1.0, label: 'O', shiftLabel: '←', group: 'alpha', ascii: 0x4f, shiftAscii: 0x5f, ctrlAscii: 0x0f, code: 'KeyO' },
  { id: 'P', row: 1, x: 10.25, w: 1.0, label: 'P', shiftLabel: '@', group: 'alpha', ascii: 0x50, shiftAscii: 0x40, ctrlAscii: 0x10, code: 'KeyP' },
  { id: 'LF', row: 1, x: 11.25, w: 1.1, label: 'LINE\nFEED', group: 'special', ascii: 0x0a, code: 'BracketLeft' },
  { id: 'RETURN', row: 1, x: 12.35, w: 1.35, label: 'RETURN', group: 'special', ascii: 0x0d, code: 'Enter' },

  // ================= ROW 2: CTRL + Home Row + Authentic K([), L(\), ;(+), REPT =================
  { id: 'CTRL', row: 2, x: 0.48, w: 1.12, label: 'CTRL', group: 'special', code: 'ControlLeft' },
  { id: 'A', row: 2, x: 1.6, w: 1.0, label: 'A', group: 'alpha', ascii: 0x41, shiftAscii: 0x41, ctrlAscii: 0x01, code: 'KeyA' },
  { id: 'S', row: 2, x: 2.6, w: 1.0, label: 'S', ctrlLabel: 'X-OFF', group: 'alpha', ascii: 0x53, shiftAscii: 0x53, ctrlAscii: 0x13, code: 'KeyS' },
  { id: 'D', row: 2, x: 3.6, w: 1.0, label: 'D', ctrlLabel: 'EOT', group: 'alpha', ascii: 0x44, shiftAscii: 0x44, ctrlAscii: 0x04, code: 'KeyD' },
  { id: 'F', row: 2, x: 4.6, w: 1.0, label: 'F', group: 'alpha', ascii: 0x46, shiftAscii: 0x46, ctrlAscii: 0x06, code: 'KeyF' },
  { id: 'G', row: 2, x: 5.6, w: 1.0, label: 'G', ctrlLabel: 'BELL', group: 'alpha', ascii: 0x47, shiftAscii: 0x47, ctrlAscii: 0x07, code: 'KeyG' },
  { id: 'H', row: 2, x: 6.6, w: 1.0, label: 'H', group: 'alpha', ascii: 0x48, shiftAscii: 0x48, ctrlAscii: 0x08, code: 'KeyH' },
  { id: 'J', row: 2, x: 7.6, w: 1.0, label: 'J', group: 'alpha', ascii: 0x4a, shiftAscii: 0x4a, ctrlAscii: 0x0a, code: 'KeyJ' },
  { id: 'K', row: 2, x: 8.6, w: 1.0, label: 'K', shiftLabel: '[', group: 'alpha', ascii: 0x4b, shiftAscii: 0x5b, ctrlAscii: 0x0b, code: 'KeyK' },
  { id: 'L', row: 2, x: 9.6, w: 1.0, label: 'L', shiftLabel: '\\', group: 'alpha', ascii: 0x4c, shiftAscii: 0x5c, ctrlAscii: 0x0c, code: 'KeyL' },
  { id: 'SEMI', row: 2, x: 10.6, w: 1.0, label: ';', shiftLabel: '+', group: 'num', ascii: 0x3b, shiftAscii: 0x2b, code: 'Semicolon' },
  { id: 'REPT', row: 2, x: 11.6, w: 1.15, label: 'REPT', group: 'special' },
  { id: 'BREAK', row: 2, x: 12.75, w: 1.1, label: 'BREAK', group: 'break' },

  // ================= ROW 3: SHIFT + Bottom Row + Authentic M(]), N(^) =================
  { id: 'LSHIFT', row: 3, x: 0.72, w: 1.25, label: 'SHIFT', group: 'special', code: 'ShiftLeft' },
  { id: 'Z', row: 3, x: 1.97, w: 1.0, label: 'Z', group: 'alpha', ascii: 0x5a, shiftAscii: 0x5a, ctrlAscii: 0x1a, code: 'KeyZ' },
  { id: 'X', row: 3, x: 2.97, w: 1.0, label: 'X', group: 'alpha', ascii: 0x58, shiftAscii: 0x58, ctrlAscii: 0x18, code: 'KeyX' },
  { id: 'C', row: 3, x: 3.97, w: 1.0, label: 'C', group: 'alpha', ascii: 0x43, shiftAscii: 0x43, ctrlAscii: 0x03, code: 'KeyC' },
  { id: 'V', row: 3, x: 4.97, w: 1.0, label: 'V', group: 'alpha', ascii: 0x56, shiftAscii: 0x56, ctrlAscii: 0x16, code: 'KeyV' },
  { id: 'B', row: 3, x: 5.97, w: 1.0, label: 'B', group: 'alpha', ascii: 0x42, shiftAscii: 0x42, ctrlAscii: 0x02, code: 'KeyB' },
  { id: 'N', row: 3, x: 6.97, w: 1.0, label: 'N', shiftLabel: '↑', group: 'alpha', ascii: 0x4e, shiftAscii: 0x5e, ctrlAscii: 0x0e, code: 'KeyN' },
  { id: 'M', row: 3, x: 7.97, w: 1.0, label: 'M', shiftLabel: ']', group: 'alpha', ascii: 0x4d, shiftAscii: 0x5d, ctrlAscii: 0x0d, code: 'KeyM' },
  { id: 'COMMA', row: 3, x: 8.97, w: 1.0, label: ',', shiftLabel: '<', group: 'num', ascii: 0x2c, shiftAscii: 0x3c, code: 'Comma' },
  { id: 'DOT', row: 3, x: 9.97, w: 1.0, label: '.', shiftLabel: '>', group: 'num', ascii: 0x2e, shiftAscii: 0x3e, code: 'Period' },
  { id: 'SLASH', row: 3, x: 10.97, w: 1.0, label: '/', shiftLabel: '?', group: 'num', ascii: 0x2f, shiftAscii: 0x3f, code: 'Slash' },
  { id: 'RSHIFT', row: 3, x: 11.97, w: 1.25, label: 'SHIFT', group: 'special', code: 'ShiftRight' },

  // ================= ROW 4: Iconic wide flat-front Teletype Space Bar =================
  { id: 'SPACE', row: 4, x: 3.1, w: 7.6, label: '', group: 'space', ascii: 0x20, shiftAscii: 0x20, ctrlAscii: 0x00, code: 'Space' },
];

export const ASR33_ANSWERBACK = 'YAPDP-33ASR  110B\r\n';
