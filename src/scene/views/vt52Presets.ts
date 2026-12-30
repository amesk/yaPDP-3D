import { DESK_HEIGHT } from '../roomLayout';
import type { PresetCamera } from './pdp11Presets';
import type { VT52CameraPreset } from './types';

/**
 * Camera angles for the DEC VT52 (DECscope), expressed in device-local space
 * (device at the origin, room floor at y = 0). The X/Z numbers are carried over
 * verbatim from the standalone VT52Viewport; Y is lifted by the oak desk height
 * so framing follows the terminal up to operator height.
 */
export const VT52_PRESET_VIEWS: Record<VT52CameraPreset, PresetCamera> = {
  overview: {
    pos: [0.0, 0.34 + DESK_HEIGHT, 0.98],
    target: [0.0, 0.15 + DESK_HEIGHT, -0.01],
  },
  screen: {
    // Fitted tightly to the active 80x24 text raster along the CRT normal (~0.205 m from glass apex).
    pos: [-0.096, 0.2528 + DESK_HEIGHT, 0.1837],
    target: [-0.096, 0.2221 + DESK_HEIGHT, -0.019],
  },
  keyboard: {
    pos: [0.0, 0.32 + DESK_HEIGHT, 0.56],
    target: [0.0, 0.085 + DESK_HEIGHT, 0.195],
  },
  side: {
    // Right-side profile view (power switch & breaker bay)
    pos: [0.96, 0.24 + DESK_HEIGHT, 0.02],
    target: [0.04, 0.175 + DESK_HEIGHT, -0.02],
  },
  rear: {
    pos: [-0.42, 0.32 + DESK_HEIGHT, -0.82],
    target: [0.0, 0.16 + DESK_HEIGHT, -0.08],
  },
};
