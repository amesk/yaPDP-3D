import assert from 'node:assert/strict';
import test from 'node:test';
import type * as THREE_TYPES from 'three';
import {
  IE15_INDICATORS,
  IE15_KEYS,
  IE15_KEY_BY_ID,
} from '../src/ie15/keyLayout';
import { PHOSPHORS } from '../src/vt100/screenRenderer';
import {
  createIE15DemoBuffer,
  eraseToEOL,
  eraseToEOS,
  homeCursor,
  moveCursor,
  VT_COLS,
  VT_ROWS,
  writeText,
} from '../src/vt100/terminalBuffer';

test('15ИЭ-00-013 defines 8 indicator lamps with PDP-11 vs ES EVM gating', () => {
  assert.equal(IE15_INDICATORS.length, 8);
  const byId = new Map(IE15_INDICATORS.map((ind) => [ind.id, ind]));
  for (const id of ['LAT', 'NR', 'DUP', 'LIN'] as const) {
    assert.equal(byId.get(id)?.pdp11Active, true, `${id} should be active in PDP-11 mode`);
  }
  for (const id of ['PCH', 'RED', 'SDV', 'PRD'] as const) {
    assert.equal(byId.get(id)?.pdp11Active, false, `${id} must stay inactive in PDP-11 mode`);
  }
});

test('15ИЭ-00-013 keyboard keeps ES EVM keys mapped and inactive in PDP-11 mode', () => {
  const funcKeys = IE15_KEYS.filter((k) => k.block === 'func');
  assert.equal(funcKeys.length, 15, 'expected 15 olive function keys in 5x3 clusters');

  const esIds = ['STR', 'PRD', 'PRM', 'VRS', 'PCH', 'RED', 'SDV', 'ES_INS_LINE', 'ES_DEL_LINE', 'ES_TAB_BACK', 'ES_TAB_FWD', 'ES_INS_CHAR', 'ES_ROLL', 'ES_DEL_CHAR'];
  for (const id of esIds) {
    const key = IE15_KEY_BY_ID.get(id);
    assert.ok(key, `missing key ${id}`);
    assert.equal(key.pdp11Active, false, `${id} should be marked ES EVM-only`);
  }

  const pdpIds = ['SBR', 'STS', 'AR1', 'C1', 'AR2', 'DUP', 'LIN', 'OCHS', 'NS', 'OS', 'ZB', 'CUR_HOME', 'CUR_UP', 'CUR_DOWN', 'CUR_LEFT', 'CUR_RIGHT', 'RUS', 'LAT'];
  for (const id of pdpIds) {
    const key = IE15_KEY_BY_ID.get(id);
    assert.ok(key, `missing key ${id}`);
    assert.equal(key.pdp11Active, true, `${id} should be active in PDP-11 mode`);
  }
});

test('15ИЭ-00-013 phosphor uses strictly green 31ЛМ7И profile', () => {
  const p = PHOSPHORS['ie15-green'];
  assert.ok(p, 'missing ie15-green phosphor profile');
  assert.ok(p.label.includes('31ЛМ7И'));
  assert.ok(p.fg.toLowerCase().includes('7dff8b'));
});

test('IE15 demo buffer and VT52 erase/home helpers behave properly', () => {
  const demo = createIE15DemoBuffer();
  assert.equal(demo.lines.length, VT_ROWS);
  assert.ok(demo.lines[0].includes('15ИЭ-00-013'));

  const homed = homeCursor(demo);
  assert.equal(homed.cursorRow, 0);
  assert.equal(homed.cursorCol, 0);

  let s = writeText(homed, 'ABCDEF');
  s = moveCursor(s, 0, -3); // col 3
  const eol = eraseToEOL(s);
  assert.equal(eol.lines[0].slice(0, 6), 'ABC   ');
  assert.equal(eol.lines[0].length, VT_COLS);
  assert.equal(eol.lines[1], s.lines[1], 'eraseToEOL must not touch following lines');

  const eos = eraseToEOS(eol);
  assert.equal(eos.lines[0].slice(0, 6), 'ABC   ');
  assert.equal(eos.lines[1].trim(), '');
  assert.equal(eos.lines[VT_ROWS - 1].trim(), '');
});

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

