import assert from 'node:assert/strict';
import test from 'node:test';
import { BackSide, Box3, DoubleSide, Matrix4, Vector3 } from 'three';
import type * as THREE_TYPES from 'three';

/**
 * Regression tests for the LP11 paper path. The lower feed sheet and the rear output
 * drape are part of the continuous fanfold, so they must scroll with the printed web,
 * the rear drape must carry the same printed sheet down to the basket, and the seam
 * between the web and the drape at the crest must read as one smooth bend.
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
const { buildLP11Printer } = await import('../src/lp11/lp11Geometry');
const { PAPER_WEB_LINES, PRINT_HEAD_LINE_OFFSET } = await import('../src/lp11/paperRenderer');

const paperCanvas = {
  width: 2048,
  height: 1536,
  getContext: () => ({}) as unknown,
} as unknown as HTMLCanvasElement;

/** Sorted instance translation heights, which is the row position along the sheet. */
function readHeights(mesh: THREE_TYPES.InstancedMesh): number[] {
  const m = new Matrix4();
  const heights: number[] = [];
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    heights.push(Number(m.elements[13].toFixed(6)));
  }
  return heights.sort((a, b) => a - b);
}

/** Heights of the instances that are actually shown along a sheet. */
function activeHeights(mesh: THREE_TYPES.InstancedMesh): number[] {
  const m = new Matrix4();
  const heights: number[] = [];
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    if (m.elements[0] < 0.5) continue; // zero-scaled rows are parked off the sheet
    heights.push(Number(m.elements[13].toFixed(6)));
  }
  return heights.sort((a, b) => a - b);
}

function findMesh(root: THREE_TYPES.Object3D, name: string): THREE_TYPES.InstancedMesh {
  const found = root.getObjectByName(name);
  assert.ok(found, `missing ${name}`);
  return found as THREE_TYPES.InstancedMesh;
}

/** Row-to-row direction of a paper sheet mesh (two vertices per row). */
function rowVector(mesh: THREE_TYPES.Mesh, row: number): Vector3 {
  const pos = mesh.geometry.getAttribute('position');
  const a = new Vector3(pos.getX(row * 2), pos.getY(row * 2), pos.getZ(row * 2));
  const b = new Vector3(pos.getX(row * 2 + 2), pos.getY(row * 2 + 2), pos.getZ(row * 2 + 2));
  return b.sub(a);
}

/** Row-to-row tangent of a paper sheet mesh (two vertices per row). */
function rowTangent(mesh: THREE_TYPES.Mesh, row: number): Vector3 {
  return rowVector(mesh, row).normalize();
}

/** Length of the row-to-row chord of a paper sheet mesh. */
function rowChordLength(mesh: THREE_TYPES.Mesh, row: number): number {
  return rowVector(mesh, row).length();
}

test('the LP11 lower feed sheet scrolls its stripes and tractor holes with the paper', () => {
  const assembly = buildLP11Printer(paperCanvas, 'green-bar', 4);
  const { root } = assembly;

  const stripes = findMesh(root, 'LP11_Pedestal_Cabinet_Stripe_Bands');
  const rims = findMesh(root, 'LP11_Pedestal_Cabinet_Tractor_Hole_Rims');

  assembly.setPaperScroll(0);
  const stripesAtRest = readHeights(stripes);
  const holesAtRest = readHeights(rims);

  // Half a line into the feed both patterns have visibly moved along the sheet.
  assembly.setPaperScroll(0.5);
  assert.notDeepEqual(
    readHeights(stripes),
    stripesAtRest,
    'stripe rows must travel with the paper feed',
  );
  assert.notDeepEqual(
    readHeights(rims),
    holesAtRest,
    'tractor pin holes must travel with the paper feed',
  );

  // One full line later the uniform pin-hole grid lands back on itself, and two lines
  // later the alternating stripe band repeats exactly: the loop is seamless.
  assembly.setPaperScroll(1);
  assert.deepEqual(
    readHeights(rims),
    holesAtRest,
    'the pin-hole grid must loop cleanly after one line',
  );
  assembly.setPaperScroll(2);
  assert.deepEqual(
    readHeights(stripes),
    stripesAtRest,
    'the striped band must loop cleanly after two lines',
  );

  assembly.dispose();
});

