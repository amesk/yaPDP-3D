import { BAY_X } from '../../pdp11/rackGeometry';
import type { Vec3 } from '../roomLayout';
import type { PDP11CameraPreset } from './types';

/** Forward offset applied to the front panel when it is detached from the rack bay. */
export const PANEL_DETACHED_Z_OFFSET = 0.44;

export interface PresetCamera {
  pos: Vec3;
  target: Vec3;
}

/**
 * Camera angles for the PDP-11/70 H960 suite, expressed in device-local space
 * (device centered at the origin, floor at y = 0). Numbers are carried over
 * verbatim from the original PDP11Viewport so framing stays identical.
 */
export const PDP11_PRESET_VIEWS: Record<PDP11CameraPreset, PresetCamera> = {
  overview: {
    pos: [-1.55, 1.44, 3.45],
    target: [0.0, 0.94, 0.08],
  },
  panel: {
    pos: [BAY_X.cpu + 0.02, 0.9, 1.0],
    target: [BAY_X.cpu, 0.87, 0.34],
  },
  tapes: {
    pos: [-1.06, 1.18, 1.98],
    target: [-0.56, 1.05, 0.32],
  },
  rl02: {
    pos: [BAY_X.rl02 + 0.24, 1.02, 1.72],
    target: [BAY_X.rl02, 0.96, 0.34],
  },
  rear: {
    pos: [-0.55, 1.1, -1.78],
    target: [0.0, 0.9, 0.25],
  },
};
