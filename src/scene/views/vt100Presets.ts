import { DESK_HEIGHT } from '../roomLayout';
import type { PresetCamera } from './pdp11Presets';
import type { VT100CameraPreset } from './types';

/**
 * Camera angles for the DEC VT100, expressed in device-local space
 * (device at the origin, room floor at y = 0). The X/Z numbers are carried over
 * verbatim from the standalone VT100Viewport; Y is lifted by the walnut desk
 * height so framing follows the terminal up to operator height.
 */
export const VT100_PRESET_VIEWS: Record<VT100CameraPreset, PresetCamera> = {
  overview: {
    pos: [-0.36, 0.29 + DESK_HEIGHT, 0.68],
    target: [0.0, 0.14 + DESK_HEIGHT, 0.01],
  },
  screen: {
    pos: [-0.062, 0.343 + DESK_HEIGHT, 0.429],
    target: [-0.062, 0.259 + DESK_HEIGHT, -0.04],
  },
  keyboard: {
    pos: [0.0, 0.31 + DESK_HEIGHT, 0.52],
    target: [0.0, 0.04 + DESK_HEIGHT, 0.198],
  },
  rear: {
    pos: [-0.38, 0.31 + DESK_HEIGHT, -0.76],
    target: [0, 0.16 + DESK_HEIGHT, -0.08],
  },
};
