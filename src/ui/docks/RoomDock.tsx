import {
  Archive,
  Armchair,
  Blinds,
  ChevronDown,
  ChevronUp,
  Coffee,
  FireExtinguisher,
  Lightbulb,
  LightbulbOff,
  Moon,
  Server,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { RoomPropsState } from '../../scene/roomLayout';
import type { LightingMode } from '../../scene/views/types';

interface RoomDockProps {
  dockOpen: boolean;
  onToggleDock: () => void;
  lightingMode: LightingMode;
  onToggleLighting: () => void;
  overheadLights: boolean;
  onToggleOverheadLights: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  roomProps: RoomPropsState;
  onToggleRoomProp: (key: keyof RoomPropsState) => void;
}

/** Toggles for the procedural room details, in panel order. */
const ROOM_PROP_TOGGLES: {
  key: keyof RoomPropsState;
  label: string;
  title: string;
  Icon: typeof Blinds;
}[] = [
  {
    key: 'blinds',
    label: 'Жалюзи/Окна',
    title: 'Окна с жалюзи на стенах North и West',
    Icon: Blinds,
  },
  { key: 'chairs', label: 'Кресла', title: 'Кресла операторов у терминалов', Icon: Armchair },
  { key: 'cabinets', label: 'Электрошкафы', title: 'Электрошкафы вдоль стены', Icon: Server },
  {
    key: 'extinguisher',
    label: 'Огнетушители',
    title: 'Огнетушитель на стене North',
    Icon: FireExtinguisher,
  },
  {
    key: 'tapeShelves',
    label: 'Полки с лентами',
    title: 'Полки с катушками магнитной ленты',
    Icon: Archive,
  },
  {
    key: 'deskItems',
    label: 'На столах',
    title: 'Кружка, планшет SHIFT LOG и карандаш на столах терминалов',
    Icon: Coffee,
  },
];

/**
 * Compact actions dock for the room overview. Exposes the global time-of-day
 * lighting toggle, the audio master switch and the toggles of the procedural
 * room details so all are reachable without opening a specific device view.
 */
export function RoomDock({
  dockOpen,
  onToggleDock,
  lightingMode,
  onToggleLighting,
  overheadLights,
  onToggleOverheadLights,
  soundEnabled,
  onToggleSound,
  roomProps,
  onToggleRoomProp,
}: RoomDockProps) {
  return (
    <div className="pointer-events-none absolute bottom-0 left-0 right-0 z-10 flex flex-col items-center px-3">
      {/* Bottom gap lives inside the sliding box so its bottom edge sits flush
          with the viewport; the collapsed slide can then hide the whole plate
          and leave only the 26px chevron tab on screen. */}
      <div
        className={`pointer-events-auto w-full max-w-[560px] pb-3 transition-transform duration-200 ease-out ${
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
                <span>Скрыть панель действий</span>
              </>
            ) : (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Панель действий комнаты</span>
              </>
            )}
          </button>
        </div>

        <div className="rounded-lg bg-[#111720]/95 border border-white/12 shadow-[0_14px_40px_rgba(0,0,0,0.58)] p-3">
          <div className="flex items-center justify-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={onToggleLighting}
              aria-pressed={lightingMode === 'studio'}
              title="Переключить режим: Ночь / День"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded text-[12px] font-medium bg-[#1a212c] border border-white/12 text-[#d8dce3] hover:text-white cursor-pointer transition-colors"
            >
              {lightingMode === 'night' ? (
                <Moon className="w-3.5 h-3.5 text-[#df5b7b]" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-[#e6cf93]" />
              )}
              <span>{lightingMode === 'night' ? 'Ночь' : 'День'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleOverheadLights}
              aria-pressed={overheadLights}
              title="Включить или выключить потолочные светильники"
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-[12px] font-medium border cursor-pointer transition-colors ${
                overheadLights
                  ? 'bg-[#2a241b] border-[#a5864c]/60 text-[#f5e3be] hover:text-white'
                  : 'bg-[#1a212c] border-white/12 text-[#9aa4b2] hover:text-white'
              }`}
            >
              {overheadLights ? (
                <Lightbulb className="w-3.5 h-3.5 text-[#ffd27a]" />
              ) : (
                <LightbulbOff className="w-3.5 h-3.5" />
              )}
              <span>Верхний свет: {overheadLights ? 'Вкл.' : 'Выкл.'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleSound}
              aria-pressed={soundEnabled}
              title="Глобальный звук: все устройства комнаты"
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-[12px] font-medium border cursor-pointer transition-colors ${
                soundEnabled
                  ? 'bg-[#1a212c] border-white/12 text-[#d8dce3] hover:text-white'
                  : 'bg-[#201a1d] border-[#5c3a45] text-[#8d9aa8] hover:text-[#b9c2ce]'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="w-3.5 h-3.5 text-[#df5b7b]" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" />
              )}
              <span>Звук: {soundEnabled ? 'вкл' : 'выкл'}</span>
            </button>
          </div>

          <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-center gap-2 flex-wrap">
            {ROOM_PROP_TOGGLES.map(({ key, label, title, Icon }) => {
              const visible = roomProps[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onToggleRoomProp(key)}
                  aria-pressed={visible}
                  title={title}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-[12px] font-medium border cursor-pointer transition-colors ${
                    visible
                      ? 'bg-[#1a212c] border-white/12 text-[#d8dce3] hover:text-white'
                      : 'bg-[#201a1d] border-[#5c3a45] text-[#8d9aa8] hover:text-[#b9c2ce]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
