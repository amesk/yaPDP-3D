import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronUp,
  Download,
  Layers,
  Lock,
  LockOpen,
  Moon,
  Power,
  Sun,
  Unplug,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { RoomViewport, RoomViewportHandle } from './scene/RoomViewport';
import { ViewNavBar } from './ui/ViewNavBar';
import { TerminalTextOverlay } from './ui/TerminalTextOverlay';
import { ASR33Dock } from './ui/docks/ASR33Dock';
import { LP11Dock } from './ui/docks/LP11Dock';
import { RoomDock } from './ui/docks/RoomDock';
import { VT52Dock } from './ui/docks/VT52Dock';
import { VT100Dock } from './ui/docks/VT100Dock';
import { useASR33Controller } from './state/useASR33Controller';
import { useLP11Controller } from './state/useLP11Controller';
import { useVT52Controller } from './state/useVT52Controller';
import { useVT100Controller } from './state/useVT100Controller';
import { VIEW_REGISTRY, VIEW_TREE } from './scene/views/registry';
import { ASR33_COLS } from './asr33/asr33Buffer';
import { VT_COLS, VT_ROWS } from './vt100/terminalBuffer';
import { PHOSPHORS } from './vt100/screenRenderer';
import {
  getLineInPage,
  getPageNumber,
  LP_COLS,
  LP_LINES_PER_PAGE,
} from './lp11/printerBuffer';
import { PAPER_STOCKS } from './lp11/paperRenderer';
import { DEFAULT_ROOM_PROPS } from './scene/roomLayout';
import type { DeviceId, RoomPropsState } from './scene/roomLayout';
import type { LightingMode, PDP11PanelMode, SceneMode, ViewId } from './scene/views/types';
import {
  ADDR_SELECT_LABELS,
  ADDR_SELECT_ORDER,
  ControlSwitchId,
  DATA_SELECT_LABELS,
  DATA_SELECT_ORDER,
  KeylockPos,
  PDP11_PROGRAMS,
  PDP11State,
  createInitialPDP11State,
  formatOctal,
  getDisplayedAddress,
  getDisplayedData,
  operateControlSwitch,
  stepPDP11Cycle,
  toggleSwitchBit,
} from './pdp11/pdp11Machine';
import { PDP11ControlTarget } from './pdp11/panelGeometry';
import { getSrBitColor } from './pdp11/panelTextures';
import {
  playKeylockTurn,
  playPanelDetachSound,
  playRotaryDetent,
  playToggleSnap,
  setCabinetHum,
} from './pdp11/pdp11Sound';

const PANEL_MODES: { id: PDP11PanelMode; label: string }[] = [
  { id: 'docked', label: 'В стойке' },
  { id: 'detached', label: 'Выдвинуть' },
];

const CONTROL_BUTTONS: { id: ControlSwitchId; label: string; color: 'red' | 'plum' }[] = [
  { id: 'LOAD_ADRS', label: 'LOAD', color: 'red' },
  { id: 'EXAM', label: 'EXAM', color: 'red' },
  { id: 'DEP', label: 'DEP', color: 'plum' },
  { id: 'CONT', label: 'CONT', color: 'red' },
  { id: 'ENABLE_HALT', label: 'EN/HT', color: 'plum' },
  { id: 'S_INST', label: 'STEP', color: 'red' },
  { id: 'START', label: 'START', color: 'red' },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
}

