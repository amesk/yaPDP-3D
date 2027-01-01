import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  backspace,
  createEmptyBuffer,
  createIE15DemoBuffer,
  eraseToEOL,
  eraseToEOS,
  homeCursor,
  moveCursor,
  newLine,
  TerminalState,
  writeText,
} from '../vt100/terminalBuffer';
import { PhosphorType } from '../vt100/screenRenderer';
import {
  IE15_KEYS,
  IE15_KEY_BY_DOM_CODE,
  IE15KeyDef,
} from '../ie15/keyLayout';
import type { IE15IndicatorState } from '../ie15/ie15Geometry';
import { playKeyClick } from '../vt100/sound';
import { ExportStats } from '../vt100/glbExporter';

export type IE15LogSource = 'PC' | '3D';
export type IE15LayoutMode = 'lat' | 'rus';

export interface IE15KeyLogEntry {
  seq: number;
  label: string;
  keyId: string;
  vtSequence: string;
  source: IE15LogSource;
  /** True for ES EVM-only keys that depress physically but do not affect PDP-11 mode. */
  esOnly: boolean;
}

export interface IE15VisualHandle {
  pulseIE15Key: (id: string) => void;
  setIE15KeyPressed: (id: string, pressed: boolean) => void;
  exportIE15Glb: () => Promise<ExportStats>;
}

export interface IE15VisualRef {
  current: IE15VisualHandle | null;
}

export interface IE15ControllerParams {
  /** True while a 15ИЭ-00-013 camera view is active; gates PC keyboard capture. */
  enabled: boolean;
  visualRef: IE15VisualRef;
  globalSoundEnabled?: boolean;
}

export interface IE15ControllerApi {
  terminal: TerminalState;
  inputText: string;
  /** Strictly fixed to green 31ЛМ7И phosphor (no other variants existed). */
  phosphor: PhosphorType;
  showGridGuide: boolean;
  soundEnabled: boolean;
  powerOn: boolean;
  brightness: number;
  layoutMode: IE15LayoutMode;
  nrActive: boolean;
  dupActive: boolean;
  linActive: boolean;
  indicators: IE15IndicatorState;
  heldKeys: string[];
  keyLog: IE15KeyLogEntry[];
  exporting: boolean;
  lastExport: ExportStats | null;
  exportError: string | null;

  handleTerminalInputChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleTerminalInputKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  toggleGridGuide: () => void;
  toggleSound: () => void;
  togglePower: () => void;
  setBrightness: (value: number) => void;
  setLayoutMode: (mode: IE15LayoutMode) => void;
  toggleDup: () => void;
  toggleLin: () => void;
  clearKeyLog: () => void;
  resetDemo: () => void;
  clearScreen: () => void;
  handle3DKeyDown: (def: IE15KeyDef) => void;
  handle3DKeyUp: (def: IE15KeyDef) => void;
  handleExportGlb: () => Promise<void>;
}

function formatKeyLabel(def: IE15KeyDef): string {
  return def.label.replace('\n', ' ') || 'ПРОБЕЛ';
}

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

/**
 * State machine for the Soviet Elektronika 15IE-00-013 terminal in PDP-11
 * (VT52 / KOI-7 "Набор команд №2") mode.
 *
 * - All keys visible on the historical 15VVV-97-006 keyboard depress physically
 *   and emit the reed-switch click sound.
 * - Only keys marked `pdp11Active` mutate the 80x24 buffer or mode lamps.
 * - ES EVM-only keys leave the buffer and lamps untouched and log their status.
 */
