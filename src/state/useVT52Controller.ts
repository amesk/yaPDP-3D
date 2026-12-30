import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  backspace,
  createDemoBuffer,
  createEmptyBuffer,
  moveCursor,
  newLine,
  TerminalState,
  writeText,
} from '../vt100/terminalBuffer';
import { PhosphorType } from '../vt100/screenRenderer';
import { VT52_KEYS, VT52_KEY_BY_DOM_CODE, VT52KeyDef } from '../vt52/keyLayout';
import { playKeyClick } from '../vt100/sound';
import { ExportStats } from '../vt100/glbExporter';

export type VT52LogSource = 'PC' | '3D';

export interface VT52KeyLogEntry {
  seq: number;
  label: string;
  keyId: string;
  vtSequence: string;
  source: VT52LogSource;
}

/** Imperative 3D handle subset the controller needs from the room viewport. */
export interface VT52VisualHandle {
  pulseVT52Key: (id: string) => void;
  setVT52KeyPressed: (id: string, pressed: boolean) => void;
  exportVT52Glb: () => Promise<ExportStats>;
}

export interface VT52VisualRef {
  current: VT52VisualHandle | null;
}

export interface VT52ControllerParams {
  /** True while a VT52 camera view is active; gates PC keyboard capture. */
  enabled: boolean;
  visualRef: VT52VisualRef;
  /** Global audio master switch from the room actions panel (defaults to on). */
  globalSoundEnabled?: boolean;
}

export interface VT52ControllerApi {
  // ----- state -----
  terminal: TerminalState;
  inputText: string;
  /** Fixed to the P4 white phosphor the VT52 shipped with. */
  phosphor: PhosphorType;
  showGridGuide: boolean;
  showKeypad: boolean;
  soundEnabled: boolean;
  heldKeys: string[];
  keyLog: VT52KeyLogEntry[];
  activeKeyCount: number;
  exporting: boolean;
  lastExport: ExportStats | null;
  exportError: string | null;

  // ----- actions -----
  handleTerminalInputChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleTerminalInputKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  toggleGridGuide: () => void;
  toggleSound: () => void;
  toggleKeypad: () => void;
  clearKeyLog: () => void;
  resetDemo: () => void;
  clearScreen: () => void;
  handle3DKeyDown: (def: VT52KeyDef) => void;
  handle3DKeyUp: (def: VT52KeyDef) => void;
  handleExportGlb: () => Promise<void>;
}

/**
 * DEC VT52 (DECscope) state machine ported from the standalone VT52 app:
 * 80x24 terminal buffer, typing input, phosphor/grid guide, keypad visibility,
 * key log, sound, GLB export and PC keyboard capture. Rendering stays in the
 * room viewport; this hook only drives state and calls the imperative visual
 * handle. All state lives inside the hook, so several terminal controllers can
 * coexist in one scene.
 */
export function useVT52Controller({
  enabled,
  visualRef,
  globalSoundEnabled = true,
}: VT52ControllerParams): VT52ControllerApi {
  const inputTextRef = useRef('');
  const seqRef = useRef(0);

  const [terminal, setTerminal] = useState<TerminalState>(() => createDemoBuffer());
  const [inputText, setInputText] = useState('');
  // The VT52 used a white phosphor only; the colour is not user-selectable.
  const phosphor: PhosphorType = 'p4-white';
  const [showGridGuide, setShowGridGuide] = useState(false);
  const [showKeypad, setShowKeypad] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [heldKeys, setHeldKeys] = useState<string[]>([]);
  const [keyLog, setKeyLog] = useState<VT52KeyLogEntry[]>([]);

  const [exporting, setExporting] = useState(false);
  const [lastExport, setLastExport] = useState<ExportStats | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const soundRef = useRef(soundEnabled && globalSoundEnabled);
  soundRef.current = soundEnabled && globalSoundEnabled;

  const activeKeyCount = showKeypad
    ? VT52_KEYS.length
    : VT52_KEYS.filter((k) => k.block === 'main').length;

  const pushKeyLog = useCallback(
    (label: string, keyId: string, vtSequence: string, source: VT52LogSource) => {
      seqRef.current += 1;
      const entry: VT52KeyLogEntry = {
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

  // Applies a physical/3D key to the VT52 buffer (typing, cursor, enter, backspace).
  // `charOverride` carries the actual typed character from the PC keyboard so case
  // and Shift symbols follow the host layout; 3D key clicks keep the legend char.
  const applyKeyToTerminal = useCallback((def: VT52KeyDef, charOverride?: string) => {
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
    }
  }, []);

  const isEditableTarget = (target: EventTarget | null): boolean => {
    const el = target as HTMLElement | null;
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  };

  // Physical PC keyboard capture (active only while a VT52 view is shown)
  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      // Let the focused dock/overlay text input handle its own keystrokes.
      if (isEditableTarget(e.target)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const vtDef = VT52_KEY_BY_DOM_CODE.get(e.code);
      const displayLabel = vtDef ? vtDef.label.replace('\n', ' ') || 'SPACE' : e.key.toUpperCase();
      const keyId = vtDef ? vtDef.id : e.code;
      const vtSeq = vtDef ? vtDef.vtSequence : `KEY ${e.key}`;

      if (vtDef) {
        e.preventDefault();
        visualRef.current?.setVT52KeyPressed(vtDef.id, true);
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
      const vtDef = VT52_KEY_BY_DOM_CODE.get(e.code);
      const displayLabel = vtDef ? vtDef.label.replace('\n', ' ') || 'SPACE' : e.key.toUpperCase();
      if (vtDef) {
        visualRef.current?.setVT52KeyPressed(vtDef.id, false);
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
      // Release any keycap left pressed when the VT52 view is deactivated.
      VT52_KEYS.forEach((k) => visualRef.current?.setVT52KeyPressed(k.id, false));
      setHeldKeys([]);
    };
  }, [enabled, addHeld, removeHeld, pushKeyLog, applyKeyToTerminal]);

  // Direct clicks on the 3D VT52 keyboard
  const handle3DKeyDown = useCallback(
    (def: VT52KeyDef) => {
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
    (def: VT52KeyDef) => {
      const displayLabel = def.label.replace('\n', ' ') || 'SPACE';
      removeHeld(displayLabel);
    },
    [removeHeld],
  );

  // Typing input in the dock field mirrors edits onto the 80x24 screen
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
      const stats = await visualRef.current?.exportVT52Glb();
      if (stats) setLastExport(stats);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Ошибка сборки GLB');
    } finally {
      setExporting(false);
    }
  };

  const resetDemo = () => {
    setTerminal(createDemoBuffer());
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
    showKeypad,
    soundEnabled,
    heldKeys,
    keyLog,
    activeKeyCount,
    exporting,
    lastExport,
    exportError,
    // actions
    handleTerminalInputChange,
    handleTerminalInputKeyDown,
    toggleGridGuide: () => setShowGridGuide((g) => !g),
    toggleSound: () => setSoundEnabled((s) => !s),
    toggleKeypad: () => setShowKeypad((v) => !v),
    clearKeyLog: () => setKeyLog([]),
    resetDemo,
    clearScreen,
    handle3DKeyDown,
    handle3DKeyUp,
    handleExportGlb,
  };
}