test('15ИЭ-00-013 3D geometry: U-bracket rests on base, core is watertight, CRT glass fits tightly, keyboard slope matches', async () => {
  installCanvasStub();
  const THREE = await import('three');
  const {
    BASE_TOP_Y,
    buildIE15Terminal,
    KB_FRONT_H,
    KB_REAR_H,
    KB_SLOPE_ANGLE,
  } = await import('../src/ie15/ie15Geometry');

  const stubCanvas = { width: 1024, height: 512, getContext: () => ({}) } as unknown as HTMLCanvasElement;
  const asm = buildIE15Terminal(stubCanvas, 1);
  asm.root.updateMatrixWorld(true);

  // 1. Every mesh has finite positions (no NaN / broken normals)
  let meshCount = 0;
  asm.root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    meshCount += 1;
    const pos = obj.geometry.getAttribute('position');
    assert.ok(pos && pos.count > 0, `${obj.name || 'mesh'}: empty positions`);
    for (let i = 0; i < pos.count * 3; i++) {
      assert.ok(Number.isFinite(pos.array[i]), `${obj.name || 'mesh'}: non-finite vertex ${i}`);
    }
  });
  assert.ok(meshCount > 80, `expected detailed assembly, got ${meshCount} meshes`);

  // 2. U-bracket stand rests cleanly on top of the electronics base unit (never pokes through it)
  const stand = asm.root.getObjectByName('IE15_Monitor_Stand');
  assert.ok(stand, 'missing IE15_Monitor_Stand');
  const standBox = new THREE.Box3().setFromObject(stand);
  assert.ok(
    standBox.min.y >= BASE_TOP_Y - 0.003,
    `U-bracket sinks into base unit: min.y=${standBox.min.y.toFixed(4)} < BASE_TOP_Y=${BASE_TOP_Y}`,
  );

  // 3. Watertight monitor inner core & sculpted CRT bezel funnel exist; CRT is NOT blocked & IS recessed!
  const core = asm.root.getObjectByName('Monitor_Inner_Core') as THREE_TYPES.Mesh;
  const bezel = asm.root.getObjectByName('IE15_CRT_Bezel') as THREE_TYPES.Mesh;
  const funnel = asm.root.getObjectByName('IE15_CRT_Bezel_Funnel');
  const screen = asm.root.getObjectByName('IE15_CRT_Screen') as THREE_TYPES.Mesh;
  const glass = asm.root.getObjectByName('IE15_CRT_Glass') as THREE_TYPES.Mesh;
  assert.ok(core && bezel, 'missing solid Monitor_Inner_Core or bezel');
  assert.ok(funnel, 'missing IE15_CRT_Bezel_Funnel');
  assert.ok(screen && glass, 'missing CRT screen or glass mesh');

  // CRT glass & phosphor extend past bezel aperture (0.242 x 0.172) so edges tuck behind rubber collar
  screen.geometry.computeBoundingBox();
  glass.geometry.computeBoundingBox();
  bezel.geometry.computeBoundingBox();
  const screenSize = screen.geometry.boundingBox!.getSize(new THREE.Vector3());
  const glassSize = glass.geometry.boundingBox!.getSize(new THREE.Vector3());
  assert.ok(screenSize.x > 0.25 && screenSize.y > 0.18, `screen too small for bezel lip: ${screenSize.x}x${screenSize.y}`);
  assert.ok(glassSize.x > 0.25 && glassSize.y > 0.18, `glass too small for bezel lip: ${glassSize.x}x${glassSize.y}`);

  // Verify NO vertex of Monitor_Inner_Core bulkhead cap sits in front of the CRT screen center!
  const screenMaxZ = screen.position.z + screen.geometry.boundingBox!.max.z;
  const screenMinZ = screen.position.z + screen.geometry.boundingBox!.min.z;
  const bezelFrontZ = bezel.position.z + bezel.geometry.boundingBox!.max.z;
  assert.ok(
    screenMaxZ < bezelFrontZ - 0.012,
    `CRT screen center must be recessed behind faceplate: screenMaxZ=${screenMaxZ.toFixed(4)} bezelFrontZ=${bezelFrontZ.toFixed(4)}`,
  );
  const corePos = core.geometry.getAttribute('position');
  for (let i = 0; i < corePos.count; i++) {
    const cx = corePos.getX(i);
    const cy = corePos.getY(i);
    const cz = corePos.getZ(i);
    // Any core vertex inside the CRT viewing window must be strictly behind the phosphor mesh!
    if (Math.abs(cx) < 0.12 && Math.abs(cy) < 0.08) {
      assert.ok(
        cz < screenMinZ - 0.005,
        `Monitor_Inner_Core blocks CRT window at (${cx.toFixed(3)}, ${cy.toFixed(3)}, z=${cz.toFixed(4)}) >= screenMinZ=${screenMinZ.toFixed(4)}`,
      );
    }
  }

  // 4. Sleek flattened rear monitor proportions (W:H >= 2.0) + protruding 3D HV cover
  const { getMonitorShellDimsAtZ } = await import('../src/ie15/ie15Geometry');
  const rearDims = getMonitorShellDimsAtZ(-0.220);
  assert.ok(
    rearDims.w / rearDims.h >= 2.0,
    `rear monitor silhouette too tall: W=${rearDims.w.toFixed(3)} H=${rearDims.h.toFixed(3)} ratio=${(rearDims.w / rearDims.h).toFixed(2)}`,
  );
  const hvCover = asm.root.getObjectByName('Monitor_Rear_HV_Cover') as THREE_TYPES.Mesh;
  const rearBackplate = asm.root.getObjectByName('Monitor_Rear_Backplate') as THREE_TYPES.Mesh;
  assert.ok(hvCover && rearBackplate, 'missing 3D rear HV cover or backplate');
  const hvLocalBox = new THREE.Box3().setFromObject(hvCover);
  const bpLocalBox = new THREE.Box3().setFromObject(rearBackplate);
  assert.ok(
    hvLocalBox.min.z < bpLocalBox.min.z - 0.015,
    `rear HV cover must protrude rearward past backplate: hvMinZ=${hvLocalBox.min.z.toFixed(4)} bpMinZ=${bpLocalBox.min.z.toFixed(4)}`,
  );

  // 5. Spacebar keeps crisp ~1.8 mm end bevels (not huge percentage slope!)
  const spaceKey = asm.root.getObjectByName('Key_SPACE');
  assert.ok(spaceKey, 'missing Key_SPACE');
  const spaceSkirt = spaceKey.children.find((c) => c instanceof THREE.Mesh && c.geometry instanceof THREE.BufferGeometry && c.geometry.getAttribute('position').count > 8) as THREE_TYPES.Mesh | undefined;
  assert.ok(spaceSkirt, 'missing spacebar skirt mesh');
  const spPos = spaceSkirt.geometry.getAttribute('position');
  let maxBotX = 0;
  let maxTopX = 0;
  for (let i = 0; i < spPos.count; i++) {
    const x = Math.abs(spPos.getX(i));
    const y = spPos.getY(i);
    if (y < 0.002) maxBotX = Math.max(maxBotX, x);
    else maxTopX = Math.max(maxTopX, x);
  }
  const endBevel = maxBotX - maxTopX;
  assert.ok(
    endBevel > 0.0005 && endBevel < 0.0035,
    `spacebar side bevel too steep! endBevel=${(endBevel * 1000).toFixed(2)} mm`,
  );

  // 6. Keyboard tray body AND faceplate slope the EXACT SAME WAY (rear HIGH, front LOW)
  assert.ok(KB_REAR_H > KB_FRONT_H, 'keyboard rear must be higher than front');
  const kbBody = asm.root.getObjectByName('Keyboard_Olive_Body') as THREE_TYPES.Mesh;
  const faceplate = asm.root.getObjectByName('IE15_Keyboard_Faceplate')!;
  assert.ok(kbBody && faceplate, 'missing keyboard body or faceplate');

  const bodyPos = kbBody.geometry.getAttribute('position');
  let maxYFront = -Infinity;
  let maxYRear = -Infinity;
  for (let i = 0; i < bodyPos.count; i++) {
    const y = bodyPos.getY(i);
    const z = bodyPos.getZ(i);
    if (z > 0.05) maxYFront = Math.max(maxYFront, y);
    if (z < -0.05) maxYRear = Math.max(maxYRear, y);
  }
  assert.ok(
    maxYRear > maxYFront + 0.02,
    `keyboard body sloped backwards! rear=${maxYRear.toFixed(4)} front=${maxYFront.toFixed(4)}`,
  );

  // Check faceplate local +Z (front) sits LOWER than local -Z (rear) in world space
  const frontPt = new THREE.Vector3(0, 0, 0.09).applyMatrix4(faceplate.matrixWorld);
  const rearPt = new THREE.Vector3(0, 0, -0.09).applyMatrix4(faceplate.matrixWorld);
  assert.ok(
    rearPt.y > frontPt.y + 0.02,
    `keyboard faceplate sloped backwards! rear.y=${rearPt.y.toFixed(4)} front.y=${frontPt.y.toFixed(4)}`,
  );
  const plateSlope = Math.atan2(rearPt.y - frontPt.y, frontPt.z - rearPt.z);
  assert.ok(
    Math.abs(plateSlope - KB_SLOPE_ANGLE) < 0.01,
    `faceplate slope mismatch: ${plateSlope.toFixed(4)} vs ${KB_SLOPE_ANGLE.toFixed(4)}`,
  );

  asm.dispose();
});
