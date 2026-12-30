import {
  getDevicePlacement,
  ROOM_BOUNDS,
  transformLocalToWorld,
} from '../roomLayout';
import { fitCameraToBounds } from './fit';
import { ASR33_PRESET_VIEWS } from './asr33Presets';
import { LP11_PRESET_VIEWS } from './lp11Presets';
import { PANEL_DETACHED_Z_OFFSET, PDP11_PRESET_VIEWS } from './pdp11Presets';
import { VT52_PRESET_VIEWS } from './vt52Presets';
import { VT100_PRESET_VIEWS } from './vt100Presets';
import type {
  ResolvedView,
  ResolveContext,
  ViewDefinition,
  ViewGroup,
  ViewId,
} from './types';
import type { DeviceId, Vec3 } from '../roomLayout';

const DEFAULT_FOV = 38;
const DEFAULT_ASPECT = 16 / 9;

function localPdp11(
  preset: keyof typeof PDP11_PRESET_VIEWS,
): ViewDefinition['camera'] {
  const view = PDP11_PRESET_VIEWS[preset];
  return { kind: 'local', device: 'pdp11', pos: view.pos, target: view.target };
}

function localAsr33(
  preset: keyof typeof ASR33_PRESET_VIEWS,
): ViewDefinition['camera'] {
  const view = ASR33_PRESET_VIEWS[preset];
  return { kind: 'local', device: 'asr33', pos: view.pos, target: view.target };
}

function localLp11(
  preset: keyof typeof LP11_PRESET_VIEWS,
): ViewDefinition['camera'] {
  const view = LP11_PRESET_VIEWS[preset];
  return { kind: 'local', device: 'lp11', pos: view.pos, target: view.target };
}

function localVt52(
  preset: keyof typeof VT52_PRESET_VIEWS,
): ViewDefinition['camera'] {
  const view = VT52_PRESET_VIEWS[preset];
  return { kind: 'local', device: 'vt52', pos: view.pos, target: view.target };
}

function localVt100(
  preset: keyof typeof VT100_PRESET_VIEWS,
): ViewDefinition['camera'] {
  const view = VT100_PRESET_VIEWS[preset];
  return { kind: 'local', device: 'vt100', pos: view.pos, target: view.target };
}

