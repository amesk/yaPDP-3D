import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DESK_HEIGHT,
  LAYOUT,
  ROOM_CEILING,
  RP06_FOOTPRINT,
  RP06_RACKS,
  transformLocalToWorld,
} from '../src/scene/roomLayout';
import type { Vec3 } from '../src/scene/roomLayout';
import { ASR33_PRESET_VIEWS } from '../src/scene/views/asr33Presets';
import { LP11_PRESET_VIEWS } from '../src/scene/views/lp11Presets';
import { PDP11_FIT_BOUNDS, PDP11_PRESET_VIEWS } from '../src/scene/views/pdp11Presets';
import { VT52_PRESET_VIEWS } from '../src/scene/views/vt52Presets';
import { VT100_PRESET_VIEWS } from '../src/scene/views/vt100Presets';
import { IE15_PRESET_VIEWS } from '../src/scene/views/ie15Presets';
import { resolveView, VIEW_REGISTRY, VIEW_TREE } from '../src/scene/views/registry';
import type { ResolvedView, ViewId } from '../src/scene/views/types';

const viewIds = Object.keys(VIEW_REGISTRY) as ViewId[];
const ALL_DEVICE_IDS = ['pdp11', 'asr33', 'lp11', 'vt52', 'vt100', 'ie15'];
const dockedCtx = { aspect: 16 / 9, pdp11PanelMode: 'docked' as const };
const soloCtx = { aspect: 16 / 9, pdp11PanelMode: 'docked' as const, sceneMode: 'solo' as const };

/** Every PDP-11 camera preset, including the four fitted equipment close-ups. */
const PDP11_VIEW_PRESETS = [
  ...Object.keys(PDP11_PRESET_VIEWS),
  ...Object.keys(PDP11_FIT_BOUNDS),
];

/** Every ASR33 camera preset, including the fitted paper view. */
const ASR33_VIEW_PRESETS = [...Object.keys(ASR33_PRESET_VIEWS), 'paper'];

/** Roll paper width at the printing head (see asr33Geometry.ts PAPER_WIDTH). */
const ASR33_PAPER_HALF_WIDTH = 0.107;
/** Active strike line of the roll paper in device-local space (renderASR33Paper). */
const ASR33_STRIKE_LINE: Vec3 = [0, 0.835, -0.08];
/** Bottom edge of the paper head band, just under the platen. */
const ASR33_PAPER_BOTTOM: Vec3 = [0, 0.804, -0.12];

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / len, v[1] / len, v[2] / len];
}

