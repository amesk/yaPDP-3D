import type { DeviceId, RoomBounds, Vec3 } from '../roomLayout';

export type { DeviceId, RoomBounds, Vec3 };

export type PDP11CameraPreset = 'overview' | 'panel' | 'tapes' | 'rl02';

export type ASR33CameraPreset = 'overview' | 'keyboard' | 'paper' | 'tape';

export type LP11CameraPreset = 'overview' | 'paper' | 'panel';

export type VT52CameraPreset = 'overview' | 'screen' | 'keyboard';

export type VT100CameraPreset = 'overview' | 'screen' | 'keyboard';

export type PDP11PanelMode = 'docked' | 'detached';

export type LightingMode = 'night' | 'studio';

/** Shared room scene or the per-device solo studio scene. */
export type SceneMode = 'room' | 'solo';

export type ViewId =
  | 'room'
  | `pdp11.${PDP11CameraPreset}`
  | `asr33.${ASR33CameraPreset}`
  | `lp11.${LP11CameraPreset}`
  | `vt52.${VT52CameraPreset}`
  | `vt100.${VT100CameraPreset}`;

export interface ViewCameraLocal {
  kind: 'local';
  device: DeviceId;
  pos: Vec3;
  target: Vec3;
}

/**
 * Device-local close-up fitted to an axis-aligned region of the device model.
 * The fit runs in device-local space and is re-evaluated for the live viewport
 * aspect, so the framed region keeps its share of the viewport width on resize.
 */
export interface ViewCameraLocalFit {
  kind: 'localFit';
  device: DeviceId;
  bounds: RoomBounds;
  dir: Vec3;
  margin: number;
}

export interface ViewCameraAbsolute {
  kind: 'absolute';
  pos: Vec3;
  target: Vec3;
}

export interface ViewCameraRoomFit {
  kind: 'roomFit';
  dir: Vec3;
  margin: number;
}

export type CameraSpec =
  | ViewCameraLocal
  | ViewCameraLocalFit
  | ViewCameraAbsolute
  | ViewCameraRoomFit;

export type DockId = 'pdp11' | 'asr33' | 'lp11' | 'vt52' | 'vt100' | null;

export interface ViewDefinition {
  id: ViewId;
  label: string;
  group: 'room' | DeviceId;
  camera: CameraSpec;
  fov: number;
  uiDock: DockId;
  visible: DeviceId[];
  refitOnResize?: boolean;
}

export interface ResolvedView {
  pos: Vec3;
  target: Vec3;
  fov: number;
}

export interface ViewGroup {
  id: 'room' | DeviceId;
  label: string;
  defaultView: ViewId;
  views: { id: ViewId; label: string }[];
}

export interface ResolveContext {
  aspect: number;
  pdp11PanelMode: PDP11PanelMode;
  /** Defaults to 'room' so callers that predate solo rendering stay unchanged. */
  sceneMode?: SceneMode;
}
