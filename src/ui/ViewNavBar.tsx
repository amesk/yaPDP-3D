import { Fragment } from 'react';
import { getViewGroupForView, VIEW_TREE } from '../scene/views/registry';
import type { ViewId } from '../scene/views/types';

interface ViewNavBarProps {
  view: ViewId;
  onChange: (view: ViewId) => void;
  terminalTextOpen?: boolean;
  onToggleTerminalText?: () => void;
}

/**
 * Top-bar view switcher: device groups (Room, PDP-11/70, ...) followed by
 * the sub-angles of the active group.
 */
export function ViewNavBar({
  view,
  onChange,
  terminalTextOpen = false,
  onToggleTerminalText,
}: ViewNavBarProps) {
  const activeGroup = getViewGroupForView(view);
  const supportsTextMode = activeGroup.id === 'vt52' || activeGroup.id === 'vt100';

  return (
    <nav
      aria-label="Виды оборудования"
      className="hidden lg:flex items-center gap-0.5 p-1 rounded-md bg-[#111720]/90 border border-white/10"
    >
      {VIEW_TREE.map((group) => (
        <button
          key={group.id}
          type="button"
          onClick={() => onChange(group.defaultView)}
          className={`px-3 py-1.5 text-[12px] font-medium rounded whitespace-nowrap transition-colors cursor-pointer ${
            activeGroup.id === group.id
              ? 'bg-[#c4375a] text-white'
              : 'text-[#bfc7d2] hover:text-white hover:bg-white/5'
          }`}
        >
          {group.label}
        </button>
      ))}

      {activeGroup.views.length > 1 && (
        <Fragment>
          <span aria-hidden="true" className="w-px h-5 bg-white/10 mx-1" />
          {activeGroup.views.map((item) => {
            const isAfterKeyboard =
              supportsTextMode &&
              onToggleTerminalText &&
              (item.id === 'vt52.keyboard' || item.id === 'vt100.keyboard');
            const isActive = !terminalTextOpen && view === item.id;

            return (
              <Fragment key={item.id}>
                <button
                  type="button"
                  onClick={() => onChange(item.id)}
                  className={`px-3 py-1.5 text-[12px] font-medium rounded whitespace-nowrap transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#c4375a] text-white'
                      : 'text-[#bfc7d2] hover:text-white hover:bg-white/5'
                  }`}
                >
                  {item.label}
                </button>
                {isAfterKeyboard && (
                  <button
                    type="button"
                    aria-pressed={terminalTextOpen}
                    onClick={onToggleTerminalText}
                    className={`px-3 py-1.5 text-[12px] font-medium rounded whitespace-nowrap transition-colors cursor-pointer ${
                      terminalTextOpen
                        ? 'bg-[#c4375a] text-white'
                        : 'text-[#bfc7d2] hover:text-white hover:bg-white/5'
                    }`}
                  >
                    Текст
                  </button>
                )}
              </Fragment>
            );
          })}
        </Fragment>
      )}
    </nav>
  );
}
