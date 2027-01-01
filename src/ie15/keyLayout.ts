/**
 * Historically accurate Soviet Elektronika 15IE-00-013 keyboard (15VVV-97-006),
 * cross-verified directly against the user's reference photos.
 *
 * Top row: 8 illuminated square indicator windows:
 *   ЛАТ | НР | ПЧ | ДУП | ЛИН | РЕД | СДВ | ПРД
 *
 * Function row: 15 olive-gray keys in five 3-key clusters:
 *   [СБР СТР СТС]  [АР1 С1 АР2]  [ПРД ПРМ ВРС]  [ПЧ ДУП ЛИН]  [РЕД СДВ ОЧС]
 *
 * Main block: ЙЦУКЕН / JCUKEN dual-legend keys + olive modifiers + yellowed spacebar.
 * Right side: 3x4 numeric keypad + 3x4 cursor/edit keypad.
 *
 * PDP-11 compatibility ("Набор команд №2", VT52 / KOI-7):
 * - Keys with `pdp11Active: true` drive the 80x24 buffer, mode lamps, and log sequences.
 * - Keys with `pdp11Active: false` (ES EVM mainframe functions) physically depress
 *   and play the key click sound, but do NOT mutate PDP-11 terminal state.
 */

export type IE15KeyColorGroup = 'ivory' | 'yellowed' | 'olive';
export type IE15KeyBlock = 'func' | 'main' | 'numpad' | 'cursor';
export type IE15IndicatorId = 'LAT' | 'NR' | 'PCH' | 'DUP' | 'LIN' | 'RED' | 'SDV' | 'PRD';

export interface IE15IndicatorDef {
  id: IE15IndicatorId;
  label: string;
  /** True for indicators meaningful in PDP-11 (VT52/KOI-7) mode. */
  pdp11Active: boolean;
  /** Normalized X coordinate across the faceplate indicator strip (0..1). */
  xFrac: number;
}

export const IE15_INDICATORS: readonly IE15IndicatorDef[] = [
  { id: 'LAT', label: 'ЛАТ', pdp11Active: true, xFrac: 0.11 },
  { id: 'NR', label: 'НР', pdp11Active: true, xFrac: 0.215 },
  { id: 'PCH', label: 'ПЧ', pdp11Active: false, xFrac: 0.32 },
  { id: 'DUP', label: 'ДУП', pdp11Active: true, xFrac: 0.425 },
  { id: 'LIN', label: 'ЛИН', pdp11Active: true, xFrac: 0.53 },
  { id: 'RED', label: 'РЕД', pdp11Active: false, xFrac: 0.635 },
  { id: 'SDV', label: 'СДВ', pdp11Active: false, xFrac: 0.74 },
  { id: 'PRD', label: 'ПРД', pdp11Active: false, xFrac: 0.845 },
];

export interface IE15KeyDef {
  id: string; // GLB node name: Key_<id>
  label: string; // Top / primary legend (Cyrillic or function)
  subLabel?: string; // Bottom / secondary legend (Latin or shifted symbol)
  /** Centre X coordinate in key units relative to the keyboard faceplate left edge. */
  x: number;
  /** Centre row coordinate in key units from top of that block (0 = top). */
  row: number;
  w: number;
  h: number;
  group: IE15KeyColorGroup;
  block: IE15KeyBlock;
  domCodes: string[];
  /** True when the key was used with PDP-11 / SM-4 / Elektronika-60 (VT52 mode). */
  pdp11Active: boolean;
  /** Human-readable transmitted code or ES EVM notice shown in the dock key log. */
  vtSequence: string;
  /** Printable character in Cyrillic (РУС) mode on 3D click. */
  rusChar?: string;
  /** Printable character in Latin (ЛАТ) mode on 3D click. */
  latChar?: string;
}

export const IE15_KEY_UNIT = 0.0185; // 18.5 mm vintage Soviet reed-switch pitch

const ES_NOTE = 'ЕС ЭВМ (неактивна в режиме PDP-11)';

