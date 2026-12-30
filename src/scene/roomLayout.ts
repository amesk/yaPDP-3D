/**
 * Shared 3D room layout for the unified PDP-11 companion scene.
 * All coordinates are in meters, Y is up, +Z points toward the operator.
 * Pure TypeScript (no THREE import) so placement math stays unit-testable.
 */

export type Vec3 = [number, number, number];

export type DeviceId = 'pdp11' | 'asr33' | 'lp11' | 'vt52' | 'vt100';

export interface DeviceFootprint {
  width: number;
  depth: number;
}

export interface DevicePlacement {
  id: DeviceId;
  position: Vec3;
  /** Rotation around the Y axis, radians (matches THREE.Object3D.rotation.y). */
  yaw: number;
  footprint: DeviceFootprint;
  contactShadow: DeviceFootprint & { opacity: number };
}

export interface RoomBounds {
  min: Vec3;
  max: Vec3;
}

const DEG = Math.PI / 180;

export const ROOM_FLOOR_SIZE = 18;

/**
 * Height of the desktop carrying the terminals (VT52 and VT100), so they sit
 * at an ergonomic operator height instead of resting on the room floor.
 * Pure number (no THREE import) because camera presets need the same lift.
 */
export const DESK_HEIGHT = 0.72;

/**
 * Footprint of the terminal desk, taken from the Night Shift Watch computer-room
 * desk (1.609 x 0.828 m laminate top). Shared with the desk geometry and the
 * contact shadow so the desk, its shadow and the camera framing stay in step.
 */
export const DESK_FOOTPRINT: DeviceFootprint = { width: 1.61, depth: 0.83 };

/** Bounding volume framing the whole computer room for the overview camera. */
export const ROOM_BOUNDS: RoomBounds = {
  min: [-2.9, 0, -0.75],
  max: [2.85, 2.15, 3.05],
};

/**
 * Suspended acoustic ceiling with the troffer lamps. The lay-in module, the
 * 1200 x 600 recessed troffers and their 2400 x 1800 pitch are lifted from the
 * Night Shift Watch computer room and re-proportioned to our shell: 16 x 16
 * modules, flush with the back wall (z = -2.6) and the side walls (x = +-4.8).
 * The tile plane sits above ROOM_BOUNDS, so the doll-house overview camera keeps
 * looking into an open room; the ceiling hides itself while a camera floats above it.
 */
export const ROOM_CEILING = {
  /** Underside of the acoustic tiles (metres; Y is up). */
  level: 2.9,
  /** Standard lay-in module shared by tiles, T-bar grid and troffer frames. */
  module: 0.6,
  minX: -4.8,
  maxX: 4.8,
  minZ: -2.6,
  maxZ: 7.0,
  /** Troffer centre pitch: four modules in X, three modules in Z. */
  pitchX: 2.4,
  pitchZ: 1.8,
  /** Recessed troffer opening: 2 x 1 modules (1200 x 600 mm). */
  lampWidth: 1.2,
  lampDepth: 0.6,
  /** Lamp field: 4 columns by 5 rows of troffers. */
  lampColumns: 4,
  lampRows: 5,
} as const;

/** How far the ceiling wall angle rises above the tile plane before the tiles hide it. */
const COVE_RISE = 0.12;

/**
 * Painted wall shell of the computer room (back wall plus the two side walls;
 * the front stays cut away for the camera). The Night Shift Watch room dresses
 * its walls in two paint bands — a dark teal dado below an off-white upper wall
 * — with a skirting board at the floor and a wall angle just under the ceiling,
 * so our shell carries the same three details instead of one flat plane.
 *
 * The shell stops one wall-angle height above the tile plane: the suspended
 * ceiling closes the room, and nothing above it is ever seen, so no wall is
 * built past that line (the doll-house overview camera looks into the open top).
 */
export const ROOM_WALLS = {
  /** Back wall plane; the room is open toward +Z. */
  backZ: -2.6,
  /** Left and right wall planes, flush with the ceiling field. */
  sideX: 4.8,
  /** Horizontal run of the back wall, matching the floor plate. */
  backWidth: ROOM_FLOOR_SIZE,
  /** Depth run of the side walls: behind the back wall to the cutaway front. */
  sideMinZ: -4.5,
  sideMaxZ: 7.5,
  /** Top of the painted shell: the tile plane plus the hidden rise of the wall angle. */
  height: ROOM_CEILING.level + COVE_RISE,
  /** Top of the painted dado (lower band), measured in the Night Shift Watch room. */
  dadoTop: 1.05,
  /** Skirting board height and how far it stands proud of the wall plane. */
  skirtHeight: 0.12,
  skirtDepth: 0.018,
  /**
   * Wall angle framing the tile plane: rise above the tiles (hidden), drop below
   * them and how far it projects into the room.
   */
  coveRise: COVE_RISE,
  coveDrop: 0.06,
  coveDepth: 0.016,
} as const;

/** Tile grid dimensions in lay-in modules. */
export const CEILING_TILE_COLUMNS = Math.round(
  (ROOM_CEILING.maxX - ROOM_CEILING.minX) / ROOM_CEILING.module,
);
export const CEILING_TILE_ROWS = Math.round(
  (ROOM_CEILING.maxZ - ROOM_CEILING.minZ) / ROOM_CEILING.module,
);

/** Troffer footprint in lay-in modules (2 x 1 tiles). */
export const CEILING_LAMP_MODULES_X = Math.round(ROOM_CEILING.lampWidth / ROOM_CEILING.module);
export const CEILING_LAMP_MODULES_Z = Math.round(ROOM_CEILING.lampDepth / ROOM_CEILING.module);

