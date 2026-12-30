import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cancelCameraTween,
  createCameraTween,
  easeInOutCubic,
  startCameraTween,
  stepCameraTween,
} from '../src/scene/views/cameraTween';

test('easeInOutCubic hits endpoints and stays monotonic', () => {
  assert.equal(easeInOutCubic(0), 0);
  assert.equal(easeInOutCubic(1), 1);
  let prev = -1;
  for (let i = 0; i <= 20; i += 1) {
    const v = easeInOutCubic(i / 20);
    assert.ok(v >= prev, 'easing must be monotonic');
    prev = v;
  }
});

test('camera tween reaches target pose and deactivates', () => {
  const tween = createCameraTween({ pos: [0, 0, 0], target: [0, 0, 0], fov: 38 });
  startCameraTween(tween, { pos: [2, 4, 6], target: [1, 2, 3], fov: 50 }, 0.5);
  assert.equal(tween.active, true);

  const mid = stepCameraTween(tween, 0.25);
  assert.ok(mid);
  assert.ok(Math.abs(mid!.pos[0] - 1) < 1e-6);
  assert.ok(Math.abs(mid!.fov - 44) < 1e-6);

  const end = stepCameraTween(tween, 0.4);
  assert.deepEqual(end, { pos: [2, 4, 6], target: [1, 2, 3], fov: 50 });
  assert.equal(tween.active, false);
  assert.equal(stepCameraTween(tween, 0.1), null);
});

test('cancel keeps current pose or snaps to a new one', () => {
  const tween = createCameraTween({ pos: [0, 0, 0], target: [0, 0, 0], fov: 38 });
  startCameraTween(tween, { pos: [10, 0, 0], target: [0, 0, 0], fov: 38 }, 1);
  stepCameraTween(tween, 0.5);
  cancelCameraTween(tween);
  assert.equal(tween.active, false);
  assert.ok(Math.abs(tween.current.pos[0] - 5) < 1e-6);

  cancelCameraTween(tween, { pos: [1, 2, 3], target: [0, 0, 0], fov: 40 });
  assert.deepEqual(tween.current.pos, [1, 2, 3]);
});
