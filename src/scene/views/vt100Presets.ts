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
    pos: [0.0, 0.28 + DESK_HEIGHT, 0.78],
    target: [0.0, 0.14 + DESK_HEIGHT, 0.01],
  },
  screen: {
    // Centered on the actual CRT glass apex (including VT100_Chassis z = -0.14 offset), ~0.200 m along normal.
    pos: [-0.062, 0.3059 + DESK_HEIGHT, 0.1618],
    target: [-0.062, 0.252 + DESK_HEIGHT, -0.0308],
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
