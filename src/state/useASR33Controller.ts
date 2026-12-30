import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  applyByteToPaper,
  ASR33_BELL_COL,
  ASR33Duplex,
  ASR33LineMode,
  ASR33PaperState,
  ASR33ReaderMode,
  buildHostResponse,
  createDemoPaper,
  createEmptyPaper,
  OVERSTRIKE_DEMO_SEQUENCE,
  SAMPLE_TAPES,
  withEvenParity,
} from '../asr33/asr33Buffer';
import { ASR33PaperStock } from '../asr33/asr33Paper';
import { ASR33_ANSWERBACK, ASR33_KEYS } from '../asr33/keyLayout';
import { ASR33ControlTarget } from '../asr33/asr33Geometry';
import {
  playCarriageReturn,
  playLineFeed,
  playSwitchClick,
  playTapePunch,
  playTeletypeBell,
  playTypeStrike,
  setMotorHum,
} from '../asr33/asr33Sound';
import { ASR33ExportStats } from '../asr33/glbExporter';

const READER_MODES: ASR33ReaderMode[] = ['START', 'AUTO', 'STOP', 'FREE'];

/** Imperative 3D handle subset the controller needs from the room viewport. */
export interface ASR33VisualHandle {
  pulseKey: (id: string) => void;
  setKeyPressed: (id: string, pressed: boolean) => void;
  pulsePunchButton: (id: string) => void;
  triggerHammerStrike: () => void;
  triggerBellShake: () => void;
  exportASR33Glb: () => Promise<ASR33ExportStats>;
}

export interface ASR33VisualRef {
  current: ASR33VisualHandle | null;
}

export interface ASR33ControllerParams {
  /** True while an ASR33 camera view is active; gates PC keyboard capture and motor hum. */
  enabled: boolean;
  visualRef: ASR33VisualRef;
  /** Global audio master switch from the room actions panel (defaults to on). */
  globalSoundEnabled?: boolean;
}

export interface ASR33ControllerApi {
  // ----- state -----
  paper: ASR33PaperState;
  paperStock: ASR33PaperStock;
  showMarginGuide: boolean;
  lineMode: ASR33LineMode;
  duplex: ASR33Duplex;
  authenticSpeed: boolean;
  hoodOpen: boolean;
  readerGateOpen: boolean;
  soundEnabled: boolean;
  inputText: string;
  punchOn: boolean;
  punchBytes: number[];
  selectedTapeId: string;
  readerBytes: Uint8Array;
  readerCursor: number;
  readerMode: ASR33ReaderMode;
  readerTapeName: string;
  autoXoffPaused: boolean;
  statusNote: string;
  exporting: boolean;
  lastExport: ASR33ExportStats | null;
  exportError: string | null;

  // ----- actions -----
  setInputText: (value: string) => void;
  selectLineMode: (mode: ASR33LineMode) => void;
  toggleDuplex: () => void;
  toggleAuthenticSpeed: () => void;
  selectReaderMode: (mode: ASR33ReaderMode) => void;
  togglePunch: () => void;
  punchRel: () => void;
  punchBsp: () => void;
  toggleMarginGuide: () => void;
  toggleSound: () => void;
  setPaperStock: (stock: ASR33PaperStock) => void;
  toggleHood: () => void;
  toggleReaderGate: () => void;
  sendInputLine: (e?: React.FormEvent) => void;
  runOverstrikeDemo: () => void;
  ringBell: () => void;
  resetDemo: () => void;
  clearPaper: () => void;
  selectSampleTape: (id: string) => void;
  loadTapeFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  transferPunchToReader: () => void;
  downloadPunchTape: () => void;
  handleExportGlb: () => Promise<void>;
  handle3DControlDown: (target: ASR33ControlTarget) => void;
  handle3DControlUp: (target: ASR33ControlTarget) => void;
  sendCharFromKeyboard: (byte: number, keyIdForAnim?: string) => void;
}

/**
 * Teletype Model 33 ASR state machine ported from the standalone Teletype app:
 * 10 cps electromechanical queue, 8-track paper tape reader/punch, paper buffer,
 * host echo loop and PC keyboard capture. Rendering stays in the room viewport;
 * this hook only drives state and calls the imperative visual handle.
 */
