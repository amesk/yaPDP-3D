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
    // Classic 3/4 view matching the original DECscope VT52 reference photo
    pos: [-0.46, 0.36 + DESK_HEIGHT, 0.86],
    target: [0.0, 0.15 + DESK_HEIGHT, -0.01],
  },
  screen: {
    pos: [-0.096, 0.29 + DESK_HEIGHT, 0.44],
    target: [-0.096, 0.222 + DESK_HEIGHT, -0.02],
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