export function useIE15Controller({
  enabled,
  visualRef,
  globalSoundEnabled = true,
}: IE15ControllerParams): IE15ControllerApi {
  const inputTextRef = useRef('');
  const seqRef = useRef(0);

  const [terminal, setTerminal] = useState<TerminalState>(() => createIE15DemoBuffer());
  const [inputText, setInputText] = useState('');
  const phosphor: PhosphorType = 'ie15-green';
  const [showGridGuide, setShowGridGuide] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [powerOn, setPowerOn] = useState(true);
  const [brightness, setBrightnessState] = useState(1.0);
  const [layoutMode, setLayoutMode] = useState<IE15LayoutMode>('lat');
  const [nrActive, setNrActive] = useState(false);
  const [dupActive, setDupActive] = useState(true);
  const [linActive, setLinActive] = useState(true);
  const [heldKeys, setHeldKeys] = useState<string[]>([]);
  const [keyLog, setKeyLog] = useState<IE15KeyLogEntry[]>([]);

  const [exporting, setExporting] = useState(false);
  const [lastExport, setLastExport] = useState<ExportStats | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const soundRef = useRef(soundEnabled && globalSoundEnabled);
  soundRef.current = soundEnabled && globalSoundEnabled;

  const powerOnRef = useRef(powerOn);
  powerOnRef.current = powerOn;

  const layoutModeRef = useRef(layoutMode);
  layoutModeRef.current = layoutMode;

  const indicators = useMemo<IE15IndicatorState>(
    () => ({
      LAT: layoutMode === 'lat',
      NR: nrActive,
      PCH: false,
      DUP: dupActive,
      LIN: linActive,
      RED: false,
      SDV: false,
      PRD: false,
    }),
    [layoutMode, nrActive, dupActive, linActive],
  );

  const pushKeyLog = useCallback(
    (
      label: string,
      keyId: string,
      vtSequence: string,
      source: IE15LogSource,
      esOnly: boolean,
    ) => {
      seqRef.current += 1;
      const entry: IE15KeyLogEntry = {
        seq: seqRef.current,
        label,
        keyId,
        vtSequence,
        source,
        esOnly,
      };
      setKeyLog((prev) => [entry, ...prev].slice(0, 18));
    },
    [],
  );

  const addHeld = useCallback((label: string) => {
    setHeldKeys((prev) => (prev.includes(label) ? prev : [...prev, label]));
  }, []);

  const removeHeld = useCallback((label: string) => {
    setHeldKeys((prev) => prev.filter((item) => item !== label));
  }, []);

  const resetDemo = useCallback(() => {
    setTerminal(createIE15DemoBuffer());
    inputTextRef.current = '';
    setInputText('');
  }, []);

  const clearScreen = useCallback(() => {
    setTerminal(createEmptyBuffer());
    inputTextRef.current = '';
    setInputText('');
  }, []);

  const applyKeyToTerminal = useCallback(
    (def: IE15KeyDef, charOverride?: string) => {
      // ES EVM-only keys are physically interactive but logically inactive on PDP-11.
      if (!def.pdp11Active || !powerOnRef.current) return;

      switch (def.id) {
        case 'NS':
        case 'OS':
          setTerminal((prev) => newLine(prev));
          return;
        case 'ZB':
          setTerminal((prev) => backspace(prev));
          return;
        case 'CUR_UP':
          setTerminal((prev) => moveCursor(prev, -1, 0));
          return;
        case 'CUR_DOWN':
          setTerminal((prev) => moveCursor(prev, 1, 0));
          return;
        case 'CUR_LEFT':
          setTerminal((prev) => moveCursor(prev, 0, -1));
          return;
        case 'CUR_RIGHT':
          setTerminal((prev) => moveCursor(prev, 0, 1));
          return;
        case 'CUR_HOME':
          setTerminal((prev) => homeCursor(prev));
          return;
        case 'STS':
          setTerminal((prev) => eraseToEOL(prev));
          return;
        case 'OCHS':
          setTerminal((prev) => eraseToEOS(homeCursor(prev)));
          inputTextRef.current = '';
          setInputText('');
          return;
        case 'SBR':
          resetDemo();
          return;
        case 'RUS':
          setLayoutMode('rus');
          return;
        case 'LAT':
          setLayoutMode('lat');
          return;
        case 'DUP':
          setDupActive((v) => !v);
          return;
        case 'LIN':
          setLinActive((v) => !v);
          return;
        case 'VR':
          setNrActive((v) => !v);
          return;
        case 'TAB':
          setTerminal((prev) => writeText(prev, '\t'));
          return;
        default: {
          if (charOverride) {
            setTerminal((prev) => writeText(prev, charOverride));
            return;
          }
          const ch = layoutModeRef.current === 'rus' ? def.rusChar : def.latChar;
          if (ch) {
            setTerminal((prev) => writeText(prev, ch));
          }
        }
      }
    },
    [resetDemo],
  );

  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const def = IE15_KEY_BY_DOM_CODE.get(e.code);
      const displayLabel = def ? formatKeyLabel(def) : e.key.toUpperCase();
      const keyId = def ? def.id : e.code;
      const vtSeq = def ? def.vtSequence : `KEY ${e.key}`;
      const esOnly = def ? !def.pdp11Active : false;

      if (def) {
        e.preventDefault();
        visualRef.current?.setIE15KeyPressed(def.id, true);
        const typedChar = e.key.length === 1 ? e.key : undefined;
        // Avoid double-toggling mode lamps on key repeat
        if (!e.repeat || (def.id !== 'DUP' && def.id !== 'LIN' && def.id !== 'VR')) {
          applyKeyToTerminal(def, typedChar);
        }
      }

      if (!e.repeat) {
        addHeld(displayLabel);
        pushKeyLog(displayLabel, keyId, vtSeq, 'PC', esOnly);
        if (soundRef.current) {
          playKeyClick(def?.id === 'SPACE' || def?.id === 'NS' || def?.id === 'OS');
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const def = IE15_KEY_BY_DOM_CODE.get(e.code);
      const displayLabel = def ? formatKeyLabel(def) : e.key.toUpperCase();
      if (def) {
        visualRef.current?.setIE15KeyPressed(def.id, false);
      }
      removeHeld(displayLabel);
    };

    const onBlur = () => {
      setHeldKeys([]);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      IE15_KEYS.forEach((k) => visualRef.current?.setIE15KeyPressed(k.id, false));
      setHeldKeys([]);
    };
  }, [enabled, visualRef, addHeld, removeHeld, pushKeyLog, applyKeyToTerminal]);

  const handle3DKeyDown = useCallback(
    (def: IE15KeyDef) => {
      const displayLabel = formatKeyLabel(def);
      addHeld(displayLabel);
      pushKeyLog(displayLabel, def.id, def.vtSequence, '3D', !def.pdp11Active);
      if (soundRef.current) {
        playKeyClick(def.id === 'SPACE' || def.id === 'NS' || def.id === 'OS');
      }
      applyKeyToTerminal(def);
    },
    [addHeld, pushKeyLog, applyKeyToTerminal],
  );

  const handle3DKeyUp = useCallback(
    (def: IE15KeyDef) => {
      removeHeld(formatKeyLabel(def));
    },
    [removeHeld],
  );

  const handleTerminalInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!powerOn) return;
    const nextVal = e.target.value;
    const prevVal = inputTextRef.current;

    if (nextVal.length > prevVal.length && nextVal.startsWith(prevVal)) {
      const added = nextVal.slice(prevVal.length);
      setTerminal((prev) => writeText(prev, added));
    } else if (nextVal.length < prevVal.length && prevVal.startsWith(nextVal)) {
      const deletedCount = prevVal.length - nextVal.length;
      setTerminal((prev) => {
        let s = prev;
        for (let i = 0; i < deletedCount; i++) {
          s = backspace(s);
        }
        return s;
      });
    } else if (nextVal !== prevVal) {
      let common = 0;
      const minLen = Math.min(prevVal.length, nextVal.length);
      while (common < minLen && prevVal[common] === nextVal[common]) {
        common += 1;
      }
      const deletedCount = prevVal.length - common;
      const added = nextVal.slice(common);
      setTerminal((prev) => {
        let s = prev;
        for (let i = 0; i < deletedCount; i++) {
          s = backspace(s);
        }
        return added ? writeText(s, added) : s;
      });
    }

    inputTextRef.current = nextVal;
    setInputText(nextVal);
  };

  const handleTerminalInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!powerOn) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      setTerminal((prev) => newLine(prev));
      inputTextRef.current = '';
      setInputText('');
    } else if (e.key === 'Backspace' && inputTextRef.current.length === 0) {
      e.preventDefault();
      setTerminal((prev) => backspace(prev));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setTerminal((prev) => moveCursor(prev, -1, 0));
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setTerminal((prev) => moveCursor(prev, 1, 0));
    } else if (e.key === 'ArrowLeft' && inputTextRef.current.length === 0) {
      setTerminal((prev) => moveCursor(prev, 0, -1));
    } else if (e.key === 'ArrowRight' && inputTextRef.current.length === 0) {
      setTerminal((prev) => moveCursor(prev, 0, 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setTerminal((prev) => homeCursor(prev));
    } else if (e.key === 'Tab') {
      e.preventDefault();
      setTerminal((prev) => writeText(prev, '\t'));
    }
  };

  const handleExportGlb = async () => {
    if (exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      const stats = await visualRef.current?.exportIE15Glb();
      if (stats) setLastExport(stats);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Ошибка сборки GLB');
    } finally {
      setExporting(false);
    }
  };

  return {
    terminal,
    inputText,
    phosphor,
    showGridGuide,
    soundEnabled,
    powerOn,
    brightness,
    layoutMode,
    nrActive,
    dupActive,
    linActive,
    indicators,
    heldKeys,
    keyLog,
    exporting,
    lastExport,
    exportError,
    handleTerminalInputChange,
    handleTerminalInputKeyDown,
    toggleGridGuide: () => setShowGridGuide((g) => !g),
    toggleSound: () => setSoundEnabled((s) => !s),
    togglePower: () => setPowerOn((p) => !p),
    setBrightness: (value: number) => setBrightnessState(Math.min(1.4, Math.max(0.2, value))),
    setLayoutMode,
    toggleDup: () => setDupActive((v) => !v),
    toggleLin: () => setLinActive((v) => !v),
    clearKeyLog: () => setKeyLog([]),
    resetDemo,
    clearScreen,
    handle3DKeyDown,
    handle3DKeyUp,
    handleExportGlb,
  };
}
