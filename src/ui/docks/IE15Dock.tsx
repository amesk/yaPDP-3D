import {
  ChevronDown,
  ChevronUp,
  Grid3X3,
  Power,
  RotateCcw,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { VT_COLS, VT_ROWS } from '../../vt100/terminalBuffer';
import type { IE15ControllerApi } from '../../state/useIE15Controller';

interface IE15DockProps {
  ctrl: IE15ControllerApi;
  dockOpen: boolean;
  onToggleDock: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
}

/**
 * Bottom operator dock for the Soviet Elektronika 15IE-00-013 terminal.
 * Strictly solid opaque surface (zero backdrop-filter over WebGL) and
 * green-only 31ЛМ7И phosphor badge (no phosphor switcher).
 */
export function IE15Dock({ ctrl, dockOpen, onToggleDock }: IE15DockProps) {
  const {
    terminal,
    inputText,
    showGridGuide,
    soundEnabled,
    powerOn,
    brightness,
    layoutMode,
    nrActive,
    dupActive,
    linActive,
    heldKeys,
    keyLog,
    lastExport,
    exportError,
  } = ctrl;

  return (
    <div className="pointer-events-none absolute bottom-0 left-0 right-0 z-30 flex flex-col items-center px-3">
      <div
        className={`pointer-events-auto w-full max-w-[1200px] pb-3 transition-transform duration-200 ease-out ${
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
          <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1.15fr_1.05fr] gap-5 items-stretch">
            {/* ZONE 1: Screen Input */}
            <section className="flex flex-col justify-between gap-2.5 lg:pr-5 lg:border-r lg:border-white/10">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="ie15-screen-input"
                  className="text-[12px] font-semibold text-[#eceae4] whitespace-nowrap"
                >
                  Ввод на экран 15ИЭ-00-013
                </label>
                <span className="font-mono-vt text-[11px] text-[#9ea4ae] whitespace-nowrap">
                  Стр {terminal.cursorRow + 1}/{VT_ROWS} · Кол {terminal.cursorCol + 1}/{VT_COLS}
                </span>
              </div>

              <input
                id="ie15-screen-input"
                type="text"
                value={inputText}
                disabled={!powerOn}
                onChange={ctrl.handleTerminalInputChange}
                onKeyDown={ctrl.handleTerminalInputKeyDown}
                placeholder={
                  powerOn
                    ? 'Кириллица или латиница · Enter — перевод строки…'
                    : 'Питание выключено — включите СЕТЬ'
                }
                spellCheck={false}
                autoComplete="off"
                className="w-full px-3 py-2 rounded-md bg-[#0f1115] border border-white/14 focus:border-[#7dff8b] focus:outline-none disabled:opacity-50 text-[13px] font-mono-vt text-[#f0f3f7] placeholder:text-[#666d78] select-text"
              />

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#8e95a0] truncate">
                  СТС — до конца строки · ОЧС — очистка · СБР — демо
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

            {/* ZONE 2: Key Log (distinguishes PDP-11 active vs ES EVM inactive) */}
            <section className="flex flex-col gap-2 lg:pr-5 lg:border-r lg:border-white/10 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[#eceae4] whitespace-nowrap">
                  Нажатые клавиши
                </span>
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="text-[#8e95a0] whitespace-nowrap truncate max-w-[180px]">
                    {heldKeys.length > 0 ? `Удерживается: ${heldKeys.join(' + ')}` : 'Режим PDP-11 (VT52)'}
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
                    Нажмите клавишу ПК или кликните по 3D-клавиатуре 15ВВВ-97-006
                  </div>
                ) : (
                  <div className="flex flex-col gap-0.5">
                    {keyLog.map((item) => (
                      <div
                        key={item.seq}
                        className="flex items-center justify-between gap-3 py-0.5 border-b border-white/[0.04] last:border-b-0"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`font-semibold truncate ${
                              item.esOnly ? 'text-[#8e939c]' : 'text-[#d5cdba]'
                            }`}
                          >
                            {item.label}
                          </span>
                          <span className="text-[#6d7480] text-[10px]">{item.source}</span>
                        </div>
                        <span
                          className={`shrink-0 truncate max-w-[215px] ${
                            item.esOnly ? 'text-[#7f8590]' : 'text-[#8de898]'
                          }`}
                        >
                          {item.vtSequence}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* ZONE 3: Fixed Green CRT, Power, Brightness & Lamps */}
            <section className="flex flex-col justify-between gap-2 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#8de898] whitespace-nowrap">
                  Зелёный 31ЛМ7И
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={ctrl.togglePower}
                    aria-pressed={powerOn}
                    title="Выключатель СЕТЬ"
                    className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                      powerOn
                        ? 'bg-[#5c1e1a] text-[#ffaea8] hover:bg-[#70241f]'
                        : 'bg-[#0f1115] text-[#7c838f] hover:text-white border border-white/10'
                    }`}
                  >
                    <Power className="w-3 h-3" />
                    <span>СЕТЬ</span>
                  </button>
                  <button
                    type="button"
                    onClick={ctrl.toggleGridGuide}
                    title="Сетка 80×24"
                    className={`p-1 rounded transition-colors cursor-pointer ${
                      showGridGuide ? 'bg-white/15 text-[#d5cdba]' : 'text-[#8e95a0] hover:text-white'
                    }`}
                  >
                    <Grid3X3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={ctrl.toggleSound}
                    title="Звук герконовых клавиш"
                    className={`p-1 rounded transition-colors cursor-pointer ${
                      soundEnabled ? 'text-[#d5cdba] hover:text-white' : 'text-[#666d78] hover:text-[#9ea4ae]'
                    }`}
                  >
                    {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {/* Brightness knob mirror + РУС/ЛАТ toggle */}
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 flex-1 min-w-0 text-[11px] text-[#b4b9c2]">
                  <span className="whitespace-nowrap">Яркость</span>
                  <input
                    type="range"
                    min={0.2}
                    max={1.4}
                    step={0.05}
                    value={brightness}
                    disabled={!powerOn}
                    onChange={(e) => ctrl.setBrightness(Number(e.target.value))}
                    className="w-full accent-[#7dff8b] cursor-pointer disabled:opacity-40"
                  />
                </label>

                <div className="flex items-center gap-0.5 p-0.5 rounded bg-[#0f1115] border border-white/10 shrink-0">
                  <button
                    type="button"
                    onClick={() => ctrl.setLayoutMode('rus')}
                    className={`px-2 py-0.5 text-[10px] font-medium rounded cursor-pointer transition-colors ${
                      layoutMode === 'rus' ? 'bg-[#2a332b] text-[#9df5a5]' : 'text-[#8e95a0] hover:text-white'
                    }`}
                  >
                    РУС
                  </button>
                  <button
                    type="button"
                    onClick={() => ctrl.setLayoutMode('lat')}
                    className={`px-2 py-0.5 text-[10px] font-medium rounded cursor-pointer transition-colors ${
                      layoutMode === 'lat' ? 'bg-[#2a332b] text-[#9df5a5]' : 'text-[#8e95a0] hover:text-white'
                    }`}
                  >
                    ЛАТ
                  </button>
                </div>
              </div>

              {/* Indicator lamps + muted ES EVM status + export info */}
              <div className="flex items-center justify-between gap-2 text-[10px] font-mono-vt">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={powerOn && nrActive ? 'text-[#9df5a5] font-medium' : 'text-[#666d78]'}>
                    НР
                  </span>
                  <button
                    type="button"
                    onClick={ctrl.toggleDup}
                    className={`cursor-pointer transition-colors ${
                      powerOn && dupActive ? 'text-[#9df5a5] font-medium' : 'text-[#666d78] hover:text-[#9ea4ae]'
                    }`}
                  >
                    ДУП
                  </button>
                  <button
                    type="button"
                    onClick={ctrl.toggleLin}
                    className={`cursor-pointer transition-colors ${
                      powerOn && linActive ? 'text-[#9df5a5] font-medium' : 'text-[#666d78] hover:text-[#9ea4ae]'
                    }`}
                  >
                    ЛИН
                  </button>
                  <span className="text-[#565c66] truncate" title="Индикаторы режима ЕС ЭВМ в режиме PDP-11 неактивны">
                    ПЧ/РЕД/СДВ/ПРД: ЕС
                  </span>
                </div>

                <span className="text-[#8e95a0] shrink-0">
                  {exportError
                    ? exportError
                    : lastExport
                      ? `GLB ${formatBytes(lastExport.bytes)}`
                      : '80×24 КОИ-7'}
                </span>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
