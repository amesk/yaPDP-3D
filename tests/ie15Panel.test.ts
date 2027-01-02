import assert from 'node:assert/strict';
import test from 'node:test';
import type * as THREE_TYPES from 'three';

/**
 * Regression tests for the Elektronika 15IE-00-013 electronics unit front panel.
 *
 * The matte black front panel and everything bolted to it (screws, the "СЕТЬ" badge
 * and the red power button) used to reach past the rounded olive shell, which showed
 * up as black "tails" in the corners of the casing and as a step in the parting seam
 * of the two half-shells. The whole front-panel assembly now has to stay behind the
 * shell front rim plane and inside the rounded silhouette, while the power button
 * still reads as a button in both of its states.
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
const { BASE_CENTER_Z, BASE_D, BASE_FEET_H, BASE_H, BASE_W, buildIE15Terminal } = await import(
  '../src/ie15/ie15Geometry'
);

/** Rounded corner radius of the base half-shells (mirrors buildBaseHalfShell). */
const SHELL_CORNER_R = 0.018;
/** Shell front rim plane — the front-most surface of the whole electronics unit. */
const RIM_Z = BASE_CENTER_Z + BASE_D / 2;

/** Signed distance outside the base shell silhouette, in metres (0 = on the skin). */
function outsideShellSilhouette(x: number, y: number, midY: number): number {
  const halfW = BASE_W / 2;
  const halfH = BASE_H / 2;
  const dx = Math.abs(x) - (halfW - SHELL_CORNER_R);
  const dy = Math.abs(y - midY) - (halfH - SHELL_CORNER_R);
  if (dx <= 0 || dy <= 0) {
    return Math.max(Math.abs(x) - halfW, Math.abs(y - midY) - halfH);
  }
  return Math.hypot(dx, dy) - SHELL_CORNER_R;
}

function buildBaseUnit() {
  const stubCanvas = {
    width: 1024,
    height: 512,
    getContext: () => ({}) as unknown,
  } as unknown as HTMLCanvasElement;
  const asm = buildIE15Terminal(stubCanvas, 1);
  asm.root.updateMatrixWorld(true);
  const base = asm.root.getObjectByName('IE15_Base_Unit');
  assert.ok(base, 'missing IE15_Base_Unit');
  return { asm, base };
}

test('15IE-00-013 front panel assembly stays behind the shell rim plane', () => {
  const { asm, base } = buildBaseUnit();
  const midY = BASE_FEET_H + BASE_H / 2;
  const v = new THREE.Vector3();
  let checked = 0;

  base.traverse((o: THREE_TYPES.Object3D) => {
    const mesh = o as THREE_TYPES.Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry?.getAttribute('position');
    if (!pos) return;
    checked += 1;
    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos as THREE_TYPES.BufferAttribute, i).applyMatrix4(mesh.matrixWorld);
      assert.ok(
        v.z <= RIM_Z + 1e-6,
        `${mesh.name || '(unnamed)'} stands ${((v.z - RIM_Z) * 1000).toFixed(2)} mm proud of the shell rim at (${v.x.toFixed(3)}, ${v.y.toFixed(3)})`,
      );
      // Nothing in the front band may fall outside the rounded casing silhouette either,
      // otherwise a dark corner would peek past the rolled olive rim again.
      if (v.z > RIM_Z - 0.02) {
        const out = outsideShellSilhouette(v.x, v.y, midY);
        assert.ok(
          out <= 1e-5,
          `${mesh.name || '(unnamed)'} pokes ${(out * 1000).toFixed(2)} mm outside the casing silhouette at (${v.x.toFixed(3)}, ${v.y.toFixed(3)})`,
        );
      }
    }
  });

  assert.ok(checked > 10, `expected the base unit to be built from many meshes, got ${checked}`);
  asm.dispose();
});

test('15IE-00-013 recessed faceplate, badge and power button keep their depth order', () => {
  const { asm, base } = buildBaseUnit();
  const panel = base.getObjectByName('Base_Unit_Front_Panel') as THREE_TYPES.Mesh | undefined;
  const core = base.getObjectByName('Base_Unit_Core') as THREE_TYPES.Mesh | undefined;
  const badge = base.getObjectByName('IE15_Power_Badge') as THREE_TYPES.Mesh | undefined;
  const button = asm.powerButton.mesh;
  assert.ok(panel, 'missing Base_Unit_Front_Panel');
  assert.ok(core, 'missing Base_Unit_Core');
  assert.ok(badge, 'missing IE15_Power_Badge');

  const frontOf = (mesh: THREE_TYPES.Mesh): number => {
    mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox;
    assert.ok(box, 'geometry has no bounding box');
    return box.max.z + mesh.position.z;
  };

  const panelFaceZ = frontOf(panel);
  const coreFaceZ = frontOf(core);
  const badgeFaceZ = frontOf(badge);
  button.geometry.computeBoundingBox();
  const buttonBox = button.geometry.boundingBox;
  assert.ok(buttonBox, 'power button geometry has no bounding box');
  const buttonDepth = buttonBox.max.z - buttonBox.min.z;
  const buttonRestFaceZ = asm.powerButton.restZ + buttonDepth / 2;
  const buttonLatchedFaceZ = buttonRestFaceZ - asm.powerButton.travel;

  // The dark core must stop behind the faceplate, otherwise the two dark surfaces z-fight
  // in the ring the shell opening leaves around the plate.
  assert.ok(coreFaceZ < panelFaceZ, `core front ${coreFaceZ.toFixed(4)} must clear the plate ${panelFaceZ.toFixed(4)}`);
  // Everything sits inside the shell opening, so the olive rim is the only surface on the
  // front plane and the seam between the two half-shells stays flat.
  assert.ok(panelFaceZ < RIM_Z, `faceplate ${panelFaceZ.toFixed(4)} must be recessed behind the rim ${RIM_Z.toFixed(4)}`);
  assert.ok(badgeFaceZ < RIM_Z, `badge ${badgeFaceZ.toFixed(4)} must stay behind the rim ${RIM_Z.toFixed(4)}`);
  assert.ok(buttonRestFaceZ <= RIM_Z - 0.0005, `released power button ${buttonRestFaceZ.toFixed(4)} breaks the rim silhouette`);
  // The button has to stay readable: proud of the badge both released and latched.
  assert.ok(buttonRestFaceZ > badgeFaceZ + 0.002, 'released power button must stand proud of the badge');
  assert.ok(buttonLatchedFaceZ > badgeFaceZ + 0.0002, 'latched power button must still stand proud of the badge');

  asm.dispose();
});
