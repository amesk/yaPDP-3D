import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DESK_FOOTPRINT,
  getContactShadowPlacements,
  getDeviceWorldAabb,
  getRoomCenter,
  LAYOUT,
  PDP11_SUITE_CENTER_X,
  PDP11_SUITE_WIDTH,
  ROOM_BOUNDS,
  ROOM_PROPS,
  ROOM_WALLS,
  RP06_FOOTPRINT,
  RP06_PITCH,
  RP06_RACKS,
  RP06_SUITE_GAP,
  RP06_WALL_GAP,
  transformLocalToWorld,
  type DeviceFootprint,
  type DeviceId,
  type DevicePlacement,
  type RoomBounds,
  type Vec3,
} from '../src/scene/roomLayout';
import { fitCameraToBounds } from '../src/scene/views/fit';
import { BAY_X, H960_BAY_W, H960_FRONT_Z } from '../src/pdp11/rackGeometry';

const devices = Object.keys(LAYOUT) as DeviceId[];

test('device footprints stay inside room bounds', () => {
  for (const id of devices) {
    const aabb = getDeviceWorldAabb(LAYOUT[id]);
    assert.ok(aabb.min[0] >= ROOM_BOUNDS.min[0], `${id}: x min`);
    assert.ok(aabb.max[0] <= ROOM_BOUNDS.max[0], `${id}: x max`);
    assert.ok(aabb.min[2] >= ROOM_BOUNDS.min[2], `${id}: z min`);
    assert.ok(aabb.max[2] <= ROOM_BOUNDS.max[2], `${id}: z max`);
  }
});

test('device footprints do not overlap', () => {
  for (let i = 0; i < devices.length; i += 1) {
    for (let j = i + 1; j < devices.length; j += 1) {
      const a = getDeviceWorldAabb(LAYOUT[devices[i]]);
      const b = getDeviceWorldAabb(LAYOUT[devices[j]]);
      const overlapX = Math.min(a.max[0], b.max[0]) - Math.max(a.min[0], b.min[0]);
      const overlapZ = Math.min(a.max[2], b.max[2]) - Math.max(a.min[2], b.min[2]);
      assert.equal(
        overlapX > 0 && overlapZ > 0,
        false,
        `${devices[i]} overlaps ${devices[j]}`,
      );
    }
  }
});

test('every device and floor prop gets one contact shadow decal', () => {
  const placements = getContactShadowPlacements();
  const byId = new Map(placements.map((placement) => [placement.id, placement]));

  for (const id of devices) {
    const decal = byId.get(`device-${id}`);
    assert.ok(decal, `missing contact shadow for ${id}`);
    assert.equal(decal.width, LAYOUT[id].contactShadow.width, `${id}: shadow width`);
    assert.equal(decal.depth, LAYOUT[id].contactShadow.depth, `${id}: shadow depth`);
    assert.deepEqual(decal.position, LAYOUT[id].position, `${id}: shadow anchor`);
    assert.equal(decal.yaw, LAYOUT[id].yaw, `${id}: shadow yaw`);
  }

  for (const decal of placements) {
    assert.ok(decal.width > 0 && decal.depth > 0, `${decal.id}: degenerate decal`);
    assert.ok(decal.opacity > 0 && decal.opacity <= 1, `${decal.id}: opacity out of range`);
    assert.equal(decal.position[1], 0, `${decal.id}: decal must lie on the floor`);
  }

  assert.equal(
    placements.length,
    devices.length + ROOM_PROPS.cabinets.length + ROOM_PROPS.tapeShelves.length + ROOM_PROPS.chairs.length,
    'one decal per device and per floor-standing prop',
  );
});

test('terminal desks carry their terminal and their contact shadow', () => {
  for (const id of ['vt52', 'vt100', 'ie15'] as DeviceId[]) {
    const placement = LAYOUT[id];
    assert.ok(
      DESK_FOOTPRINT.width > placement.footprint.width,
      `${id}: desk narrower than the terminal`,
    );
    assert.ok(
      DESK_FOOTPRINT.depth > placement.footprint.depth,
      `${id}: desk shallower than the terminal`,
    );
    assert.ok(
      placement.contactShadow.width > DESK_FOOTPRINT.width &&
        placement.contactShadow.depth > DESK_FOOTPRINT.depth,
      `${id}: contact shadow smaller than the desk`,
    );
  }
});