export default function App() {
  const viewportRef = useRef<RoomViewportHandle | null>(null);

  const [machine, setMachine] = useState<PDP11State>(() => createInitialPDP11State('unix-idle'));
  const [panelMode, setPanelMode] = useState<PDP11PanelMode>('docked');
  const [lightingMode, setLightingMode] = useState<LightingMode>('night');
  const [roomProps, setRoomProps] = useState<RoomPropsState>(DEFAULT_ROOM_PROPS);
  const [view, setView] = useState<ViewId>('room');
  // Solo studio rendering of the active device; the room view always stays in the room.
  const [soloMode, setSoloMode] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  // Free camera: orbit, pan and zoom by hand, enabled in every view at once.
  const [freeCamera, setFreeCamera] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  // Same curtain behaviour as the bottom docks, but for the top bar.
  const [topBarOpen, setTopBarOpen] = useState(true);
  const [terminalTextOpen, setTerminalTextOpen] = useState(false);
  const [exportingKind, setExportingKind] = useState<'suite' | 'panel' | 'room' | null>(null);
  const [exportNote, setExportNote] = useState<string | null>(null);

  const handleViewChange = useCallback((nextView: ViewId) => {
    setTerminalTextOpen(false);
    setView(nextView);
  }, []);

  const handleToggleRoomProp = useCallback((key: keyof RoomPropsState) => {
    setRoomProps((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleDeviceSelect = useCallback(
    (device: DeviceId, targetView?: ViewId) => {
      if (targetView) {
        handleViewChange(targetView);
        return;
      }
      const group = VIEW_TREE.find((g) => g.id === device);
      if (group) handleViewChange(group.defaultView);
    },
    [handleViewChange],
  );

  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;
  const lampTestTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (lampTestTimerRef.current !== null) {
        window.clearTimeout(lampTestTimerRef.current);
      }
    };
  }, []);

  // Active bottom dock follows the uiDock declared by the view registry.
  const activeDock = VIEW_REGISTRY[view]?.uiDock ?? null;
  // Solo scene is only meaningful for device views; the room view stays shared.
  const sceneMode: SceneMode = soloMode && view !== 'room' ? 'solo' : 'room';
  const asr33Enabled = view.startsWith('asr33.');
  const lp11Enabled = view.startsWith('lp11.');
  const vt52Enabled = view.startsWith('vt52.');
  const vt100Enabled = view.startsWith('vt100.');

  // Teletype Model 33 ASR state machine (keyboard capture only on ASR33 views).
  const asr33 = useASR33Controller({
    enabled: asr33Enabled,
    visualRef: viewportRef,
    globalSoundEnabled: soundEnabled,
  });

  // DEC LP11 line printer state machine (L/F hotkeys only on LP11 views).
  const lp11 = useLP11Controller({
    enabled: lp11Enabled,
    visualRef: viewportRef,
    globalSoundEnabled: soundEnabled,
  });

  // DEC VT52 terminal state machine (keyboard capture only on VT52 views).
  const vt52 = useVT52Controller({
    enabled: vt52Enabled,
    visualRef: viewportRef,
    globalSoundEnabled: soundEnabled,
  });

  // DEC VT100 terminal state machine (keyboard capture only on VT100 views).
  const vt100 = useVT100Controller({
    enabled: vt100Enabled,
    visualRef: viewportRef,
    globalSoundEnabled: soundEnabled,
  });

  // Ambient H960 cooling fan & 60Hz transformer hum while powered
  useEffect(() => {
    setCabinetHum(soundEnabled && machine.keylock !== 'OFF');
    return () => setCabinetHum(false);
  }, [soundEnabled, machine.keylock]);

  // Continuous live PDP-11/70 CPU execution timer driving the BlinkenLights
  useEffect(() => {
    const id = window.setInterval(() => {
      setMachine((prev) => {
        if (prev.keylock === 'OFF' || !prev.running) return prev;
        return stepPDP11Cycle(prev, false);
      });
    }, 150);
    return () => window.clearInterval(id);
  }, []);

  // Unified control handler shared by 3D raycasting & bottom dock mirrors
  const handleControlTrigger = useCallback((target: PDP11ControlTarget) => {
    setMachine((prev) => {
      if (target.kind === 'sr') {
        const next = toggleSwitchBit(prev, target.bit);
        const up = ((next.switchRegister >>> target.bit) & 1) === 1;
        if (soundRef.current && prev.keylock !== 'LOCK') playToggleSnap(up);
        return next;
      }

      if (target.kind === 'ctrl') {
        const next = operateControlSwitch(prev, target.id);
        if (soundRef.current && prev.keylock !== 'OFF' && prev.keylock !== 'LOCK') {
          playToggleSnap(target.id === 'DEP' || (target.id === 'ENABLE_HALT' && next.enableSwitch));
        }
        if (target.id !== 'ENABLE_HALT') {
          viewportRef.current?.pulseControlSwitch(target.id, target.id === 'DEP' ? 'up' : 'down');
        }
        return next;
      }

      if (target.kind === 'lampTest') {
        if (prev.keylock === 'OFF') {
          if (soundRef.current) playToggleSnap(false);
          return { ...prev, lampTest: false, note: 'Питание выключено — поверните ключ в POWER' };
        }
        if (lampTestTimerRef.current !== null) {
          window.clearTimeout(lampTestTimerRef.current);
        }
        if (soundRef.current) playToggleSnap(false);
        lampTestTimerRef.current = window.setTimeout(() => {
          lampTestTimerRef.current = null;
          if (soundRef.current) playToggleSnap(true);
          setMachine((cur) =>
            cur.lampTest ? { ...cur, lampTest: false, note: 'LAMP TEST: завершён' } : cur,
          );
        }, 700);
        return {
          ...prev,
          lampTest: true,
          note: 'LAMP TEST: проверка всех светодиодов',
        };
      }

      if (target.kind === 'addrKnob') {
        const idx = ADDR_SELECT_ORDER.indexOf(prev.addrSelect);
        const nextMode = ADDR_SELECT_ORDER[(idx + 1) % ADDR_SELECT_ORDER.length];
        if (soundRef.current) playRotaryDetent();
        return {
          ...prev,
          addrSelect: nextMode,
          note: `ADDR SELECT → ${ADDR_SELECT_LABELS[nextMode]}`,
        };
      }

      if (target.kind === 'dataKnob') {
        const idx = DATA_SELECT_ORDER.indexOf(prev.dataSelect);
        const nextMode = DATA_SELECT_ORDER[(idx + 1) % DATA_SELECT_ORDER.length];
        if (soundRef.current) playRotaryDetent();
        return {
          ...prev,
          dataSelect: nextMode,
          note: `DATA SELECT → ${DATA_SELECT_LABELS[nextMode]}`,
        };
      }

      if (target.kind === 'keylock') {
        const order: KeylockPos[] = ['OFF', 'POWER', 'LOCK'];
        const nextKey = order[(order.indexOf(prev.keylock) + 1) % order.length];
        if (soundRef.current) playKeylockTurn();
        return {
          ...prev,
          keylock: nextKey,
          note:
            nextKey === 'OFF'
              ? 'Питание выключено (OFF)'
              : nextKey === 'POWER'
                ? 'Питание включено (POWER)'
                : 'Панель заблокирована (PANEL LOCK)',
        };
      }

      return prev;
    });
  }, []);

  // Keyboard shortcuts: H toggles the dock except on typing terminals (ASR33, VT52, VT100);
  // Space toggles Run/Halt on PDP-11 views only and never steals it from the terminals.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || el?.tagName === 'SELECT') return;

      if (
        e.key.toLowerCase() === 'h' &&
        !e.ctrlKey &&
        !e.metaKey &&
        activeDock !== 'asr33' &&
        activeDock !== 'vt52' &&
        activeDock !== 'vt100'
      ) {
        setDockOpen((v) => !v);
      } else if (e.code === 'Space' && activeDock === 'pdp11') {
        e.preventDefault();
        handleControlTrigger({ kind: 'ctrl', id: 'ENABLE_HALT' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleControlTrigger, activeDock]);

  const handleProgramChange = (programId: string) => {
    if (soundRef.current) playRotaryDetent();
    setMachine((prev) => {
      const next = createInitialPDP11State(programId);
      return {
        ...next,
        keylock: prev.keylock === 'OFF' ? 'POWER' : prev.keylock,
        addrSelect: prev.addrSelect,
        dataSelect: prev.dataSelect,
      };
    });
  };

  const handlePanelModeChange = (mode: PDP11PanelMode) => {
    if (mode !== panelMode && soundRef.current) {
      playPanelDetachSound(mode !== 'docked');
    }
    setPanelMode(mode);
    if (mode === 'detached') {
      setView('pdp11.panel');
    }
  };

  const handleExport = async (kind: 'suite' | 'panel' | 'room') => {
    if (exportingKind) return;
    setExportingKind(kind);
    setExportNote(null);
    try {
      const stats =
        kind === 'room'
          ? await viewportRef.current?.exportRoomGlb()
          : kind === 'panel'
            ? await viewportRef.current?.exportPDP11PanelGlb()
            : await viewportRef.current?.exportPDP11SuiteGlb();
      if (stats) {
        const label = kind === 'room' ? 'Комната' : kind === 'panel' ? 'Панель' : 'Стойки';
        setExportNote(`${label}: ${formatBytes(stats.bytes)}`);
      }
    } catch (err) {
      setExportNote(err instanceof Error ? err.message : 'Ошибка экспорта GLB');
    } finally {
      setExportingKind(null);
    }
  };

  const dispAddr = getDisplayedAddress(machine);
  const dispData = getDisplayedData(machine);
  const powered = machine.keylock !== 'OFF';

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0f151e] text-[#efeae2] select-none">
      {/* Unobstructed full-viewport 3D Scene */}
      <RoomViewport
        ref={viewportRef}
        view={view}
        sceneMode={sceneMode}
        machineState={machine}
        panelMode={panelMode}
        lightingMode={lightingMode}
        roomProps={roomProps}
        freeCamera={freeCamera}
        onControlTrigger={handleControlTrigger}
        onDeviceSelect={handleDeviceSelect}
        asr33State={{
          paper: asr33.paper,
          paperStock: asr33.paperStock,
          showMarginGuide: asr33.showMarginGuide,
          lineMode: asr33.lineMode,
          duplex: asr33.duplex,
          punchOn: asr33.punchOn,
          punchBytes: asr33.punchBytes,
          readerMode: asr33.readerMode,
          readerBytes: asr33.readerBytes,
          readerCursor: asr33.readerCursor,
          hoodOpen: asr33.hoodOpen,
          readerGateOpen: asr33.readerGateOpen,
        }}
        asr33Callbacks={{
          onControlDown: asr33.handle3DControlDown,
          onControlUp: asr33.handle3DControlUp,
        }}
        lp11State={{
          paper: lp11.paper,
          paperStock: lp11.paperStock,
          showGridGuide: lp11.showGridGuide,
          hoodOpen: lp11.hoodOpen,
          online: lp11.online,
          powered: lp11.powered,
        }}
        lp11Callbacks={{
          onControlDown: lp11.handle3DControlDown,
          onControlUp: lp11.handle3DControlUp,
        }}
        vt52State={{
          terminal: vt52.terminal,
          phosphor: vt52.phosphor,
          showGridGuide: vt52.showGridGuide,
          showKeypad: vt52.showKeypad,
        }}
        vt52Callbacks={{
          onKeyDown: vt52.handle3DKeyDown,
          onKeyUp: vt52.handle3DKeyUp,
        }}
        vt100State={{
          terminal: vt100.terminal,
          phosphor: vt100.phosphor,
          showGridGuide: vt100.showGridGuide,
          ledOnline: vt100.ledOnline,
          ledLocal: vt100.ledLocal,
          ledKbdLocked: vt100.ledKbdLocked,
          ledL1: vt100.ledL1,
        }}
        vt100Callbacks={{
          onKeyDown: vt100.handle3DKeyDown,
          onKeyUp: vt100.handle3DKeyUp,
        }}
      />

      {/* Top bar under the same curtain as the bottom docks: the row of views,
          modes and exports slides up, leaving only its tab on screen. */}
      <header
        className={`pointer-events-none absolute top-0 left-0 right-0 z-10 flex flex-col items-center gap-1 px-5 pt-4 transition-transform duration-200 ease-out ${
          topBarOpen ? 'translate-y-0' : '-translate-y-[calc(100%-30px)]'
        }`}
      >
        <div className="pointer-events-none flex w-full items-center justify-between gap-4">
        <div className="pointer-events-auto flex flex-col">
          <h1 className="text-[18px] font-semibold tracking-tight text-[#f4efe7] leading-tight whitespace-nowrap">
            {asr33Enabled
              ? 'Teletype Model 33 ASR'
              : lp11Enabled
                ? 'DEC LP11 Line Printer'
                : vt52Enabled
                  ? 'DEC VT52'
                  : vt100Enabled
                    ? 'DEC VT100'
                    : 'PDP-11/70'}
          </h1>
          {asr33Enabled ? (
            <div className="flex items-center gap-1.5 text-[12px] text-[#9ea7b4] leading-tight mt-0.5 whitespace-nowrap">
              <span>1963</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-vt">110 бод</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-vt">{ASR33_COLS} колонки</span>
              <span aria-hidden="true">·</span>
              <span>{asr33.lineMode}</span>
              {asr33.lineMode !== 'OFF' && (
                <>
                  <span aria-hidden="true">/</span>
                  <span>{asr33.duplex}</span>
                </>
              )}
            </div>
          ) : lp11Enabled ? (
            <div className="flex items-center gap-1.5 text-[12px] text-[#9ea7b4] leading-tight mt-0.5 whitespace-nowrap">
              <span>1974</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-vt">{LP_COLS} колонки</span>
              <span aria-hidden="true">·</span>
              <span>{lp11.powered ? (lp11.online ? 'ON LINE' : 'OFF LINE') : 'OFF'}</span>
              <span aria-hidden="true">·</span>
              <span>{PAPER_STOCKS[lp11.paperStock].shortLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-vt">
                Лист {getPageNumber(lp11.paper.currentLine)} · Стр{' '}
                {getLineInPage(lp11.paper.currentLine)}/{LP_LINES_PER_PAGE}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-vt">Буфер {lp11.paper.printedCount}</span>
            </div>
          ) : vt52Enabled ? (
            <div className="flex items-center gap-1.5 text-[12px] text-[#9ea7b4] leading-tight mt-0.5 whitespace-nowrap">
              <span>DECscope 1975</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-vt">80×24</span>
              <span aria-hidden="true">·</span>
              <span>{PHOSPHORS[vt52.phosphor].label}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-vt">
                Стр {vt52.terminal.cursorRow + 1}/{VT_ROWS} · Кол {vt52.terminal.cursorCol + 1}/{VT_COLS}
              </span>
              <span aria-hidden="true">·</span>
              <span>{vt52.showKeypad ? 'Кейпад: Вкл' : 'Кейпад: Выкл'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-vt">{vt52.activeKeyCount} клавиш</span>
            </div>
          ) : vt100Enabled ? (
            <div className="flex items-center gap-1.5 text-[12px] text-[#9ea7b4] leading-tight mt-0.5 whitespace-nowrap">
              <span>1978</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-vt">80×25</span>
              <span aria-hidden="true">·</span>
              <span>{PHOSPHORS[vt100.phosphor].label}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-vt">
                Стр {vt100.terminal.cursorRow + 1}/{VT_ROWS} · Кол {vt100.terminal.cursorCol + 1}/{VT_COLS}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-vt">{vt100.keyCount} клавиш</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-vt">
                LED:{' '}
                {[
                  vt100.ledOnline ? 'ON LINE' : null,
                  vt100.ledLocal ? 'LOCAL' : null,
                  vt100.ledKbdLocked ? 'KBD' : null,
                  vt100.ledL1 ? 'L1' : null,
                ]
                  .filter(Boolean)
                  .join(' / ') || '—'}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-[12px] text-[#9ea7b4] leading-tight mt-0.5 whitespace-nowrap">
              <span>H960</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-vt text-[#d8b4bc]">
                A {formatOctal(dispAddr, 8)}₈
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-vt text-[#dfd5c4]">
                D {formatOctal(dispData, 6)}₈
              </span>
              <span aria-hidden="true">·</span>
              <span>{!powered ? 'OFF' : machine.running ? 'RUN' : 'HALT'}</span>
            </div>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <ViewNavBar
            view={view}
            onChange={handleViewChange}
            terminalTextOpen={terminalTextOpen}
            onToggleTerminalText={() => setTerminalTextOpen((v) => !v)}
          />

          {view !== 'room' && (
            <button
              type="button"
              onClick={() => setSoloMode((v) => !v)}
              aria-pressed={soloMode}
              title={
                soloMode
                  ? 'Вернуть устройство в общую комнату'
                  : 'Показать только это устройство в отдельной студийной сцене'
              }
              className={`flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                soloMode
                  ? 'bg-[#c4375a] border-[#c4375a] text-white hover:bg-[#d64569]'
                  : 'bg-[#1b222c] border-white/14 text-[#f0e8dc] hover:bg-[#252e3c]'
              }`}
            >
              {soloMode ? <Layers className="w-3.5 h-3.5" /> : <Box className="w-3.5 h-3.5" />}
              <span>{soloMode ? 'В комнате' : 'Solo'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setFreeCamera((v) => !v)}
            aria-pressed={freeCamera}
            title={
              freeCamera
                ? 'Запретить свободное вращение, панораму и зум камеры'
                : 'Разрешить свободное вращение, панораму и зум камеры'
            }
            className={`flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              freeCamera
                ? 'bg-[#c4375a] border-[#c4375a] text-white hover:bg-[#d64569]'
                : 'bg-[#1b222c] border-white/14 text-[#f0e8dc] hover:bg-[#252e3c]'
            }`}
          >
            {freeCamera ? (
              <LockOpen className="w-3.5 h-3.5" />
            ) : (
              <Lock className="w-3.5 h-3.5" />
            )}
            <span>Свободная камера</span>
          </button>

          {asr33Enabled ? (
            <button
              type="button"
              onClick={() => {
                void asr33.handleExportGlb();
              }}
              disabled={asr33.exporting}
              title="Экспортировать Teletype Model 33 ASR в GLB"
              className="flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-semibold rounded-md bg-[#dfd08e] text-[#1a1814] hover:bg-[#ebdca0] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{asr33.exporting ? 'Сборка…' : 'GLB ASR33'}</span>
            </button>
          ) : lp11Enabled ? (
            <button
              type="button"
              onClick={() => {
                void lp11.handleExportGlb();
              }}
              disabled={lp11.exporting}
              title="Экспортировать DEC LP11 в GLB"
              className="flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-semibold rounded-md bg-[#d5cdba] text-[#191815] hover:bg-[#e5decb] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{lp11.exporting ? 'Сборка…' : 'GLB LP11'}</span>
            </button>
          ) : vt52Enabled ? (
            <button
              type="button"
              onClick={() => {
                void vt52.handleExportGlb();
              }}
              disabled={vt52.exporting}
              title="Экспортировать DEC VT52 в GLB"
              className="flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-semibold rounded-md bg-[#d5cdba] text-[#191815] hover:bg-[#e5decb] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{vt52.exporting ? 'Сборка…' : 'GLB VT52'}</span>
            </button>
          ) : vt100Enabled ? (
            <button
              type="button"
              onClick={() => {
                void vt100.handleExportGlb();
              }}
              disabled={vt100.exporting}
              title="Экспортировать DEC VT100 в GLB"
              className="flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-semibold rounded-md bg-[#d5cdba] text-[#191815] hover:bg-[#e5decb] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{vt100.exporting ? 'Сборка…' : 'GLB VT100'}</span>
            </button>
          ) : (
            <>
              {view === 'room' && (
                <button
                  type="button"
                  onClick={() => handleExport('room')}
                  disabled={exportingKind !== null}
                  title="Экспортировать все устройства комнаты в один GLB"
                  className="flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-semibold rounded-md bg-[#2f6fb2] text-white hover:bg-[#3a80c8] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{exportingKind === 'room' ? 'Сборка…' : 'GLB комната'}</span>
                </button>
              )}

              {view === 'room' && exportNote && (
                <span className="text-[11px] font-mono-vt text-[#9ea7b4] whitespace-nowrap">
                  {exportNote}
                </span>
              )}

              <button
                type="button"
                onClick={() => handleExport('panel')}
                disabled={exportingKind !== null}
                title="Экспортировать только переднюю панель KY11-LB в GLB"
                className="flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-semibold rounded-md bg-[#1b222c] border border-white/14 text-[#f0e8dc] hover:bg-[#252e3c] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Unplug className="w-3.5 h-3.5 text-[#df5b7b]" />
                <span>{exportingKind === 'panel' ? 'Сборка…' : 'GLB панель'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleExport('suite')}
                disabled={exportingKind !== null}
                title="Экспортировать весь комплект стоек H960 с панелью в GLB"
                className="flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-semibold rounded-md bg-[#c4375a] text-white hover:bg-[#d64569] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exportingKind === 'suite' ? 'Сборка…' : 'GLB стойки'}</span>
              </button>
            </>
          )}
        </div>
        </div>

        <button
          type="button"
          onClick={() => setTopBarOpen((v) => !v)}
          className="pointer-events-auto flex items-center gap-1.5 px-3.5 py-1 text-[11px] font-medium text-[#cfd5df] bg-[#111720]/95 hover:text-white border border-white/12 rounded-b-md cursor-pointer"
        >
          {topBarOpen ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Скрыть виды и режимы</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>Виды и режимы</span>
            </>
          )}
        </button>
      </header>

      {/* Collapsible Bottom Operator Dock (solid opaque surface, zero backdrop-filter over WebGL) */}
      {activeDock === 'pdp11' && (
      <div className="pointer-events-none absolute bottom-0 left-0 right-0 z-10 flex flex-col items-center px-3 pb-3">
        <div
          className={`pointer-events-auto w-full max-w-[1340px] transition-transform duration-200 ease-out ${
            dockOpen ? 'translate-y-0' : 'translate-y-[calc(100%-30px)]'
          }`}
        >
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setDockOpen((v) => !v)}
              className="flex items-center gap-1.5 px-3.5 py-1 text-[11px] font-medium text-[#cfd5df] bg-[#111720]/95 hover:text-white border border-b-0 border-white/12 rounded-t-md cursor-pointer"
            >
              {dockOpen ? (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>Скрыть пульт</span>
                </>
              ) : (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Показать пульт PDP-11/70</span>
                </>
              )}
            </button>
          </div>

          <div className="rounded-lg bg-[#111720]/95 border border-white/12 shadow-[0_14px_40px_rgba(0,0,0,0.58)] p-3">
            <div className="grid grid-cols-1 xl:grid-cols-[0.78fr_2.45fr_0.77fr] gap-3.5 items-stretch">
              {/* ZONE 1: Program Loader & Detach Mode */}
              <section className="flex flex-col justify-between gap-2 xl:pr-4 xl:border-r xl:border-white/10 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="pdp-prog" className="text-[11px] font-semibold text-[#e6ded2] whitespace-nowrap">
                    Программа
                  </label>
                  <select
                    id="pdp-prog"
                    value={machine.programId}
                    onChange={(e) => handleProgramChange(e.target.value)}
                    className="bg-[#0b0f15] border border-white/14 rounded px-2 py-1 text-[11px] font-mono-vt text-[#f0e8dc] max-w-[180px] cursor-pointer focus:border-[#c4375a] focus:outline-none"
                  >
                    {PDP11_PROGRAMS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.shortLabel}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Detachable Panel Switcher */}
                <div className="flex items-center gap-1 p-0.5 rounded bg-[#0b0f15] border border-white/10">
                  {PANEL_MODES.map((pm) => (
                    <button
                      key={pm.id}
                      type="button"
                      onClick={() => handlePanelModeChange(pm.id)}
                      className={`flex-1 py-1 text-[11px] font-medium rounded whitespace-nowrap cursor-pointer transition-colors ${
                        panelMode === pm.id
                          ? 'bg-[#c4375a] text-white'
                          : 'text-[#9aa3b2] hover:text-white'
                      }`}
                    >
                      {pm.label}
                    </button>
                  ))}
                </div>

                <div className="text-[10px] font-mono-vt text-[#9ea7b4] truncate" title={machine.note}>
                  {exportNote ?? machine.note}
                </div>
              </section>

              {/* ZONE 2: Live Mirror of 22-Bit Switch Register + 7 Control Paddles */}
              <section className="flex flex-col justify-between gap-2 xl:pr-4 xl:border-r xl:border-white/10 min-w-0">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-[#e6ded2] whitespace-nowrap">
                    Регистр тумблеров (SR 21–0)
                  </span>
                  <span className="font-mono-vt text-[#e4bcc6] whitespace-nowrap">
                    {formatOctal(machine.switchRegister, 8)}₈
                  </span>
                </div>

                {/* Authentic Octal-Grouped Red & Cream Switch Mirror */}
                <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                  <div className="flex items-center gap-[2px] shrink-0">
                    {Array.from({ length: 22 }, (_, i) => 21 - i).map((bit) => {
                      const isUp = ((machine.switchRegister >>> bit) & 1) === 1;
                      const isRed = getSrBitColor(bit) === 'red';
                      const groupGap = bit === 20 || bit === 17 || bit === 14 || bit === 11 || bit === 8 || bit === 5 || bit === 2;
                      return (
                        <button
                          key={bit}
                          type="button"
                          onClick={() => handleControlTrigger({ kind: 'sr', bit })}
                          title={`Бит SR[${bit}] = ${isUp ? 1 : 0}`}
                          className={`relative w-[15px] h-[30px] rounded-[2px] border border-black/60 flex flex-col justify-between items-center py-[2px] cursor-pointer transition-transform ${
                            groupGap ? 'ml-[3px]' : ''
                          } ${
                            isRed
                              ? isUp
                                ? 'bg-[#d12645]'
                                : 'bg-[#731526]'
                              : isUp
                                ? 'bg-[#94264b]'
                                : 'bg-[#4d1327]'
                          }`}
                        >
                          <span
                            className={`w-[9px] h-[5px] rounded-[1px] ${
                              isUp ? 'bg-white/85' : 'bg-black/35'
                            }`}
                          />
                          <span className="text-[7px] font-mono-vt leading-none text-white/90">
                            {bit}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Iconic cream-white LAMP TEST paddle between SR[0] and LOAD ADRS */}
                  <button
                    type="button"
                    onClick={() => handleControlTrigger({ kind: 'lampTest' })}
                    aria-pressed={machine.lampTest}
                    title="LAMP TEST — проверка всех индикаторов панели"
                    className={`w-[16px] h-[30px] mx-1 rounded-[2px] border text-[7px] font-mono-vt font-bold leading-none flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                      machine.lampTest
                        ? 'bg-[#fff4dc] border-[#f03040] text-[#b01020] shadow-[0_0_8px_rgba(240,20,40,0.55)]'
                        : 'bg-[#dfd8c8] border-black/50 text-[#3c3630] hover:bg-[#eee8d8]'
                    }`}
                  >
                    T
                  </button>

                  {/* Right-Side 7 Control Switches */}
                  <div className="flex items-center gap-[2px] shrink-0">
                    {CONTROL_BUTTONS.map((btn) => {
                      const active = btn.id === 'ENABLE_HALT' ? machine.enableSwitch : false;
                      return (
                        <button
                          key={btn.id}
                          type="button"
                          onClick={() => handleControlTrigger({ kind: 'ctrl', id: btn.id })}
                          className={`px-1.5 h-[30px] rounded-[2px] border text-[9px] font-mono-vt font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                            btn.color === 'red'
                              ? 'bg-[#c9203a] border-black/60 text-[#fdecef] hover:bg-[#df2e4a]'
                              : active
                                ? 'bg-[#9e2850] border-[#e88aa9] text-white'
                                : 'bg-[#6e1a36] border-black/60 text-[#f3dce4] hover:bg-[#8d2346]'
                          }`}
                        >
                          {btn.id === 'ENABLE_HALT' ? (machine.enableSwitch ? 'ENAB' : 'HALT') : btn.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* ZONE 3: Keylock, Rotary Selectors, Lighting Mood & Audio */}
              <section className="flex flex-col justify-between gap-2 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => handleControlTrigger({ kind: 'keylock' })}
                    className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono-vt border cursor-pointer ${
                      machine.keylock === 'OFF'
                        ? 'bg-[#2a1c20] border-[#753b48] text-[#e5a8b6]'
                        : machine.keylock === 'LOCK'
                          ? 'bg-[#352c1b] border-[#8c7036] text-[#f0dca0]'
                          : 'bg-[#1a2b24] border-[#42705a] text-[#bfe5cf]'
                    }`}
                  >
                    {machine.keylock === 'LOCK' ? (
                      <Lock className="w-3 h-3" />
                    ) : (
                      <Power className="w-3 h-3" />
                    )}
                    <span>{machine.keylock}</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setLightingMode((m) => (m === 'night' ? 'studio' : 'night'))}
                      title="Освещение: Ночная смена / Студия"
                      className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] bg-[#1a212c] border border-white/12 text-[#d8dce3] hover:text-white cursor-pointer"
                    >
                      {lightingMode === 'night' ? (
                        <Moon className="w-3 h-3 text-[#df5b7b]" />
                      ) : (
                        <Sun className="w-3 h-3 text-[#e6cf93]" />
                      )}
                      <span>{lightingMode === 'night' ? 'Ночь' : 'Студия'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSoundEnabled((s) => !s)}
                      title="Звук тумблеров и вентиляторов H960"
                      className={`p-1 rounded cursor-pointer ${
                        soundEnabled ? 'text-[#df5b7b] hover:text-white' : 'text-[#6c7582] hover:text-[#aab3bf]'
                      }`}
                    >
                      {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {/* Rotary Selector Knobs mirrored as crisp compact buttons */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleControlTrigger({ kind: 'addrKnob' })}
                    className="flex-1 px-2 py-1 rounded bg-[#0b0f15] border border-white/12 hover:border-[#c4375a] text-[10px] font-mono-vt text-[#e6ded2] truncate cursor-pointer text-left"
                    title="Переключить ADDR SELECT"
                  >
                    A: {ADDR_SELECT_LABELS[machine.addrSelect]}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleControlTrigger({ kind: 'dataKnob' })}
                    className="flex-1 px-2 py-1 rounded bg-[#0b0f15] border border-white/12 hover:border-[#c4375a] text-[10px] font-mono-vt text-[#e6ded2] truncate cursor-pointer text-left"
                    title="Переключить DATA SELECT"
                  >
                    D: {DATA_SELECT_LABELS[machine.dataSelect].replace('DISPLAY REG', 'DISP')}
                  </button>
                </div>

                <div className="flex items-center justify-between text-[10px] font-mono-vt text-[#8e97a6]">
                  <span>PC {formatOctal(machine.pc, 6)}₈</span>
                  <span>μADRS {formatOctal(machine.muAdrs, 4)}₈</span>
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
      )}

      {view === 'room' && (
        <RoomDock
          dockOpen={dockOpen}
          onToggleDock={() => setDockOpen((v) => !v)}
          lightingMode={lightingMode}
          onToggleLighting={() => setLightingMode((m) => (m === 'night' ? 'studio' : 'night'))}
          soundEnabled={soundEnabled}
          onToggleSound={() => setSoundEnabled((s) => !s)}
          roomProps={roomProps}
          onToggleRoomProp={handleToggleRoomProp}
        />
      )}

      {activeDock === 'asr33' && (
        <ASR33Dock ctrl={asr33} dockOpen={dockOpen} onToggleDock={() => setDockOpen((v) => !v)} />
      )}

      {activeDock === 'lp11' && (
        <LP11Dock ctrl={lp11} dockOpen={dockOpen} onToggleDock={() => setDockOpen((v) => !v)} />
      )}

      {activeDock === 'vt52' && (
        <VT52Dock ctrl={vt52} dockOpen={dockOpen} onToggleDock={() => setDockOpen((v) => !v)} />
      )}

      {activeDock === 'vt100' && (
        <VT100Dock ctrl={vt100} dockOpen={dockOpen} onToggleDock={() => setDockOpen((v) => !v)} />
      )}

      {terminalTextOpen && vt52Enabled && (
        <TerminalTextOverlay
          title="DEC VT52"
          terminal={vt52.terminal}
          inputText={vt52.inputText}
          phosphor={vt52.phosphor}
          showGridGuide={vt52.showGridGuide}
          onInputChange={vt52.handleTerminalInputChange}
          onInputKeyDown={vt52.handleTerminalInputKeyDown}
          onClose={() => setTerminalTextOpen(false)}
        />
      )}

      {terminalTextOpen && vt100Enabled && (
        <TerminalTextOverlay
          title="DEC VT100"
          terminal={vt100.terminal}
          inputText={vt100.inputText}
          phosphor={vt100.phosphor}
          showGridGuide={vt100.showGridGuide}
          onInputChange={vt100.handleTerminalInputChange}
          onInputKeyDown={vt100.handleTerminalInputKeyDown}
          onClose={() => setTerminalTextOpen(false)}
        />
      )}
    </div>
  );
}