export const VIEW_REGISTRY: Record<ViewId, ViewDefinition> = {
  room: {
    id: 'room',
    label: 'Общий вид комнаты',
    group: 'room',
    // Standing operator eye level, looking into the room from the open front.
    // A fixed human-height pose keeps the camera under the ceiling instead of
    // lifting it above the tile plane like the old doll-house fit.
    camera: { kind: 'absolute', pos: [0, 1.65, 5.2], target: [0, 1.05, 0.7] },
    fov: DEFAULT_FOV,
    uiDock: null,
    visible: ['pdp11', 'asr33', 'lp11', 'vt52', 'vt100'],
  },
  'pdp11.overview': {
    id: 'pdp11.overview',
    label: 'Обзор',
    group: 'pdp11',
    camera: localPdp11('overview'),
    fov: DEFAULT_FOV,
    uiDock: 'pdp11',
    visible: ['pdp11'],
  },
  'pdp11.panel': {
    id: 'pdp11.panel',
    label: 'Панель',
    group: 'pdp11',
    camera: localPdp11('panel'),
    fov: DEFAULT_FOV,
    uiDock: 'pdp11',
    visible: ['pdp11'],
  },
  'pdp11.tapes': {
    id: 'pdp11.tapes',
    label: 'Ленты',
    group: 'pdp11',
    camera: localPdp11('tapes'),
    fov: DEFAULT_FOV,
    uiDock: 'pdp11',
    visible: ['pdp11'],
  },
  'pdp11.rl02': {
    id: 'pdp11.rl02',
    label: 'RL02',
    group: 'pdp11',
    camera: localPdp11('rl02'),
    fov: DEFAULT_FOV,
    uiDock: 'pdp11',
    visible: ['pdp11'],
  },
  'pdp11.rear': {
    id: 'pdp11.rear',
    label: 'Сзади',
    group: 'pdp11',
    camera: localPdp11('rear'),
    fov: DEFAULT_FOV,
    uiDock: 'pdp11',
    visible: ['pdp11'],
  },
  'asr33.overview': {
    id: 'asr33.overview',
    label: 'Обзор',
    group: 'asr33',
    camera: localAsr33('overview'),
    fov: DEFAULT_FOV,
    uiDock: 'asr33',
    visible: ['asr33'],
  },
  'asr33.keyboard': {
    id: 'asr33.keyboard',
    label: 'Клавиатура',
    group: 'asr33',
    camera: localAsr33('keyboard'),
    fov: DEFAULT_FOV,
    uiDock: 'asr33',
    visible: ['asr33'],
  },
  'asr33.paper': {
    id: 'asr33.paper',
    label: 'Бумага',
    group: 'asr33',
    camera: localAsr33('paper'),
    fov: DEFAULT_FOV,
    uiDock: 'asr33',
    visible: ['asr33'],
  },
  'asr33.tape': {
    id: 'asr33.tape',
    label: 'Перфолента',
    group: 'asr33',
    camera: localAsr33('tape'),
    fov: DEFAULT_FOV,
    uiDock: 'asr33',
    visible: ['asr33'],
  },
  'asr33.side': {
    id: 'asr33.side',
    label: 'Сбоку',
    group: 'asr33',
    camera: localAsr33('side'),
    fov: DEFAULT_FOV,
    uiDock: 'asr33',
    visible: ['asr33'],
  },
  'asr33.rear': {
    id: 'asr33.rear',
    label: 'Сзади',
    group: 'asr33',
    camera: localAsr33('rear'),
    fov: DEFAULT_FOV,
    uiDock: 'asr33',
    visible: ['asr33'],
  },
  'lp11.overview': {
    id: 'lp11.overview',
    label: 'Обзор',
    group: 'lp11',
    camera: localLp11('overview'),
    fov: DEFAULT_FOV,
    uiDock: 'lp11',
    visible: ['lp11'],
  },
  'lp11.paper': {
    id: 'lp11.paper',
    label: 'Бумага',
    group: 'lp11',
    camera: localLp11('paper'),
    fov: DEFAULT_FOV,
    uiDock: 'lp11',
    visible: ['lp11'],
  },
  'lp11.panel': {
    id: 'lp11.panel',
    label: 'Панель',
    group: 'lp11',
    camera: localLp11('panel'),
    fov: DEFAULT_FOV,
    uiDock: 'lp11',
    visible: ['lp11'],
  },
  'lp11.side': {
    id: 'lp11.side',
    label: 'Сбоку',
    group: 'lp11',
    camera: localLp11('side'),
    fov: DEFAULT_FOV,
    uiDock: 'lp11',
    visible: ['lp11'],
  },
  'lp11.rear': {
    id: 'lp11.rear',
    label: 'Сзади',
    group: 'lp11',
    camera: localLp11('rear'),
    fov: DEFAULT_FOV,
    uiDock: 'lp11',
    visible: ['lp11'],
  },
  'vt52.overview': {
    id: 'vt52.overview',
    label: 'Обзор',
    group: 'vt52',
    camera: localVt52('overview'),
    fov: DEFAULT_FOV,
    uiDock: 'vt52',
    visible: ['vt52'],
  },
  'vt52.screen': {
    id: 'vt52.screen',
    label: 'Экран',
    group: 'vt52',
    camera: localVt52('screen'),
    fov: DEFAULT_FOV,
    uiDock: 'vt52',
    visible: ['vt52'],
  },
  'vt52.keyboard': {
    id: 'vt52.keyboard',
    label: 'Клавиатура',
    group: 'vt52',
    camera: localVt52('keyboard'),
    fov: DEFAULT_FOV,
    uiDock: 'vt52',
    visible: ['vt52'],
  },
  'vt52.side': {
    id: 'vt52.side',
    label: 'Сбоку',
    group: 'vt52',
    camera: localVt52('side'),
    fov: DEFAULT_FOV,
    uiDock: 'vt52',
    visible: ['vt52'],
  },
  'vt52.rear': {
    id: 'vt52.rear',
    label: 'Сзади',
    group: 'vt52',
    camera: localVt52('rear'),
    fov: DEFAULT_FOV,
    uiDock: 'vt52',
    visible: ['vt52'],
  },
  'vt100.overview': {
    id: 'vt100.overview',
    label: 'Обзор',
    group: 'vt100',
    camera: localVt100('overview'),
    fov: DEFAULT_FOV,
    uiDock: 'vt100',
    visible: ['vt100'],
  },
  'vt100.screen': {
    id: 'vt100.screen',
    label: 'Экран',
    group: 'vt100',
    camera: localVt100('screen'),
    fov: DEFAULT_FOV,
    uiDock: 'vt100',
    visible: ['vt100'],
  },
  'vt100.keyboard': {
    id: 'vt100.keyboard',
    label: 'Клавиатура',
    group: 'vt100',
    camera: localVt100('keyboard'),
    fov: DEFAULT_FOV,
    uiDock: 'vt100',
    visible: ['vt100'],
  },
  'vt100.rear': {
    id: 'vt100.rear',
    label: 'Сзади',
    group: 'vt100',
    camera: localVt100('rear'),
    fov: DEFAULT_FOV,
    uiDock: 'vt100',
    visible: ['vt100'],
  },
};

const ALL_DEVICE_IDS: DeviceId[] = ['pdp11', 'asr33', 'lp11', 'vt52', 'vt100'];

/**
 * The shared room scene always keeps every device mounted and visible; camera
 * framing decides what the operator actually sees. Solo mode is the only mode
 * that isolates a single device, and it renders it in its own scene.
 */
for (const def of Object.values(VIEW_REGISTRY)) {
  def.visible = [...ALL_DEVICE_IDS];
}