export const IE15_KEYS: IE15KeyDef[] = [
  // ================= TOP FUNCTION ROW — 5 clusters of 3 keys (15 olive keys) =================
  // Cluster 1: [СБР СТР СТС]
  { id: 'SBR', label: 'СБР', x: 1.0, row: 0, w: 1, h: 1, group: 'olive', block: 'func', domCodes: ['F1'], pdp11Active: true, vtSequence: 'СБРОС (VT52 RESET)' },
  { id: 'STR', label: 'СТР', x: 2.02, row: 0, w: 1, h: 1, group: 'olive', block: 'func', domCodes: ['F2'], pdp11Active: false, vtSequence: ES_NOTE },
  { id: 'STS', label: 'СТС', x: 3.04, row: 0, w: 1, h: 1, group: 'olive', block: 'func', domCodes: ['F3'], pdp11Active: true, vtSequence: 'ESC K (Стереть строку)' },

  // Cluster 2: [АР1 С1 АР2]
  { id: 'AR1', label: 'АР1', x: 6.1, row: 0, w: 1, h: 1, group: 'olive', block: 'func', domCodes: ['F4'], pdp11Active: true, vtSequence: 'ESC P (PF1 / АР1)' },
  { id: 'C1', label: 'С1', x: 7.12, row: 0, w: 1, h: 1, group: 'olive', block: 'func', domCodes: ['Escape'], pdp11Active: true, vtSequence: '0x1B ESC (С1)' },
  { id: 'AR2', label: 'АР2', x: 8.14, row: 0, w: 1, h: 1, group: 'olive', block: 'func', domCodes: ['F5'], pdp11Active: true, vtSequence: 'ESC Q (PF2 / АР2)' },

  // Cluster 3: [ПРД ПРМ ВРС] — ES EVM synchronous transmission controls
  { id: 'PRD', label: 'ПРД', x: 11.4, row: 0, w: 1, h: 1, group: 'olive', block: 'func', domCodes: ['F6'], pdp11Active: false, vtSequence: ES_NOTE },
  { id: 'PRM', label: 'ПРМ', x: 12.42, row: 0, w: 1, h: 1, group: 'olive', block: 'func', domCodes: ['F7'], pdp11Active: false, vtSequence: ES_NOTE },
  { id: 'VRS', label: 'ВРС', x: 13.44, row: 0, w: 1, h: 1, group: 'olive', block: 'func', domCodes: ['F8'], pdp11Active: false, vtSequence: ES_NOTE },

  // Cluster 4: [ПЧ ДУП ЛИН]
  { id: 'PCH', label: 'ПЧ', x: 15.65, row: 0, w: 1, h: 1, group: 'olive', block: 'func', domCodes: ['PrintScreen', 'F9'], pdp11Active: false, vtSequence: ES_NOTE },
  { id: 'DUP', label: 'ДУП', x: 16.67, row: 0, w: 1, h: 1, group: 'olive', block: 'func', domCodes: ['F10'], pdp11Active: true, vtSequence: 'ДУПЛЕКС (FULL/HALF)' },
  { id: 'LIN', label: 'ЛИН', x: 17.69, row: 0, w: 1, h: 1, group: 'olive', block: 'func', domCodes: ['F11'], pdp11Active: true, vtSequence: 'ЛИНИЯ (ON LINE/LOCAL)' },

  // Cluster 5: [РЕД СДВ ОЧС]
  { id: 'RED', label: 'РЕД', x: 19.25, row: 0, w: 1, h: 1, group: 'olive', block: 'func', domCodes: ['Insert'], pdp11Active: false, vtSequence: ES_NOTE },
  { id: 'SDV', label: 'СДВ', x: 20.27, row: 0, w: 1, h: 1, group: 'olive', block: 'func', domCodes: ['ScrollLock'], pdp11Active: false, vtSequence: ES_NOTE },
  { id: 'OCHS', label: 'ОЧС', x: 21.29, row: 0, w: 1, h: 1, group: 'olive', block: 'func', domCodes: ['F12'], pdp11Active: true, vtSequence: 'ESC H ESC J (Очистить)' },

  // ================= MAIN BLOCK ROW 0 (digits + ТАБ + ГТ) =================
  { id: 'SEMI', label: ';', subLabel: '+', x: 0.9, row: 0, w: 1, h: 1, group: 'yellowed', block: 'main', domCodes: ['Backquote'], pdp11Active: true, vtSequence: '0x3B ";"', rusChar: ';', latChar: ';' },
  { id: '1', label: '1', subLabel: '!', x: 1.92, row: 0, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['Digit1'], pdp11Active: true, vtSequence: '0x31 "1"', rusChar: '1', latChar: '1' },
  { id: '2', label: '2', subLabel: '"', x: 2.94, row: 0, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['Digit2'], pdp11Active: true, vtSequence: '0x32 "2"', rusChar: '2', latChar: '2' },
  { id: '3', label: '3', subLabel: '#', x: 3.96, row: 0, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['Digit3'], pdp11Active: true, vtSequence: '0x33 "3"', rusChar: '3', latChar: '3' },
  { id: '4', label: '4', subLabel: '¤', x: 4.98, row: 0, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['Digit4'], pdp11Active: true, vtSequence: '0x34 "4"', rusChar: '4', latChar: '4' },
  { id: '5', label: '5', subLabel: '%', x: 6.0, row: 0, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['Digit5'], pdp11Active: true, vtSequence: '0x35 "5"', rusChar: '5', latChar: '5' },
  { id: '6', label: '6', subLabel: '&', x: 7.02, row: 0, w: 1, h: 1, group: 'yellowed', block: 'main', domCodes: ['Digit6'], pdp11Active: true, vtSequence: '0x36 "6"', rusChar: '6', latChar: '6' },
  { id: '7', label: '7', subLabel: "'", x: 8.04, row: 0, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['Digit7'], pdp11Active: true, vtSequence: '0x37 "7"', rusChar: '7', latChar: '7' },
  { id: '8', label: '8', subLabel: '(', x: 9.06, row: 0, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['Digit8'], pdp11Active: true, vtSequence: '0x38 "8"', rusChar: '8', latChar: '8' },
  { id: '9', label: '9', subLabel: ')', x: 10.08, row: 0, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['Digit9'], pdp11Active: true, vtSequence: '0x39 "9"', rusChar: '9', latChar: '9' },
  { id: '0', label: '0', x: 11.1, row: 0, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['Digit0'], pdp11Active: true, vtSequence: '0x30 "0"', rusChar: '0', latChar: '0' },
  { id: 'MINUS', label: '-', subLabel: '=', x: 12.12, row: 0, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['Minus'], pdp11Active: true, vtSequence: '0x2D "-"', rusChar: '-', latChar: '-' },
  { id: 'TAB', label: 'ТАБ', x: 13.18, row: 0, w: 1.08, h: 1, group: 'olive', block: 'main', domCodes: ['Tab'], pdp11Active: true, vtSequence: '0x09 HT (ТАБ)', rusChar: '\t', latChar: '\t' },
  { id: 'GT', label: 'ГТ', x: 14.25, row: 0, w: 1, h: 1, group: 'olive', block: 'main', domCodes: ['Pause'], pdp11Active: true, vtSequence: 'LINE BREAK (ГТ)' },

  // ================= MAIN BLOCK ROW 1 (ЙЦУКЕН / JCUKEN) =================
  { id: 'J', label: 'Й', subLabel: 'J', x: 1.38, row: 1, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyQ'], pdp11Active: true, vtSequence: 'КОИ-7 Й/J', rusChar: 'Й', latChar: 'J' },
  { id: 'C', label: 'Ц', subLabel: 'C', x: 2.4, row: 1, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyW'], pdp11Active: true, vtSequence: 'КОИ-7 Ц/C', rusChar: 'Ц', latChar: 'C' },
  { id: 'U', label: 'У', subLabel: 'U', x: 3.42, row: 1, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyE'], pdp11Active: true, vtSequence: 'КОИ-7 У/U', rusChar: 'У', latChar: 'U' },
  { id: 'K', label: 'К', subLabel: 'K', x: 4.44, row: 1, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyR'], pdp11Active: true, vtSequence: 'КОИ-7 К/K', rusChar: 'К', latChar: 'K' },
  { id: 'E', label: 'Е', subLabel: 'E', x: 5.46, row: 1, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyT'], pdp11Active: true, vtSequence: 'КОИ-7 Е/E', rusChar: 'Е', latChar: 'E' },
  { id: 'N', label: 'Н', subLabel: 'N', x: 6.48, row: 1, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyY'], pdp11Active: true, vtSequence: 'КОИ-7 Н/N', rusChar: 'Н', latChar: 'N' },
  { id: 'G', label: 'Г', subLabel: 'G', x: 7.5, row: 1, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyU'], pdp11Active: true, vtSequence: 'КОИ-7 Г/G', rusChar: 'Г', latChar: 'G' },
  { id: 'SH', label: 'Ш', subLabel: '[', x: 8.52, row: 1, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyI'], pdp11Active: true, vtSequence: 'КОИ-7 Ш/[', rusChar: 'Ш', latChar: '[' },
  { id: 'SHCH', label: 'Щ', subLabel: ']', x: 9.54, row: 1, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyO'], pdp11Active: true, vtSequence: 'КОИ-7 Щ/]', rusChar: 'Щ', latChar: ']' },
  { id: 'Z', label: 'З', subLabel: 'Z', x: 10.56, row: 1, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyP'], pdp11Active: true, vtSequence: 'КОИ-7 З/Z', rusChar: 'З', latChar: 'Z' },
  { id: 'H', label: 'Х', subLabel: 'H', x: 11.58, row: 1, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['BracketLeft'], pdp11Active: true, vtSequence: 'КОИ-7 Х/H', rusChar: 'Х', latChar: 'H' },
  { id: 'COLON', label: ':', subLabel: '*', x: 12.6, row: 1, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['BracketRight'], pdp11Active: true, vtSequence: '0x3A ":"', rusChar: ':', latChar: '*' },
  { id: 'OS', label: 'ОС', x: 13.72, row: 1, w: 1.2, h: 1, group: 'olive', block: 'main', domCodes: ['Equal'], pdp11Active: true, vtSequence: '0x0D CR (ОС)', rusChar: '\n', latChar: '\n' },

  // ================= MAIN BLOCK ROW 2 (СУ + ФЫВАПРОЛДЖЭ + ЗБ) =================
  { id: 'SU', label: 'СУ', x: 0.72, row: 2, w: 1.05, h: 1, group: 'olive', block: 'main', domCodes: ['ControlLeft', 'ControlRight'], pdp11Active: true, vtSequence: 'CTRL (СУ)' },
  { id: 'F', label: 'Ф', subLabel: 'F', x: 1.82, row: 2, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyA'], pdp11Active: true, vtSequence: 'КОИ-7 Ф/F', rusChar: 'Ф', latChar: 'F' },
  { id: 'Y', label: 'Ы', subLabel: 'Y', x: 2.84, row: 2, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyS'], pdp11Active: true, vtSequence: 'КОИ-7 Ы/Y', rusChar: 'Ы', latChar: 'Y' },
  { id: 'W', label: 'В', subLabel: 'W', x: 3.86, row: 2, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyD'], pdp11Active: true, vtSequence: 'КОИ-7 В/W', rusChar: 'В', latChar: 'W' },
  { id: 'A', label: 'А', subLabel: 'A', x: 4.88, row: 2, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyF'], pdp11Active: true, vtSequence: 'КОИ-7 А/A', rusChar: 'А', latChar: 'A' },
  { id: 'P', label: 'П', subLabel: 'P', x: 5.9, row: 2, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyG'], pdp11Active: true, vtSequence: 'КОИ-7 П/P', rusChar: 'П', latChar: 'P' },
  { id: 'R', label: 'Р', subLabel: 'R', x: 6.92, row: 2, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyH'], pdp11Active: true, vtSequence: 'КОИ-7 Р/R', rusChar: 'Р', latChar: 'R' },
  { id: 'O', label: 'О', subLabel: 'O', x: 7.94, row: 2, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyJ'], pdp11Active: true, vtSequence: 'КОИ-7 О/O', rusChar: 'О', latChar: 'O' },
  { id: 'L', label: 'Л', subLabel: 'L', x: 8.96, row: 2, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyK'], pdp11Active: true, vtSequence: 'КОИ-7 Л/L', rusChar: 'Л', latChar: 'L' },
  { id: 'D', label: 'Д', subLabel: 'D', x: 9.98, row: 2, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyL'], pdp11Active: true, vtSequence: 'КОИ-7 Д/D', rusChar: 'Д', latChar: 'D' },
  { id: 'V', label: 'Ж', subLabel: 'V', x: 11.0, row: 2, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['Semicolon'], pdp11Active: true, vtSequence: 'КОИ-7 Ж/V', rusChar: 'Ж', latChar: 'V' },
  { id: 'E_BACK', label: 'Э', subLabel: '\\', x: 12.02, row: 2, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['Quote'], pdp11Active: true, vtSequence: 'КОИ-7 Э/\\', rusChar: 'Э', latChar: '\\' },
  { id: 'PERIOD_MAIN', label: '.', subLabel: '>', x: 13.04, row: 2, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['Backslash'], pdp11Active: true, vtSequence: '0x2E "."', rusChar: '.', latChar: '.' },
  { id: 'ZB', label: 'ЗБ', x: 14.1, row: 2, w: 1.08, h: 1, group: 'olive', block: 'main', domCodes: ['Backspace', 'Delete'], pdp11Active: true, vtSequence: '0x7F DEL / ЗБ', rusChar: '\b', latChar: '\b' },

  // ================= MAIN BLOCK ROW 3 (ВР + ЯЧСМИТЬБЮ/ + НС) =================
  { id: 'VR', label: 'ВР', x: 1.05, row: 3, w: 1.25, h: 1, group: 'olive', block: 'main', domCodes: ['ShiftLeft', 'ShiftRight'], pdp11Active: true, vtSequence: 'SHIFT (ВР)' },
  { id: 'Q', label: 'Я', subLabel: 'Q', x: 2.25, row: 3, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyZ'], pdp11Active: true, vtSequence: 'КОИ-7 Я/Q', rusChar: 'Я', latChar: 'Q' },
  { id: 'CH', label: 'Ч', subLabel: '^', x: 3.27, row: 3, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyX'], pdp11Active: true, vtSequence: 'КОИ-7 Ч/^', rusChar: 'Ч', latChar: '^' },
  { id: 'S', label: 'С', subLabel: 'S', x: 4.29, row: 3, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyC'], pdp11Active: true, vtSequence: 'КОИ-7 С/S', rusChar: 'С', latChar: 'S' },
  { id: 'M', label: 'М', subLabel: 'M', x: 5.31, row: 3, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyV'], pdp11Active: true, vtSequence: 'КОИ-7 М/M', rusChar: 'М', latChar: 'M' },
  { id: 'I', label: 'И', subLabel: 'I', x: 6.33, row: 3, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyB'], pdp11Active: true, vtSequence: 'КОИ-7 И/I', rusChar: 'И', latChar: 'I' },
  { id: 'T', label: 'Т', subLabel: 'T', x: 7.35, row: 3, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyN'], pdp11Active: true, vtSequence: 'КОИ-7 Т/T', rusChar: 'Т', latChar: 'T' },
  { id: 'X', label: 'Ь', subLabel: 'X', x: 8.37, row: 3, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['KeyM'], pdp11Active: true, vtSequence: 'КОИ-7 Ь/X', rusChar: 'Ь', latChar: 'X' },
  { id: 'B', label: 'Б', subLabel: 'B', x: 9.39, row: 3, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['Comma'], pdp11Active: true, vtSequence: 'КОИ-7 Б/B', rusChar: 'Б', latChar: 'B' },
  { id: 'YU', label: 'Ю', subLabel: '@', x: 10.41, row: 3, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['Period'], pdp11Active: true, vtSequence: 'КОИ-7 Ю/@', rusChar: 'Ю', latChar: '@' },
  { id: 'SLASH', label: '/', subLabel: '?', x: 11.43, row: 3, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: ['Slash'], pdp11Active: true, vtSequence: '0x2F "/"', rusChar: '/', latChar: '/' },
  { id: 'COMMA_MAIN', label: ',', subLabel: '<', x: 12.45, row: 3, w: 1, h: 1, group: 'ivory', block: 'main', domCodes: [], pdp11Active: true, vtSequence: '0x2C ","', rusChar: ',', latChar: ',' },
  { id: 'NS', label: 'НС', x: 13.7, row: 3, w: 1.45, h: 1, group: 'olive', block: 'main', domCodes: ['Enter'], pdp11Active: true, vtSequence: '0x0D 0x0A CR/LF (НС)', rusChar: '\n', latChar: '\n' },

  // ================= MAIN BLOCK ROW 4 (РУС | ПРОБЕЛ | ЛАТ) =================
  { id: 'RUS', label: 'РУС', x: 1.25, row: 4, w: 1.5, h: 1, group: 'olive', block: 'main', domCodes: [], pdp11Active: true, vtSequence: '0x0E SO (РУС)' },
  { id: 'SPACE', label: '', x: 7.45, row: 4, w: 9.2, h: 1, group: 'yellowed', block: 'main', domCodes: ['Space'], pdp11Active: true, vtSequence: '0x20 SP', rusChar: ' ', latChar: ' ' },
  { id: 'LAT', label: 'ЛАТ', x: 13.5, row: 4, w: 1.5, h: 1, group: 'olive', block: 'main', domCodes: [], pdp11Active: true, vtSequence: '0x0F SI (ЛАТ)' },

  // ================= NUMERIC KEYPAD (3x4, cream ivory + yellowed "4" patina from photo 2!) =================
  { id: 'KP7', label: '7', x: 0, row: 0, w: 1, h: 1, group: 'ivory', block: 'numpad', domCodes: ['Numpad7'], pdp11Active: true, vtSequence: '0x37 "7"', rusChar: '7', latChar: '7' },
  { id: 'KP8', label: '8', x: 1.02, row: 0, w: 1, h: 1, group: 'ivory', block: 'numpad', domCodes: ['Numpad8'], pdp11Active: true, vtSequence: '0x38 "8"', rusChar: '8', latChar: '8' },
  { id: 'KP9', label: '9', x: 2.04, row: 0, w: 1, h: 1, group: 'ivory', block: 'numpad', domCodes: ['Numpad9'], pdp11Active: true, vtSequence: '0x39 "9"', rusChar: '9', latChar: '9' },

  { id: 'KP4', label: '4', x: 0, row: 1, w: 1, h: 1, group: 'yellowed', block: 'numpad', domCodes: ['Numpad4'], pdp11Active: true, vtSequence: '0x34 "4"', rusChar: '4', latChar: '4' },
  { id: 'KP5', label: '5', x: 1.02, row: 1, w: 1, h: 1, group: 'ivory', block: 'numpad', domCodes: ['Numpad5'], pdp11Active: true, vtSequence: '0x35 "5"', rusChar: '5', latChar: '5' },
  { id: 'KP6', label: '6', x: 2.04, row: 1, w: 1, h: 1, group: 'ivory', block: 'numpad', domCodes: ['Numpad6'], pdp11Active: true, vtSequence: '0x36 "6"', rusChar: '6', latChar: '6' },

  { id: 'KP1', label: '1', x: 0, row: 2, w: 1, h: 1, group: 'ivory', block: 'numpad', domCodes: ['Numpad1'], pdp11Active: true, vtSequence: '0x31 "1"', rusChar: '1', latChar: '1' },
  { id: 'KP2', label: '2', x: 1.02, row: 2, w: 1, h: 1, group: 'ivory', block: 'numpad', domCodes: ['Numpad2'], pdp11Active: true, vtSequence: '0x32 "2"', rusChar: '2', latChar: '2' },
  { id: 'KP3', label: '3', x: 2.04, row: 2, w: 1, h: 1, group: 'ivory', block: 'numpad', domCodes: ['Numpad3'], pdp11Active: true, vtSequence: '0x33 "3"', rusChar: '3', latChar: '3' },

  { id: 'KP0', label: '0', x: 0.51, row: 3, w: 2.02, h: 1, group: 'ivory', block: 'numpad', domCodes: ['Numpad0'], pdp11Active: true, vtSequence: '0x30 "0"', rusChar: '0', latChar: '0' },
  { id: 'KP_DOT', label: '.', x: 2.04, row: 3, w: 1, h: 1, group: 'ivory', block: 'numpad', domCodes: ['NumpadDecimal'], pdp11Active: true, vtSequence: '0x2E "."', rusChar: '.', latChar: '.' },

  // ================= CURSOR / EDIT KEYPAD (3x4, matching photo 2!) =================
  { id: 'CUR_HOME', label: '↖', x: 0, row: 0, w: 1, h: 1, group: 'ivory', block: 'cursor', domCodes: ['Home'], pdp11Active: true, vtSequence: 'ESC H (Домой)' },
  { id: 'CUR_UP', label: '↑', x: 1.02, row: 0, w: 1, h: 1, group: 'ivory', block: 'cursor', domCodes: ['ArrowUp'], pdp11Active: true, vtSequence: 'ESC A (Вверх)' },
  { id: 'ES_INS_LINE', label: 'ВСТ\nС', x: 2.04, row: 0, w: 1, h: 1, group: 'ivory', block: 'cursor', domCodes: ['PageUp'], pdp11Active: false, vtSequence: ES_NOTE },

  { id: 'CUR_LEFT', label: '←', x: 0, row: 1, w: 1, h: 1, group: 'ivory', block: 'cursor', domCodes: ['ArrowLeft'], pdp11Active: true, vtSequence: 'ESC D (Влево)' },
  { id: 'CUR_RIGHT', label: '→', x: 1.02, row: 1, w: 1, h: 1, group: 'ivory', block: 'cursor', domCodes: ['ArrowRight'], pdp11Active: true, vtSequence: 'ESC C (Вправо)' },
  { id: 'ES_DEL_LINE', label: 'УДЛ\nС', x: 2.04, row: 1, w: 1, h: 1, group: 'ivory', block: 'cursor', domCodes: ['PageDown'], pdp11Active: false, vtSequence: ES_NOTE },

  { id: 'ES_TAB_BACK', label: '⇤', x: 0, row: 2, w: 1, h: 1, group: 'ivory', block: 'cursor', domCodes: [], pdp11Active: false, vtSequence: ES_NOTE },
  { id: 'CUR_DOWN', label: '↓', x: 1.02, row: 2, w: 1, h: 1, group: 'ivory', block: 'cursor', domCodes: ['ArrowDown'], pdp11Active: true, vtSequence: 'ESC B (Вниз)' },
  { id: 'ES_INS_CHAR', label: 'ВСТ\nЗ', x: 2.04, row: 2, w: 1, h: 1, group: 'yellowed', block: 'cursor', domCodes: [], pdp11Active: false, vtSequence: ES_NOTE },

  { id: 'ES_TAB_FWD', label: '⇥', x: 0, row: 3, w: 1, h: 1, group: 'ivory', block: 'cursor', domCodes: [], pdp11Active: false, vtSequence: ES_NOTE },
  { id: 'ES_ROLL', label: '↕', x: 1.02, row: 3, w: 1, h: 1, group: 'yellowed', block: 'cursor', domCodes: ['End'], pdp11Active: false, vtSequence: ES_NOTE },
  { id: 'ES_DEL_CHAR', label: 'УДЛ\nЗ', x: 2.04, row: 3, w: 1, h: 1, group: 'ivory', block: 'cursor', domCodes: [], pdp11Active: false, vtSequence: ES_NOTE },
];

export const IE15_KEY_BY_ID = new Map<string, IE15KeyDef>();
export const IE15_KEY_BY_DOM_CODE = new Map<string, IE15KeyDef>();

for (const key of IE15_KEYS) {
  IE15_KEY_BY_ID.set(key.id, key);
  for (const code of key.domCodes) {
    IE15_KEY_BY_DOM_CODE.set(code, key);
  }
}