export interface CeilingLamp {
  /** Troffer opening centre in world metres; Y is the tile plane. */
  center: Vec3;
  /** First tile module covered by the troffer (it spans 2 x 1 modules from here). */
  tileColumn: number;
  tileRow: number;
}

/**
 * Troffer centres snapped to the 600 mm module, so every fixture replaces exactly
 * two tiles and the T-bar grid stays continuous around it. One module of tile
 * before the first fixture keeps the grid intact at the back wall and the left wall.
 */
export function getCeilingLamps(): CeilingLamp[] {
  const {
    level,
    module,
    minX,
    minZ,
    lampWidth,
    lampDepth,
    pitchX,
    pitchZ,
    lampColumns,
    lampRows,
  } = ROOM_CEILING;
  const originX = minX + module + lampWidth / 2;
  const originZ = minZ + module + lampDepth / 2;
  const lamps: CeilingLamp[] = [];
  for (let row = 0; row < lampRows; row += 1) {
    for (let column = 0; column < lampColumns; column += 1) {
      const centerX = originX + column * pitchX;
      const centerZ = originZ + row * pitchZ;
      lamps.push({
        center: [centerX, level, centerZ],
        tileColumn: Math.round((centerX - lampWidth / 2 - minX) / module),
        tileRow: Math.round((centerZ - lampDepth / 2 - minZ) / module),
      });
    }
  }
  return lamps;
}

/** Radius around the equipment cluster that still gets a lit troffer. */
export const CEILING_LIGHT_RADIUS = 2.4;

/** Centroid of the device placements, used to pick the lit troffers. */
export function getEquipmentCenter(): [number, number] {
  const ids = Object.keys(LAYOUT) as DeviceId[];
  let x = 0;
  let z = 0;
  for (const id of ids) {
    x += LAYOUT[id].position[0];
    z += LAYOUT[id].position[2];
  }
  return [x / ids.length, z / ids.length];
}

/**
 * Troffers that carry a real light source. Night Shift Watch lights its room from
 * the tubes above the desk and the rack instead of simulating every fixture, so we
 * do the same: the four lamps over the equipment shine, the rest stay decorative.
 */
export function getCeilingLightLamps(): CeilingLamp[] {
  const [cx, cz] = getEquipmentCenter();
  return getCeilingLamps().filter(
    (lamp) => Math.hypot(lamp.center[0] - cx, lamp.center[2] - cz) <= CEILING_LIGHT_RADIUS,
  );
}

/**
 * Central exhibit is the 4-bay H960 PDP-11/70 suite at the origin.
 * Peripheral devices (ASR33, LP11, VT52, VT100) are arranged around it.
 */
export const LAYOUT: Record<DeviceId, DevicePlacement> = {
  pdp11: {
    id: 'pdp11',
    position: [0, 0, 0],
    yaw: 0,
    footprint: { width: 2.24, depth: 0.8 },
    contactShadow: { width: 3.2, depth: 1.65, opacity: 0.85 },
  },
  asr33: {
    id: 'asr33',
    position: [-2.3, 0, 0.95],
    yaw: 22 * DEG,
    footprint: { width: 0.78, depth: 0.8 },
    contactShadow: { width: 1.25, depth: 1.15, opacity: 0.8 },
  },
  lp11: {
    id: 'lp11',
    position: [2.25, 0, 0.95],
    yaw: -22 * DEG,
    footprint: { width: 0.88, depth: 0.68 },
    contactShadow: { width: 1.3, depth: 1.05, opacity: 0.8 },
  },
  vt52: {
    id: 'vt52',
    position: [-1.2, 0, 2.55],
    yaw: 14 * DEG,
    footprint: { width: 0.95, depth: 0.62 },
    contactShadow: { width: DESK_FOOTPRINT.width + 0.14, depth: DESK_FOOTPRINT.depth + 0.15, opacity: 0.8 },
  },
  vt100: {
    id: 'vt100',
    position: [1.2, 0, 2.55],
    yaw: -14 * DEG,
    footprint: { width: 0.95, depth: 0.62 },
    contactShadow: { width: DESK_FOOTPRINT.width + 0.14, depth: DESK_FOOTPRINT.depth + 0.15, opacity: 0.8 },
  },
};

export function getDevicePlacement(id: DeviceId): DevicePlacement {
  return LAYOUT[id];
}

export function getRoomCenter(bounds: RoomBounds = ROOM_BOUNDS): Vec3 {
  return [
    (bounds.min[0] + bounds.max[0]) / 2,
    (bounds.min[1] + bounds.max[1]) / 2,
    (bounds.min[2] + bounds.max[2]) / 2,
  ];
}

/** Rotate a device-local point by yaw and translate into world space (THREE RotY convention). */
export function transformLocalToWorld(local: Vec3, placement: DevicePlacement): Vec3 {
  const c = Math.cos(placement.yaw);
  const s = Math.sin(placement.yaw);
  return [
    local[0] * c + local[2] * s + placement.position[0],
    local[1] + placement.position[1],
    -local[0] * s + local[2] * c + placement.position[2],
  ];
}

/** Axis-aligned world-space bounds of a device footprint (yaw included). */
export function getDeviceWorldAabb(placement: DevicePlacement): RoomBounds {
  const c = Math.abs(Math.cos(placement.yaw));
  const s = Math.abs(Math.sin(placement.yaw));
  const halfX = (placement.footprint.width * c + placement.footprint.depth * s) / 2;
  const halfZ = (placement.footprint.width * s + placement.footprint.depth * c) / 2;
  return {
    min: [placement.position[0] - halfX, placement.position[1], placement.position[2] - halfZ],
    max: [placement.position[0] + halfX, placement.position[1] + 2, placement.position[2] + halfZ],
  };
}
