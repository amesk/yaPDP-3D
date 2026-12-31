import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3 } from 'three';
import type * as THREE_TYPES from 'three';

/**
 * Regression test for the Model 33 ASR typing cover finish.
 *
 * Teletype built the Model 33 in a single cabinet enamel, so the upper typing
 * cover (the hood around the smoked platen window) belongs to the same paint as
 * the housing. The model once carried a separate pale cream material for that
 * cover, which read as a different colour under every light. The cover must
 * keep sharing the housing material, while the moulded platen knob stays the
 * lighter bare plastic it always was.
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

/** CIE L* of a three.js colour, so finish differences can be compared perceptually. */
function lstar(color: THREE_TYPES.Color): number {
  const y = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
  return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
}

installCanvasStub();
const { buildASR33Teletype } = await import('../src/asr33/asr33Geometry');

test('the Model 33 ASR typing cover shares the housing putty enamel', () => {
  const canvas = {
    width: 512,
    height: 256,
    getContext: () => ({}) as unknown,
  } as unknown as HTMLCanvasElement;
  const assembly = buildASR33Teletype(canvas, canvas, canvas, 4);

  let coverGroup: THREE_TYPES.Object3D | null = null;
  let housing: THREE_TYPES.Mesh | null = null;
  const materials = new Map<string, THREE_TYPES.MeshStandardMaterial>();
  assembly.root.traverse((obj) => {
    if (obj.name === 'ASR33_Cream_Typing_Cover') coverGroup = obj;
    if (obj.name === 'Housing_Right_Wedge_Wing') housing = obj as THREE_TYPES.Mesh;
    const mat = (obj as THREE_TYPES.Mesh).material as THREE_TYPES.MeshStandardMaterial | undefined;
    if (mat && typeof mat.name === 'string') materials.set(mat.name, mat);
  });

  assert.ok(coverGroup, 'missing ASR33_Cream_Typing_Cover group');
  assert.ok(housing, 'missing Housing_Right_Wedge_Wing');

  // The cover carries no cream paint of its own.
  assert.equal(
    materials.has('Teletype_Cream_Upper_Cover'),
    false,
    'the typing cover must not keep a separate cream material',
  );

  const bodyMat = (housing as THREE_TYPES.Mesh).material as THREE_TYPES.MeshStandardMaterial;
  assert.equal(bodyMat.name, 'Teletype_Olive_Beige_Body');

  // The single moulded cover shell is painted with the body material.
  let paintedCoverMeshes = 0;
  (coverGroup as THREE_TYPES.Object3D).traverse((obj) => {
    const mesh = obj as THREE_TYPES.Mesh;
    if (mesh.material === bodyMat) paintedCoverMeshes++;
  });
  assert.equal(
    paintedCoverMeshes,
    1,
    'the moulded cover shell must share the housing material',
  );

  // The moulded platen knob stays noticeably lighter than the cabinet paint.
  const knob = materials.get('Platen_Advance_Knob_Cream');
  assert.ok(knob, 'missing Platen_Advance_Knob_Cream');
  assert.ok(
    lstar(knob.color) - lstar(bodyMat.color) >= 20,
    'the platen knob must stay clearly lighter than the cabinet paint',
  );

  assembly.dispose();
});

test('the Model 33 ASR typing cover is one moulded shell with a flush window', () => {
  const canvas = {
    width: 512,
    height: 256,
    getContext: () => ({}) as unknown,
  } as unknown as HTMLCanvasElement;
  const assembly = buildASR33Teletype(canvas, canvas, canvas, 4);
  assembly.root.updateMatrixWorld(true);

  const cover = assembly.root.getObjectByName('ASR33_Cream_Typing_Cover');
  assert.ok(cover, 'missing ASR33_Cream_Typing_Cover group');

  let pane: THREE_TYPES.Mesh | null = null;
  let shell: THREE_TYPES.Mesh | null = null;
  const darkOverlays: THREE_TYPES.Mesh[] = [];
  cover.traverse((obj) => {
    const mesh = obj as THREE_TYPES.Mesh;
    const mat = mesh.material as THREE_TYPES.MeshStandardMaterial | undefined;
    if (mat?.name === 'Typing_Cover_Smoked_Window') pane = mesh;
    if (mat?.name === 'Teletype_Olive_Beige_Body') shell = mesh;
    if (mat?.name === 'Internal_Mechanism_Dark') darkOverlays.push(mesh);
  });

  assert.ok(pane, 'missing the smoked typing window');
  assert.ok(shell, 'missing the moulded cover shell');

  const paneBox = new Box3().setFromObject(pane as THREE_TYPES.Mesh);
  const shellBox = new Box3().setFromObject(shell as THREE_TYPES.Mesh);

  // The flat top of the shell is the window plane, so nothing rises above it.
  assert.ok(
    Math.abs(shellBox.max.y - paneBox.max.y) <= 0.001,
    `cover top ${shellBox.max.y.toFixed(4)} is not flush with the window top ${paneBox.max.y.toFixed(4)}`,
  );

  // The flanks roll down to the deck on both sides instead of ending in raised cheeks.
  assert.ok(shellBox.min.y <= 0.782, 'the cover flanks must roll down to the deck');
  assert.ok(
    shellBox.min.x < paneBox.min.x - 0.03 && shellBox.max.x > paneBox.max.x + 0.03,
    'the cover must be wider than the window so both flanks exist',
  );

  // A rounded shoulder needs a real tessellation and a gradual fall, not a slab.
  const position = (shell as THREE_TYPES.Mesh).geometry.getAttribute('position');
  assert.ok(position.count > 300, 'the cover shell must be smoothly tessellated');
  let midwayVerts = 0;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    if (y > 0.82 && y < 0.87) midwayVerts++;
  }
  assert.ok(midwayVerts >= 40, 'the cover shoulders must roll gradually into the top');

  // The dark gasket line stays under the flush surface, never above it.
  for (const mesh of darkOverlays) {
    const box = new Box3().setFromObject(mesh);
    assert.ok(
      box.max.y <= paneBox.max.y + 0.001,
      `a dark bezel element protrudes ${(box.max.y - paneBox.max.y).toFixed(4)} m above the cover top`,
    );
  }

  assembly.dispose();
});

