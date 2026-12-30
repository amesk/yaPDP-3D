import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DESK_FOOTPRINT,
  getContactShadowPlacements,
  getDeviceWorldAabb,
  getRoomCenter,
  LAYOUT,
  ROOM_BOUNDS,
  ROOM_PROPS,
  transformLocalToWorld,
  type DeviceId,
} from '../src/scene/roomLayout';
import { fitCameraToBounds } from '../src/scene/views/fit';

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
  for (const id of ['vt52', 'vt100'] as DeviceId[]) {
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

test('terminal desks do not reach each other', () => {
  // Desks are yawed, so compare the rotated half extents along the room X axis.
  const extentX = (id: DeviceId) => {
    const placement = LAYOUT[id];
    return (
      (DESK_FOOTPRINT.width / 2) * Math.abs(Math.cos(placement.yaw)) +
      (DESK_FOOTPRINT.depth / 2) * Math.abs(Math.sin(placement.yaw))
    );
  };
  const gap = Math.abs(LAYOUT.vt100.position[0] - LAYOUT.vt52.position[0]);
  assert.ok(gap > extentX('vt52') + extentX('vt100'), 'vt52 and vt100 desks overlap');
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
