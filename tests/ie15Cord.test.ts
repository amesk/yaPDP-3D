import assert from 'node:assert/strict';
import test from 'node:test';
import type * as THREE_TYPES from 'three';

/**
 * Regression tests for the Elektronika 15IE-00-013 cords.
 *
 * Video cord: routed by a hand-placed spine; an edit there used to push its start
 * point inside the right side of the electronics unit and pierce the side bulkhead.
 * The cord has to leave the unit strictly through the rear panel and reach the rear
 * D-sub of the monitor head from behind only.
 *
 * Keyboard cord: the keyboard used to be joined to the electronics unit by a short
 * stub plus a rectangular D-sub block. It is historically a long PVC-jacketed cord
 * that detours around the right flank of the unit and plugs into the rear-panel
 * RP14 socket from behind, so the test pins the tube length, the detour outside the
 * enclosure, the desk clearance and both connection points.
 *
 * The stub answers the texture helpers the terminal builds (getImageData / gradients).
 */
function installCanvasStub(): void {
  const gradient = { addColorStop() {} };
  const context = new Proxy(
    {},
    {
      get(target, prop) {
        if (prop in target) return (target as Record<string, unknown>)[prop as string];
        if (prop === 'getImageData' || prop === 'createImageData') {
          return (a: number, b: number, c?: number, d?: number) => {
            const w = c ?? a;
            const h = d ?? b;
            return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
          };
        }
        return () => gradient;
      },
      set(target, prop, value) {
        (target as Record<string, unknown>)[prop as string] = value;
        return true;
      },
    },
  );
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => ({ width: 256, height: 256, getContext: () => context }),
  };
}

installCanvasStub();
const THREE = await import('three');
const {
  BASE_CENTER_Z,
  BASE_D,
  BASE_TOP_Y,
  BASE_W,
  KEYBOARD_CORD_EXIT_X,
  KEYBOARD_CORD_RADIUS,
  KB_CENTER_Z,
  KB_D,
  KB_REAR_H,
  KB_W,
  MON_REAR_Z,
  MONITOR_PIVOT_Y,
  MONITOR_PIVOT_Z,
  RP14_CONNECTOR_X,
  RP14_CONNECTOR_Y,
  RP14_CONNECTOR_Z,
  RP14_CORD_EXIT_X,
  RP14_CORD_EXIT_Y,
  RP14_CORD_EXIT_Z,
  RP14_SHROUD_DEPTH,
  RP14_SHROUD_HALF_W,
  buildIE15Terminal,
  getMonitorShellDimsAtZ,
} = await import('../src/ie15/ie15Geometry');

// Private to the geometry module: flat rear panel width and the lower connector strip
// Y offset (rearFlatW = rearDims.w - 0.022, lowerY = -rearFlatH * 0.34 at the rear plane).
const REAR_FLAT_W = 0.306;
const LOWER_Y = -0.04284;

