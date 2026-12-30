import {
  ChevronDown,
  ChevronUp,
  Grid3X3,
  RotateCcw,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { VT_COLS, VT_ROWS } from '../../vt100/terminalBuffer';
import { PHOSPHORS, PhosphorType } from '../../vt100/screenRenderer';
import type { VT100ControllerApi } from '../../state/useVT100Controller';

const PHOSPHOR_LIST: PhosphorType[] = ['p31-green', 'p3-amber', 'p4-white'];

interface VT100DockProps {
  ctrl: VT100ControllerApi;
  dockOpen: boolean;
  onToggleDock: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
}

/**
 * Bottom operator dock for the DEC VT100, ported from the standalone VT100 app.
 * Solid opaque surface (no backdrop-filter over WebGL).
 */
export function VT100Dock({ ctrl, dockOpen, onToggleDock }: VT100DockProps) {
  const {
    terminal,
    inputText,
    phosphor,
    showGridGuide,
    soundEnabled,
    heldKeys,
    keyLog,
    ledOnline,
    ledLocal,
    ledKbdLocked,
    ledL1,
    lastExport,
    exportError,
  } = ctrl;

  return (
    <div className="pointer-events-none absolute bottom-0 left-0 right-0 z-30 flex flex-col items-center px-3">
      {/* Bottom gap lives inside the sliding box so its bottom edge sits flush
          with the viewport; the collapsed slide can then hide the whole plate
          and leave only the 26px chevron tab on screen. */}
      <div
        className={`pointer-events-auto w-full max-w-[1160px] pb-3 transition-transform duration-200 ease-out ${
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
                <span>Скрыть панель</span>
              </>
            ) : (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Показать панель ввода и клавиш</span>
              </>
            )}
          </button>
        </div>

        <div className="rounded-lg bg-[#181b20]/95 border border-white/12 shadow-[0_12px_36px_rgba(0,0,0,0.45)] p-4">
          <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_1.15fr_0.9fr] gap-5 items-stretch">
            {/* ZONE 1: Dedicated VT100 80x25 Screen Input */}
            <section className="flex flex-col justify-between gap-2.5 lg:pr-5 lg:border-r lg:border-white/10">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="vt100-screen-input"
                  className="text-[12px] font-semibold text-[#eceae4] whitespace-nowrap"
                >
                  Ввод на экран VT100
                </label>
                <span className="font-mono-vt text-[11px] text-[#9ea4ae] whitespace-nowrap">
                  Стр {terminal.cursorRow + 1}/{VT_ROWS} · Кол {terminal.cursorCol + 1}/{VT_COLS}
                </span>
              </div>

              <input
                id="vt100-screen-input"
                type="text"
                value={inputText}
                onChange={ctrl.handleTerminalInputChange}
                onKeyDown={ctrl.handleTerminalInputKeyDown}
                placeholder="Введите текст и нажмите Enter для перевода строки…"
                spellCheck={false}
                autoComplete="off"
                className="w-full px-3 py-2 rounded-md bg-[#0f1115] border border-white/14 focus:border-[#d5cdba] focus:outline-none text-[13px] font-mono-vt text-[#f0f3f7] placeholder:text-[#666d78] select-text"
              />

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#8e95a0] truncate">
                  Enter — перевод строки · Backspace — удаление
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={ctrl.resetDemo}
                    className="flex items-center gap-1 text-[#c7ccd5] hover:text-white cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Демо</span>
                  </button>
                  <button
                    type="button"
                    onClick={ctrl.clearScreen}
                    className="flex items-center gap-1 text-[#c7ccd5] hover:text-[#f87171] cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Очистить</span>
                  </button>
                </div>
              </div>
            </section>

            {/* ZONE 2: Pressed Keys Log (authentic VT100 sequences) */}
            <section className="flex flex-col gap-2 lg:pr-5 lg:border-r lg:border-white/10 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[#eceae4] whitespace-nowrap">
                  Нажатые клавиши
                </span>
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="text-[#8e95a0] whitespace-nowrap">
                    {heldKeys.length > 0 ? `Удерживается: ${heldKeys.join(' + ')}` : 'Ожидание нажатия'}
                  </span>
                  {keyLog.length > 0 && (
                    <button
                      type="button"
                      onClick={ctrl.clearKeyLog}
                      className="text-[#9ea4ae] hover:text-white cursor-pointer whitespace-nowrap"
                    >
                      Сброс
                    </button>
                  )}
                </div>
              </div>

              <div className="vt-scroll h-[74px] overflow-y-auto rounded-md bg-[#0f1115] border border-white/10 px-2.5 py-1.5 font-mono-vt text-[11px]">
                {keyLog.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-[#666d78]">
                    Нажмите клавишу на клавиатуре или кликните по 3D-клавише
                  </div>
                ) : (
                  <div className="flex flex-col gap-0.5">
                    {keyLog.map((item) => (
                      <div
                        key={item.seq}
                        className="flex items-center justify-between gap-3 py-0.5 border-b border-white/[0.04] last:border-b-0"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[#d5cdba] font-semibold truncate">{item.label}</span>
                          <span className="text-[#6d7480] text-[10px]">{item.source}</span>
                        </div>
                        <span className="text-[#9ea4ae] shrink-0">{item.vtSequence}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* ZONE 3: Phosphor, LED Mirror, Audio & Export Status */}
            <section className="flex flex-col justify-between gap-2.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[#eceae4] whitespace-nowrap">
                  Люминофор и индикаторы
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={ctrl.toggleGridGuide}
                    title="Сетка 80×25"
                    className={`p-1 rounded transition-colors cursor-pointer ${
                      showGridGuide ? 'bg-white/15 text-[#d5cdba]' : 'text-[#8e95a0] hover:text-white'
                    }`}
                  >
                    <Grid3X3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={ctrl.toggleSound}
                    title="Звук клавиш"
                    className={`p-1 rounded transition-colors cursor-pointer ${
                      soundEnabled ? 'text-[#d5cdba] hover:text-white' : 'text-[#666d78] hover:text-[#9ea4ae]'
                    }`}
                  >
                    {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#0f1115] border border-white/10">
                {PHOSPHOR_LIST.map((pId) => (
                  <button
                    key={pId}
                    type="button"
                    onClick={() => ctrl.setPhosphor(pId)}
                    className={`flex-1 py-1 text-[11px] font-medium rounded whitespace-nowrap transition-colors cursor-pointer ${
                      phosphor === pId
                        ? 'bg-[#2a2f38] text-[#f1efe9]'
                        : 'text-[#8e95a0] hover:text-[#d5d8de]'
                    }`}
                  >
                    {PHOSPHORS[pId].label.replace('P4 ', '').replace('P31 ', '').replace('P3 ', '')}
                  </button>
                ))}
              </div>

              {/* Front-panel LED mirror: ON LINE / LOCAL / KBD LOCKED / L1 */}
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={ctrl.toggleLedOnline}
                    className={`cursor-pointer whitespace-nowrap transition-colors ${
                      ledOnline ? 'text-[#ffae4f] font-medium' : 'text-[#666d78] hover:text-[#9ea4ae]'
                    }`}
                  >
                    ON LINE
                  </button>
                  <button
                    type="button"
                    onClick={ctrl.toggleLedLocal}
                    className={`cursor-pointer whitespace-nowrap transition-colors ${
                      ledLocal ? 'text-[#ff7652] font-medium' : 'text-[#666d78] hover:text-[#9ea4ae]'
                    }`}
                  >
                    LOCAL
                  </button>
                  <button
                    type="button"
                    onClick={ctrl.toggleLedKbdLocked}
                    className={`cursor-pointer whitespace-nowrap transition-colors ${
                      ledKbdLocked ? 'text-[#ff6a5c] font-medium' : 'text-[#666d78] hover:text-[#9ea4ae]'
                    }`}
                  >
                    KBD
                  </button>
                  <button
                    type="button"
                    onClick={ctrl.toggleLedL1}
                    className={`cursor-pointer whitespace-nowrap transition-colors ${
                      ledL1 ? 'text-[#ff6454] font-medium' : 'text-[#666d78] hover:text-[#9ea4ae]'
                    }`}
                  >
                    L1
                  </button>
                </div>

                <span className="font-mono-vt text-[#8e95a0] truncate">
                  {exportError
                    ? exportError
                    : lastExport
                      ? `GLB ${formatBytes(lastExport.bytes)}`
                      : 'Мышь: вращение / зум'}
                </span>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
