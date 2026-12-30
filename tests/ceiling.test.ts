import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CEILING_LAMP_MODULES_X,
  CEILING_LAMP_MODULES_Z,
  CEILING_TILE_COLUMNS,
  CEILING_TILE_ROWS,
  getCeilingLamps,
  getCeilingLightLamps,
  LAYOUT,
  ROOM_BOUNDS,
  ROOM_CEILING,
  type DeviceId,
} from '../src/scene/roomLayout';

test('ceiling plane clears the framed room so the overview camera keeps an open top', () => {
  assert.ok(
    ROOM_CEILING.level > ROOM_BOUNDS.max[1],
    `ceiling ${ROOM_CEILING.level} must stay above ROOM_BOUNDS.max[1] ${ROOM_BOUNDS.max[1]}`,
  );
});

test('ceiling plate is a whole number of 600 mm lay-in modules', () => {
  const width = ROOM_CEILING.maxX - ROOM_CEILING.minX;
  const depth = ROOM_CEILING.maxZ - ROOM_CEILING.minZ;
  assert.ok(Math.abs(width - CEILING_TILE_COLUMNS * ROOM_CEILING.module) < 1e-9);
  assert.ok(Math.abs(depth - CEILING_TILE_ROWS * ROOM_CEILING.module) < 1e-9);
  assert.ok(Math.abs(ROOM_CEILING.pitchX - 4 * ROOM_CEILING.module) < 1e-9);
  assert.ok(Math.abs(ROOM_CEILING.pitchZ - 3 * ROOM_CEILING.module) < 1e-9);
  assert.equal(CEILING_LAMP_MODULES_X, 2);
  assert.equal(CEILING_LAMP_MODULES_Z, 1);
});

test('troffer field holds 20 lamps snapped to the tile grid', () => {
  const lamps = getCeilingLamps();
  assert.equal(lamps.length, ROOM_CEILING.lampColumns * ROOM_CEILING.lampRows);
  for (const lamp of lamps) {
    assert.equal(Number.isInteger(lamp.tileColumn), true, 'tile column must be integral');
    assert.equal(Number.isInteger(lamp.tileRow), true, 'tile row must be integral');
    assert.ok(lamp.tileColumn >= 0);
    assert.ok(lamp.tileRow >= 0);
    assert.ok(lamp.tileColumn + CEILING_LAMP_MODULES_X <= CEILING_TILE_COLUMNS);
    assert.ok(lamp.tileRow + CEILING_LAMP_MODULES_Z <= CEILING_TILE_ROWS);
    // The lamp centre must sit on the geometric centre of the tiles it replaces.
    const expectedX = ROOM_CEILING.minX + (lamp.tileColumn + CEILING_LAMP_MODULES_X / 2) * ROOM_CEILING.module;
    const expectedZ = ROOM_CEILING.minZ + (lamp.tileRow + CEILING_LAMP_MODULES_Z / 2) * ROOM_CEILING.module;
    assert.ok(Math.abs(lamp.center[0] - expectedX) < 1e-9);
    assert.ok(Math.abs(lamp.center[2] - expectedZ) < 1e-9);
    assert.equal(lamp.center[1], ROOM_CEILING.level);
  }
});

test('no two troffers share a tile module', () => {
  const cells = new Set<string>();
  for (const lamp of getCeilingLamps()) {
    for (let c = 0; c < CEILING_LAMP_MODULES_X; c += 1) {
      for (let r = 0; r < CEILING_LAMP_MODULES_Z; r += 1) {
        const key = `${lamp.tileColumn + c}:${lamp.tileRow + r}`;
        assert.equal(cells.has(key), false, `troffer overlap at tile ${key}`);
        cells.add(key);
      }
    }
  }
});

test('troffers keep at least one module of tile away from the walls', () => {
  for (const lamp of getCeilingLamps()) {
    assert.ok(lamp.tileColumn >= 1, 'back/left wall margin');
    assert.ok(lamp.tileColumn + CEILING_LAMP_MODULES_X <= CEILING_TILE_COLUMNS - 1, 'right wall margin');
    assert.ok(lamp.tileRow >= 1, 'front wall margin');
  }
});

test('lit troffers hang over the equipment cluster', () => {
  const lit = getCeilingLightLamps();
  assert.equal(lit.length, 4, 'four lamps carry a light source');

  const all = getCeilingLamps();
  for (const lamp of lit) {
    assert.ok(
      all.some((candidate) => candidate.center[0] === lamp.center[0] && candidate.center[2] === lamp.center[2]),
      'lit lamps must be real troffers',
    );
  }

  for (const id of Object.keys(LAYOUT) as DeviceId[]) {
    const [x, , z] = LAYOUT[id].position;
    const nearest = Math.min(
      ...lit.map((lamp) => Math.hypot(lamp.center[0] - x, lamp.center[2] - z)),
    );
    assert.ok(nearest <= 2.2, `${id} is ${nearest.toFixed(2)} m away from the nearest lit troffer`);
  }
});
