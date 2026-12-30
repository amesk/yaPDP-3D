import type { PresetCamera } from './pdp11Presets';
import type { LP11CameraPreset } from './types';

/**
 * Camera angles for the DEC LP11 line printer, expressed in device-local space
 * (device at the origin, floor at y = 0). Numbers are carried over verbatim
 * from the standalone LP11Viewport so framing stays identical.
 */
export const LP11_PRESET_VIEWS: Record<LP11CameraPreset, PresetCamera> = {
  overview: {
    pos: [-0.01, 1.16, 1.60],
    target: [-0.01, 0.56, 0.0],
  },
  paper: {
    pos: [-0.09, 1.06, 0.56],
    target: [-0.09, 0.78, 0.02],
  },
  panel: {
    pos: [0.245, 1.00, 0.56],
    target: [0.245, 0.755, 0.165],
  },
  side: {
    pos: [1.55, 0.74, -0.04],
    target: [0.0, 0.54, -0.05],
  },
  rear: {
    pos: [-0.55, 1.05, -1.35],
    target: [-0.02, 0.55, -0.1],
  },
};