test('terminal desks do not reach each other and 15ИЭ-00-013 sits rightmost', () => {
  assert.ok(
    LAYOUT.vt52.position[0] < LAYOUT.vt100.position[0] &&
      LAYOUT.vt100.position[0] < LAYOUT.ie15.position[0],
    'expected desk order left-to-right: vt52, vt100, ie15',
  );
  // Desks are yawed in an arc, so compare rotated half extents along X and Z.
  const deskAabb = (id: DeviceId) => {
    const placement = LAYOUT[id];
    const hx =
      (DESK_FOOTPRINT.width / 2) * Math.abs(Math.cos(placement.yaw)) +
      (DESK_FOOTPRINT.depth / 2) * Math.abs(Math.sin(placement.yaw));
    const hz =
      (DESK_FOOTPRINT.width / 2) * Math.abs(Math.sin(placement.yaw)) +
      (DESK_FOOTPRINT.depth / 2) * Math.abs(Math.cos(placement.yaw));
    return {
      minX: placement.position[0] - hx,
      maxX: placement.position[0] + hx,
      minZ: placement.position[2] - hz,
      maxZ: placement.position[2] + hz,
    };
  };
  const deskIds: DeviceId[] = ['vt52', 'vt100', 'ie15'];
  for (let i = 0; i < deskIds.length; i += 1) {
    for (let j = i + 1; j < deskIds.length; j += 1) {
      const a = deskAabb(deskIds[i]);
      const b = deskAabb(deskIds[j]);
      const overlapX = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
      const overlapZ = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
      assert.equal(
        overlapX > 0 && overlapZ > 0,
        false,
        `${deskIds[i]} and ${deskIds[j]} desks overlap`,
      );
    }
  }
});

test('local to world transform respects yaw and position', () => {
  const placement = LAYOUT.asr33;
  const world = transformLocalToWorld([1, 0.5, 0], placement);
  assert.ok(Math.abs(world[0] - (Math.cos(placement.yaw) + placement.position[0])) < 1e-9);
  assert.ok(Math.abs(world[1] - 0.5) < 1e-9);
  assert.ok(Math.abs(world[2] - (-Math.sin(placement.yaw) + placement.position[2])) < 1e-9);

  const pivot = transformLocalToWorld([0, 0, 0], placement);
  assert.deepEqual(pivot, placement.position);
});

test('fitCameraToBounds frames a unit cube at 90 degree fov', () => {
  const res = fitCameraToBounds({ min: [-1, -1, -1], max: [1, 1, 1] }, [0, 0, 1], 90, 1, 1);
  assert.ok(Math.abs(res.position[0]) < 1e-9);
  assert.ok(Math.abs(res.position[1]) < 1e-9);
  assert.ok(Math.abs(res.position[2] - 2) < 1e-6);
  assert.deepEqual(res.target, [0, 0, 0]);
});

test('narrower aspect ratio pushes the room camera farther away', () => {
  const dir: [number, number, number] = [0, 0.36, 1];
  const wide = fitCameraToBounds(ROOM_BOUNDS, dir, 38, 16 / 9, 1.08);
  const narrow = fitCameraToBounds(ROOM_BOUNDS, dir, 38, 4 / 3, 1.08);
  const center = getRoomCenter();
  const dist = (p: [number, number, number]) =>
    Math.hypot(p[0] - center[0], p[1] - center[1], p[2] - center[2]);
  assert.ok(dist(narrow.position) > dist(wide.position));
});

test('room camera stays outside every device footprint', () => {
  const center = getRoomCenter();
  const res = fitCameraToBounds(ROOM_BOUNDS, [0, 0.36, 1], 38, 16 / 9, 1.08);
  const pos = res.position;
  for (const id of devices) {
    const aabb = getDeviceWorldAabb(LAYOUT[id]);
    const inside =
      pos[0] >= aabb.min[0] &&
      pos[0] <= aabb.max[0] &&
      pos[1] >= aabb.min[1] &&
      pos[1] <= aabb.max[1] &&
      pos[2] >= aabb.min[2] &&
      pos[2] <= aabb.max[2];
    assert.equal(inside, false, `camera inside ${id}`);
  }
  assert.ok(center[2] < pos[2]);
});