test('the LP11 form perforation climbs the lower feed sheet bottom-up', () => {
  const assembly = buildLP11Printer(paperCanvas, 'green-bar', 4);
  const feedPerf = findMesh(assembly.root, 'LP11_Pedestal_Cabinet_Form_Perforations');

  // The sheet separator enters the feed web at the tray and rises towards the slot.
  assembly.setPaperScroll(20);
  const feedAt20 = activeHeights(feedPerf);
  assert.equal(feedAt20.length, 1, 'one form perforation must cross the feed sheet');
  assembly.setPaperScroll(21);
  const feedAt21 = activeHeights(feedPerf);
  assert.equal(feedAt21.length, 1, 'the perforation must stay on the sheet');
  assert.ok(feedAt21[0] > feedAt20[0], 'the feed perforation must travel bottom-up');

  // One full 66-line form later it is back where it started.
  assembly.setPaperScroll(86);
  assert.deepEqual(activeHeights(feedPerf), feedAt20, 'the feed perforation must repeat every form');

  assembly.dispose();
});

test('the LP11 output drape lands on top of the growing output stack', () => {
  const assembly = buildLP11Printer(paperCanvas, 'green-bar', 4);
  const drape = assembly.root.getObjectByName('Paper_Output_Drape_Web');
  assert.ok(drape, 'missing Paper_Output_Drape_Web');
  const pos = (drape as THREE_TYPES.Mesh).geometry.getAttribute('position');
  const endY = () => pos.getY(pos.count - 1);

  assembly.setOutputStackPages(1);
  const low = endY();
  assembly.setOutputStackPages(18);
  const high = endY();
  assert.ok(
    high > low + 0.08,
    `the drape landing point must climb with the stack (${low.toFixed(4)} -> ${high.toFixed(4)})`,
  );

  // The landing point keeps resting on the stack's top surface.
  assembly.root.updateMatrixWorld(true);
  const stripes = findMesh(assembly.root, 'Paper_Output_Stack_Stripes');
  const m = new Matrix4();
  stripes.getMatrixAt(0, m);
  const stackTopY = new Vector3().setFromMatrixPosition(m).applyMatrix4(stripes.matrixWorld).y;
  assert.ok(
    Math.abs(high - stackTopY) < 0.02,
    `drape ends at ${high.toFixed(4)} while the stack top sits at ${stackTopY.toFixed(4)}`,
  );
  const stackBox = new Box3().setFromObject(assembly.root.getObjectByName('Paper_Output_Stack')!);
  assert.ok(high >= stackBox.min.y && high <= stackBox.max.y);

  assembly.dispose();
});

test('the LP11 rear drape carries the live printed paper canvas', () => {
  const assembly = buildLP11Printer(paperCanvas, 'green-bar', 4);
  const drape = assembly.root.getObjectByName('Paper_Output_Drape_Web') as THREE_TYPES.Mesh | null;
  assert.ok(drape, 'missing Paper_Output_Drape_Web');

  const mat = drape.material as THREE_TYPES.MeshStandardMaterial;
  assert.equal(mat.name, 'LP11_Fanfold_Paper_Drape');
  assert.ok(mat.map, 'the drape must be textured with the live paper canvas');
  assert.ok(
    assembly.outputPaperSpan > PAPER_WEB_LINES,
    `the drape covers ${assembly.outputPaperSpan} rows, more than the ${PAPER_WEB_LINES} row web`,
  );

  // Crest alignment: the drape sheet's row 0 sits at v = 0, which the renderer paints on
  // its canvas bottom row, and that row must carry exactly the paper line the print web
  // paints on its own top edge so the print continues across the seam.
  const crestFromDrape = assembly.outputPaperScrollOffset + PRINT_HEAD_LINE_OFFSET;
  const crestFromWeb = PRINT_HEAD_LINE_OFFSET - PAPER_WEB_LINES;
  assert.equal(crestFromDrape, crestFromWeb, 'the printed rows must line up at the crest');

  assembly.dispose();
});

