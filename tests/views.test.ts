import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DESK_HEIGHT,
  LAYOUT,
  ROOM_CEILING,
  transformLocalToWorld,
} from '../src/scene/roomLayout';
import { ASR33_PRESET_VIEWS } from '../src/scene/views/asr33Presets';
import { LP11_PRESET_VIEWS } from '../src/scene/views/lp11Presets';
import { PDP11_PRESET_VIEWS } from '../src/scene/views/pdp11Presets';
import { VT52_PRESET_VIEWS } from '../src/scene/views/vt52Presets';
import { VT100_PRESET_VIEWS } from '../src/scene/views/vt100Presets';
import { resolveView, VIEW_REGISTRY, VIEW_TREE } from '../src/scene/views/registry';
import type { ViewId } from '../src/scene/views/types';

const viewIds = Object.keys(VIEW_REGISTRY) as ViewId[];
const ALL_DEVICE_IDS = ['pdp11', 'asr33', 'lp11', 'vt52', 'vt100'];
const dockedCtx = { aspect: 16 / 9, pdp11PanelMode: 'docked' as const };

test('every registry entry defines a label, camera and visible devices', () => {
  for (const id of viewIds) {
    const def = VIEW_REGISTRY[id];
    assert.ok(def.label.length > 0, `${id}: label`);
    assert.ok(def.visible.length > 0, `${id}: visible`);
    assert.ok(Number.isFinite(def.fov) && def.fov > 0, `${id}: fov`);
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

test('ASR33 local presets resolve through the placement transform', () => {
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

test('ASR33 view group lists all six camera presets and owns the ASR33 dock', () => {
  const group = VIEW_TREE.find((g) => g.id === 'asr33');
  assert.ok(group, 'ASR33 group missing from VIEW_TREE');
  assert.equal(group.defaultView, 'asr33.overview');
  const ids = group.views.map((v) => v.id);
  for (const preset of Object.keys(ASR33_PRESET_VIEWS)) {
    const id = `asr33.${preset}` as ViewId;
    assert.ok(ids.includes(id), `${id} missing from ASR33 group`);
    assert.equal(VIEW_REGISTRY[id].uiDock, 'asr33', `${id}: dock`);
    assert.deepEqual(VIEW_REGISTRY[id].visible, ALL_DEVICE_IDS, `${id}: visible`);
  }
  assert.equal(ids.length, Object.keys(ASR33_PRESET_VIEWS).length);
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

test('VT52 view group lists all five camera presets and owns the VT52 dock', () => {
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

test('VT52 and VT100 presets sit above the desk height', () => {
  const suites: Array<[string, Record<string, { pos: number[]; target: number[] }>]> = [
    ['vt52', VT52_PRESET_VIEWS],
    ['vt100', VT100_PRESET_VIEWS],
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

test('VT100 view group lists all four camera presets and owns the VT100 dock', () => {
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

test('detached panel shifts the panel view forward by 0.44 m', () => {
  const docked = resolveView('pdp11.panel', dockedCtx);
  const detached = resolveView('pdp11.panel', {
    aspect: 16 / 9,
    pdp11PanelMode: 'detached',
  });
  assert.ok(Math.abs(detached.pos[2] - docked.pos[2] - 0.44) < 1e-9);
  assert.ok(Math.abs(detached.target[2] - docked.target[2] - 0.44) < 1e-9);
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
