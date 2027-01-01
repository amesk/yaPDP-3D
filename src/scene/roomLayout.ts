/**
 * Shared 3D room layout for the unified PDP-11 companion scene.
 * All coordinates are in meters, Y is up, +Z points toward the operator.
 * Pure TypeScript (no THREE import) so placement math stays unit-testable.
 */

export type Vec3 = [number, number, number];

export type DeviceId = 'pdp11' | 'asr33' | 'lp11' | 'vt52' | 'vt100' | 'ie15';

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
 * Height of the desktop carrying the terminals (VT52, VT100 and 15ИЭ-00-013), so
 * they sit at an ergonomic operator height instead of resting on the room floor.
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
 * Central exhibit is the 5-bay H960 PDP-11/70 suite at the origin.
 * Peripheral devices (ASR33, LP11) flank it, and the three terminal desks
 * form a balanced operator arc facing the racks: VT52 (left), VT100 (center),
 * and Elektronika 15IE-00-013 (rightmost).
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
    position: [-1.92, 0, 2.42],
    yaw: 18 * DEG,
    footprint: { width: 0.95, depth: 0.62 },
    contactShadow: { width: DESK_FOOTPRINT.width + 0.14, depth: DESK_FOOTPRINT.depth + 0.15, opacity: 0.8 },
  },
  vt100: {
    id: 'vt100',
    position: [0, 0, 2.68],
    yaw: 0,
    footprint: { width: 0.95, depth: 0.62 },
    contactShadow: { width: DESK_FOOTPRINT.width + 0.14, depth: DESK_FOOTPRINT.depth + 0.15, opacity: 0.8 },
  },
  ie15: {
    id: 'ie15',
    position: [1.92, 0, 2.42],
    yaw: -18 * DEG,
    footprint: { width: 0.58, depth: 0.64 },
    contactShadow: { width: DESK_FOOTPRINT.width + 0.14, depth: DESK_FOOTPRINT.depth + 0.15, opacity: 0.8 },
  },
};

export interface Rp06RackAnchor {
  /** Cabinet centre in PDP-11 device space (identical to world space, see LAYOUT.pdp11). */
  position: Vec3;
  /** Rotation around Y; the front panel (local +Z) faces into the room. */
  yaw: number;
}

/** Footprint of one freestanding DEC RP06 disk drive (built by rackGeometry.ts). */
export const RP06_FOOTPRINT: DeviceFootprint = { width: 0.78, depth: 0.84 };

/** Minimum service gap an RP06 cabinet keeps to a room wall plane (metres). */
export const RP06_WALL_GAP = 0.08;

/** Centre distance of the historic side-by-side RP06 pair, kept as the unit spacing. */
export const RP06_PITCH = 0.86;

/**
 * Bay pitch of the H960 suite, mirroring H960_BAY_W / BAY_X in rackGeometry.ts.
 * The exhibit is five bays — TE16 | TU56+RK05 | CPU+Panel | 3xRL02 | PTR11+RA81 —
 * so they stand at -1.5, -0.5, +0.5, +1.5 and +2.5 pitches: the suite spans
 * -1.12 .. +1.68 m in PDP-11 device space and its mid-plane, the CPU bay that
 * carries the operator panel, sits at +0.28 m instead of the device origin.
 */
const H960_BAY_PITCH = 0.56;

/** Mid-plane X of the five-bay H960 suite in PDP-11 device space. */
export const PDP11_SUITE_CENTER_X = H960_BAY_PITCH / 2;

/** Overall X width of the five-bay H960 suite (metres). */
export const PDP11_SUITE_WIDTH = H960_BAY_PITCH * 5;

/** Clearance between an RP06 flank and the neighbouring H960 side panel (metres). */
export const RP06_SUITE_GAP = 0.1;

/**
 * X distance from the suite mid-plane to each RP06 centre: half the suite, the
 * flank gap and half a cabinet, so both cabinets keep the same clearance to the
 * suite side and the pair stays mirrored about the suite mid-plane.
 */
const RP06_FLANK_X = PDP11_SUITE_WIDTH / 2 + RP06_SUITE_GAP + RP06_FOOTPRINT.width / 2;

/**
 * Shared depth centre of both flanking cabinets: the pair sits on the suite
 * depth line, recessed just behind the H960 front, which keeps the RP06 faces
 * turned into the room next to the suite while staying clear of the LP11 paper
 * basket (its rear reaches z = 0.28 m) and of the ASR33 (z = 0.35 m).
 */
