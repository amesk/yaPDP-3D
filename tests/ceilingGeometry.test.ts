import assert from 'node:assert/strict';
import test from 'node:test';

/**
 * Geometry regression tests for the suspended ceiling. The module builds canvas
 * textures, so a minimal 2D context stub is installed before the dynamic import.
 */
function installCanvasStub(): void {
  const gradient = { addColorStop() {} };
  const context = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    fill() {},
    createRadialGradient: () => gradient,
  };
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => context }),
  };
}

installCanvasStub();
const { createRoomCeiling } = await import('../src/scene/roomCeiling');
const { getCeilingLamps, getCeilingLightLamps, ROOM_CEILING } = await import('../src/scene/roomLayout');

function meshOf(group: { children: unknown[] }, name: string) {
  const meshes = (group.children as Array<{ name: string; geometry: any; material: any }>).filter(
    (child) => child.name === name,
  );
  assert.ok(meshes.length > 0, `missing mesh ${name}`);
  return meshes[0];
}

test('ceiling meshes are finite and closed over the ceiling plan', () => {
  const ceiling = createRoomCeiling(4);
  for (const child of ceiling.group.children as unknown as Array<{ name: string; geometry: any }>) {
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

  const tiles = meshOf(ceiling.group, 'CeilingTiles');
  tiles.geometry.computeBoundingBox();
  const box = tiles.geometry.boundingBox;
  assert.ok(Math.abs(box.min.x - ROOM_CEILING.minX) < 1e-6);
  assert.ok(Math.abs(box.max.x - ROOM_CEILING.maxX) < 1e-6);
  assert.ok(Math.abs(box.min.z - ROOM_CEILING.minZ) < 1e-6);
  assert.ok(Math.abs(box.max.z - ROOM_CEILING.maxZ) < 1e-6);
  assert.ok(Math.abs(box.min.y - ROOM_CEILING.level) < 1e-6);
  assert.ok(Math.abs(box.max.y - ROOM_CEILING.level) < 1e-6);

  ceiling.dispose();
});

test('tile plate skips exactly the two tiles under every troffer', () => {
  const ceiling = createRoomCeiling(4);
  const tiles = meshOf(ceiling.group, 'CeilingTiles');
  const quads = tiles.geometry.getAttribute('position').count / 6;
  assert.equal(quads, 16 * 16 - getCeilingLamps().length * 2);

  // The ceiling is only ever seen from below, so every tile normal points down.
  const normals = tiles.geometry.getAttribute('normal');
  for (let i = 0; i < normals.count; i += 1) {
    assert.ok(Math.abs(normals.getY(i) + 1) < 1e-6, `tile normal ${i} does not face down`);
  }
  ceiling.dispose();
});

test('troffers stack correctly: frame lip above diffuser, both below the tiles', () => {
  const ceiling = createRoomCeiling(4);
  const lamps = getCeilingLamps();
  const diffusers = meshOf(ceiling.group, 'CeilingTrofferDiffusers');
  const frames = meshOf(ceiling.group, 'CeilingTrofferFrames');
  const grid = meshOf(ceiling.group, 'CeilingGrid');

  assert.equal(diffusers.geometry.getAttribute('position').count / 6, lamps.length);

  diffusers.geometry.computeBoundingBox();
  frames.geometry.computeBoundingBox();
  grid.geometry.computeBoundingBox();

  assert.ok(diffusers.geometry.boundingBox.max.y < ROOM_CEILING.level, 'diffuser must be recessed');
  assert.ok(frames.geometry.boundingBox.max.y <= ROOM_CEILING.level + 1e-6, 'frame lip above tiles');
  assert.ok(grid.geometry.boundingBox.max.y <= ROOM_CEILING.level + 1e-6, 'grid bar above tiles');
  assert.ok(grid.geometry.boundingBox.min.y < ROOM_CEILING.level, 'grid bars hang below the tiles');
  ceiling.dispose();
});

test('ceiling hides above the tile plane and lamp glow follows the lighting mode', () => {
  const ceiling = createRoomCeiling(4);
  ceiling.syncCamera(ROOM_CEILING.level + 0.5);
  assert.equal(ceiling.group.visible, false, 'overview camera must see an open room');
  ceiling.syncCamera(1.4);
  assert.equal(ceiling.group.visible, true, 'camera under the lamps must see the ceiling');

  const diffusers = meshOf(ceiling.group, 'CeilingTrofferDiffusers');
  ceiling.applyLighting('night');
  const night = diffusers.material.emissiveIntensity;
  ceiling.applyLighting('studio');
  const studio = diffusers.material.emissiveIntensity;
  assert.ok(studio > night * 5, `studio ${studio} should outshine night ${night}`);
  ceiling.dispose();
});

test('lit troffers carry real lights that survive hiding the ceiling plate', () => {
  const ceiling = createRoomCeiling(4);
  const lit = ceiling.lights.children as unknown as Array<{
    position: { x: number; y: number; z: number };
    intensity: number;
    isRectAreaLight: boolean;
  }>;
  const litLamps = getCeilingLightLamps();
  assert.equal(lit.length, litLamps.length);

  for (let i = 0; i < lit.length; i += 1) {
    assert.equal(lit[i].isRectAreaLight, true, 'lamps must be area lights');
    assert.ok(Math.abs(lit[i].position.x - litLamps[i].center[0]) < 1e-6);
    assert.ok(Math.abs(lit[i].position.z - litLamps[i].center[2]) < 1e-6);
    assert.ok(lit[i].position.y < ROOM_CEILING.level, 'light hangs under the diffuser');
    assert.ok(lit[i].intensity > 0, 'lamp must be on at creation');
  }

  // The doll-house overview hides the plate, never the light.
  ceiling.syncCamera(ROOM_CEILING.level + 0.5);
  assert.equal(ceiling.group.visible, false);
  assert.equal(ceiling.lights.visible, true);

  const before = lit[0].intensity;
  ceiling.applyLighting('night');
  assert.ok(lit[0].intensity > 0, 'lamps still shine in the night lighting mode');
  assert.notEqual(lit[0].intensity, before, 'lighting mode must retune the lamp');

  ceiling.dispose();

  // Software WebGL keeps the rig light-count low: geometry only, no area lights.
  const cheap = createRoomCeiling(4, true);
  assert.equal(cheap.lights.children.length, 0);
  cheap.dispose();
});
