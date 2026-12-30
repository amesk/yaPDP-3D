import assert from 'node:assert/strict';
import test from 'node:test';
import { createRoomWalls } from '../src/scene/roomWalls';
import { ROOM_CEILING, ROOM_WALLS } from '../src/scene/roomLayout';

type WallMesh = { name: string; geometry: any; material: any };

function meshOf(group: { children: unknown[] }, name: string): WallMesh {
  const meshes = (group.children as unknown as WallMesh[]).filter(
    (child) => child.name === name,
  );
  assert.ok(meshes.length > 0, `missing mesh ${name}`);
  return meshes[0];
}

function luminance(hex: number): number {
  const r = ((hex >> 16) & 0xff) / 255;
  const g = ((hex >> 8) & 0xff) / 255;
  const b = (hex & 0xff) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test('wall meshes are finite and cover the painted shell', () => {
  const walls = createRoomWalls();
  for (const child of walls.group.children as unknown as WallMesh[]) {
    const pos = child.geometry.getAttribute('position');
    assert.ok(pos, `${child.name}: no positions`);
    for (let i = 0; i < pos.count * 3; i += 1) {
      assert.ok(Number.isFinite(pos.array[i]), `${child.name}: non finite position ${i}`);
    }
    const normal = child.geometry.getAttribute('normal');
    for (let i = 0; i < normal.count * 3; i += 1) {
      assert.ok(Number.isFinite(normal.array[i]), `${child.name}: non finite normal ${i}`);
    }
  }
  walls.dispose();
});

test('paint bands split the wall at the dado line lifted from Night Shift', () => {
  const walls = createRoomWalls();
  const dado = meshOf(walls.group, 'WallPaintDado');
  const upper = meshOf(walls.group, 'WallPaintUpper');

  dado.geometry.computeBoundingBox();
  upper.geometry.computeBoundingBox();
  const dadoBox = dado.geometry.boundingBox;
  const upperBox = upper.geometry.boundingBox;

  assert.ok(Math.abs(dadoBox.min.y - 0) < 1e-6, 'dado starts at the floor');
  assert.ok(Math.abs(dadoBox.max.y - ROOM_WALLS.dadoTop) < 1e-6, 'dado ends at the dado line');
  assert.ok(Math.abs(upperBox.min.y - ROOM_WALLS.dadoTop) < 1e-6, 'upper band starts at the dado line');
  assert.ok(Math.abs(upperBox.max.y - ROOM_WALLS.height) < 1e-6, 'upper band reaches the shell top');
  assert.ok(
    Math.abs(ROOM_WALLS.dadoTop - 1.05) < 1e-9,
    'dado line stays at the 1.05 m of the Night Shift Watch room',
  );
  walls.dispose();
});

test('painted shell stops right above the tile plane', () => {
  const walls = createRoomWalls();
  const upper = meshOf(walls.group, 'WallPaintUpper');
  const cove = meshOf(walls.group, 'WallCeilingAngle');
  upper.geometry.computeBoundingBox();
  cove.geometry.computeBoundingBox();
  const top = upper.geometry.boundingBox.max.y;

  assert.ok(
    Math.abs(top - (ROOM_CEILING.level + ROOM_WALLS.coveRise)) < 1e-6,
    `shell top ${top} must sit one wall angle above the tile plane`,
  );
  assert.ok(
    Math.abs(cove.geometry.boundingBox.max.y - top) < 1e-6,
    'the wall angle ends flush with the cut shell',
  );
  assert.ok(
    top < ROOM_CEILING.level + 0.2,
    'no wall is built above the ceiling: the ceiling hides the room from above',
  );
  walls.dispose();
});

test('every painted face looks into the room', () => {
  const walls = createRoomWalls();
  // A point inside the open room; the shell faces must all point toward it.
  const inner = [0, 1, 0.5];
  for (const name of ['WallPaintUpper', 'WallPaintDado']) {
    const mesh = meshOf(walls.group, name);
    const pos = mesh.geometry.getAttribute('position');
    const normal = mesh.geometry.getAttribute('normal');
    for (let i = 0; i < pos.count; i += 1) {
      const dx = inner[0] - pos.getX(i);
      const dz = inner[2] - pos.getZ(i);
      const dot = normal.getX(i) * dx + normal.getY(i) * 0 + normal.getZ(i) * dz;
      assert.ok(dot > 0, `${name}: face ${i} points away from the room`);
      assert.ok(Math.abs(normal.getY(i)) < 1e-6, `${name}: face ${i} is not vertical`);
    }
  }
  walls.dispose();
});

test('skirting stands proud of every wall plane and hugs the floor', () => {
  const walls = createRoomWalls();
  const skirt = meshOf(walls.group, 'WallSkirting');
  skirt.geometry.computeBoundingBox();
  assert.ok(Math.abs(skirt.geometry.boundingBox.min.y - 0) < 1e-6, 'skirting sits on the floor');
  assert.ok(
    Math.abs(skirt.geometry.boundingBox.max.y - ROOM_WALLS.skirtHeight) < 1e-6,
    'skirting height',
  );

  // Every skirting vertex must sit either on a wall plane or exactly one board
  // thickness in front of it; anything else means the board left its wall.
  const pos = skirt.geometry.getAttribute('position');
  let onWall = 0;
  let proud = 0;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const inwardDistances = [
      z - ROOM_WALLS.backZ, // back wall faces +Z
      x + ROOM_WALLS.sideX, // left wall faces +X
      ROOM_WALLS.sideX - x, // right wall faces -X
    ].filter((distance) => distance >= -1e-6);
    assert.ok(inwardDistances.length > 0, `skirting vertex ${i} sits behind a wall plane`);
    const distance = Math.min(...inwardDistances);
    if (Math.abs(distance) < 1e-6) onWall += 1;
    else if (Math.abs(distance - ROOM_WALLS.skirtDepth) < 1e-6) proud += 1;
    else assert.fail(`skirting vertex ${i} stands ${distance} off the wall`);
  }
  assert.equal(onWall + proud, pos.count, 'every skirting vertex is on the wall or proud of it');
  assert.ok(onWall > 0, 'the board still touches its wall');
  assert.ok(proud > 0, 'the board stands proud of its wall');
  walls.dispose();
});