export function useASR33Controller({
  enabled,
  visualRef,
  globalSoundEnabled = true,
}: ASR33ControllerParams): ASR33ControllerApi {
  const [paper, setPaper] = useState<ASR33PaperState>(() => createDemoPaper());
  const [lineMode, setLineMode] = useState<ASR33LineMode>('LINE');
  const [duplex, setDuplex] = useState<ASR33Duplex>('FDX');
  const [authenticSpeed, setAuthenticSpeed] = useState(true); // 10 cps / 110 baud
  const [paperStock, setPaperStock] = useState<ASR33PaperStock>('canary');
  const [showMarginGuide, setShowMarginGuide] = useState(false);
  const [hoodOpen, setHoodOpen] = useState(false);
  const [readerGateOpen, setReaderGateOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [inputText, setInputText] = useState('');

  // Paper Tape Punch state (starts completely empty until bytes are punched!)
  const [punchOn, setPunchOn] = useState(false);
  const [punchBytes, setPunchBytes] = useState<number[]>(() => []);

  // Paper Tape Reader state
  const [selectedTapeId, setSelectedTapeId] = useState(SAMPLE_TAPES[0].id);
  const [readerBytes, setReaderBytes] = useState<Uint8Array>(() => SAMPLE_TAPES[0].bytes);
  const [readerCursor, setReaderCursor] = useState(0);
  const [readerMode, setReaderMode] = useState<ASR33ReaderMode>('STOP');
  const [readerTapeName, setReaderTapeName] = useState(SAMPLE_TAPES[0].label);
  const [autoXoffPaused, setAutoXoffPaused] = useState(false);

  // Export feedback
  const [exporting, setExporting] = useState(false);
  const [lastExport, setLastExport] = useState<ASR33ExportStats | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState('Готов к работе · 110 бод');

  // Mutable refs for asynchronous 10 cps queue & audio callbacks
  const queueRef = useRef<{ byte: number; punch: boolean }[]>([]);
  const lineBufferRef = useRef<string>('');
  const paperRef = useRef(paper);
  const lineModeRef = useRef(lineMode);
  const duplexRef = useRef(duplex);
  const punchOnRef = useRef(punchOn);
  const speedRef = useRef(authenticSpeed);
  const soundRef = useRef(soundEnabled);
  const readerModeRef = useRef(readerMode);
  const readerBytesRef = useRef(readerBytes);
  const readerCursorRef = useRef(readerCursor);
  const autoXoffRef = useRef(autoXoffPaused);
  const shiftHeldRef = useRef(false);
  const ctrlHeldRef = useRef(false);

  paperRef.current = paper;
  lineModeRef.current = lineMode;
  duplexRef.current = duplex;
  punchOnRef.current = punchOn;
  speedRef.current = authenticSpeed;
  soundRef.current = soundEnabled && globalSoundEnabled;
  readerModeRef.current = readerMode;
  readerBytesRef.current = readerBytes;
  readerCursorRef.current = readerCursor;
  autoXoffRef.current = autoXoffPaused;

  // Motor hum bed synced with power state (LINE / LOCAL), audio toggles and active view
  useEffect(() => {
    setMotorHum(enabled && soundEnabled && globalSoundEnabled && lineMode !== 'OFF');
    return () => setMotorHum(false);
  }, [enabled, soundEnabled, globalSoundEnabled, lineMode]);

  // Execute a single byte physically on the Model 33 platen, bell & optional tape punch
  const printByteImmediate = useCallback((rawByte: number, alsoPunch = false) => {
    const b = rawByte & 0x7f;
    const prevBellCount = paperRef.current.bellCount;
    const next = applyByteToPaper(paperRef.current, b);
    paperRef.current = next;
    setPaper(next);

    if (b === 0x0d) {
      if (soundRef.current) playCarriageReturn();
    } else if (b === 0x0a) {
      if (soundRef.current) playLineFeed();
    } else if (b === 0x07) {
      visualRef.current?.triggerBellShake();
      if (soundRef.current) playTeletypeBell();
      setStatusNote('Колокол (BEL 0x07)');
    } else if (b >= 0x20 && b <= 0x5f) {
      visualRef.current?.triggerHammerStrike();
      if (soundRef.current) playTypeStrike(b === 0x20);
      if (next.marginJammed) {
        setStatusNote('Упор поля 72 — наложение символов!');
      } else if (next.bellCount > prevBellCount) {
        visualRef.current?.triggerBellShake();
        if (soundRef.current) playTeletypeBell();
        setStatusNote(`Предупреждение поля (колонка ${ASR33_BELL_COL})`);
      }
    }

    if (alsoPunch && punchOnRef.current) {
      setPunchBytes((arr) => [...arr, withEvenParity(b)]);
      if (soundRef.current) playTapePunch();
    }
  }, []);

  // Process outgoing byte stream at authentic 10 cps (100 ms/char) or instant burst
  const enqueueBytes = useCallback(
    (bytes: number[], alsoPunch = false) => {
      if (lineModeRef.current === 'OFF') {
        setStatusNote('Питание выключено (режим OFF)');
        return;
      }
      if (!speedRef.current) {
        for (const byte of bytes) {
          printByteImmediate(byte, alsoPunch);
        }
        return;
      }
      for (const byte of bytes) {
        queueRef.current.push({ byte, punch: alsoPunch });
      }
    },
    [printByteImmediate],
  );

  // 10 cps (110 baud) electromechanical character timer
  useEffect(() => {
    const id = window.setInterval(() => {
      if (lineModeRef.current === 'OFF') {
        queueRef.current.length = 0;
        return;
      }
      // 1) Drain incoming/typed queue at 10 cps
      if (queueRef.current.length > 0) {
        const nextItem = queueRef.current.shift()!;
        printByteImmediate(nextItem.byte, nextItem.punch);
        return;
      }

      // 2) Step 8-track paper tape reader if active (START or AUTO & not paused by XOFF)
      const rMode = readerModeRef.current;
      const shouldRead = rMode === 'START' || (rMode === 'AUTO' && !autoXoffRef.current);
      if (shouldRead) {
        const data = readerBytesRef.current;
        const cur = readerCursorRef.current;
        if (cur >= data.length) {
          setReaderMode('STOP');
          setStatusNote('Чтение перфоленты завершено');
          return;
        }
        const byte7 = data[cur] & 0x7f;
        setReaderCursor(cur + 1);
        if (byte7 === 0x13 && rMode === 'AUTO') {
          setAutoXoffPaused(true);
          setStatusNote('Ридер остановлен (X-OFF / DC3)');
          return;
        }
        if (byte7 !== 0x00 && byte7 !== 0x7f && byte7 !== 0x11) {
          printByteImmediate(byte7, true);
        }
      }
    }, 100); // Exact 10 characters per second (110 baud, 11 bits/char)!
    return () => window.clearInterval(id);
  }, [printByteImmediate]);

  // Transmit a single user keystroke through LOCAL or LINE (FDX/HDX) loop
  const sendCharFromKeyboard = useCallback(
    (byte: number, keyIdForAnim?: string) => {
      if (keyIdForAnim) visualRef.current?.pulseKey(keyIdForAnim);
      if (lineModeRef.current === 'OFF') {
        setStatusNote('Питание выключено — переключите в LOCAL или LINE');
        return;
      }

      const b = byte & 0x7f;

      // Flow control keys for AUTO reader
      if (b === 0x11) {
        setAutoXoffPaused(false);
        setStatusNote('X-ON (CTRL+Q) — чтение разрешено');
      } else if (b === 0x13) {
        setAutoXoffPaused(true);
        setStatusNote('X-OFF (CTRL+S) — пауза ридера');
      }

      // Punch active -> punch byte on local 8-track paper tape!
      if (punchOnRef.current) {
        setPunchBytes((arr) => [...arr, withEvenParity(b)]);
        if (soundRef.current) playTapePunch();
      }

      if (lineModeRef.current === 'LOCAL') {
        printByteImmediate(b, false);
        return;
      }

      // LINE mode: simulate PDP-11/70 echo loop (HDX prints twice if echoed, FDX echoes once!)
      if (duplexRef.current === 'HDX') {
        printByteImmediate(b, false);
      }
      // Echo back from simulated host
      printByteImmediate(b, false);

      if (b === 0x0d) {
        const cmd = lineBufferRef.current;
        lineBufferRef.current = '';
        const reply = buildHostResponse(cmd);
        enqueueBytes(
          Array.from(reply).map((ch) => ch.charCodeAt(0)),
          false,
        );
      } else if (b >= 0x20 && b <= 0x5f) {
        lineBufferRef.current += String.fromCharCode(b);
      }
    },
    [enqueueBytes, printByteImmediate],
  );

  // Send whole text line from dock input box
  const handleSendInputLine = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (lineMode === 'OFF') {
      setStatusNote('Питание выключено (режим OFF)');
      return;
    }
    const text = inputText.toUpperCase();
    setInputText('');
    const bytes = Array.from(text).map((ch) => ch.charCodeAt(0));
    bytes.push(0x0d);
    if (lineMode === 'LOCAL') {
      bytes.push(0x0a);
      enqueueBytes(bytes, true);
    } else {
      lineBufferRef.current = text;
      enqueueBytes(
        [...bytes, ...Array.from(buildHostResponse(text)).map((c) => c.charCodeAt(0))],
        true,
      );
      lineBufferRef.current = '';
    }
  };

  // Cycle rotary knob / duplex / punch / reader via 3D raycast hits
  const handle3DControlDown = useCallback(
    (target: ASR33ControlTarget) => {
      if (target.kind === 'rotary') {
        if (soundRef.current) playSwitchClick();
        setLineMode((prev) => {
          const next = prev === 'OFF' ? 'LOCAL' : prev === 'LOCAL' ? 'LINE' : 'OFF';
          setStatusNote(`Режим переключателя: ${next}`);
          return next;
        });
      } else if (target.kind === 'duplex') {
        if (soundRef.current) playSwitchClick();
        setDuplex((prev) => {
          const next = prev === 'FDX' ? 'HDX' : 'FDX';
          setStatusNote(next === 'FDX' ? 'Full Duplex (эхо с PDP-11)' : 'Half Duplex (локальная печать + эхо)');
          return next;
        });
      } else if (target.kind === 'punch') {
        if (soundRef.current) playSwitchClick();
        if (target.id === 'ON') {
          setPunchOn(true);
          setStatusNote('Перфоратор ВКЛЮЧЕН');
        } else if (target.id === 'OFF') {
          setPunchOn(false);
          setStatusNote('Перфоратор ВЫКЛЮЧЕН');
        } else if (target.id === 'REL') {
          setPunchBytes((arr) => [...arr, 0x00, 0x00]);
          setStatusNote('Протяжка пустого ракорда (+2 кадра)');
        } else if (target.id === 'BSP') {
          setPunchBytes((arr) => (arr.length > 0 ? arr.slice(0, -1) : arr));
          setStatusNote('Возврат ленты на 1 кадр (B.SP)');
        }
      } else if (target.kind === 'reader') {
        if (soundRef.current) playSwitchClick();
        if (target.id === 'CYCLE') {
          setReaderMode((prev) => {
            const idx = READER_MODES.indexOf(prev);
            const next = READER_MODES[(idx + 1) % READER_MODES.length];
            setStatusNote(`Ридер перфоленты: ${next}`);
            return next;
          });
        } else {
          const m = target.id as ASR33ReaderMode;
          setReaderMode(m);
          if (m === 'FREE') setReaderGateOpen(true);
          else if (m === 'START' || m === 'AUTO') setReaderGateOpen(false);
          setAutoXoffPaused(false);
          setStatusNote(`Ридер перфоленты: ${m}`);
        }
      } else if (target.kind === 'key' && target.keyDef) {
        const kd = target.keyDef;
        if (kd.id === 'LSHIFT' || kd.id === 'RSHIFT') {
          shiftHeldRef.current = true;
          return;
        }
        if (kd.id === 'CTRL') {
          ctrlHeldRef.current = true;
          return;
        }
        if (kd.id === 'TAB') {
          // HERE IS answerback drum burst!
          setStatusNote('Ответчик HERE IS → YAPDP-33ASR');
          enqueueBytes(
            Array.from(ASR33_ANSWERBACK).map((c) => c.charCodeAt(0)),
            true,
          );
          return;
        }
        if (kd.id === 'BREAK') {
          setStatusNote('Сигнал BREAK (разрыв токовой петли 20 мА)');
          if (soundRef.current) playCarriageReturn();
          return;
        }
        if (kd.id === 'REPT') {
          return;
        }
        let code: number | undefined;
        if (ctrlHeldRef.current && kd.ctrlAscii !== undefined) code = kd.ctrlAscii;
        else if (shiftHeldRef.current && kd.shiftAscii !== undefined) code = kd.shiftAscii;
        else code = kd.ascii;
        if (code !== undefined) sendCharFromKeyboard(code);
      }
    },
    [enqueueBytes, sendCharFromKeyboard],
  );

  const handle3DControlUp = useCallback((target: ASR33ControlTarget) => {
    if (target.kind === 'key') {
      if (target.id === 'LSHIFT' || target.id === 'RSHIFT') shiftHeldRef.current = false;
      if (target.id === 'CTRL') ctrlHeldRef.current = false;
    }
  }, []);

  // Physical PC keyboard capture (active only while an ASR33 view is shown)
  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.tagName === 'SELECT') {
        return;
      }

      if (e.key === 'Shift') shiftHeldRef.current = true;
      if (e.key === 'Control') ctrlHeldRef.current = true;

      const keyMatch = ASR33_KEYS.find((k) => k.code === e.code);
      if (keyMatch) {
        visualRef.current?.setKeyPressed(keyMatch.id, true);
      }

      if (e.ctrlKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        sendCharFromKeyboard(0x07, 'G');
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'q') {
        e.preventDefault();
        sendCharFromKeyboard(0x11, 'Q');
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        sendCharFromKeyboard(0x13, 'S');
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        sendCharFromKeyboard(0x0d, 'RETURN');
        return;
      }
      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        sendCharFromKeyboard(0x7f, 'RUBOUT');
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        enqueueBytes(
          Array.from(ASR33_ANSWERBACK).map((c) => c.charCodeAt(0)),
          true,
        );
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        sendCharFromKeyboard(0x1b, 'ESC');
        return;
      }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        sendCharFromKeyboard(e.key.toUpperCase().charCodeAt(0), keyMatch?.id);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') shiftHeldRef.current = false;
      if (e.key === 'Control') ctrlHeldRef.current = false;
      const keyMatch = ASR33_KEYS.find((k) => k.code === e.code);
      if (keyMatch) visualRef.current?.setKeyPressed(keyMatch.id, false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      // Release any keycap left pressed when the ASR33 view is deactivated.
      ASR33_KEYS.forEach((k) => visualRef.current?.setKeyPressed(k.id, false));
      shiftHeldRef.current = false;
      ctrlHeldRef.current = false;
    };
  }, [enabled, enqueueBytes, sendCharFromKeyboard]);

  // ----- Dock actions -----
  const selectLineMode = (mode: ASR33LineMode) => {
    if (soundRef.current) playSwitchClick();
    setLineMode(mode);
    setStatusNote(`Режим: ${mode}`);
  };

  const toggleDuplex = () => {
    if (soundRef.current) playSwitchClick();
    setDuplex((d) => (d === 'FDX' ? 'HDX' : 'FDX'));
  };

  const selectReaderMode = (mode: ASR33ReaderMode) => {
    if (soundRef.current) playSwitchClick();
    setReaderMode(mode);
    setAutoXoffPaused(false);
    if (mode === 'FREE') setReaderGateOpen(true);
    else if (mode === 'START' || mode === 'AUTO') setReaderGateOpen(false);
    setStatusNote(`Ридер: ${mode}`);
  };

  const togglePunch = () => {
    if (soundRef.current) playSwitchClick();
    setPunchOn((p) => !p);
  };

  const punchRel = () => {
    visualRef.current?.pulsePunchButton('REL');
    setPunchBytes((arr) => [...arr, 0, 0]);
    if (soundRef.current) playTapePunch();
  };

  const punchBsp = () => {
    visualRef.current?.pulsePunchButton('BSP');
    setPunchBytes((arr) => (arr.length > 0 ? arr.slice(0, -1) : arr));
  };

  const ringBell = () => {
    sendCharFromKeyboard(0x07, 'G');
  };

  const handleExportGlb = async () => {
    if (exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      const stats = await visualRef.current?.exportASR33Glb();
      if (stats) {
        setLastExport(stats);
        setStatusNote(`GLB готов: ${formatBytes(stats.bytes)}`);
      }
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Ошибка сборки GLB');
    } finally {
      setExporting(false);
    }
  };

  const handleClearPaper = () => {
    queueRef.current.length = 0;
    const empty = createEmptyPaper();
    paperRef.current = empty;
    setPaper(empty);
    setStatusNote('Оторван чистый лист рулона');
  };

  const handleResetDemo = () => {
    queueRef.current.length = 0;
    const demo = createDemoPaper();
    paperRef.current = demo;
    setPaper(demo);
    setStatusNote('Восстановлен демо-листинг yaPDP');
  };

  // Sample & file tape operations
  const handleSelectSampleTape = (id: string) => {
    const found = SAMPLE_TAPES.find((t) => t.id === id);
    if (!found) return;
    setSelectedTapeId(id);
    setReaderBytes(found.bytes);
    setReaderCursor(0);
    setReaderTapeName(found.label);
    setReaderMode('STOP');
    setAutoXoffPaused(false);
    setStatusNote(`Загружена лента: ${found.label} (${found.bytes.length} байт)`);
  };

  const handleLoadTapeFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const buf = new Uint8Array(reader.result as ArrayBuffer);
      setReaderBytes(buf);
      setReaderCursor(0);
      setReaderTapeName(file.name.toUpperCase());
      setReaderMode('STOP');
      setAutoXoffPaused(false);
      setStatusNote(`Загружен файл: ${file.name} (${buf.length} байт)`);
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const handleDownloadPunchTape = () => {
    const blob = new Blob([new Uint8Array(punchBytes)], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'asr33-punch.tap';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusNote(`Сохранена перфолента (${punchBytes.length} байт)`);
  };

  const handleTransferPunchToReader = () => {
    if (punchBytes.length === 0) return;
    setReaderBytes(new Uint8Array(punchBytes));
    setReaderCursor(0);
    setReaderTapeName('PUNCHED-TAPE');
    setReaderMode('STOP');
    setStatusNote(`Перфолента (${punchBytes.length} байт) установлена в ридер`);
  };

  const handleRunOverstrikeDemo = () => {
    if (lineMode === 'OFF') setLineMode('LOCAL');
    setStatusNote('Демо наложения символов (nroff / overstrike + margin jam)');
    enqueueBytes(
      Array.from(OVERSTRIKE_DEMO_SEQUENCE).map((c) => c.charCodeAt(0)),
      true,
    );
  };

  return {
    // state
    paper,
    paperStock,
    showMarginGuide,
    lineMode,
    duplex,
    authenticSpeed,
    hoodOpen,
    readerGateOpen,
    soundEnabled,
    inputText,
    punchOn,
    punchBytes,
    selectedTapeId,
    readerBytes,
    readerCursor,
    readerMode,
    readerTapeName,
    autoXoffPaused,
    statusNote,
    exporting,
    lastExport,
    exportError,
    // actions
    setInputText,
    selectLineMode,
    toggleDuplex,
    toggleAuthenticSpeed: () => setAuthenticSpeed((s) => !s),
    selectReaderMode,
    togglePunch,
    punchRel,
    punchBsp,
    toggleMarginGuide: () => setShowMarginGuide((g) => !g),
    toggleSound: () => setSoundEnabled((s) => !s),
    setPaperStock,
    toggleHood: () => setHoodOpen((v) => !v),
    toggleReaderGate: () => setReaderGateOpen((v) => !v),
    sendInputLine: handleSendInputLine,
    runOverstrikeDemo: handleRunOverstrikeDemo,
    ringBell,
    resetDemo: handleResetDemo,
    clearPaper: handleClearPaper,
    selectSampleTape: handleSelectSampleTape,
    loadTapeFile: handleLoadTapeFile,
    transferPunchToReader: handleTransferPunchToReader,
    downloadPunchTape: handleDownloadPunchTape,
    handleExportGlb,
    handle3DControlDown,
    handle3DControlUp,
    sendCharFromKeyboard,
  };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
}
