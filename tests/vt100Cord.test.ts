import assert from 'node:assert/strict';
import test from 'node:test';
import type * as THREE_TYPES from 'three';

/**
 * Regression test for the VT100 keyboard cord. The coiled cord is routed by a
 * hand-placed spine, so an edit there can push it back inside the shell. The
 * stub has to answer the texture helpers (getImageData) the terminal builds.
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
    createElement: () => ({ width: 0, height: 0, getContext: () => context }),
  };
}

installCanvasStub();
const THREE = await import('three');
const { buildVT100Terminal } = await import('../src/vt100/vt100Geometry');

type Box = { name: string; min: [number, number, number]; max: [number, number, number] };

// Shell volumes in chassis-local metres, bevel included. The rear I/O door is
// deliberately absent: the cord is supposed to end in the keyboard jack there.
const SHELL_BOXES: Box[] = [
  { name: 'lower base', min: [-0.229, 0.005, -0.179], max: [0.229, 0.113, 0.155] },
  { name: 'upper shell', min: [-0.228, 0.108, -0.18], max: [0.228, 0.366, 0.06] },
];

test('the VT100 keyboard cord stays outside the shell volume', () => {
  const screenCanvas = {
    width: 512,
    height: 384,
    getContext: () => ({}) as unknown,
  } as unknown as HTMLCanvasElement;
  const terminal = buildVT100Terminal(screenCanvas, 4);
  terminal.root.updateMatrixWorld(true);

  let cord: THREE_TYPES.Mesh | null = null;
  let seam: THREE_TYPES.Mesh | null = null;
  terminal.root.traverse((obj) => {
    if (obj.name === 'Keyboard_Coiled_Cord') cord = obj as THREE_TYPES.Mesh;
    if (obj.name === 'Chassis_Parting_Seam') seam = obj as THREE_TYPES.Mesh;
  });
  assert.ok(cord, 'missing Keyboard_Coiled_Cord');
  assert.ok(seam, 'missing Chassis_Parting_Seam');

  // The seam is a child of the chassis group, so its parent supplies the frame
  // the shell boxes are expressed in.
  const toChassis = (seam as THREE_TYPES.Mesh).parent!.matrixWorld.clone().invert();
  const position = (cord as THREE_TYPES.Mesh).geometry.getAttribute('position') as THREE_TYPES.BufferAttribute;
  const v = new THREE.Vector3();

  for (const box of SHELL_BOXES) {
    for (let i = 0; i < position.count; i += 1) {
      v.fromBufferAttribute(position, i)
        .applyMatrix4((cord as THREE_TYPES.Mesh).matrixWorld)
        .applyMatrix4(toChassis);
      const depth = Math.min(
        v.x - box.min[0],
        box.max[0] - v.x,
        v.y - box.min[1],
        box.max[1] - v.y,
        v.z - box.min[2],
        box.max[2] - v.z,
      );
      assert.ok(
        depth <= 0,
        `${box.name}: cord vertex ${i} sits ${(depth * 1000).toFixed(1)} mm inside at (${v.x.toFixed(3)}, ${v.y.toFixed(3)}, ${v.z.toFixed(3)})`,
      );
    }
  }

  terminal.dispose();
});
