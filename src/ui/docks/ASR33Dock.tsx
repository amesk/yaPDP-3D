import { useEffect, useRef } from 'react';
import {
  ArrowRight,
  Bell,
  ChevronDown,
  ChevronUp,
  CornerDownLeft,
  FileUp,
  Grid3X3,
  Layers,
  RotateCcw,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ASR33_COLS, SAMPLE_TAPES } from '../../asr33/asr33Buffer';
import {
  ASR33_PAPER_STOCKS,
  ASR33PaperStock,
  renderDockTapePreview,
} from '../../asr33/asr33Paper';
import type { ASR33ControllerApi } from '../../state/useASR33Controller';

const PAPER_STOCK_ORDER: ASR33PaperStock[] = ['canary', 'ivory', 'white'];
const LINE_MODES = ['OFF', 'LOCAL', 'LINE'] as const;
const READER_MODES = ['START', 'AUTO', 'STOP', 'FREE'] as const;

interface ASR33DockProps {
  ctrl: ASR33ControllerApi;
  dockOpen: boolean;
  onToggleDock: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
}

/**
 * Bottom operator dock for the Teletype Model 33 ASR, ported from the
 * standalone Teletype app. Solid opaque surface (no backdrop-filter over WebGL).
 */
export function ASR33Dock({ ctrl, dockOpen, onToggleDock }: ASR33DockProps) {
  const tapeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const {
    paper,
    lineMode,
    duplex,
    authenticSpeed,
    paperStock,
    showMarginGuide,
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
    statusNote,
    lastExport,
    exportError,
  } = ctrl;

  // Draw live 2D 8-track paper tape strip inside the control dock
  useEffect(() => {
    const c = tapeCanvasRef.current;
    if (!c) return;
    const displayBytes =
      readerMode !== 'STOP' || punchBytes.length === 0 ? readerBytes : punchBytes;
    const displayIdx =
      readerMode !== 'STOP' || punchBytes.length === 0
        ? readerCursor
        : Math.max(0, punchBytes.length - 1);
    renderDockTapePreview(c, displayBytes, displayIdx, true);
  }, [punchBytes, readerBytes, readerCursor, readerMode, dockOpen]);

  return (
    <div className="pointer-events-none absolute bottom-0 left-0 right-0 z-10 flex flex-col items-center px-3">
      {/* Bottom gap lives inside the sliding box so its bottom edge sits flush
          with the viewport; the collapsed slide can then hide the whole plate
          and leave only the 26px chevron tab on screen. */}
      <div
        className={`pointer-events-auto w-full max-w-[1220px] pb-3 transition-transform duration-200 ease-out ${
          dockOpen ? 'translate-y-0' : 'translate-y-[calc(100%-26px)]'
        }`}
      >
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onToggleDock}
            className="flex items-center gap-1.5 px-3.5 h-[26px] text-[11px] font-medium text-[#cfd3db] bg-[#181b20]/95 hover:text-white border border-b-0 border-white/12 rounded-t-md cursor-pointer"
          >
            {dockOpen ? (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Скрыть пульт</span>
              </>
            ) : (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Показать пульт ASR-33</span>
              </>
            )}
          </button>
        </div>

        <div className="rounded-lg bg-[#181b20]/95 border border-white/12 shadow-[0_12px_36px_rgba(0,0,0,0.45)] p-3.5">
          <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1.45fr_0.95fr] gap-4 items-stretch">
            {/* ZONE 1: Mode Switch, Duplex, Typing Input & Quick Tests */}
            <section className="flex flex-col justify-between gap-2 lg:pr-4 lg:border-r lg:border-white/10 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-0.5 rounded bg-[#0f1115] border border-white/10">
                  {LINE_MODES.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => ctrl.selectLineMode(m)}
                      className={`px-2 py-0.5 text-[11px] font-medium rounded cursor-pointer transition-colors ${
                        lineMode === m
                          ? m === 'OFF'
                            ? 'bg-[#3b3f46] text-white'
                            : 'bg-[#dfd08e] text-[#1a1814]'
                          : 'text-[#8e95a0] hover:text-white'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={ctrl.toggleDuplex}
                    className="px-2 py-0.5 text-[11px] font-mono-vt rounded bg-[#232730] border border-white/12 text-[#e4e6eb] hover:bg-[#2d323e] cursor-pointer"
                    title="Переключить Full Duplex / Half Duplex"
                  >
                    {duplex}
                  </button>
                  <button
                    type="button"
                    onClick={ctrl.toggleAuthenticSpeed}
                    className={`px-2 py-0.5 text-[11px] font-mono-vt rounded border cursor-pointer ${
                      authenticSpeed
                        ? 'bg-[#2a3326] border-[#5b744c] text-[#d9ebc8]'
                        : 'bg-[#232730] border-white/12 text-[#cfd3db]'
                    }`}
                  >
                    {authenticSpeed ? '10 cps' : 'Быстро'}
                  </button>
                </div>
              </div>

              <form onSubmit={ctrl.sendInputLine} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => ctrl.setInputText(e.target.value)}
                  placeholder="Команда (HELP, WHO, BASIC, OVERSTRIKE)…"
                  spellCheck={false}
                  autoComplete="off"
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-[#0f1115] border border-white/14 focus:border-[#dfd08e] focus:outline-none text-[12px] font-mono-vt text-[#f0f3f7] placeholder:text-[#666d78] select-text"
                />
                <button
                  type="submit"
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#2a2f38] hover:bg-[#353b46] border border-white/10 text-[11px] font-medium text-[#f1efe9] whitespace-nowrap cursor-pointer"
                >
                  <CornerDownLeft className="w-3.5 h-3.5" />
                  <span>Ввод</span>
                </button>
              </form>

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={ctrl.runOverstrikeDemo}
                    className="text-[#dfd08e] hover:text-[#f2e5ad] cursor-pointer whitespace-nowrap"
                  >
                    Overstrike
                  </button>
                  <button
                    type="button"
                    onClick={ctrl.ringBell}
                    className="flex items-center gap-0.5 text-[#c7ccd5] hover:text-white cursor-pointer whitespace-nowrap"
                  >
                    <Bell className="w-3 h-3" />
                    <span>Bell</span>
                  </button>
                  <button
                    type="button"
                    onClick={ctrl.resetDemo}
                    className="flex items-center gap-0.5 text-[#c7ccd5] hover:text-white cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Демо</span>
                  </button>
                  <button
                    type="button"
                    onClick={ctrl.clearPaper}
                    className="flex items-center gap-0.5 text-[#c7ccd5] hover:text-[#f87171] cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Лист</span>
                  </button>
                </div>
                <span className="font-mono-vt text-[#9ea4ae] whitespace-nowrap">
                  Кол {paper.col + 1}/{ASR33_COLS}
                </span>
              </div>
            </section>

            {/* ZONE 2: 8-Track Paper Tape ASR Punch & Reader */}
            <section className="flex flex-col justify-between gap-2 lg:pr-4 lg:border-r lg:border-white/10 min-w-0">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1">
                  <span className="text-[11px] font-semibold text-[#eceae4] mr-1">Ридер</span>
                  {READER_MODES.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => ctrl.selectReaderMode(m)}
                      className={`px-1.5 py-0.5 text-[10px] font-mono-vt rounded border cursor-pointer ${
                        readerMode === m
                          ? 'bg-[#2a5469] border-[#4b8ea8] text-[#e7f8ff]'
                          : 'bg-[#0f1115] border-white/10 text-[#9ea4ae] hover:text-white'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1">
                  <span className="text-[11px] font-semibold text-[#eceae4] mr-1">Перфоратор</span>
                  <button
                    type="button"
                    onClick={ctrl.togglePunch}
                    className={`px-1.5 py-0.5 text-[10px] font-mono-vt rounded border cursor-pointer ${
                      punchOn
                        ? 'bg-[#742c24] border-[#c45143] text-[#ffece9]'
                        : 'bg-[#0f1115] border-white/10 text-[#9ea4ae] hover:text-white'
                    }`}
                  >
                    {punchOn ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={ctrl.punchRel}
                    className="px-1.5 py-0.5 text-[10px] font-mono-vt rounded bg-[#232730] border border-white/10 text-[#d3d7de] hover:text-white cursor-pointer"
                  >
                    REL
                  </button>
                  <button
                    type="button"
                    onClick={ctrl.punchBsp}
                    className="px-1.5 py-0.5 text-[10px] font-mono-vt rounded bg-[#232730] border border-white/10 text-[#d3d7de] hover:text-white cursor-pointer"
                  >
                    B.SP
                  </button>
                </div>
              </div>

              {/* Live 8-track paper tape visual preview */}
              <canvas
                ref={tapeCanvasRef}
                width={460}
                height={44}
                className="w-full h-[38px] rounded border border-white/12 bg-[#dfd08e]"
              />

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <select
                    aria-label="Образец перфоленты"
                    value={selectedTapeId}
                    onChange={(e) => ctrl.selectSampleTape(e.target.value)}
                    className="bg-[#0f1115] border border-white/12 rounded px-1.5 py-0.5 text-[10px] font-mono-vt text-[#e2e5ea] max-w-[138px] cursor-pointer"
                  >
                    {SAMPLE_TAPES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".tap,.ptp,.bin,.txt"
                    onChange={ctrl.loadTapeFile}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-0.5 text-[#c7ccd5] hover:text-white cursor-pointer whitespace-nowrap"
                    title="Загрузить файл перфоленты .tap/.ptp/.txt"
                  >
                    <FileUp className="w-3 h-3" />
                    <span>.tap</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={ctrl.transferPunchToReader}
                    className="flex items-center gap-0.5 text-[#dfd08e] hover:text-[#f2e5ad] cursor-pointer whitespace-nowrap"
                    title="Переставить пробитую ленту в ридер"
                  >
                    <span>→ Ридер</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={ctrl.downloadPunchTape}
                    className="text-[#c7ccd5] hover:text-white cursor-pointer whitespace-nowrap"
                  >
                    Скачать ({punchBytes.length}Б)
                  </button>
                </div>
              </div>
            </section>

            {/* ZONE 3: Roll Paper, Acrylic Hood, Reader Gate, Audio & Status */}
            <section className="flex flex-col justify-between gap-2 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#eceae4] whitespace-nowrap">
                  Бумага и корпус
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={ctrl.toggleMarginGuide}
                    title="Линейка полей 64 (колокол) и 72 (упор)"
                    className={`p-1 rounded cursor-pointer ${
                      showMarginGuide ? 'bg-white/15 text-[#dfd08e]' : 'text-[#8e95a0] hover:text-white'
                    }`}
                  >
                    <Grid3X3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={ctrl.toggleSound}
                    title="Звук удара, колокола, мотора и перфоратора"
                    className={`p-1 rounded cursor-pointer ${
                      soundEnabled ? 'text-[#dfd08e] hover:text-white' : 'text-[#666d78] hover:text-[#9ea4ae]'
                    }`}
                  >
                    {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1 p-0.5 rounded bg-[#0f1115] border border-white/10">
                {PAPER_STOCK_ORDER.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => ctrl.setPaperStock(id)}
                    className={`flex-1 py-1 text-[11px] font-medium rounded whitespace-nowrap cursor-pointer ${
                      paperStock === id
                        ? 'bg-[#2a2f38] text-[#f1efe9]'
                        : 'text-[#8e95a0] hover:text-[#d5d8de]'
                    }`}
                  >
                    {ASR33_PAPER_STOCKS[id].shortLabel}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={ctrl.toggleHood}
                    className={`flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                      hoodOpen ? 'text-[#dfd08e]' : 'text-[#9ea4ae] hover:text-white'
                    }`}
                  >
                    <Layers className="w-3 h-3" />
                    <span>{hoodOpen ? 'Колпак ↑' : 'Колпак ↓'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={ctrl.toggleReaderGate}
                    className={`cursor-pointer whitespace-nowrap ${
                      readerGateOpen ? 'text-[#dfd08e]' : 'text-[#9ea4ae] hover:text-white'
                    }`}
                  >
                    {readerGateOpen ? 'Прижим ↑' : 'Прижим ↓'}
                  </button>
                </div>

                <span className="font-mono-vt text-[10px] text-[#9ea4ae] truncate" title={statusNote}>
                  {exportError
                    ? exportError
                    : lastExport
                      ? `GLB ${formatBytes(lastExport.bytes)}`
                      : statusNote || readerTapeName}
                </span>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
