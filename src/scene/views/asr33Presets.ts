import type { PresetCamera } from './pdp11Presets';
import type { RoomBounds, Vec3 } from '../roomLayout';
import type { ASR33CameraPreset } from './types';

/**
 * Camera angles for the Teletype Model 33 ASR, expressed in device-local space
 * (device at the origin, floor at y = 0). Numbers are carried over verbatim
 * from the standalone ASR33Viewport so framing stays identical.
 * The 'paper' preset is fitted from the paper head region below instead.
 */
export const ASR33_PRESET_VIEWS: Record<Exclude<ASR33CameraPreset, 'paper'>, PresetCamera> = {
  overview: {
    pos: [-0.01, 1.22, 1.62],
    target: [-0.01, 0.70, -0.02],
  },
  keyboard: {
    pos: [-0.01, 1.04, 0.60],
    target: [-0.01, 0.75, 0.14],
  },
  tape: {
    pos: [-0.52, 1.02, 0.50],
    target: [-0.22, 0.78, 0.04],
  },
};

/**
 * Device-local bounds of the roll paper band at the printing head, mirrored from
 * the paper web in asr33Geometry.ts: the 0.214 m wide web is centred on the device
 * X axis and leaves the platen at (y = 0.804, z = -0.120); the active strike line
 * (where the fresh first row is printed, ~9.4% up the web) sits at
 * (y = 0.835, z = -0.080). The band covers the strike line plus ten lines above
 * it, up to the cream typing cover (y = 0.888).
 */
export const ASR33_PAPER_HEAD_BOUNDS: RoomBounds = {
  min: [-0.107, 0.804, -0.120],
  max: [0.107, 0.888, -0.080],
};

/**
 * Operator-side viewing direction for the paper close-up, looking down at the
 * typing head at ~40 deg so the line of sight clears the cream front brow and
 * reaches the strike line through the smoked typing window.
 */
export const ASR33_PAPER_FIT_DIR: Vec3 = [0, 0.75, 0.9];

/**
 * Framing margin for fitCameraToBounds: at 1 the head band touches the frame
 * edges, so the 0.214 m wide paper fills ~84% of the viewport width at 16:9
 * (87% at 4:3, 80% at 21:9) — always above the 3/4 requirement on the window
 * aspects the fit re-evaluates for.
 */
export const ASR33_PAPER_FIT_MARGIN = 1;