test('the Model 33 ASR platen knob shaft enters the cover flank', () => {
  const canvas = {
    width: 512,
    height: 256,
    getContext: () => ({}) as unknown,
  } as unknown as HTMLCanvasElement;
  const assembly = buildASR33Teletype(canvas, canvas, canvas, 4);
  assembly.root.updateMatrixWorld(true);

  const cover = assembly.root.getObjectByName('ASR33_Cream_Typing_Cover');
  assert.ok(cover, 'missing ASR33_Cream_Typing_Cover group');
  let shell: THREE_TYPES.Mesh | null = null;
  cover.traverse((obj) => {
    const mesh = obj as THREE_TYPES.Mesh;
    const mat = mesh.material as THREE_TYPES.MeshStandardMaterial | undefined;
    if (mat?.name === 'Teletype_Olive_Beige_Body') shell = mesh;
  });
  assert.ok(shell, 'missing the moulded cover shell');

  const knob = assembly.root.getObjectByName('Manual_Platen_Knob');
  assert.ok(knob, 'missing Manual_Platen_Knob');
  const knobParts = ((knob as THREE_TYPES.Object3D).children as THREE_TYPES.Mesh[]).filter(
    (child) => child.isMesh,
  );
  assert.ok(knobParts.length > 0, 'the platen knob has no meshes');
  // The shaft is the knob part reaching furthest into the machine.
  const shaft = knobParts.reduce((best, part) =>
    new Box3().setFromObject(part).max.x > new Box3().setFromObject(best).max.x ? part : best,
  );
  const shaftBox = new Box3().setFromObject(shaft);
  const knobY = (shaftBox.min.y + shaftBox.max.y) / 2;

  // Leftmost cover point at the knob height: the flank the shaft must bury itself in.
  const position = (shell as THREE_TYPES.Mesh).geometry.getAttribute('position');
  let flankX = Infinity;
  for (let i = 0; i < position.count; i++) {
    if (Math.abs(position.getY(i) - knobY) > 0.012) continue;
    flankX = Math.min(flankX, position.getX(i));
  }
  assert.ok(Number.isFinite(flankX), 'no cover vertices found at the knob height');
  assert.ok(
    shaftBox.max.x > flankX + 0.001,
    `the platen knob shaft ends at x=${shaftBox.max.x.toFixed(4)} but the cover flank is at x=${flankX.toFixed(4)}`,
  );

  assembly.dispose();
});

test('the Teletype emblem sits low on the front brow facing the operator', () => {
  const canvas = {
    width: 512,
    height: 256,
    getContext: () => ({}) as unknown,
  } as unknown as HTMLCanvasElement;
  const assembly = buildASR33Teletype(canvas, canvas, canvas, 4);
  assembly.root.updateMatrixWorld(true);

  const logo = assembly.root.getObjectByName('Teletype_TT_Logo');
  assert.ok(logo, 'missing Teletype_TT_Logo');
  const box = new Box3().setFromObject(logo as THREE_TYPES.Object3D);

  // The emblem sits below the flat top and well forward on the front brow.
  assert.ok(box.max.y < 0.885, `emblem reaches the cover top plane (y=${box.max.y.toFixed(4)})`);
  assert.ok(box.min.z > 0.03, `emblem sits too far back (z=${box.min.z.toFixed(4)})`);

  // It looks at the operator standing in front (+Z), while still tilting up.
  const normal = (logo as THREE_TYPES.Mesh).geometry.getAttribute('normal');
  let sumY = 0;
  let sumZ = 0;
  for (let i = 0; i < normal.count; i++) {
    sumY += normal.getY(i);
    sumZ += normal.getZ(i);
  }
  const meanY = sumY / normal.count;
  const meanZ = sumZ / normal.count;
  assert.ok(meanZ > 0.5, `emblem faces away from the operator (mean z=${meanZ.toFixed(3)})`);
  assert.ok(meanY > 0.2, `emblem should still lean upward (mean y=${meanY.toFixed(3)})`);

  assembly.dispose();
});
