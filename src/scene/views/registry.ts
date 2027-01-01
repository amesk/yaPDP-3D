import {
  getDevicePlacement,
  ROOM_BOUNDS,
  transformLocalToWorld,
} from '../roomLayout';
import { fitCameraToBounds } from './fit';
import {
  ASR33_PAPER_FIT_DIR,
  ASR33_PAPER_FIT_MARGIN,
  ASR33_PAPER_HEAD_BOUNDS,
  ASR33_PRESET_VIEWS,
} from './asr33Presets';
import { LP11_PRESET_VIEWS } from './lp11Presets';
import {
  PANEL_DETACHED_CAMERA,
  PDP11_DEVICE_FIT_DIR,
  PDP11_DEVICE_FIT_MARGIN,
  PDP11_FIT_BOUNDS,
  PDP11_PRESET_VIEWS,
} from './pdp11Presets';
import { VT52_PRESET_VIEWS } from './vt52Presets';
import { VT100_PRESET_VIEWS } from './vt100Presets';
import { IE15_PRESET_VIEWS } from './ie15Presets';
import type {
  ResolvedView,
  ResolveContext,
  ViewDefinition,
  ViewGroup,
  ViewId,
} from './types';
import type { DeviceId, RoomBounds, Vec3 } from '../roomLayout';

const DEFAULT_FOV = 38;
const DEFAULT_ASPECT = 16 / 9;

function localPdp11(
  preset: keyof typeof PDP11_PRESET_VIEWS,
): ViewDefinition['camera'] {
  const view = PDP11_PRESET_VIEWS[preset];
  return { kind: 'local', device: 'pdp11', pos: view.pos, target: view.target };
}

/**
 * Close-up of one piece of the PDP-11/70 equipment, fitted to its device-local
 * bounds so the device stays centred and fully in frame on every aspect ratio.
 */
