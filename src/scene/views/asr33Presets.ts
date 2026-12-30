import type { PresetCamera } from './pdp11Presets';
import type { ASR33CameraPreset } from './types';

/**
 * Camera angles for the Teletype Model 33 ASR, expressed in device-local space
 * (device at the origin, floor at y = 0). Numbers are carried over verbatim
 * from the standalone ASR33Viewport so framing stays identical.
 */
export const ASR33_PRESET_VIEWS: Record<ASR33CameraPreset, PresetCamera> = {
  overview: {
    pos: [-0.01, 1.22, 1.62],
    target: [-0.01, 0.70, -0.02],
  },
  keyboard: {
    pos: [-0.01, 1.04, 0.60],
    target: [-0.01, 0.75, 0.14],
  },
  paper: {
    pos: [-0.01, 1.18, 0.68],
    target: [-0.01, 1.04, -0.18],
  },
  tape: {
    pos: [-0.52, 1.02, 0.50],
    target: [-0.22, 0.78, 0.04],
  },
  side: {
    pos: [1.35, 0.88, 0.08],
    target: [0.02, 0.68, -0.02],
  },
  rear: {
    pos: [-0.56, 1.10, -1.42],
    target: [0.0, 0.68, -0.06],
  },
};
