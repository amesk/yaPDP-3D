import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  createDemoPaper,
  createEmptyPaper,
  formFeed,
  lineFeed,
  PaperState,
  printLine,
} from '../lp11/printerBuffer';
import { PaperStockType } from '../lp11/paperRenderer';
import { LP11ControlId } from '../lp11/lp11Geometry';
import {
  playFormFeedSound,
  playLineFeedSound,
  playPanelButtonClick,
  playPrintLineSound,
} from '../lp11/lp11Sound';
import { Lp11ExportStats } from '../lp11/glbExporter';

export type LP11LogSource = 'UI' | '3D' | 'PC';

export interface LP11ActionLogEntry {
  seq: number;
  label: string;
  detail: string;
  source: LP11LogSource;
}

/** Imperative 3D handle subset the controller needs from the room viewport. */
export interface LP11VisualHandle {
  pulseLP11Control: (id: LP11ControlId) => void;
  exportLP11Glb: () => Promise<Lp11ExportStats>;
}

export interface LP11VisualRef {
  current: LP11VisualHandle | null;
}

export interface LP11ControllerParams {
  /**
   * True while an LP11 camera view is active. Gates PC hotkeys (L = Line Feed,
   * F = Form Feed) the same way ASR33 gates physical keyboard capture.
   */
  enabled?: boolean;
  visualRef: LP11VisualRef;
  /** Global audio master switch from the room actions panel (defaults to on). */
  globalSoundEnabled?: boolean;
}

export interface LP11ControllerApi {
  // ----- state -----
  paper: PaperState;
  paperStock: PaperStockType;
  showGridGuide: boolean;
  hoodOpen: boolean;
  online: boolean;
  powered: boolean;
  soundEnabled: boolean;
  inputText: string;
  actionLog: LP11ActionLogEntry[];
  exporting: boolean;
  lastExport: Lp11ExportStats | null;
  exportError: string | null;

  // ----- actions -----
  setInputText: (value: string) => void;
  setPaperStock: (stock: PaperStockType) => void;
  toggleSound: () => void;
  toggleGridGuide: () => void;
  toggleHood: () => void;
  toggleOnline: (source: LP11LogSource) => void;
  togglePower: (source: LP11LogSource) => void;
  triggerLineFeed: (source: LP11LogSource) => void;
  triggerFormFeed: (source: LP11LogSource) => void;
  triggerPrintLine: (raw: string, source: 'UI' | 'PC') => void;
  sendInputLine: (e?: React.FormEvent) => void;
  handleInputKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  resetDemo: () => void;
  clearPaper: () => void;
  handleExportGlb: () => Promise<void>;
  handle3DControlDown: (id: LP11ControlId) => void;
  handle3DControlUp: (id: LP11ControlId) => void;
}

/**
 * DEC LP11 line printer state machine ported from the standalone LP11 app:
 * fanfold paper buffer, line/form feed, power/online state, action log, sound
 * and GLB export. Rendering stays in the room viewport; this hook only drives
 * state and calls the imperative visual handle.
 */
