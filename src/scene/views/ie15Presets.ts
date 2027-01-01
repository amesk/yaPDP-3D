import { DESK_HEIGHT } from '../roomLayout';
import type { PresetCamera } from './pdp11Presets';
import type { IE15CameraPreset } from './types';

/**
 * Camera angles for the Soviet Elektronika 15IE-00-013 terminal in device-local
 * space (desk sits on the floor at y = 0, terminal rests at DESK_HEIGHT).
 */
export const IE15_PRESET_VIEWS: Record<IE15CameraPreset, PresetCamera> = {
  overview: {
    pos: [0.0, 0.32 + DESK_HEIGHT, 0.96],
    target: [0.0, 0.175 + DESK_HEIGHT, 0.02],
  },
  screen: {
    // Centered straight on the curved 12" green CRT tube (monitor tilted back ~3.1 deg).
    pos: [-0.042, 0.286 + DESK_HEIGHT, 0.34],
    target: [-0.042, 0.271 + DESK_HEIGHT, 0.06],
  },
  keyboard: {
    pos: [0.0, 0.29 + DESK_HEIGHT, 0.56],
    target: [0.0, 0.032 + DESK_HEIGHT, 0.256],
  },
};