function pdp11Fit(
  preset: keyof typeof PDP11_FIT_BOUNDS,
): ViewDefinition['camera'] {
  const bounds: RoomBounds = PDP11_FIT_BOUNDS[preset];
  return {
    kind: 'localFit',
    device: 'pdp11',
    bounds,
    dir: PDP11_DEVICE_FIT_DIR,
    margin: PDP11_DEVICE_FIT_MARGIN,
  };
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

function localIe15(
  preset: keyof typeof IE15_PRESET_VIEWS,
): ViewDefinition['camera'] {
  const view = IE15_PRESET_VIEWS[preset];
  return { kind: 'local', device: 'ie15', pos: view.pos, target: view.target };
}

export const VIEW_REGISTRY: Record<ViewId, ViewDefinition> = {
  room: {
    id: 'room',
    label: 'Общий вид комнаты',
    group: 'room',
    // Standing operator eye level, looking into the room from the open front.
    // A fixed human-height pose keeps the camera under the ceiling instead of
    // lifting it above the tile plane like the old doll-house fit.
    camera: { kind: 'absolute', pos: [0.0, 1.82, 7.65], target: [0.0, 0.94, 0.65] },
    fov: DEFAULT_FOV,
    uiDock: null,
    visible: ['pdp11', 'asr33', 'lp11', 'vt52', 'vt100', 'ie15'],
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
  'pdp11.rp06Left': {
    id: 'pdp11.rp06Left',
    label: 'RP06',
    group: 'pdp11',
    camera: pdp11Fit('rp06Left'),
    fov: DEFAULT_FOV,
    uiDock: 'pdp11',
    visible: ['pdp11'],
    refitOnResize: true,
  },
  'pdp11.ptr11': {
    id: 'pdp11.ptr11',
    label: 'PTR11',
    group: 'pdp11',
    camera: pdp11Fit('ptr11'),
    fov: DEFAULT_FOV,
    uiDock: 'pdp11',
    visible: ['pdp11'],
    refitOnResize: true,
  },
  'pdp11.ra81': {
    id: 'pdp11.ra81',
    label: 'RA81',
    group: 'pdp11',
    camera: pdp11Fit('ra81'),
    fov: DEFAULT_FOV,
    uiDock: 'pdp11',
    visible: ['pdp11'],
    refitOnResize: true,
  },
  'pdp11.rk05': {
    id: 'pdp11.rk05',
    label: 'RK05',
    group: 'pdp11',
    camera: pdp11Fit('rk05'),
    fov: DEFAULT_FOV,
    uiDock: 'pdp11',
    visible: ['pdp11'],
    refitOnResize: true,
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
    // The paper close-up is fitted to the roll paper band at the printing head,
    // so the paper keeps its share of the viewport width and the fresh strike
    // row stays in frame at every viewport aspect.
    camera: {
      kind: 'localFit',
      device: 'asr33',
      bounds: ASR33_PAPER_HEAD_BOUNDS,
      dir: ASR33_PAPER_FIT_DIR,
      margin: ASR33_PAPER_FIT_MARGIN,
    },
    fov: DEFAULT_FOV,
    uiDock: 'asr33',
    visible: ['asr33'],
    refitOnResize: true,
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
  'ie15.overview': {
    id: 'ie15.overview',
    label: 'Обзор',
    group: 'ie15',
    camera: localIe15('overview'),
    fov: DEFAULT_FOV,
    uiDock: 'ie15',
    visible: ['ie15'],
  },
  'ie15.screen': {
    id: 'ie15.screen',
    label: 'Экран',
    group: 'ie15',
    camera: localIe15('screen'),
    fov: DEFAULT_FOV,
    uiDock: 'ie15',
    visible: ['ie15'],
  },
  'ie15.keyboard': {
    id: 'ie15.keyboard',
    label: 'Клавиатура',
    group: 'ie15',
    camera: localIe15('keyboard'),
    fov: DEFAULT_FOV,
    uiDock: 'ie15',
    visible: ['ie15'],
  },
};

const ALL_DEVICE_IDS: DeviceId[] = ['pdp11', 'asr33', 'lp11', 'vt52', 'vt100', 'ie15'];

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
      { id: 'pdp11.rp06Left', label: 'RP06' },
      { id: 'pdp11.ptr11', label: 'PTR11' },
      { id: 'pdp11.ra81', label: 'RA81' },
      { id: 'pdp11.rk05', label: 'RK05' },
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
    ],
  },
  {
    id: 'ie15',
    label: '15ИЭ-00-013',
    defaultView: 'ie15.overview',
    views: [
      { id: 'ie15.overview', label: 'Обзор' },
      { id: 'ie15.screen', label: 'Экран' },
      { id: 'ie15.keyboard', label: 'Клавиатура' },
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

  if (spec.kind === 'localFit') {
    // The fit runs in device-local space; a device yaw is a rotation about Y, so
    // the fitted pose stays valid after it is mapped into world space.
    const fit = fitCameraToBounds(spec.bounds, spec.dir, def.fov, aspect, spec.margin);
    const localPos: Vec3 = [fit.position[0], fit.position[1], fit.position[2]];
    const localTarget: Vec3 = [fit.target[0], fit.target[1], fit.target[2]];
    if (ctx.sceneMode === 'solo') {
      return { pos: localPos, target: localTarget, fov: def.fov };
    }
    const placement = getDevicePlacement(spec.device);
    return {
      pos: transformLocalToWorld(localPos, placement),
      target: transformLocalToWorld(localTarget, placement),
      fov: def.fov,
    };
  }

  if (spec.kind === 'local') {
    const placement = getDevicePlacement(spec.device);
    const useDetachedDrawerView =
      spec.device === 'pdp11' &&
      viewId === 'pdp11.panel' &&
      ctx.pdp11PanelMode === 'detached';
    const localPos: Vec3 = useDetachedDrawerView ? PANEL_DETACHED_CAMERA.pos : spec.pos;
    const localTarget: Vec3 = useDetachedDrawerView ? PANEL_DETACHED_CAMERA.target : spec.target;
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