const RP06_CENTER_Z = -0.3;

/**
 * The RP06 pair flanks the main PDP-11/70 suite: one cabinet on the operator's
 * left (negative X) and one on the right (positive X), mirrored about the suite
 * mid-plane with the same side gap, both at yaw 0 so the front panel (local +Z)
 * faces the room (+Z, toward the room camera).
 */
export const RP06_RACKS: readonly Rp06RackAnchor[] = [
  {
    position: [PDP11_SUITE_CENTER_X - RP06_FLANK_X, 0, RP06_CENTER_Z],
    yaw: 0,
  },
  {
    position: [PDP11_SUITE_CENTER_X + RP06_FLANK_X, 0, RP06_CENTER_Z],
    yaw: 0,
  },
];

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

/**
 * Toggle state of the procedural room details ("living props") exposed by the
 * room dock. Every detail is built by roomProps.ts from the anchors below.
 */
export type RoomPropsState = {
  blinds: boolean;
  chairs: boolean;
  cabinets: boolean;
  extinguisher: boolean;
  tapeShelves: boolean;
  deskItems: boolean;
};

/** All procedural room details are shown by default. */
export const DEFAULT_ROOM_PROPS: RoomPropsState = {
  blinds: true,
  chairs: true,
  cabinets: true,
  extinguisher: true,
  tapeShelves: true,
  deskItems: true,
};

export interface BlindsWindowAnchor {
  /** Centre of the glazing, just proud of the wall plane. */
  center: Vec3;
  /** Rotation around Y; the glazing plane faces into the room. */
  yaw: number;
  width: number;
  height: number;
}

export interface ChairAnchor {
  /** Operator chair base on the room floor, in front of its desk. */
  position: Vec3;
  /** Matches the terminal yaw: the chair looks toward its desk. */
  yaw: number;
}

export interface CabinetAnchor {
  /** Centre of the cabinet footprint on the room floor. */
  position: Vec3;
  /** Rotation around Y; local +Z (the door) faces into the room. */
  yaw: number;
  width: number;
  depth: number;
  height: number;
}

export interface ExtinguisherAnchor {
  /** Floor point under the wall bracket. */
  position: Vec3;
  yaw: number;
}

export interface TapeShelfAnchor {
  /** Centre of the shelf footprint on the room floor. */
  position: Vec3;
  /** Rotation around Y; the open front (local +Z) faces into the room. */
  yaw: number;
  length: number;
  depth: number;
  height: number;
}

/** Gap between the desk front edge and the operator chair centre. */
export const CHAIR_DESK_GAP = 0.42;

/** Chair centre offset from the terminal origin, measured along the desk normal. */
const CHAIR_OFFSET_Z = DESK_FOOTPRINT.depth / 2 + CHAIR_DESK_GAP;

/**
 * Anchors of the procedural room details: venetian-blind windows on the north
 * (back) and west (left) walls, operator chairs in front of the terminal desks,
 * electrical cabinets and a tape shelf along the east (right) wall and a fire
 * extinguisher on the north wall. Every anchor stays under ROOM_CEILING.level.
 */