test('15IE-00-013 video cord leaves the electronics unit through the rear panel only', () => {
  const stubCanvas = {
    width: 1024,
    height: 512,
    getContext: () => ({}) as unknown,
  } as unknown as HTMLCanvasElement;
  const asm = buildIE15Terminal(stubCanvas, 1);
  asm.root.updateMatrixWorld(true);

  const cord = asm.root.getObjectByName('IE15_Video_Cord') as THREE_TYPES.Mesh | undefined;
  const baseFront = asm.root.getObjectByName('Base_Unit_Front_Panel') as THREE_TYPES.Mesh | undefined;
  const rearBackplate = asm.root.getObjectByName('Monitor_Rear_Backplate') as THREE_TYPES.Mesh | undefined;
  const socket = asm.root.getObjectByName('Base_Unit_Rear_Video_Socket') as THREE_TYPES.Mesh | undefined;
  assert.ok(cord, 'missing IE15_Video_Cord');
  assert.ok(baseFront, 'missing Base_Unit_Front_Panel');
  assert.ok(rearBackplate, 'missing Monitor_Rear_Backplate');
  assert.ok(socket, 'missing Base_Unit_Rear_Video_Socket');

  // The base unit group and the monitor head group supply the two frames we check in.
  const toBase = baseFront.parent!.matrixWorld.clone().invert();
  const toMonitor = rearBackplate.parent!.matrixWorld.clone().invert();

  const position = cord.geometry.getAttribute('position') as THREE_TYPES.BufferAttribute;
  assert.ok(position.count > 30, `expected a tessellated tube, got ${position.count} vertices`);

  const world = new THREE.Vector3();
  const v = new THREE.Vector3();
  const dsubLocal = new THREE.Vector3(-REAR_FLAT_W * 0.29, LOWER_Y, MON_REAR_Z - 0.004);
  // Monitor head cross-section at the rear plane: only vertices inside it can ever be
  // inside the monitor body, vertices below/outside it belong to the base unit section.
  const rearDims = getMonitorShellDimsAtZ(MON_REAR_Z);
  // The socket must be bolted to the rear wall, not to the side bulkhead.
  const socketBase = new THREE.Vector3().setFromMatrixPosition(socket.matrixWorld).applyMatrix4(toBase);
  assert.ok(
    socketBase.z <= BASE_CENTER_Z - BASE_D / 2,
    `rear video socket is not on the rear wall: z=${socketBase.z.toFixed(4)}`,
  );
  assert.ok(
    Math.abs(socketBase.x) < BASE_W / 2 - 0.01,
    `rear video socket drifted into the side bulkhead: x=${socketBase.x.toFixed(4)}`,
  );

  for (let i = 0; i < position.count; i += 1) {
    world.fromBufferAttribute(position, i).applyMatrix4(cord.matrixWorld);

    // No part of the cord may dive under the desk surface.
    assert.ok(world.y > 0, `cord vertex ${i} drops below the desk: y=${world.y.toFixed(4)}`);

    // In the electronics unit frame the whole cord stays behind the rear wall...
    v.copy(world).applyMatrix4(toBase);
    assert.ok(
      v.z <= -BASE_D / 2 + 0.002,
      `cord vertex ${i} enters the base unit at (${v.x.toFixed(3)}, ${v.y.toFixed(3)}, ${v.z.toFixed(3)}), rear wall is z=${(-BASE_D / 2).toFixed(3)}`,
    );
    // ...and never crosses the side bulkhead volume (side wall ends at |x| = BASE_W/2).
    const inSideBulkhead = Math.abs(v.x) > BASE_W / 2 - 0.01 && v.y < BASE_TOP_Y && v.z > -BASE_D / 2;
    assert.ok(
      !inSideBulkhead,
      `cord vertex ${i} pierces the side bulkhead at (${v.x.toFixed(3)}, ${v.y.toFixed(3)}, ${v.z.toFixed(3)})`,
    );

    // In the monitor head frame the cord approaches the rear backplate from behind only;
    // the short run into the rear D-sub connector is exempt.
    v.copy(world).applyMatrix4(toMonitor);
    const insideRearSilhouette =
      Math.abs(v.x) <= rearDims.w / 2 && Math.abs(v.y) <= rearDims.h / 2;
    if (insideRearSilhouette && v.distanceTo(dsubLocal) > 0.02) {
      assert.ok(
        v.z <= MON_REAR_Z + 0.012,
        `cord vertex ${i} pokes into the monitor head at (${v.x.toFixed(3)}, ${v.y.toFixed(3)}, ${v.z.toFixed(3)}), backplate is z=${MON_REAR_Z.toFixed(3)}`,
      );
    }
  }

  // The cord tip must land on the rear D-sub connector: map the connector from monitor
  // head space back to world space and compare it with the closest tube vertex.
  const dsubWorld = dsubLocal.clone().applyMatrix4(rearBackplate.parent!.matrixWorld);
  assert.ok(
    Math.abs(dsubWorld.z - (MONITOR_PIVOT_Z + MON_REAR_Z - 0.004)) < 0.02,
    `rear D-sub drifted from the expected world depth: z=${dsubWorld.z.toFixed(4)}`,
  );
  assert.ok(
    dsubWorld.y < MONITOR_PIVOT_Y,
    `rear D-sub should sit below the monitor pivot: y=${dsubWorld.y.toFixed(4)} vs pivot ${MONITOR_PIVOT_Y.toFixed(4)}`,
  );
  let gap = Infinity;
  for (let i = 0; i < position.count; i += 1) {
    world.fromBufferAttribute(position, i).applyMatrix4(cord.matrixWorld);
    gap = Math.min(gap, world.distanceTo(dsubWorld));
  }
  assert.ok(gap < 0.04, `video cord stops ${(gap * 1000).toFixed(1)} mm short of the rear D-sub`);

  asm.dispose();
});