/** World placement of one RP06 rack, lifted out of the PDP-11 device space. */
function rp06Placement(index: number): DevicePlacement {
  const anchor = RP06_RACKS[index];
  return {
    id: 'pdp11',
    position: transformLocalToWorld(anchor.position, LAYOUT.pdp11),
    yaw: anchor.yaw + LAYOUT.pdp11.yaw,
    footprint: RP06_FOOTPRINT,
    contactShadow: { ...RP06_FOOTPRINT, opacity: 0.72 },
  };
}

function worldAabb(
  position: Vec3,
  yaw: number,
  footprint: DeviceFootprint,
): RoomBounds {
  return getDeviceWorldAabb({
    id: 'pdp11',
    position,
    yaw,
    footprint,
    contactShadow: { ...footprint, opacity: 0.7 },
  });
}

test('RP06 disk drives flank the PDP-11/70 suite symmetrically, fronts facing the room', () => {
  assert.equal(RP06_RACKS.length, 2, 'both RP06 units are placed');

  // The five-bay H960 suite mid-plane is the mirror plane of the RP06 pair.
  const suiteMidX = PDP11_SUITE_CENTER_X;
  const suiteLeft = suiteMidX - PDP11_SUITE_WIDTH / 2;
  const suiteRight = suiteMidX + PDP11_SUITE_WIDTH / 2;
  // The suite numbers duplicated in the layout must keep matching the builder.
  assert.ok(
    Math.abs(suiteLeft - (BAY_X.te16 - H960_BAY_W / 2)) < 1e-9,
    'suite left edge matches the TE16 bay',
  );
  assert.ok(
    Math.abs(suiteRight - (BAY_X.aux + H960_BAY_W / 2)) < 1e-9,
    'suite right edge matches the PTR11/RA81 bay',
  );

  const [left, right] = [rp06Placement(0), rp06Placement(1)];

  for (const [index, rack] of [left, right].entries()) {
    // Local +Z is the front panel and the room camera looks along -Z, so yaw 0
    // keeps the operator face turned into the room.
    assert.ok(Math.cos(rack.yaw) > 0.999, `rack ${index}: yaw turns the front toward +Z`);
    assert.ok(Math.abs(Math.sin(rack.yaw)) < 1e-9, `rack ${index}: cabinet stays square to the suite`);
    const front = transformLocalToWorld([0, 0, RP06_FOOTPRINT.depth / 2], rack);
    assert.ok(front[2] > rack.position[2], `rack ${index}: front panel faces the room`);

    const aabb = getDeviceWorldAabb(rack);
    const wallClearance = Math.min(
      aabb.min[0] + ROOM_WALLS.sideX,
      ROOM_WALLS.sideX - aabb.max[0],
      aabb.min[2] - ROOM_WALLS.backZ,
    );
    assert.ok(
      wallClearance >= RP06_WALL_GAP,
      `rack ${index}: ${wallClearance.toFixed(3)} m wall clearance is below the service gap`,
    );
    assert.ok(
      aabb.min[2] >= ROOM_WALLS.backZ + ROOM_WALLS.skirtDepth,
      `rack ${index}: back panel clears the skirting board`,
    );
    assert.ok(
      aabb.min[0] >= ROOM_BOUNDS.min[0] &&
        aabb.max[0] <= ROOM_BOUNDS.max[0] &&
        aabb.min[2] >= ROOM_BOUNDS.min[2] &&
        aabb.max[2] <= ROOM_BOUNDS.max[2],
      `rack ${index}: stays inside the framed room volume`,
    );
  }

  // Mirror symmetry about the suite mid-plane: one cabinet on each side, both
  // the same distance away from it.
  assert.ok(left.position[0] < suiteLeft, 'the left rack stands left of the suite');
  assert.ok(right.position[0] > suiteRight, 'the right rack stands right of the suite');
  assert.ok(
    Math.abs((left.position[0] + right.position[0]) / 2 - suiteMidX) < 1e-9,
    'the pair is mirrored about the suite mid-plane',
  );
  assert.ok(
    Math.abs((suiteMidX - left.position[0]) - (right.position[0] - suiteMidX)) < 1e-9,
    'both cabinets sit the same distance from the suite mid-plane',
  );

  // Equal side clearance expressed as the gap to the suite side panel.
  const leftGap = suiteLeft - getDeviceWorldAabb(left).max[0];
  const rightGap = getDeviceWorldAabb(right).min[0] - suiteRight;
  assert.ok(Math.abs(leftGap - rightGap) < 1e-9, 'both side gaps are identical');
  assert.ok(Math.abs(leftGap - RP06_SUITE_GAP) < 1e-9, 'side gap matches the layout constant');
  assert.ok(leftGap > 0, 'the cabinets never touch the suite');
  assert.ok(
    Math.abs(
      Math.abs(left.position[0] - right.position[0]) -
        (PDP11_SUITE_WIDTH + 2 * RP06_SUITE_GAP + RP06_FOOTPRINT.width),
    ) < 1e-9,
    'the pair spans the suite plus one side gap and one cabinet per side',
  );

  // One shared depth line, recessed just behind the suite front so the pair
  // frames the enclosure instead of blocking it.
  assert.ok(Math.abs(left.position[2] - right.position[2]) < 1e-9, 'both units share one depth line');
  assert.ok(
    left.position[2] + RP06_FOOTPRINT.depth / 2 < H960_FRONT_Z,
    'the RP06 fronts stay behind the suite front plane',
  );
  assert.ok(RP06_PITCH > RP06_FOOTPRINT.width, 'the two cabinets never touch each other');
});