export const ROOM_PROPS: {
  blinds: { windows: readonly BlindsWindowAnchor[] };
  chairs: readonly ChairAnchor[];
  cabinets: readonly CabinetAnchor[];
  extinguisher: ExtinguisherAnchor;
  tapeShelves: readonly TapeShelfAnchor[];
} = {
  blinds: {
    windows: [
      // North (back) wall, 1.5 x 1.5 m lights: sill at 1.1 m, head at 2.6 m,
      // clear of the 1.05 m dado line and of the 2.9 m ceiling.
      { center: [-2.2, 1.85, ROOM_WALLS.backZ + 0.03], yaw: 0, width: 1.5, height: 1.5 },
      { center: [2.2, 1.85, ROOM_WALLS.backZ + 0.03], yaw: 0, width: 1.5, height: 1.5 },
      // West (left) wall: its inward normal points along +X, hence the +90 deg yaw.
      { center: [-ROOM_WALLS.sideX + 0.03, 1.85, 0.4], yaw: Math.PI / 2, width: 1.5, height: 1.5 },
      { center: [-ROOM_WALLS.sideX + 0.03, 1.85, 3.0], yaw: Math.PI / 2, width: 1.5, height: 1.5 },
    ],
  },
  chairs: [
    { position: transformLocalToWorld([0, 0, CHAIR_OFFSET_Z], LAYOUT.vt52), yaw: LAYOUT.vt52.yaw },
    { position: transformLocalToWorld([0, 0, CHAIR_OFFSET_Z], LAYOUT.vt100), yaw: LAYOUT.vt100.yaw },
    { position: transformLocalToWorld([0, 0, CHAIR_OFFSET_Z], LAYOUT.ie15), yaw: LAYOUT.ie15.yaw },
  ],
  cabinets: [
    // East (right) wall: inward normal points along -X, hence the -90 deg yaw.
    // The two columns are the Night Shift "Operations / Files & bulletin board"
    // filing cabinets trimmed to fit our shell: 0.72 m wide, 0.42 m deep and
    // five 0.30 m drawer fronts tall; side by side they take the satin-mushroom
    // and celadon fronts that batch ships.
    {
      position: [ROOM_WALLS.sideX - 0.22, 0, -1.75],
      yaw: -Math.PI / 2,
      width: 0.72,
      depth: 0.42,
      height: 1.85,
    },
    {
      position: [ROOM_WALLS.sideX - 0.22, 0, -0.9],
      yaw: -Math.PI / 2,
      width: 0.72,
      depth: 0.42,
      height: 1.85,
    },
  ],
  extinguisher: {
    // North wall emergency-station mirror, between the right window and the corner.
    position: [3.85, 0, ROOM_WALLS.backZ + 0.14],
    yaw: 0,
  },
  tapeShelves: [
    // East wall, in front of the electrical cabinets. Three-bay magnetic tape
    // library measured on the Night Shift "Tape library / Bay 1..3" batches:
    // one bay is 1.055 x 0.411 x 2.088 m, so the run is 3.16 x 0.41 x 2.09 m
    // with its back flush with the wall plane at ROOM_WALLS.sideX.
    {
      position: [ROOM_WALLS.sideX - 0.205, 0, 1.95],
      yaw: -Math.PI / 2,
      length: 3.16,
      depth: 0.41,
      height: 2.09,
    },
  ],
};

/**
 * Soft dark decal that sits on the floor under an object. The room has a single
 * key light and no screen-space ambient occlusion, so the joint between an
 * object and the floor stays bright and the object floats. A radial decal puts
 * that missing occlusion back at practically no rendering cost.
 */
export interface ContactShadowPlacement {
  id: string;
  /** Centre of the decal on the room floor. */
  position: Vec3;
  yaw: number;
  width: number;
  depth: number;
  opacity: number;
}

/**
 * Every floor contact shadow of the room: the equipment footprints plus the
 * floor-standing props (cabinets, tape library, operator chairs). Device decals
 * come straight from the shared LAYOUT, so they stay in step with placement.
 */
export function getContactShadowPlacements(): ContactShadowPlacement[] {
  const placements: ContactShadowPlacement[] = [];

  for (const device of Object.values(LAYOUT)) {
    placements.push({
      id: `device-${device.id}`,
      position: device.position,
      yaw: device.yaw,
      width: device.contactShadow.width,
      depth: device.contactShadow.depth,
      opacity: device.contactShadow.opacity,
    });
  }

  for (const [index, cabinet] of ROOM_PROPS.cabinets.entries()) {
    placements.push({
      id: `cabinet-${index}`,
      position: cabinet.position,
      yaw: cabinet.yaw,
      width: cabinet.width + 0.34,
      depth: cabinet.depth + 0.42,
      opacity: 0.7,
    });
  }

  for (const [index, shelf] of ROOM_PROPS.tapeShelves.entries()) {
    placements.push({
      id: `tape-shelf-${index}`,
      position: shelf.position,
      yaw: shelf.yaw,
      width: shelf.length + 0.3,
      depth: shelf.depth + 0.36,
      opacity: 0.72,
    });
  }

  for (const [index, chair] of ROOM_PROPS.chairs.entries()) {
    placements.push({
      id: `chair-${index}`,
      position: chair.position,
      yaw: chair.yaw,
      width: 0.72,
      depth: 0.72,
      opacity: 0.5,
    });
  }

  return placements;
}