test('wall angle frames the ceiling field just below the tiles', () => {
  const walls = createRoomWalls();
  const cove = meshOf(walls.group, 'WallCeilingAngle');
  cove.geometry.computeBoundingBox();
  const box = cove.geometry.boundingBox;

  assert.ok(
    Math.abs(box.min.y - (ROOM_CEILING.level - ROOM_WALLS.coveDrop)) < 1e-6,
    'wall angle lip hangs below the tile plane',
  );
  assert.ok(box.min.y < ROOM_CEILING.level, 'the lip must drop under the tiles');
  assert.ok(box.max.y > ROOM_CEILING.level, 'the angle continues above the tile plane');
  assert.ok(Math.abs(box.min.x - ROOM_CEILING.minX) < 1e-6, 'left edge flush with the tiles');
  assert.ok(Math.abs(box.max.x - ROOM_CEILING.maxX) < 1e-6, 'right edge flush with the tiles');
  assert.ok(Math.abs(box.min.z - ROOM_CEILING.minZ) < 1e-6, 'back edge flush with the tiles');
  assert.ok(Math.abs(box.max.z - ROOM_CEILING.maxZ) < 1e-6, 'front edge flush with the tiles');
  walls.dispose();
});

test('night mode darkens both paint bands below the studio palette', () => {
  const walls = createRoomWalls();
  const dado = meshOf(walls.group, 'WallPaintDado');
  const upper = meshOf(walls.group, 'WallPaintUpper');

  walls.applyLighting('studio');
  const studioDado = dado.material.color.getHex();
  const studioUpper = upper.material.color.getHex();
  walls.applyLighting('night');
  const nightDado = dado.material.color.getHex();
  const nightUpper = upper.material.color.getHex();

  assert.ok(luminance(nightUpper) < luminance(studioUpper), 'night upper wall must stay darker');
  assert.ok(luminance(nightDado) < luminance(studioDado), 'night dado must stay darker');
  assert.ok(luminance(nightDado) < luminance(nightUpper), 'the dado stays the darker band at night');
  assert.ok(luminance(studioDado) < luminance(studioUpper), 'the dado stays the darker band in studio');
  walls.dispose();
});
