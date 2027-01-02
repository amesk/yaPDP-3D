import assert from 'node:assert/strict';
import test from 'node:test';
import { LAYOUT, transformLocalToWorld } from '../src/scene/roomLayout';
import type { DeviceId } from '../src/scene/roomLayout';
import { ASR33_PRESET_VIEWS } from '../src/scene/views/asr33Presets';
import {
  PANEL_DETACHED_CAMERA,
  PDP11_PRESET_VIEWS,
} from '../src/scene/views/pdp11Presets';
import {
  getSoloDeviceForView,
  getVisibleDevicesForView,
  resolveView,
  VIEW_REGISTRY,
  VIEW_TREE,
} from '../src/scene/views/registry';
import type { SceneMode, ViewId } from '../src/scene/views/types';

const ASPECT = 16 / 9;
const ALL_DEVICES: DeviceId[] = ['pdp11', 'asr33', 'lp11', 'vt52', 'vt100', 'ie15'];

const roomCtx = {
  aspect: ASPECT,
  pdp11PanelMode: 'docked' as const,
  sceneMode: 'room' as SceneMode,
};
const soloCtx = {
  aspect: ASPECT,
  pdp11PanelMode: 'docked' as const,
  sceneMode: 'solo' as SceneMode,
};

test('solo scene resolves local device presets without the room placement', () => {
  const pose = resolveView('asr33.overview', soloCtx);
  assert.deepEqual(pose.pos, ASR33_PRESET_VIEWS.overview.pos);
  assert.deepEqual(pose.target, ASR33_PRESET_VIEWS.overview.target);
  assert.equal(pose.fov, VIEW_REGISTRY['asr33.overview'].fov);
});

test('room scene transforms local device presets through LAYOUT', () => {
  const pose = resolveView('asr33.overview', roomCtx);
  assert.deepEqual(
    pose.pos,
    transformLocalToWorld(ASR33_PRESET_VIEWS.overview.pos, LAYOUT.asr33),
  );
  assert.deepEqual(
    pose.target,
    transformLocalToWorld(ASR33_PRESET_VIEWS.overview.target, LAYOUT.asr33),
  );
});

test('omitting sceneMode keeps the room behaviour', () => {
  const legacy = resolveView('asr33.overview', { aspect: ASPECT, pdp11PanelMode: 'docked' });
  assert.deepEqual(legacy, resolveView('asr33.overview', roomCtx));
});

test('roomFit ignores the scene mode', () => {
  assert.deepEqual(resolveView('room', soloCtx), resolveView('room', roomCtx));
});

test('detached panel uses the drawer camera in the solo scene', () => {
  const docked = resolveView('pdp11.panel', soloCtx);
  const detached = resolveView('pdp11.panel', {
    aspect: ASPECT,
    pdp11PanelMode: 'detached',
    sceneMode: 'solo',
  });
  assert.deepEqual(docked.pos, PDP11_PRESET_VIEWS.panel.pos);
  assert.deepEqual(docked.target, PDP11_PRESET_VIEWS.panel.target);
  // The detached drawer is framed by its own 3/4 preset, not by shifting the
  // docked panel pose forward; solo mode returns it untransformed (local space).
  assert.deepEqual(detached.pos, PANEL_DETACHED_CAMERA.pos);
  assert.deepEqual(detached.target, PANEL_DETACHED_CAMERA.target);
});

test('every view maps to its solo device, the room view to none', () => {
  assert.equal(getSoloDeviceForView('room'), null);
  assert.equal(getSoloDeviceForView('asr33.overview'), 'asr33');
  for (const group of VIEW_TREE) {
    for (const item of group.views) {
      const expected = group.id === 'room' ? null : group.id;
      assert.equal(getSoloDeviceForView(item.id as ViewId), expected, item.id);
    }
  }
});

test('the shared room scene keeps every device visible in every view', () => {
  for (const id of Object.keys(VIEW_REGISTRY) as ViewId[]) {
    assert.deepEqual(VIEW_REGISTRY[id].visible, ALL_DEVICES, `${id}: registry`);
    assert.deepEqual(getVisibleDevicesForView(id), ALL_DEVICES, `${id}: helper`);
  }
  assert.deepEqual(getVisibleDevicesForView('room'), ALL_DEVICES);
  assert.deepEqual(getVisibleDevicesForView('asr33.overview'), ALL_DEVICES);
  assert.deepEqual(getVisibleDevicesForView('pdp11.panel'), ALL_DEVICES);
});

test('getVisibleDevicesForView returns a defensive copy', () => {
  const copy = getVisibleDevicesForView('asr33.overview');
  copy.push('pdp11');
  assert.deepEqual(VIEW_REGISTRY['asr33.overview'].visible, ALL_DEVICES);
});
