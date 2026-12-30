import React, { useEffect, useMemo, useRef, useState } from 'react';
import { TerminalState, VT_COLS, VT_ROWS } from '../vt100/terminalBuffer';
import { PHOSPHORS, PhosphorType } from '../vt100/screenRenderer';

interface TerminalTextOverlayProps {
  title: string;
  terminal: TerminalState;
  inputText: string;
  phosphor: PhosphorType;
  showGridGuide: boolean;
  onInputChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onInputKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onClose: () => void;
}

/**
 * Full-viewport flat CRT text mode for VT52 and VT100: zero 3D perspective
 * distortion or glare, authentic phosphor palette, blinking block cursor,
 * subtle scanlines, and phosphor glow synced live with the 3D terminal buffer.
 */
export function TerminalTextOverlay({
  title,
  terminal,
  inputText,
  phosphor,
  showGridGuide,
  onInputChange,
  onInputKeyDown,
  onClose,
}: TerminalTextOverlayProps) {
  const pal = PHOSPHORS[phosphor];
  const screenRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [cursorVisible, setCursorVisible] = useState(true);
  const [metrics, setMetrics] = useState<{ fontSize: number; lineHeight: number }>({
    fontSize: 20,
    lineHeight: 26,
  });

  // Blinking block cursor matching the physical terminal cadence
  useEffect(() => {
    setCursorVisible(true);
    const id = window.setInterval(() => setCursorVisible((v) => !v), 530);
    return () => window.clearInterval(id);
  }, [terminal.cursorRow, terminal.cursorCol]);

  // Focus hidden typing input on open
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Escape closes flat text mode immediately
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  // Scale monospace font crisply to fill the flat rectangle without overflow or distortion
  useEffect(() => {
    const el = screenRef.current;
    if (!el) return;

    const recompute = () => {
      const rect = el.getBoundingClientRect();
      const availW = Math.max(200, rect.width - 48);
      const availH = Math.max(160, rect.height - 40);
      // IBM Plex Mono advance width is ~0.60em
      const byWidth = availW / (VT_COLS * 0.61);
      const byHeight = availH / (VT_ROWS * 1.28);
      const fontSize = Math.max(10, Math.min(34, Math.floor(Math.min(byWidth, byHeight))));
      const lineHeight = Math.floor(fontSize * 1.28);
      setMetrics({ fontSize, lineHeight });
    };

    recompute();
    const ro = new ResizeObserver(recompute);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const paddedLines = useMemo(() => {
    return Array.from({ length: VT_ROWS }, (_, row) =>
      (terminal.lines[row] ?? '').padEnd(VT_COLS, ' ').slice(0, VT_COLS),
    );
  }, [terminal.lines]);

  const handleScreenClick = () => {
    const selection = window.getSelection()?.toString() ?? '';
    if (!selection) {
      inputRef.current?.focus();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${title} — текстовый режим`}
      onClick={onClose}
      className="fixed inset-x-0 bottom-0 top-[68px] z-20 flex items-center justify-center bg-black/68 p-4 sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex flex-col w-full h-full max-w-[1440px] rounded-xl overflow-hidden border border-white/15 bg-[#111418] shadow-[0_24px_80px_rgba(0,0,0,0.75)]"
      >
        {/* Flat undistorted CRT raster with phosphor glow, scanlines and blinking block cursor */}
        <div
          ref={screenRef}
          onClick={handleScreenClick}
          className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden cursor-text select-text"
          style={{
            background: `radial-gradient(ellipse at center, ${pal.bgInner} 0%, ${pal.bgOuter} 100%)`,
            boxShadow: `inset 0 0 90px rgba(0, 0, 0, 0.58), inset 0 0 28px ${pal.dimGrid}`,
          }}
        >
          {/* Hidden live typing input synced with the active terminal buffer */}
          <input
            ref={inputRef}
            type="text"
            value={inputText}
            onChange={onInputChange}
            onKeyDown={onInputKeyDown}
            spellCheck={false}
            autoComplete="off"
            aria-label="Ввод в терминал"
            className="absolute opacity-0 w-px h-px pointer-events-none"
          />

          {/* Crisp active-raster border */}
          <div
            className="relative px-4 py-3 border"
            style={{
              borderColor: pal.dimGrid,
              boxShadow: `0 0 24px ${pal.dimGrid}`,
              backgroundImage: showGridGuide
                ? `linear-gradient(to right, ${pal.dimGrid} 1px, transparent 1px), linear-gradient(to bottom, ${pal.dimGrid} 1px, transparent 1px)`
                : undefined,
              backgroundSize: showGridGuide
                ? `${metrics.fontSize * 0.6}px ${metrics.lineHeight}px`
                : undefined,
            }}
          >
            <pre
              className="font-mono-vt m-0 p-0 whitespace-pre font-medium tracking-normal"
              style={{
                fontSize: `${metrics.fontSize}px`,
                lineHeight: `${metrics.lineHeight}px`,
                color: pal.fg,
                textShadow: `0 0 8px ${pal.glow}, 0 0 2px ${pal.glow}`,
              }}
            >
              {paddedLines.map((line, row) => {
                if (row !== terminal.cursorRow) {
                  return (
                    <div key={row} style={{ height: `${metrics.lineHeight}px` }}>
                      {line}
                    </div>
                  );
                }

                const col = Math.max(0, Math.min(VT_COLS - 1, terminal.cursorCol));
                const before = line.slice(0, col);
                const under = line[col] ?? ' ';
                const after = line.slice(col + 1);

                return (
                  <div key={row} style={{ height: `${metrics.lineHeight}px` }}>
                    <span>{before}</span>
                    <span
                      style={
                        cursorVisible
                          ? {
                              backgroundColor: pal.cursorBg,
                              color: pal.cursorFg,
                              textShadow: 'none',
                              boxShadow: `0 0 12px ${pal.glow}`,
                            }
                          : undefined
                      }
                    >
                      {under}
                    </span>
                    <span>{after}</span>
                  </div>
                );
              })}
            </pre>
          </div>

          {/* Subtle horizontal CRT scanlines over the entire flat surface */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage: `repeating-linear-gradient(to bottom, rgba(0, 0, 0, ${pal.scanlineAlpha}) 0px, rgba(0, 0, 0, ${pal.scanlineAlpha}) 1px, transparent 1px, transparent 3px)`,
            }}
          />

          {/* Gentle outer vignette for authentic phosphor tube depth */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(0,0,0,0) 58%, rgba(0,0,0,0.22) 86%, rgba(0,0,0,0.52) 100%)',
            }}
          />
        </div>
      </div>
    </div>
  );
}
