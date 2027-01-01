import { BAY_X, H960_FRONT_Z } from '../../pdp11/rackGeometry';
import { RP06_FOOTPRINT, RP06_RACKS } from '../roomLayout';
import type { RoomBounds, Vec3 } from '../roomLayout';
import type { PDP11CameraPreset, PDP11FitCameraPreset } from './types';

/** Forward offset applied to the front panel / CPU drawer when extended from Bay 2. */
export const PANEL_DETACHED_Z_OFFSET = 0.44;

/** Elevated 3/4 right-front view framing the front console, telescoping rails, and hex modules. */
export const PANEL_DETACHED_CAMERA: PresetCamera = {
  pos: [BAY_X.cpu + 0.56, 1.24, 1.46],
  target: [BAY_X.cpu, 0.88, 0.58],
};

export interface PresetCamera {
  pos: Vec3;
  target: Vec3;
}

/**
 * Camera angles for the PDP-11/70 H960 suite, expressed in device-local space
 * (device centered at the origin, floor at y = 0). Numbers are carried over
 * verbatim from the original PDP11Viewport so framing stays identical.
 * The equipment close-ups are fitted from the bounds in PDP11_FIT_BOUNDS below.
 */
export const PDP11_PRESET_VIEWS: Record<
  Exclude<PDP11CameraPreset, PDP11FitCameraPreset>,
  PresetCamera
> = {
  overview: {
    pos: [0.32, 1.44, 4.45],
    target: [0.32, 0.94, 0.08],
  },
  panel: {
    pos: [BAY_X.cpu, 0.9, 1.0],
    target: [BAY_X.cpu, 0.87, 0.34],
  },
  tapes: {
    pos: [-0.56, 1.18, 1.98],
    target: [-0.56, 1.05, 0.32],
  },
  rl02: {
    pos: [BAY_X.rl02, 1.02, 1.72],
    target: [BAY_X.rl02, 0.96, 0.34],
  },
};

/** Top of the RP06 cabinet: the hinged acrylic hatch frame sits at y = 0.942 + 0.007. */
const RP06_HEIGHT = 0.95;

/**
 * Front-most RP06 surface proud of the cabinet front face: the louvered intake
 * slats reach 0.023 m out of it.
 */
const RP06_FRONT_PROUD = 0.03;

/**
 * Depth band of the rack-mounted faceplates around the H960 front plane, shared
 * by the PTR11, the RA81 and the RK05 pair (their smoked windows and raised
 * pushbuttons stay within 35 mm of the cabinet front).
 */
const FACEPLATE_BACK_Z = H960_FRONT_Z - 0.04;
const FACEPLATE_FRONT_Z = H960_FRONT_Z + 0.035;

/** Half width of a faceplate: the 0.496 m wide modules fill the 0.56 m bay. */
const FACEPLATE_HALF_W = 0.248;

/**
 * Device-local bounds of the four equipment close-ups. The left RP06 is taken
 * from RP06_RACKS[0] and the shared RP06_FOOTPRINT, so the framing follows the
 * room layout if the cabinets are ever moved again; the rack-mounted devices use
 * the bay centres from rackGeometry.ts.
 */
export const PDP11_FIT_BOUNDS: Record<PDP11FitCameraPreset, RoomBounds> = {
  // Left RP06 Massbus disk cabinet (mirrored about the H960 suite mid-plane).
  rp06Left: {
    min: [
      RP06_RACKS[0].position[0] - RP06_FOOTPRINT.width / 2,
      0,
      RP06_RACKS[0].position[2] - RP06_FOOTPRINT.depth / 2,
    ],
    max: [
      RP06_RACKS[0].position[0] + RP06_FOOTPRINT.width / 2,
      RP06_HEIGHT,
      RP06_RACKS[0].position[2] + RP06_FOOTPRINT.depth / 2 + RP06_FRONT_PROUD,
    ],
  },
  // PC11 bay: PTR11 optical reader + PTP11 punch faceplate (0.496 x 0.382 m).
  ptr11: {
    min: [BAY_X.aux - FACEPLATE_HALF_W, 1.535 - 0.191, FACEPLATE_BACK_Z],
    max: [BAY_X.aux + FACEPLATE_HALF_W, 1.535 + 0.191, FACEPLATE_FRONT_Z],
  },
  // RA81 456 MB MSCP disk drive faceplate (0.496 x 0.382 m) under the PTR11.
  ra81: {
    min: [BAY_X.aux - FACEPLATE_HALF_W, 1.09 - 0.191, FACEPLATE_BACK_Z],
    max: [BAY_X.aux + FACEPLATE_HALF_W, 1.09 + 0.191, FACEPLATE_FRONT_Z],
  },
  // Pair of RK05 DECpack drives stacked in the storage bay (two 0.304 m panels).
  rk05: {
    min: [BAY_X.storage - FACEPLATE_HALF_W, 0.546 - 0.152, FACEPLATE_BACK_Z],
    max: [BAY_X.storage + FACEPLATE_HALF_W, 0.858 + 0.152, FACEPLATE_FRONT_Z],
  },
};

/**
 * Operator-side viewing direction for the equipment close-ups: the camera stands
 * in front of the suite, a little above the device centre, like the fixed
 * PDP-11/70 presets.
 */
export const PDP11_DEVICE_FIT_DIR: Vec3 = [0, 0.18, 1];

/**
 * Framing margin for fitCameraToBounds: at 1 the device touches the frame edges,
 * so 1.08 leaves a small air gap around the cabinet or faceplate on every aspect.
 */
export const PDP11_DEVICE_FIT_MARGIN = 1.08;