export const VIEW_TREE: ViewGroup[] = [
  {
    id: 'room',
    label: 'Комната',
    defaultView: 'room',
    views: [{ id: 'room', label: 'Общий вид' }],
  },
  {
    id: 'pdp11',
    label: 'PDP-11/70',
    defaultView: 'pdp11.overview',
    views: [
      { id: 'pdp11.overview', label: 'Обзор' },
      { id: 'pdp11.panel', label: 'Панель' },
      { id: 'pdp11.tapes', label: 'Ленты' },
      { id: 'pdp11.rl02', label: 'RL02' },
      { id: 'pdp11.rear', label: 'Сзади' },
    ],
  },
  {
    id: 'asr33',
    label: 'ASR33',
    defaultView: 'asr33.overview',
    views: [
      { id: 'asr33.overview', label: 'Обзор' },
      { id: 'asr33.keyboard', label: 'Клавиатура' },
      { id: 'asr33.paper', label: 'Бумага' },
      { id: 'asr33.tape', label: 'Перфолента' },
      { id: 'asr33.side', label: 'Сбоку' },
      { id: 'asr33.rear', label: 'Сзади' },
    ],
  },
  {
    id: 'lp11',
    label: 'LP11',
    defaultView: 'lp11.overview',
    views: [
      { id: 'lp11.overview', label: 'Обзор' },
      { id: 'lp11.paper', label: 'Бумага' },
      { id: 'lp11.panel', label: 'Панель' },
      { id: 'lp11.side', label: 'Сбоку' },
      { id: 'lp11.rear', label: 'Сзади' },
    ],
  },
  {
    id: 'vt52',
    label: 'VT52',
    defaultView: 'vt52.overview',
    views: [
      { id: 'vt52.overview', label: 'Обзор' },
      { id: 'vt52.screen', label: 'Экран' },
      { id: 'vt52.keyboard', label: 'Клавиатура' },
      { id: 'vt52.side', label: 'Сбоку' },
      { id: 'vt52.rear', label: 'Сзади' },
    ],
  },
  {
    id: 'vt100',
    label: 'VT100',
    defaultView: 'vt100.overview',
    views: [
      { id: 'vt100.overview', label: 'Обзор' },
      { id: 'vt100.screen', label: 'Экран' },
      { id: 'vt100.keyboard', label: 'Клавиатура' },
      { id: 'vt100.rear', label: 'Сзади' },
    ],
  },
];

export function getViewGroupForView(viewId: ViewId): ViewGroup {
  const def = VIEW_REGISTRY[viewId] ?? VIEW_REGISTRY.room;
  return VIEW_TREE.find((group) => group.id === def.group) ?? VIEW_TREE[0];
}

/**
 * Resolves a view id into a concrete world-space camera pose.
 * Local device presets are transformed by the device placement matrix from LAYOUT,
 * so camera framing stays in sync with room layout changes.
 */
export function resolveView(viewId: ViewId, ctx: ResolveContext): ResolvedView {
  const def = VIEW_REGISTRY[viewId] ?? VIEW_REGISTRY.room;
  const aspect =
    Number.isFinite(ctx.aspect) && ctx.aspect > 0 ? ctx.aspect : DEFAULT_ASPECT;
  const spec = def.camera;

  if (spec.kind === 'roomFit') {
    const fit = fitCameraToBounds(ROOM_BOUNDS, spec.dir, def.fov, aspect, spec.margin);
    return { pos: fit.position, target: fit.target, fov: def.fov };
  }

  if (spec.kind === 'local') {
    const placement = getDevicePlacement(spec.device);
    const offsetZ =
      spec.device === 'pdp11' &&
      viewId === 'pdp11.panel' &&
      ctx.pdp11PanelMode === 'detached'
        ? PANEL_DETACHED_Z_OFFSET
        : 0;
    const localPos: Vec3 = [spec.pos[0], spec.pos[1], spec.pos[2] + offsetZ];
    const localTarget: Vec3 = [spec.target[0], spec.target[1], spec.target[2] + offsetZ];
    // In the solo studio scene the device is re-parented to the origin with zero
    // yaw, so the raw local preset already is the final camera pose.
    if (ctx.sceneMode === 'solo') {
      return { pos: localPos, target: localTarget, fov: def.fov };
    }
    return {
      pos: transformLocalToWorld(localPos, placement),
      target: transformLocalToWorld(localTarget, placement),
      fov: def.fov,
    };
  }

  return { pos: spec.pos, target: spec.target, fov: def.fov };
}

/**
 * Device that owns the solo studio scene for a view, or null for the room view.
 * Pure helper so the scene-mode rules stay unit-testable without WebGL.
 */
export function getSoloDeviceForView(viewId: ViewId): DeviceId | null {
  const def = VIEW_REGISTRY[viewId] ?? VIEW_REGISTRY.room;
  return def.group === 'room' ? null : def.group;
}

/**
 * Devices kept visible in the shared room scene for a view.
 * The room always contains all equipment; returns a defensive copy.
 */
export function getVisibleDevicesForView(viewId: ViewId): DeviceId[] {
  const def = VIEW_REGISTRY[viewId] ?? VIEW_REGISTRY.room;
  return [...def.visible];
}
