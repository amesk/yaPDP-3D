import {
  ChevronDown,
  ChevronUp,
  CornerDownLeft,
  FilePlus2,
  Grid3X3,
  ListEnd,
  RotateCcw,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  getLineInPage,
  getPageNumber,
  LP_COLS,
  LP_LINES_PER_PAGE,
} from '../../lp11/printerBuffer';
import { PAPER_STOCKS, PaperStockType } from '../../lp11/paperRenderer';
import type { LP11ControllerApi } from '../../state/useLP11Controller';

const PAPER_STOCK_LIST: PaperStockType[] = ['green-bar', 'blue-bar', 'plain-ivory'];

interface LP11DockProps {
  ctrl: LP11ControllerApi;
  dockOpen: boolean;
  onToggleDock: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} МБ`;
}

/**
 * Bottom operator dock for the DEC LP11 line printer, ported from the
 * standalone LP11 app. Solid opaque surface (no backdrop-filter over WebGL).
 */
export function LP11Dock({ ctrl, dockOpen, onToggleDock }: LP11DockProps) {
  const {
    paper,
    powered,
    online,
    paperStock,
    showGridGuide,
    hoodOpen,
    soundEnabled,
    inputText,
    actionLog,
    lastExport,
    exportError,
  } = ctrl;

  const currentPage = getPageNumber(paper.currentLine);
  const currentLineInPage = getLineInPage(paper.currentLine);

  return (
    <div className="pointer-events-none absolute bottom-0 left-0 right-0 z-10 flex flex-col items-center px-3">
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
                <span>Показать панель печати</span>
              </>
            )}
          </button>
        </div>

        <div className="rounded-lg bg-[#181b20]/95 border border-white/12 shadow-[0_12px_36px_rgba(0,0,0,0.45)] p-4">
          <div className="grid grid-cols-1 lg:grid-cols-[1.35fr_1.15fr_0.9fr] gap-5 items-stretch">
            {/* ZONE 1: Print Input Field (Enter sends line to LP11 printer) */}
            <section className="flex flex-col justify-between gap-2.5 lg:pr-5 lg:border-r lg:border-white/10">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="lp11-print-input"
                  className="text-[12px] font-semibold text-[#eceae4] whitespace-nowrap"
                >
                  Строка на печать
                </label>
                <span className="font-mono-vt text-[11px] text-[#9ea4ae] whitespace-nowrap">
                  Лист {currentPage} · Стр {currentLineInPage}/{LP_LINES_PER_PAGE}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <input
                  id="lp11-print-input"
                  type="text"
                  value={inputText}
                  onChange={(e) => ctrl.setInputText(e.target.value)}
                  onKeyDown={ctrl.handleInputKeyDown}
                  maxLength={LP_COLS}
                  placeholder="Введите строку и нажмите Enter для печати…"
                  spellCheck={false}
                  autoComplete="off"
                  className="flex-1 min-w-0 px-3 py-2 rounded-md bg-[#0f1115] border border-white/14 focus:border-[#d5cdba] focus:outline-none text-[13px] font-mono-vt text-[#f0f3f7] placeholder:text-[#666d78] select-text"
                />
                <button
                  type="button"
                  onClick={() => ctrl.triggerPrintLine(inputText, 'UI')}
                  title="Отправить строку на печать (Enter)"
                  className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#2a2f38] hover:bg-[#353b46] border border-white/10 text-[12px] font-medium text-[#f1efe9] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <CornerDownLeft className="w-3.5 h-3.5" />
                  <span>Печать</span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#8e95a0] truncate">
                  {!powered
                    ? 'Принтер выключен (POWER)'
                    : !online
                      ? 'Режим паузы — нажмите On Line'
                      : `Enter — печать · ${inputText.length}/${LP_COLS} симв`}
                </span>
                <div className="flex items-center gap-2.5 shrink-0">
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
                    onClick={ctrl.clearPaper}
                    className="flex items-center gap-1 text-[#c7ccd5] hover:text-[#f87171] cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Очистить</span>
                  </button>
                </div>
              </div>
            </section>

            {/* ZONE 2: Line Feed / Form Feed Controls & Action Log */}
            <section className="flex flex-col gap-2 lg:pr-5 lg:border-r lg:border-white/10 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[#eceae4] whitespace-nowrap">
                  Прогон бумаги
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => ctrl.toggleOnline('UI')}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded border cursor-pointer whitespace-nowrap transition-colors ${
                      online && powered
                        ? 'bg-[#1f4d34] border-[#3a8f5e] text-[#dcfce7]'
                        : 'bg-[#0f1115] border-white/10 text-[#9ea4ae] hover:text-white'
                    }`}
                  >
                    {online ? 'On Line' : 'Off Line'}
                  </button>
                  <button
                    type="button"
                    onClick={() => ctrl.triggerLineFeed('UI')}
                    className="flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-medium rounded bg-[#2a2f38] hover:bg-[#363c48] border border-white/12 text-[#f1efe9] cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <ListEnd className="w-3 h-3" />
                    <span>Line Feed</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => ctrl.triggerFormFeed('UI')}
                    className="flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-medium rounded bg-[#1d5a70] hover:bg-[#246f8a] border border-[#3a8ca9] text-[#ecfbff] cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <FilePlus2 className="w-3 h-3" />
                    <span>Form Feed</span>
                  </button>
                </div>
              </div>

              <div className="vt-scroll h-[70px] overflow-y-auto rounded-md bg-[#0f1115] border border-white/10 px-2.5 py-1.5 font-mono-vt text-[11px]">
                {actionLog.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-[#666d78]">
                    Enter — печать · L — Line Feed · F — Form Feed или клик на 3D-панели
                  </div>
                ) : (
                  <div className="flex flex-col gap-0.5">
                    {actionLog.map((item) => (
                      <div
                        key={item.seq}
                        className="flex items-center justify-between gap-3 py-0.5 border-b border-white/[0.04] last:border-b-0"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[#d5cdba] font-semibold shrink-0">{item.label}</span>
                          <span className="text-[#6d7480] text-[10px] shrink-0">{item.source}</span>
                        </div>
                        <span className="text-[#9ea4ae] truncate">{item.detail}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* ZONE 3: Paper Stock, Grid Guide, Acoustic Hood, Audio & Export Status */}
            <section className="flex flex-col justify-between gap-2.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[#eceae4] whitespace-nowrap">
                  Бумага и корпус
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={ctrl.toggleGridGuide}
                    title="Линейка 132 колонок и отметки перфорации"
                    className={`p-1 rounded transition-colors cursor-pointer ${
                      showGridGuide ? 'bg-white/15 text-[#d5cdba]' : 'text-[#8e95a0] hover:text-white'
                    }`}
                  >
                    <Grid3X3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={ctrl.toggleSound}
                    title="Звук печати и трактора"
                    className={`p-1 rounded transition-colors cursor-pointer ${
                      soundEnabled ? 'text-[#d5cdba] hover:text-white' : 'text-[#666d78] hover:text-[#9ea4ae]'
                    }`}
                  >
                    {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#0f1115] border border-white/10">
                {PAPER_STOCK_LIST.map((sId) => (
                  <button
                    key={sId}
                    type="button"
                    onClick={() => ctrl.setPaperStock(sId)}
                    className={`flex-1 py-1 text-[11px] font-medium rounded whitespace-nowrap transition-colors cursor-pointer ${
                      paperStock === sId
                        ? 'bg-[#2a2f38] text-[#f1efe9]'
                        : 'text-[#8e95a0] hover:text-[#d5d8de]'
                    }`}
                  >
                    {PAPER_STOCKS[sId].shortLabel}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={ctrl.toggleHood}
                  className={`cursor-pointer whitespace-nowrap transition-colors ${
                    hoodOpen ? 'text-[#d5cdba] font-medium' : 'text-[#8e95a0] hover:text-[#cfd3db]'
                  }`}
                >
                  {hoodOpen ? 'Крышка: Открыта' : 'Крышка: Закрыта'}
                </button>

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