test('RP06 disk drives flanking the suite clear the LP11, the ASR33 and every other floor-standing object', () => {
  const blockers: Array<{ id: string; bounds: RoomBounds }> = devices.map((id) => ({
    id,
    bounds: getDeviceWorldAabb(LAYOUT[id]),
  }));
  for (const [index, chair] of ROOM_PROPS.chairs.entries()) {
    blockers.push({
      id: `chair-${index}`,
      bounds: worldAabb(chair.position, chair.yaw, { width: 0.72, depth: 0.72 }),
    });
  }
  for (const [index, cabinet] of ROOM_PROPS.cabinets.entries()) {
    blockers.push({
      id: `cabinet-${index}`,
      bounds: worldAabb(cabinet.position, cabinet.yaw, {
        width: cabinet.width,
        depth: cabinet.depth,
      }),
    });
  }
  for (const [index, shelf] of ROOM_PROPS.tapeShelves.entries()) {
    blockers.push({
      id: `tape-shelf-${index}`,
      bounds: worldAabb(shelf.position, shelf.yaw, {
        width: shelf.length,
        depth: shelf.depth,
      }),
    });
  }

  // The LP11 paper basket hangs behind the printer footprint, so the racks also
  // have to keep that rear reach free, not just the printer footprint itself.
  const LP11_REAR_REACH = 0.19;
  const lp11 = getDeviceWorldAabb(LAYOUT.lp11);
  const asr33 = getDeviceWorldAabb(LAYOUT.asr33);

  for (let index = 0; index < RP06_RACKS.length; index += 1) {
    const rack = getDeviceWorldAabb(rp06Placement(index));
    for (const blocker of blockers) {
      const overlapX =
        Math.min(rack.max[0], blocker.bounds.max[0]) - Math.max(rack.min[0], blocker.bounds.min[0]);
      const overlapZ =
        Math.min(rack.max[2], blocker.bounds.max[2]) - Math.max(rack.min[2], blocker.bounds.min[2]);
      assert.equal(
        overlapX > 0 && overlapZ > 0,
        false,
        `RP06 rack ${index} overlaps ${blocker.id}`,
      );
    }

    // Both cabinets stand behind the LP11 and the ASR33 on the depth axis.
    const lp11Gap = lp11.min[2] - rack.max[2];
    assert.ok(
      lp11Gap > LP11_REAR_REACH,
      `RP06 rack ${index}: ${lp11Gap.toFixed(3)} m behind the LP11 footprint hits the paper basket`,
    );
    const asr33Gap = asr33.min[2] - rack.max[2];
    assert.ok(asr33Gap > 0, `RP06 rack ${index}: ${asr33Gap.toFixed(3)} m behind the ASR33 footprint`);
  }
});
