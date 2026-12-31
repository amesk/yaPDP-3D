import assert from 'node:assert/strict';
import test from 'node:test';
import type * as THREE_TYPES from 'three';

/**
 * Regression test for the VT100 front badge backplate. The "[digital] VT100"
 * badge is one textured panel seated on the tan front slope; its backplate must
 * stay matte black so it does not pick up the same room gloss as the CRT glass.
 * The stub answers the texture helpers (getImageData) the terminal builds.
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
const { buildVT100Terminal } = await import('../src/vt100/vt100Geometry');

test('the VT100 badge backplate is matte black and non-reflective', () => {
  const screenCanvas = {
    width: 512,
    height: 384,
    getContext: () => ({}) as unknown,
  } as unknown as HTMLCanvasElement;
  const terminal = buildVT100Terminal(screenCanvas, 4);

  let badge: THREE_TYPES.Mesh | null = null;
  const materials = new Map<string, THREE_TYPES.MeshStandardMaterial>();
  terminal.root.traverse((obj) => {
    if (obj.name === 'Chassis_Digital_Badge') badge = obj as THREE_TYPES.Mesh;
    const mesh = obj as THREE_TYPES.Mesh;
    const mat = mesh.material as THREE_TYPES.MeshStandardMaterial | undefined;
    if (mat && typeof mat.name === 'string') materials.set(mat.name, mat);
  });

  assert.ok(badge, 'missing Chassis_Digital_Badge');
  const badgeMat = (badge as THREE_TYPES.Mesh).material as THREE_TYPES.MeshStandardMaterial;
  assert.equal(badgeMat.name, 'DEC_Front_Badge');
  assert.equal(badgeMat.roughness, 1, 'badge backplate must be fully rough');
  assert.equal(badgeMat.metalness, 0, 'badge backplate must not be metallic');
  assert.equal(badgeMat.envMapIntensity, 0, 'badge backplate must ignore environment reflections');
  assert.ok(badgeMat.map, 'badge lettering texture must stay mapped and visible');

  // The rest of the enclosure keeps its original satin finish.
  const tan = materials.get('DEC_VT100_Tan_ABS');
  assert.ok(tan, 'missing DEC_VT100_Tan_ABS');
  assert.equal(tan.roughness, 0.56, 'tan shell finish must stay unchanged');
  assert.equal(tan.metalness, 0.02, 'tan shell metalness must stay unchanged');
  const hood = materials.get('DEC_Dark_Umber_Hood');
  assert.ok(hood, 'missing DEC_Dark_Umber_Hood');
  assert.equal(hood.roughness, 0.3, 'dark hood finish must stay unchanged');

  terminal.dispose();
});
