import assert from 'node:assert/strict';
import test from 'node:test';
import type * as THREE_TYPES from 'three';

/**
 * Double-click part picking regression tests. The rules map named geometry
 * groups to camera views, so the test checks both the rule table (with stub
 * nodes) and the real PDP-11 rack geometry (group names must exist inside the
 * built suite, otherwise a double-click silently falls back to the overview).
 * The rack builder paints canvas textures, hence the 2D context stub.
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

function stubNode(name: string, parent: StubNode | null = null): StubNode {
  const node: StubNode = { name, parent };
  return node;
}

interface StubNode {
  name: string;
  parent: StubNode | null;
}

installCanvasStub();
const { buildPDP11RackSuite } = await import('../src/pdp11/rackGeometry');
const { resolvePartView } = await import('../src/scene/views/partViews');
const { VIEW_REGISTRY } = await import('../src/scene/views/registry');

const rackSuite = buildPDP11RackSuite(4, false);
const rackRoot = rackSuite.root as THREE_TYPES.Object3D;

/** Collects every node of the built suite once, so lookups stay cheap. */
const suiteNodes: THREE_TYPES.Object3D[] = [];
rackRoot.traverse((obj) => suiteNodes.push(obj));

function findNode(name: string): THREE_TYPES.Object3D {
  const found = suiteNodes.find((obj) => obj.name === name);
  assert.ok(found, `missing PDP-11 rack geometry node ${name}`);
  return found as THREE_TYPES.Object3D;
}

/** Deepest mesh descendant of a node, i.e. what the raycaster would report. */
function pickableMesh(node: THREE_TYPES.Object3D): THREE_TYPES.Object3D {
  const meshes: THREE_TYPES.Object3D[] = [];
  node.traverse((obj) => {
    if ((obj as THREE_TYPES.Mesh).isMesh) meshes.push(obj);
  });
  assert.ok(meshes.length > 0, `${node.name} has no mesh to pick`);
  return meshes[meshes.length - 1];
}

test('pdp11 double-click rules cover the four equipment close-ups and the panel', () => {
  const expectations: Array<[string, string]> = [
    ['PDP11_70_FrontPanel', 'pdp11.panel'],
    ['RP06_Drive_0', 'pdp11.rp06Left'],
    ['PTR11_PTP11_PaperTape', 'pdp11.ptr11'],
    ['RA81_Drive_0', 'pdp11.ra81'],
    ['RK05_Drive_0', 'pdp11.rk05'],
    ['RK05_Drive_1', 'pdp11.rk05'],
  ];
  for (const [name, view] of expectations) {
    const root = stubNode('PDP11_70_Suite');
    const group = stubNode(name, root);
    const mesh = stubNode('', group);
    assert.equal(resolvePartView('pdp11', mesh, root), view, `wrong view for ${name}`);
  }
});

test('pdp11 double-click ignores the right RP06 and unnamed racks', () => {
  const root = stubNode('PDP11_70_Suite');
  const rightRp06 = stubNode('RP06_Drive_1', root);
  const mesh = stubNode('', rightRp06);
  assert.equal(resolvePartView('pdp11', mesh, root), undefined);
  const te16 = stubNode('TE16_Magtape_Drive', root);
  assert.equal(resolvePartView('pdp11', stubNode('', te16), root), undefined);
});

test('pdp11 part views open the matching device views', () => {
  const fitViews = ['pdp11.rp06Left', 'pdp11.ptr11', 'pdp11.ra81', 'pdp11.rk05'] as const;
  for (const viewId of fitViews) {
    const def = VIEW_REGISTRY[viewId];
    assert.ok(def, `missing view ${viewId}`);
    assert.equal(def.group, 'pdp11');
    if (def.camera.kind !== 'localFit') {
      assert.fail(`${viewId} must be a fitted device close-up`);
    }
    assert.equal(def.camera.device, 'pdp11');
  }
  const panel = VIEW_REGISTRY['pdp11.panel'];
  assert.equal(panel.group, 'pdp11');
  if (panel.camera.kind !== 'local') {
    assert.fail('pdp11.panel must stay a local preset camera');
  }
  assert.equal(panel.camera.device, 'pdp11');
});

test('rack geometry keeps the named groups the double-click rules rely on', () => {
  const expectations: Array<[string, string]> = [
    ['RP06_Drive_0', 'pdp11.rp06Left'],
    ['PTR11_PTP11_PaperTape', 'pdp11.ptr11'],
    ['RA81_Drive_0', 'pdp11.ra81'],
    ['RK05_Drive_0', 'pdp11.rk05'],
    ['RK05_Drive_1', 'pdp11.rk05'],
  ];
  for (const [name, view] of expectations) {
    const node = findNode(name);
    assert.equal(
      resolvePartView('pdp11', pickableMesh(node), rackRoot),
      view,
      `double-click on ${name} must open ${view}`,
    );
  }
});

test('PTR11 and RA81 share the aux bay but resolve to different views', () => {
  const ptr11 = findNode('PTR11_PTP11_PaperTape');
  const ra81 = findNode('RA81_Drive_0');
  assert.equal(ptr11.parent, ra81.parent, 'both faceplates live in the same bay');
  assert.equal(resolvePartView('pdp11', pickableMesh(ptr11), rackRoot), 'pdp11.ptr11');
  assert.equal(resolvePartView('pdp11', pickableMesh(ra81), rackRoot), 'pdp11.ra81');
});

test('a mesh nested under the panel still resolves to the panel view', () => {
  const root = stubNode('PDP11_70_Suite');
  const panel = stubNode('PDP11_70_FrontPanel', root);
  const hit = stubNode('', stubNode('', panel));
  assert.equal(resolvePartView('pdp11', hit, root), 'pdp11.panel');
});