export function useLP11Controller({
  enabled = false,
  visualRef,
  globalSoundEnabled = true,
}: LP11ControllerParams): LP11ControllerApi {
  const seqRef = useRef(0);

  const [paper, setPaper] = useState<PaperState>(() => createDemoPaper());
  const [inputText, setInputText] = useState('');
  const [paperStock, setPaperStock] = useState<PaperStockType>('green-bar');
  const [showGridGuide, setShowGridGuide] = useState(false);
  const [hoodOpen, setHoodOpen] = useState(false);
  const [online, setOnline] = useState(true);
  const [powered, setPowered] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [actionLog, setActionLog] = useState<LP11ActionLogEntry[]>([]);

  const [exporting, setExporting] = useState(false);
  const [lastExport, setLastExport] = useState<Lp11ExportStats | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const soundRef = useRef(soundEnabled && globalSoundEnabled);
  soundRef.current = soundEnabled && globalSoundEnabled;
  const poweredRef = useRef(powered);
  poweredRef.current = powered;
  const onlineRef = useRef(online);
  onlineRef.current = online;
  const paperRef = useRef(paper);
  paperRef.current = paper;

  const pushLog = useCallback((label: string, detail: string, source: LP11LogSource) => {
    seqRef.current += 1;
    const entry: LP11ActionLogEntry = {
      seq: seqRef.current,
      label,
      detail,
      source,
    };
    setActionLog((prev) => [entry, ...prev].slice(0, 20));
  }, []);

  const triggerLineFeed = useCallback(
    (source: LP11LogSource) => {
      if (!poweredRef.current) {
        pushLog('LINE FEED', 'Нет питания', source);
        return;
      }
      visualRef.current?.pulseLP11Control('LINE_FEED');
      const next = lineFeed(paperRef.current);
      paperRef.current = next;
      setPaper(next);
      pushLog('LINE FEED', '0x0A (+1 стр)', source);
      if (soundRef.current) {
        playPanelButtonClick();
        playLineFeedSound(0.02);
      }
    },
    [pushLog, visualRef],
  );

  const triggerFormFeed = useCallback(
    (source: LP11LogSource) => {
      if (!poweredRef.current) {
        pushLog('FORM FEED', 'Нет питания', source);
        return;
      }
      visualRef.current?.pulseLP11Control('FORM_FEED');
      const next = formFeed(paperRef.current);
      paperRef.current = next;
      setPaper(next);
      pushLog('FORM FEED', `0x0C (+${next.lastAdvance} стр)`, source);
      if (soundRef.current) {
        playPanelButtonClick();
        playFormFeedSound(next.lastAdvance);
      }
    },
    [pushLog, visualRef],
  );

  const triggerPrintLine = useCallback(
    (raw: string, source: 'UI' | 'PC') => {
      if (!poweredRef.current) {
        pushLog('PRINT', 'Нет питания', source);
        return;
      }
      if (!onlineRef.current) {
        pushLog('PRINT', 'Ожидание ON LINE', source);
        return;
      }
      const lineToPrint = raw;
      const next = printLine(paperRef.current, lineToPrint);
      paperRef.current = next;
      setPaper(next);
      const preview = lineToPrint.trim().length > 0 ? lineToPrint.slice(0, 26) : '(пустая строка)';
      pushLog('PRINT', preview, source);
      if (soundRef.current) {
        playPrintLineSound(lineToPrint.length);
      }
      setInputText('');
    },
    [pushLog],
  );

  const toggleOnline = useCallback(
    (source: LP11LogSource) => {
      if (!poweredRef.current) return;
      if (soundRef.current) playPanelButtonClick();
      setOnline((prev) => {
        const next = !prev;
        onlineRef.current = next;
        pushLog('ON LINE', next ? 'Включено' : 'Пауза', source);
        return next;
      });
    },
    [pushLog],
  );

  const togglePower = useCallback(
    (source: LP11LogSource) => {
      if (soundRef.current) playPanelButtonClick();
      setPowered((prev) => {
        const next = !prev;
        poweredRef.current = next;
        pushLog('POWER', next ? 'Питание Вкл' : 'Питание Выкл', source);
        return next;
      });
    },
    [pushLog],
  );

  // 3D panel buttons pressed by raycasting in the room viewport
  const handle3DControlDown = useCallback(
    (id: LP11ControlId) => {
      if (id === 'LINE_FEED') {
        triggerLineFeed('3D');
      } else if (id === 'FORM_FEED') {
        triggerFormFeed('3D');
      } else if (id === 'ONLINE') {
        toggleOnline('3D');
      } else if (id === 'POWER') {
        togglePower('3D');
      }
    },
    [triggerLineFeed, triggerFormFeed, toggleOnline, togglePower],
  );

  const handle3DControlUp = useCallback((_id: LP11ControlId) => {
    // Release animation handled inside the LP11 device module
  }, []);

  // PC hotkeys (active only while an LP11 view is shown, ignored inside inputs)
  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT'
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === 'l') {
        e.preventDefault();
        triggerLineFeed('PC');
      } else if (key === 'f') {
        e.preventDefault();
        triggerFormFeed('PC');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled, triggerLineFeed, triggerFormFeed]);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      triggerPrintLine(inputText, 'PC');
    } else if (e.key === 'l' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      triggerFormFeed('PC');
    }
  };

  const sendInputLine = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    triggerPrintLine(inputText, 'UI');
  };

  const handleExportGlb = async () => {
    if (exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      const stats = await visualRef.current?.exportLP11Glb();
      if (stats) setLastExport(stats);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Ошибка сборки GLB');
    } finally {
      setExporting(false);
    }
  };

  const resetDemo = () => {
    const demo = createDemoPaper();
    paperRef.current = demo;
    setPaper(demo);
    pushLog('DEMO', 'Загружен листинг RSX-11M', 'UI');
  };

  const clearPaper = () => {
    const empty = createEmptyPaper();
    paperRef.current = empty;
    setPaper(empty);
    setInputText('');
    pushLog('CLEAR', 'Новый чистый лист', 'UI');
  };

  return {
    // state
    paper,
    paperStock,
    showGridGuide,
    hoodOpen,
    online,
    powered,
    soundEnabled,
    inputText,
    actionLog,
    exporting,
    lastExport,
    exportError,
    // actions
    setInputText,
    setPaperStock,
    toggleSound: () => setSoundEnabled((s) => !s),
    toggleGridGuide: () => setShowGridGuide((g) => !g),
    toggleHood: () => setHoodOpen((v) => !v),
    toggleOnline,
    togglePower,
    triggerLineFeed,
    triggerFormFeed,
    triggerPrintLine,
    sendInputLine,
    handleInputKeyDown,
    resetDemo,
    clearPaper,
    handleExportGlb,
    handle3DControlDown,
    handle3DControlUp,
  };
}
