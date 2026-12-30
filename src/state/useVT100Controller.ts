import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  backspace,
  createEmptyBuffer,
  createVT100DemoBuffer,
  moveCursor,
  newLine,
  TerminalState,
  writeText,
} from '../vt100/terminalBuffer';
import { PhosphorType } from '../vt100/screenRenderer';
import { KEY_BY_DOM_CODE, VT100_KEYS, VT100KeyDef } from '../vt100/keyLayout';
import { playKeyClick } from '../vt100/sound';
import { ExportStats } from '../vt100/glbExporter';

export type VT100LogSource = 'PC' | '3D';

export interface VT100KeyLogEntry {
  seq: number;
  label: string;
  keyId: string;
  vtSequence: string;
  source: VT100LogSource;
}

/** Imperative 3D handle subset the controller needs from the room viewport. */
export interface VT100VisualHandle {
  pulseVT100Key: (id: string) => void;
  setVT100KeyPressed: (id: string, pressed: boolean) => void;
  exportVT100Glb: () => Promise<ExportStats>;
}

export interface VT100VisualRef {
  current: VT100VisualHandle | null;
}

export interface VT100ControllerParams {
  /** True while a VT100 camera view is active; gates PC keyboard capture. */
  enabled: boolean;
  visualRef: VT100VisualRef;
  /** Global audio master switch from the room actions panel (defaults to on). */
  globalSoundEnabled?: boolean;
}

export interface VT100ControllerApi {
  // ----- state -----
  terminal: TerminalState;
  inputText: string;
  phosphor: PhosphorType;
  showGridGuide: boolean;
  soundEnabled: boolean;
  heldKeys: string[];
  keyLog: VT100KeyLogEntry[];
  keyCount: number;
  ledOnline: boolean;
  ledLocal: boolean;
  ledKbdLocked: boolean;
  ledL1: boolean;
  exporting: boolean;
  lastExport: ExportStats | null;
  exportError: string | null;

  // ----- actions -----
  handleTerminalInputChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleTerminalInputKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  setPhosphor: (phosphor: PhosphorType) => void;
  toggleGridGuide: () => void;
  toggleSound: () => void;
  toggleLedOnline: () => void;
  toggleLedLocal: () => void;
  toggleLedKbdLocked: () => void;
  toggleLedL1: () => void;
  clearKeyLog: () => void;
  resetDemo: () => void;
  clearScreen: () => void;
  handle3DKeyDown: (def: VT100KeyDef) => void;
  handle3DKeyUp: (def: VT100KeyDef) => void;
  handleExportGlb: () => Promise<void>;
}

/**
 * DEC VT100 state machine ported from the standalone VT100 app:
 * 80x24 terminal buffer, typing input, phosphor/grid guide, front-panel LED
 * mirror (ON LINE, LOCAL, KBD LOCKED, L1), key log, sound, GLB export and PC
 * keyboard capture. Rendering stays in the room viewport; this hook only drives
 * state and calls the imperative visual handle. All state lives inside the
 * hook, so several terminal controllers can coexist in one scene.
 */