test('15IE-00-013 keyboard cord is a long PVC cord from the keyboard rear to the rear-panel RP14 socket', () => {
  const stubCanvas = {
    width: 1024,
    height: 512,
    getContext: () => ({}) as unknown,
  } as unknown as HTMLCanvasElement;
  const asm = buildIE15Terminal(stubCanvas, 1);
  asm.root.updateMatrixWorld(true);

  const cord = asm.root.getObjectByName('IE15_Keyboard_Cord') as THREE_TYPES.Mesh | undefined;
  const socket = asm.root.getObjectByName('Base_Unit_Rear_RP14_Connector');
  const shroud = asm.root.getObjectByName('RP14_Plug_Shroud') as THREE_TYPES.Mesh | undefined;
  const boot = asm.root.getObjectByName('Keyboard_Cord_Strain_Relief') as THREE_TYPES.Mesh | undefined;
  const keyboard = asm.root.getObjectByName('IE15_Keyboard');
  assert.ok(cord, 'missing IE15_Keyboard_Cord');
  assert.ok(socket, 'missing Base_Unit_Rear_RP14_Connector');
  assert.ok(shroud, 'missing RP14_Plug_Shroud');
  assert.ok(boot, 'missing Keyboard_Cord_Strain_Relief');
  assert.ok(keyboard, 'missing IE15_Keyboard');

  // The RP14 socket is bolted to the flat area of the base unit rear wall.
  const socketWorld = new THREE.Vector3().setFromMatrixPosition(socket.matrixWorld);
  assert.ok(
    Math.abs(socketWorld.z - RP14_CONNECTOR_Z) < 0.006,
    `RP14 is not on the rear wall: z=${socketWorld.z.toFixed(4)} vs ${RP14_CONNECTOR_Z.toFixed(4)}`,
  );
  assert.ok(
    Math.abs(socketWorld.x - RP14_CONNECTOR_X) < 1e-6 &&
      Math.abs(socketWorld.y - RP14_CONNECTOR_Y) < 1e-6,
    `RP14 drifted off its mounting point: (${socketWorld.x.toFixed(4)}, ${socketWorld.y.toFixed(4)})`,
  );
  assert.ok(
    Math.abs(socketWorld.x) < BASE_W / 2 - 0.02 && socketWorld.y < BASE_TOP_Y,
    `RP14 sits outside the rear panel: (${socketWorld.x.toFixed(3)}, ${socketWorld.y.toFixed(3)})`,
  );

  // The mated plug is shrouded by a flat grey metal hood reaching rearward from the wall
  // (a D-sub style hood, not a round connector barrel).
  const shroudBox = new THREE.Box3().setFromObject(shroud);
  assert.ok(
    shroudBox.min.z < RP14_CONNECTOR_Z - RP14_SHROUD_DEPTH + 0.002 &&
      shroudBox.max.z < RP14_CONNECTOR_Z + 0.002,
    `plug hood does not reach rearward from the wall: z=[${shroudBox.min.z.toFixed(4)}, ${shroudBox.max.z.toFixed(4)}]`,
  );
  const shroudSize = shroudBox.getSize(new THREE.Vector3());
  assert.ok(
    shroudSize.x > shroudSize.y * 2 && shroudSize.y < 0.02,
    `plug hood is not the flat two-row shape: ${shroudSize.x.toFixed(3)} x ${shroudSize.y.toFixed(3)}`,
  );
  assert.ok(
    shroudBox.min.x < RP14_CONNECTOR_X && shroudBox.max.x > RP14_CONNECTOR_X &&
      shroudBox.min.y < RP14_CONNECTOR_Y && shroudBox.max.y > RP14_CONNECTOR_Y,
    'plug hood does not sit over the RP14 contacts',
  );

  // The cord leaves through the hood's small end wall (its +X end), close to the edge
  // farthest from the contacts (the rear face of the hood, not the panel plane).
  assert.ok(
    Math.abs(RP14_CORD_EXIT_X - RP14_CONNECTOR_X - RP14_SHROUD_HALF_W) < 1e-9,
    `cord exit is not on the hood end wall: x=${RP14_CORD_EXIT_X.toFixed(4)}`,
  );
  assert.ok(
    Math.abs(RP14_CORD_EXIT_Z - shroudBox.min.z) < Math.abs(RP14_CORD_EXIT_Z - RP14_CONNECTOR_Z),
    `cord exit hugs the contact side of the hood: z=${RP14_CORD_EXIT_Z.toFixed(4)}`,
  );

  const cordExitWorld = new THREE.Vector3(RP14_CORD_EXIT_X, RP14_CORD_EXIT_Y, RP14_CORD_EXIT_Z);

  const position = cord.geometry.getAttribute('position') as THREE_TYPES.BufferAttribute;
  assert.ok(position.count > 400, `expected a long tessellated tube, got ${position.count} vertices`);

  const toRoot = asm.root.matrixWorld.clone().invert();
  const toKeyboard = keyboard.matrixWorld.clone().invert();
  const bootWorld = new THREE.Vector3().setFromMatrixPosition(boot.matrixWorld);

  // Solid volumes the tube must never enter (4 mm safety inset inside each shell).
  const baseBox = {
    x: BASE_W / 2 - 0.004,
    yTop: BASE_TOP_Y - 0.004,
    yBottom: 0.004,
    zMin: BASE_CENTER_Z - BASE_D / 2 + 0.004,
    zMax: BASE_CENTER_Z + BASE_D / 2 - 0.004,
  };

  const world = new THREE.Vector3();
  const v = new THREE.Vector3();
  const kbVec = new THREE.Vector3();
  let gapToExit = Infinity;
  let gapToBoot = Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let maxX = -Infinity;

  for (let i = 0; i < position.count; i += 1) {
    world.fromBufferAttribute(position, i).applyMatrix4(cord.matrixWorld);
    v.copy(world).applyMatrix4(toRoot);

    // The cord lies on the desktop, never through it.
    assert.ok(
      v.y - KEYBOARD_CORD_RADIUS > 0,
      `keyboard cord vertex ${i} drops below the desk: y=${(v.y - KEYBOARD_CORD_RADIUS).toFixed(4)}`,
    );

    // It detours around the electronics unit instead of cutting through it.
    const insideBase =
      Math.abs(v.x) < baseBox.x && v.y < baseBox.yTop && v.y > baseBox.yBottom &&
      v.z > baseBox.zMin && v.z < baseBox.zMax;
    assert.ok(
      !insideBase,
      `keyboard cord vertex ${i} enters the electronics unit at (${v.x.toFixed(3)}, ${v.y.toFixed(3)}, ${v.z.toFixed(3)})`,
    );

    // It also leaves the keyboard strictly through its rear wall.
    const kb = kbVec.copy(world).applyMatrix4(toKeyboard);
    const insideKeyboard =
      Math.abs(kb.x) < KB_W / 2 - 0.004 &&
      kb.y < KB_REAR_H + 0.001 &&
      Math.abs(kb.z) < KB_D / 2 - 0.004;
    assert.ok(
      !insideKeyboard,
      `keyboard cord vertex ${i} enters the keyboard body at (${kb.x.toFixed(3)}, ${kb.y.toFixed(4)}, ${kb.z.toFixed(3)})`,
    );

    gapToExit = Math.min(gapToExit, world.distanceTo(cordExitWorld));
    gapToBoot = Math.min(gapToBoot, world.distanceTo(bootWorld));
    minZ = Math.min(minZ, v.z);
    maxZ = Math.max(maxZ, v.z);
    maxX = Math.max(maxX, v.x);
  }

  // Long run: from the keyboard rear plane all the way behind the unit's rear wall.
  assert.ok(
    maxZ > KB_CENTER_Z - KB_D / 2 - 0.02,
    `keyboard cord does not reach the keyboard rear wall: maxZ=${maxZ.toFixed(4)}`,
  );
  assert.ok(
    minZ < RP14_CONNECTOR_Z - 0.04,
    `keyboard cord stops before the rear panel: minZ=${minZ.toFixed(4)}`,
  );
  // The detour runs outside the right flank (~12 mm off the wall) — proof it is not
  // a straight stub through the enclosure.
  assert.ok(
    maxX > BASE_W / 2 + 0.008,
    `keyboard cord never leaves the right flank: maxX=${maxX.toFixed(4)}`,
  );

  // Both ends are anchored: the strain relief on the keyboard and the RP14 hood end wall.
  assert.ok(gapToBoot < 0.02, `keyboard cord starts ${(gapToBoot * 1000).toFixed(1)} mm off the strain relief`);
  assert.ok(gapToExit < 0.02, `keyboard cord stops ${(gapToExit * 1000).toFixed(1)} mm short of the RP14 cord exit`);

  // The rear strain relief is on the keyboard rear wall, not on its top deck.
  const bootLocal = bootWorld.clone().applyMatrix4(toKeyboard);
  assert.ok(
    bootLocal.z < -KB_D / 2,
    `keyboard cord exit is not on the rear wall: z=${bootLocal.z.toFixed(4)}`,
  );
  assert.ok(
    Math.abs(bootLocal.x - KEYBOARD_CORD_EXIT_X) < 1e-6,
    `keyboard cord exit drifted: x=${bootLocal.x.toFixed(4)}`,
  );

  asm.dispose();
});