test('the LP11 paper surfaces stay solid from both sides', () => {
  const assembly = buildLP11Printer(paperCanvas, 'green-bar', 4);
  const web = assembly.root.getObjectByName('Paper_Web') as THREE_TYPES.Mesh | null;
  const feed = assembly.root.getObjectByName('Paper_Lower_Feed_Web') as THREE_TYPES.Mesh | null;
  const drape = assembly.root.getObjectByName('Paper_Output_Drape_Web') as THREE_TYPES.Mesh | null;
  const drapeBack = assembly.root.getObjectByName('Paper_Output_Drape_Back') as THREE_TYPES.Mesh | null;

  assert.ok(web, 'missing Paper_Web');
  assert.ok(feed, 'missing Paper_Lower_Feed_Web');
  assert.ok(drape, 'missing Paper_Output_Drape_Web');
  assert.equal(
    (web.material as THREE_TYPES.MeshStandardMaterial).side,
    DoubleSide,
    'the printed web must not vanish from behind',
  );
  assert.equal(
    (feed.material as THREE_TYPES.MeshStandardMaterial).side,
    DoubleSide,
    'the lower feed sheet must not vanish from behind',
  );

  // The printed drape face is single-sided on purpose, so it needs a blank back face.
  assert.ok(drapeBack, 'the drape needs a blank back face so it never disappears');
  const frontMat = drape.material as THREE_TYPES.MeshStandardMaterial;
  const backMat = drapeBack.material as THREE_TYPES.MeshStandardMaterial;
  assert.ok(frontMat.map, 'the printed drape face must carry the live paper canvas');
  assert.equal(backMat.side, BackSide, 'the drape back face must be rendered from behind only');
  assert.equal(backMat.map, null, 'the back of the sheet must stay blank paper');
  assert.equal(drapeBack.geometry, drape.geometry, 'both drape faces share one sheet geometry');

  assembly.dispose();
});

test('the LP11 paper path crosses the crest seam without a visible kink', () => {
  const assembly = buildLP11Printer(paperCanvas, 'green-bar', 4);
  const web = assembly.root.getObjectByName('Paper_Web') as THREE_TYPES.Mesh | null;
  const drape = assembly.root.getObjectByName('Paper_Output_Drape_Web') as THREE_TYPES.Mesh | null;
  assert.ok(web, 'missing Paper_Web');
  assert.ok(drape, 'missing Paper_Output_Drape_Web');

  const webRows = Math.floor(web.geometry.getAttribute('position').count / 2);
  const webTangent = rowTangent(web, webRows - 2); // last segment arriving at the crest
  const drapeTangent = rowTangent(drape, 0); // first segment leaving the crest

  // The crest is a 45 mm arc, so two chords meeting at the apex legitimately differ by
  // half of each chord's arc. Anything beyond that is a real fold at the seam.
  const CREST_R = 0.045;
  const webChord = rowChordLength(web, webRows - 2);
  const drapeChord = rowChordLength(drape, 0);
  const allowedRad = (webChord + drapeChord) / (2 * CREST_R) + (2 * Math.PI) / 180;
  const angleRad = Math.acos(Math.min(1, webTangent.dot(drapeTangent)));
  assert.ok(
    angleRad <= allowedRad,
    `the sheet kinks at the crest seam: ${((angleRad * 180) / Math.PI).toFixed(1)} deg against ` +
      `${((allowedRad * 180) / Math.PI).toFixed(1)} deg allowed`,
  );

  assembly.dispose();
});