export function useVT100Controller({
  enabled,
  visualRef,
  globalSoundEnabled = true,
}: VT100ControllerParams): VT100ControllerApi {
  const inputTextRef = useRef('');
  const seqRef = useRef(0);

  const [terminal, setTerminal] = useState<TerminalState>(() => createVT100DemoBuffer());
  const [inputText, setInputText] = useState('');
  const [phosphor, setPhosphor] = useState<PhosphorType>('p31-green');
  const [showGridGuide, setShowGridGuide] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [heldKeys, setHeldKeys] = useState<string[]>([]);
  const [keyLog, setKeyLog] = useState<VT100KeyLogEntry[]>([]);

  // Front-panel indicator LED mirror
  const [ledOnline, setLedOnline] = useState(true);
  const [ledLocal, setLedLocal] = useState(false);
  const [ledKbdLocked, setLedKbdLocked] = useState(false);
  const [ledL1, setLedL1] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [lastExport, setLastExport] = useState<ExportStats | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const soundRef = useRef(soundEnabled && globalSoundEnabled);
  soundRef.current = soundEnabled && globalSoundEnabled;

  const pushKeyLog = useCallback(
    (label: string, keyId: string, vtSequence: string, source: VT100LogSource) => {
      seqRef.current += 1;
      const entry: VT100KeyLogEntry = {
        seq: seqRef.current,
        label: label.replace('\n', ' ') || 'SPACE',
        keyId,
        vtSequence,
        source,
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

  // Applies a physical/3D key to the VT100 buffer (typing, cursor, enter, backspace).
  // `charOverride` carries the actual typed character from the PC keyboard so case
  // and Shift symbols follow the host layout; 3D key clicks keep the legend char.
  const applyKeyToTerminal = useCallback((def: VT100KeyDef, charOverride?: string) => {
    if (def.id === 'RETURN' || def.id === 'KP_ENTER' || def.id === 'LINEFEED') {
      setTerminal((prev) => newLine(prev));
    } else if (def.id === 'BACKSPACE' || def.id === 'DELETE') {
      setTerminal((prev) => backspace(prev));
    } else if (def.id === 'UP') {
      setTerminal((prev) => moveCursor(prev, -1, 0));
    } else if (def.id === 'DOWN') {
      setTerminal((prev) => moveCursor(prev, 1, 0));
    } else if (def.id === 'LEFT') {
      setTerminal((prev) => moveCursor(prev, 0, -1));
    } else if (def.id === 'RIGHT') {
      setTerminal((prev) => moveCursor(prev, 0, 1));
    } else if (def.char || charOverride) {
      setTerminal((prev) => writeText(prev, charOverride ?? def.char!));
    } else if (def.id === 'SETUP') {
      setLedLocal((v) => !v);
    }
  }, []);

  const isEditableTarget = (target: EventTarget | null): boolean => {
    const el = target as HTMLElement | null;
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  };

  // Physical PC keyboard capture (active only while a VT100 view is shown)
  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      // Let the focused dock/overlay text input handle its own keystrokes.
      if (isEditableTarget(e.target)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const vtDef = KEY_BY_DOM_CODE.get(e.code);
      const displayLabel = vtDef ? vtDef.label.replace('\n', ' ') || 'SPACE' : e.key.toUpperCase();
      const keyId = vtDef ? vtDef.id : e.code;
      const vtSeq = vtDef ? vtDef.vtSequence : `KEY ${e.key}`;

      if (vtDef) {
        e.preventDefault();
        visualRef.current?.setVT100KeyPressed(vtDef.id, true);
        // Preserve the typed character (lowercase/uppercase and Shift symbols).
        const typedChar = e.key.length === 1 ? e.key : undefined;
        applyKeyToTerminal(vtDef, typedChar);
      }

      if (!e.repeat) {
        addHeld(displayLabel);
        pushKeyLog(displayLabel, keyId, vtSeq, 'PC');
        if (soundRef.current) {
          playKeyClick(vtDef?.id === 'SPACE' || vtDef?.id === 'RETURN' || vtDef?.id === 'KP_ENTER');
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const vtDef = KEY_BY_DOM_CODE.get(e.code);
      const displayLabel = vtDef ? vtDef.label.replace('\n', ' ') || 'SPACE' : e.key.toUpperCase();
      if (vtDef) {
        visualRef.current?.setVT100KeyPressed(vtDef.id, false);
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
      // Release any keycap left pressed when the VT100 view is deactivated.
      VT100_KEYS.forEach((k) => visualRef.current?.setVT100KeyPressed(k.id, false));
      setHeldKeys([]);
    };
  }, [enabled, addHeld, removeHeld, pushKeyLog, applyKeyToTerminal]);

  // Direct clicks on the 3D VT100 keyboard
  const handle3DKeyDown = useCallback(
    (def: VT100KeyDef) => {
      const displayLabel = def.label.replace('\n', ' ') || 'SPACE';
      addHeld(displayLabel);
      pushKeyLog(displayLabel, def.id, def.vtSequence, '3D');
      if (soundRef.current) {
        playKeyClick(def.id === 'SPACE' || def.id === 'RETURN' || def.id === 'KP_ENTER');
      }
      applyKeyToTerminal(def);
    },
    [addHeld, pushKeyLog, applyKeyToTerminal],
  );

  const handle3DKeyUp = useCallback(
    (def: VT100KeyDef) => {
      const displayLabel = def.label.replace('\n', ' ') || 'SPACE';
      removeHeld(displayLabel);
    },
    [removeHeld],
  );

  // Typing input in the dock field mirrors edits onto the 80x25 screen
  const handleTerminalInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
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
      const stats = await visualRef.current?.exportVT100Glb();
      if (stats) setLastExport(stats);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Ошибка сборки GLB');
    } finally {
      setExporting(false);
    }
  };

  const resetDemo = () => {
    setTerminal(createVT100DemoBuffer());
    inputTextRef.current = '';
    setInputText('');
  };

  const clearScreen = () => {
    setTerminal(createEmptyBuffer());
    inputTextRef.current = '';
    setInputText('');
  };

  return {
    // state
    terminal,
    inputText,
    phosphor,
    showGridGuide,
    soundEnabled,
    heldKeys,
    keyLog,
    keyCount: VT100_KEYS.length,
    ledOnline,
    ledLocal,
    ledKbdLocked,
    ledL1,
    exporting,
    lastExport,
    exportError,
    // actions
    handleTerminalInputChange,
    handleTerminalInputKeyDown,
    setPhosphor,
    toggleGridGuide: () => setShowGridGuide((g) => !g),
    toggleSound: () => setSoundEnabled((s) => !s),
    toggleLedOnline: () => setLedOnline((v) => !v),
    toggleLedLocal: () => setLedLocal((v) => !v),
    toggleLedKbdLocked: () => setLedKbdLocked((v) => !v),
    toggleLedL1: () => setLedL1((v) => !v),
    clearKeyLog: () => setKeyLog([]),
    resetDemo,
    clearScreen,
    handle3DKeyDown,
    handle3DKeyUp,
    handleExportGlb,
  };
}
