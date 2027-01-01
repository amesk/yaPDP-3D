/**
 * Remembered screen presentation mode for the VT52 and VT100 terminals:
 * `crt` renders the 3D tube, `text` shows the flat text overlay. The chosen
 * mode is persisted per terminal, so opening the terminal screen again
 * restores the last used presentation instead of falling back to the default.
 */
export type ScreenDisplayMode = 'crt' | 'text';

export type ScreenDisplayTerminal = 'vt52' | 'vt100' | 'ie15';

/** Minimal storage surface so persistence can be unit tested without a browser. */
export interface KeyValueStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

const STORAGE_KEY_PREFIX = 'yapdp3d.screenDisplayMode.';

export function screenDisplayModeKey(terminal: ScreenDisplayTerminal): string {
  return `${STORAGE_KEY_PREFIX}${terminal}`;
}

/** Resolves the browser localStorage, returning null when storage is unavailable. */
export function defaultScreenModeStorage(): KeyValueStorage | null {
  try {
    return typeof globalThis.localStorage === 'undefined' ? null : globalThis.localStorage;
  } catch {
    return null;
  }
}

export function loadScreenDisplayMode(
  terminal: ScreenDisplayTerminal,
  storage: KeyValueStorage | null = defaultScreenModeStorage(),
): ScreenDisplayMode {
  try {
    return storage?.getItem(screenDisplayModeKey(terminal)) === 'text' ? 'text' : 'crt';
  } catch {
    return 'crt';
  }
}

export function saveScreenDisplayMode(
  terminal: ScreenDisplayTerminal,
  mode: ScreenDisplayMode,
  storage: KeyValueStorage | null = defaultScreenModeStorage(),
): void {
  try {
    storage?.setItem(screenDisplayModeKey(terminal), mode);
  } catch {
    // Storage can be unavailable (private mode, disabled cookies): keep in-memory state.
  }
}

export function nextScreenDisplayMode(mode: ScreenDisplayMode): ScreenDisplayMode {
  return mode === 'text' ? 'crt' : 'text';
}

/**
 * The flat text overlay belongs to the terminal screen view ("Экран") only:
 * the keyboard and overview camera presets keep the 3D terminal on screen even
 * when the flat text mode is remembered for that terminal.
 */
export function isTerminalTextOverlayOpen(
  view: string,
  terminal: ScreenDisplayTerminal | null,
  mode: ScreenDisplayMode,
): boolean {
  return terminal !== null && mode === 'text' && view === `${terminal}.screen`;
}