/** Projects a point into normalised device coordinates for a resolved camera pose. */
function projectToNdc(
  pose: ResolvedView,
  aspect: number,
  point: Vec3,
): { x: number; y: number; depth: number } {
  const forward = normalize(sub(pose.target, pose.pos));
  const right = normalize(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const rel = sub(point, pose.pos);
  const depth = dot(rel, forward);
  const tanV = Math.tan((pose.fov * Math.PI) / 360);
  return {
    x: dot(rel, right) / (depth * tanV * aspect),
    y: dot(rel, up) / (depth * tanV),
    depth,
  };
}

test('every registry entry defines a label, camera and visible devices', () => {
  for (const id of viewIds) {
    const def = VIEW_REGISTRY[id];
    assert.ok(def.label.length > 0, `${id}: label`);
    assert.ok(def.visible.length > 0, `${id}: visible`);
    assert.ok(Number.isFinite(def.fov) && def.fov > 0, `${id}: fov`);
  }
});

test('view switcher offers no side or rear angles for any device', () => {
  const hidden = /\.(side|rear)$/;
  for (const group of VIEW_TREE) {
    assert.ok(!hidden.test(group.defaultView), `${group.id}: default view is hidden`);
    for (const item of group.views) {
      assert.ok(!hidden.test(item.id), `${item.id} must not be listed in the view switcher`);
      assert.notEqual(item.label, 'Сбоку', `${item.id}: side button`);
      assert.notEqual(item.label, 'Сзади', `${item.id}: rear button`);
    }
  }
});

test('view tree covers every registry view exactly once', () => {
  const treeIds = VIEW_TREE.flatMap((group) => group.views.map((v) => v.id));
  assert.equal(treeIds.length, viewIds.length);
  for (const id of viewIds) {
    assert.ok(treeIds.includes(id), `${id} missing from VIEW_TREE`);
  }
  for (const group of VIEW_TREE) {
    assert.ok(viewIds.includes(group.defaultView), `${group.id}: default view`);
  }
});

test('PDP-11 local presets resolve through the placement transform', () => {
  for (const preset of Object.keys(PDP11_PRESET_VIEWS) as Array<
    keyof typeof PDP11_PRESET_VIEWS
  >) {
    const viewId = `pdp11.${preset}` as ViewId;
    const pose = resolveView(viewId, dockedCtx);
    const expectedPos = transformLocalToWorld(PDP11_PRESET_VIEWS[preset].pos, LAYOUT.pdp11);
    const expectedTarget = transformLocalToWorld(
      PDP11_PRESET_VIEWS[preset].target,
      LAYOUT.pdp11,
    );
    assert.deepEqual(pose.pos, expectedPos, `${viewId}: position`);
    assert.deepEqual(pose.target, expectedTarget, `${viewId}: target`);
  }
});

test('PDP-11 view group lists every camera preset and owns the PDP-11 dock', () => {
  const group = VIEW_TREE.find((g) => g.id === 'pdp11');
  assert.ok(group, 'PDP11 group missing from VIEW_TREE');
  assert.equal(group.defaultView, 'pdp11.overview');
  const ids = group.views.map((v) => v.id);
  for (const preset of PDP11_VIEW_PRESETS) {
    const id = `pdp11.${preset}` as ViewId;
    assert.ok(ids.includes(id), `${id} missing from PDP11 group`);
    assert.equal(VIEW_REGISTRY[id].uiDock, 'pdp11', `${id}: dock`);
    assert.deepEqual(VIEW_REGISTRY[id].visible, ALL_DEVICE_IDS, `${id}: visible`);
  }
  assert.equal(ids.length, PDP11_VIEW_PRESETS.length);
});

test('PDP-11 equipment close-ups centre their device and keep it inside the frame', () => {
  for (const preset of Object.keys(PDP11_FIT_BOUNDS) as Array<
    keyof typeof PDP11_FIT_BOUNDS
  >) {
    const viewId = `pdp11.${preset}` as ViewId;
    const bounds = PDP11_FIT_BOUNDS[preset];
    const centre: Vec3 = [
      (bounds.min[0] + bounds.max[0]) / 2,
      (bounds.min[1] + bounds.max[1]) / 2,
      (bounds.min[2] + bounds.max[2]) / 2,
    ];
    for (const aspect of [4 / 3, 16 / 10, 16 / 9, 21 / 9]) {
      const pose = resolveView(viewId, { ...dockedCtx, aspect });
      const middle = projectToNdc(pose, aspect, centre);
      assert.ok(middle.depth > 0, `${viewId}@${aspect}: device behind the camera`);
      assert.ok(
        Math.abs(middle.x) < 1e-6 && Math.abs(middle.y) < 1e-6,
        `${viewId}@${aspect}: device off centre (${middle.x}, ${middle.y})`,
      );

      let fill = 0;
      for (const x of [bounds.min[0], bounds.max[0]]) {
        for (const y of [bounds.min[1], bounds.max[1]]) {
          for (const z of [bounds.min[2], bounds.max[2]]) {
            const corner = projectToNdc(pose, aspect, [x, y, z]);
            assert.ok(corner.depth > 0, `${viewId}@${aspect}: corner behind the camera`);
            assert.ok(
              Math.abs(corner.x) <= 1 && Math.abs(corner.y) <= 1,
              `${viewId}@${aspect}: corner cut by the frame (${corner.x}, ${corner.y})`,
            );
            fill = Math.max(fill, Math.abs(corner.x), Math.abs(corner.y));
          }
        }
      }
      assert.ok(
        fill >= 0.8,
        `${viewId}@${aspect}: device fills only ${fill.toFixed(3)} of the frame`,
      );
    }
  }
});

test('the left RP06 close-up is anchored on the left-hand RP06 cabinet', () => {
  const bounds = PDP11_FIT_BOUNDS.rp06Left;
  const leftRack = RP06_RACKS[0];
  assert.ok(
    leftRack.position[0] < RP06_RACKS[1].position[0],
    'RP06_RACKS[0] must be the left cabinet',
  );
  // The bounds stay centred on the cabinet and wrap its whole footprint.
  assert.ok(
    Math.abs((bounds.min[0] + bounds.max[0]) / 2 - leftRack.position[0]) < 1e-9,
    'X centre of the left RP06 bounds',
  );
  const depthCentre = (bounds.min[2] + bounds.max[2]) / 2;
  assert.ok(
    depthCentre >= leftRack.position[2] - RP06_FOOTPRINT.depth / 2 &&
      depthCentre <= leftRack.position[2] + RP06_FOOTPRINT.depth / 2 + 0.05,
    'Z centre of the left RP06 bounds',
  );
  assert.ok(
    bounds.max[0] - bounds.min[0] >= RP06_FOOTPRINT.width - 1e-9,
    'left RP06 bounds narrower than the cabinet',
  );
  assert.ok(
    bounds.max[2] - bounds.min[2] >= RP06_FOOTPRINT.depth - 1e-9,
    'left RP06 bounds shallower than the cabinet',
  );
  assert.ok(bounds.min[1] === 0 && bounds.max[1] >= 0.9, 'left RP06 bounds height');
  const pose = resolveView('pdp11.rp06Left', dockedCtx);
  assert.ok(pose.target[0] < 0, 'left RP06 camera must aim at the left cabinet');
});

test('ASR33 fixed local presets resolve through the placement transform', () => {
  for (const preset of Object.keys(ASR33_PRESET_VIEWS) as Array<
    keyof typeof ASR33_PRESET_VIEWS
  >) {
    const viewId = `asr33.${preset}` as ViewId;
    const pose = resolveView(viewId, dockedCtx);
    const expectedPos = transformLocalToWorld(
      ASR33_PRESET_VIEWS[preset].pos,
      LAYOUT.asr33,
    );
    const expectedTarget = transformLocalToWorld(
      ASR33_PRESET_VIEWS[preset].target,
      LAYOUT.asr33,
    );
    assert.deepEqual(pose.pos, expectedPos, `${viewId}: position`);
    assert.deepEqual(pose.target, expectedTarget, `${viewId}: target`);
  }
});

test('ASR33 paper view frames the printing head paper at three quarters of the viewport width', () => {
  // Aspect ratios from 4:3 to ultrawide: the fit is re-evaluated per aspect, so
  // the paper share of the viewport width must hold at every one of them.
  for (const aspect of [4 / 3, 16 / 10, 16 / 9, 21 / 9]) {
    const pose = resolveView('asr33.paper', { ...soloCtx, aspect });
    const left = projectToNdc(pose, aspect, [
      -ASR33_PAPER_HALF_WIDTH,
      ASR33_STRIKE_LINE[1],
      ASR33_STRIKE_LINE[2],
    ]);
    const right = projectToNdc(pose, aspect, [
      ASR33_PAPER_HALF_WIDTH,
      ASR33_STRIKE_LINE[1],
      ASR33_STRIKE_LINE[2],
    ]);
    assert.ok(left.depth > 0 && right.depth > 0, `aspect ${aspect}: paper behind camera`);
    const widthShare = (right.x - left.x) / 2;
    assert.ok(
      widthShare >= 0.75,
      `aspect ${aspect}: paper covers ${widthShare.toFixed(3)} of the viewport width`,
    );
    assert.ok(left.x > -1 && right.x < 1, `aspect ${aspect}: paper cut by the frame sides`);

    // The freshly printed first row and the paper right under the platen stay in frame.
    const strikeCentre = projectToNdc(pose, aspect, ASR33_STRIKE_LINE);
    const paperBottom = projectToNdc(pose, aspect, ASR33_PAPER_BOTTOM);
    assert.ok(Math.abs(strikeCentre.y) < 1, `aspect ${aspect}: strike row out of frame`);
    assert.ok(Math.abs(paperBottom.y) < 1, `aspect ${aspect}: paper bottom out of frame`);
  }
});

test('ASR33 paper view keeps the solo pose and maps it through the room placement', () => {
  const local = resolveView('asr33.paper', soloCtx);
  const world = resolveView('asr33.paper', dockedCtx);
  assert.deepEqual(world.pos, transformLocalToWorld(local.pos, LAYOUT.asr33));
  assert.deepEqual(world.target, transformLocalToWorld(local.target, LAYOUT.asr33));
  assert.equal(local.fov, VIEW_REGISTRY['asr33.paper'].fov);
});

test('ASR33 paper view refits when the viewport aspect changes', () => {
  const wide = resolveView('asr33.paper', { ...soloCtx, aspect: 21 / 9 });
  const narrow = resolveView('asr33.paper', { ...soloCtx, aspect: 4 / 3 });
  assert.ok(wide.pos[2] < narrow.pos[2], 'a wider viewport moves the camera closer');
});

test('ASR33 view group lists all four camera presets and owns the ASR33 dock', () => {
  const group = VIEW_TREE.find((g) => g.id === 'asr33');
  assert.ok(group, 'ASR33 group missing from VIEW_TREE');
  assert.equal(group.defaultView, 'asr33.overview');
  const ids = group.views.map((v) => v.id);
  for (const preset of ASR33_VIEW_PRESETS) {
    const id = `asr33.${preset}` as ViewId;
    assert.ok(ids.includes(id), `${id} missing from ASR33 group`);
    assert.equal(VIEW_REGISTRY[id].uiDock, 'asr33', `${id}: dock`);
    assert.deepEqual(VIEW_REGISTRY[id].visible, ALL_DEVICE_IDS, `${id}: visible`);
  }
  assert.equal(ids.length, ASR33_VIEW_PRESETS.length);
});

test('LP11 local presets resolve through the placement transform', () => {
  for (const preset of Object.keys(LP11_PRESET_VIEWS) as Array<
    keyof typeof LP11_PRESET_VIEWS
  >) {
    const viewId = `lp11.${preset}` as ViewId;
    const pose = resolveView(viewId, dockedCtx);
    const expectedPos = transformLocalToWorld(LP11_PRESET_VIEWS[preset].pos, LAYOUT.lp11);
    const expectedTarget = transformLocalToWorld(LP11_PRESET_VIEWS[preset].target, LAYOUT.lp11);
    assert.deepEqual(pose.pos, expectedPos, `${viewId}: position`);
    assert.deepEqual(pose.target, expectedTarget, `${viewId}: target`);
  }
});

test('LP11 view group lists all camera presets and owns the LP11 dock', () => {
  const group = VIEW_TREE.find((g) => g.id === 'lp11');
  assert.ok(group, 'LP11 group missing from VIEW_TREE');
  assert.equal(group.defaultView, 'lp11.overview');
  const ids = group.views.map((v) => v.id);
  for (const preset of Object.keys(LP11_PRESET_VIEWS)) {
    const id = `lp11.${preset}` as ViewId;
    assert.ok(ids.includes(id), `${id} missing from LP11 group`);
    assert.equal(VIEW_REGISTRY[id].uiDock, 'lp11', `${id}: dock`);
    assert.deepEqual(VIEW_REGISTRY[id].visible, ALL_DEVICE_IDS, `${id}: visible`);
  }
  assert.equal(ids.length, Object.keys(LP11_PRESET_VIEWS).length);
});

test('VT52 local presets resolve through the placement transform', () => {
  for (const preset of Object.keys(VT52_PRESET_VIEWS) as Array<
    keyof typeof VT52_PRESET_VIEWS
  >) {
    const viewId = `vt52.${preset}` as ViewId;
    const pose = resolveView(viewId, dockedCtx);
    const expectedPos = transformLocalToWorld(VT52_PRESET_VIEWS[preset].pos, LAYOUT.vt52);
    const expectedTarget = transformLocalToWorld(VT52_PRESET_VIEWS[preset].target, LAYOUT.vt52);
    assert.deepEqual(pose.pos, expectedPos, `${viewId}: position`);
    assert.deepEqual(pose.target, expectedTarget, `${viewId}: target`);
  }
});

test('VT52 view group lists all three camera presets and owns the VT52 dock', () => {
  const group = VIEW_TREE.find((g) => g.id === 'vt52');
  assert.ok(group, 'VT52 group missing from VIEW_TREE');
  assert.equal(group.label, 'VT52');
  assert.equal(group.defaultView, 'vt52.overview');
  const ids = group.views.map((v) => v.id);
  for (const preset of Object.keys(VT52_PRESET_VIEWS)) {
    const id = `vt52.${preset}` as ViewId;
    assert.ok(ids.includes(id), `${id} missing from VT52 group`);
    assert.equal(VIEW_REGISTRY[id].uiDock, 'vt52', `${id}: dock`);
    assert.deepEqual(VIEW_REGISTRY[id].visible, ALL_DEVICE_IDS, `${id}: visible`);
  }
  assert.equal(ids.length, Object.keys(VT52_PRESET_VIEWS).length);
});

test('VT100 local presets resolve through the placement transform', () => {
  for (const preset of Object.keys(VT100_PRESET_VIEWS) as Array<
    keyof typeof VT100_PRESET_VIEWS
  >) {
    const viewId = `vt100.${preset}` as ViewId;
    const pose = resolveView(viewId, dockedCtx);
    const expectedPos = transformLocalToWorld(VT100_PRESET_VIEWS[preset].pos, LAYOUT.vt100);
    const expectedTarget = transformLocalToWorld(
      VT100_PRESET_VIEWS[preset].target,
      LAYOUT.vt100,
    );
    assert.deepEqual(pose.pos, expectedPos, `${viewId}: position`);
    assert.deepEqual(pose.target, expectedTarget, `${viewId}: target`);
  }
});

test('VT52, VT100 and 15ИЭ-00-013 presets sit above the desk height', () => {
  const suites: Array<[string, Record<string, { pos: number[]; target: number[] }>]> = [
    ['vt52', VT52_PRESET_VIEWS],
    ['vt100', VT100_PRESET_VIEWS],
    ['ie15', IE15_PRESET_VIEWS],
  ];
  for (const [prefix, presets] of suites) {
    for (const preset of Object.keys(presets)) {
      const view = presets[preset];
      assert.ok(
        view.pos[1] > DESK_HEIGHT,
        `${prefix}.${preset}: camera below desk height`,
      );
      assert.ok(
        view.target[1] > DESK_HEIGHT,
        `${prefix}.${preset}: target below desk height`,
      );
    }
  }
});

test('VT100 view group lists all three camera presets and owns the VT100 dock', () => {
  const group = VIEW_TREE.find((g) => g.id === 'vt100');
  assert.ok(group, 'VT100 group missing from VIEW_TREE');
  assert.equal(group.label, 'VT100');
  assert.equal(group.defaultView, 'vt100.overview');
  const ids = group.views.map((v) => v.id);
  for (const preset of Object.keys(VT100_PRESET_VIEWS)) {
    const id = `vt100.${preset}` as ViewId;
    assert.ok(ids.includes(id), `${id} missing from VT100 group`);
    assert.equal(VIEW_REGISTRY[id].uiDock, 'vt100', `${id}: dock`);
    assert.deepEqual(VIEW_REGISTRY[id].visible, ALL_DEVICE_IDS, `${id}: visible`);
  }
  assert.equal(ids.length, Object.keys(VT100_PRESET_VIEWS).length);
});

test('15ИЭ-00-013 local presets resolve through the placement transform', () => {
  for (const preset of Object.keys(IE15_PRESET_VIEWS) as Array<
    keyof typeof IE15_PRESET_VIEWS
  >) {
    const viewId = `ie15.${preset}` as ViewId;
    const pose = resolveView(viewId, dockedCtx);
    const expectedPos = transformLocalToWorld(IE15_PRESET_VIEWS[preset].pos, LAYOUT.ie15);
    const expectedTarget = transformLocalToWorld(
      IE15_PRESET_VIEWS[preset].target,
      LAYOUT.ie15,
    );
    assert.deepEqual(pose.pos, expectedPos, `${viewId}: position`);
    assert.deepEqual(pose.target, expectedTarget, `${viewId}: target`);
  }
});

test('15ИЭ-00-013 view group lists all three camera presets and owns the ie15 dock', () => {
  const group = VIEW_TREE.find((g) => g.id === 'ie15');
  assert.ok(group, 'ie15 group missing from VIEW_TREE');
  assert.equal(group.label, '15ИЭ-00-013');
  assert.equal(group.defaultView, 'ie15.overview');
  const ids = group.views.map((v) => v.id);
  for (const preset of Object.keys(IE15_PRESET_VIEWS)) {
    const id = `ie15.${preset}` as ViewId;
    assert.ok(ids.includes(id), `${id} missing from ie15 group`);
    assert.equal(VIEW_REGISTRY[id].uiDock, 'ie15', `${id}: dock`);
    assert.deepEqual(VIEW_REGISTRY[id].visible, ALL_DEVICE_IDS, `${id}: visible`);
  }
  assert.equal(ids.length, Object.keys(IE15_PRESET_VIEWS).length);
});

test('detached panel uses an elevated 3/4 view framing the extended CPU drawer', () => {
  const docked = resolveView('pdp11.panel', dockedCtx);
  const detached = resolveView('pdp11.panel', {
    aspect: 16 / 9,
    pdp11PanelMode: 'detached',
  });
  assert.ok(detached.pos[1] > docked.pos[1] + 0.2, 'camera lifts above the open chassis top');
  assert.ok(detached.pos[0] > docked.pos[0] + 0.2, 'camera shifts right to reveal telescoping rails');
  assert.ok(detached.pos[2] > docked.pos[2] + 0.2, 'camera backs up for the extended drawer');
  assert.ok(detached.target[2] > docked.target[2] + 0.15, 'target shifts forward into the drawer');
});

test('all resolved views respect OrbitControls distance limits', () => {
  for (const id of viewIds) {
    const pose = resolveView(id, dockedCtx);
    const dist = Math.hypot(
      pose.pos[0] - pose.target[0],
      pose.pos[1] - pose.target[1],
      pose.pos[2] - pose.target[2],
    );
    assert.ok(dist >= 0.15 && dist <= 12, `${id}: distance ${dist}`);
  }
});

test('unknown view id falls back to the room overview', () => {
  const pose = resolveView('unknown.view' as ViewId, dockedCtx);
  const room = resolveView('room', dockedCtx);
  assert.deepEqual(pose, room);
});

test('room overview camera sits at human eye height under the ceiling', () => {
  const pose = resolveView('room', dockedCtx);
  assert.ok(pose.pos[1] >= 1.4 && pose.pos[1] <= 1.9, `eye height ${pose.pos[1]}`);
  assert.ok(pose.pos[1] < ROOM_CEILING.level, 'camera must stay under the ceiling');
  assert.ok(Math.abs(pose.pos[1] - pose.target[1]) < 1.0, 'look stays near level');
});
