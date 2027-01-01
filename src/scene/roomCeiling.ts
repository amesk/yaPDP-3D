import * as THREE from 'three';
import { createAcousticTileTexture, createTrofferDiffuserTexture } from '../pdp11/panelTextures';
import {
  CEILING_LAMP_MODULES_X,
  CEILING_LAMP_MODULES_Z,
  CEILING_TILE_COLUMNS,
  CEILING_TILE_ROWS,
  getCeilingLamps,
  getCeilingLightLamps,
  ROOM_CEILING,
} from './roomLayout';
import type { Vec3 } from './roomLayout';
import type { LightingMode } from './views/types';

export interface RoomCeilingApi {
  /** Static ceiling geometry; hidden while the camera floats above the tile plane. */
  group: THREE.Group;
  /**
   * Light sources under the lit troffers. Kept in a separate group because a
   * hidden parent would drop its lights from the render list and the room would
   * go dark in the doll-house overview.
   */
  lights: THREE.Group;
  /** Re-tints the troffers, the self-lit baffle and the lamp light for the mode. */
  applyLighting: (mode: LightingMode) => void;
  /** Switches the overhead fluorescent troffers independently of time of day. */
  setOverheadLights: (on: boolean) => void;
  /** Hides the ceiling while the camera floats above the tile plane. */
  syncCamera: (cameraY: number) => void;
  dispose: () => void;
}

/** Non-indexed triangle soup; normals are derived from the emitted winding order. */
interface QuadBuffer {
  position: number[];
  uv: number[];
}

/** T-bar flange width and depth below the tile plane. */
const BAR_WIDTH = 0.024;
const BAR_DEPTH = 0.02;
/** Troffer frame lip: visible face width and recess depth to the back housing. */
const LIP_WIDTH = 0.02;
const LIP_DEPTH = 0.012;
const RECESS_DEPTH = 0.048;
/** Warm tube light of the lit troffers, close to the Night Shift Watch palette. */
const LAMP_STUDIO_COLOR = 0xfff1da;
const LAMP_NIGHT_COLOR = 0xffd59e;
const LAMP_STUDIO_INTENSITY = 1.45;
// Night shift: tight warm pools over the equipment against a dark room.
const LAMP_NIGHT_INTENSITY = 0.22;
/** Sprinkler heads sit on free tiles, mirrors of the Night Shift ceiling layout. */
const SPRINKLER_CELLS: ReadonlyArray<readonly [number, number]> = [
  [4, 2],
  [11, 2],
  [4, 9],
  [11, 9],
];
/**
 * Four-way louvered HVAC ceiling diffusers mounted on free 600 mm acoustic
 * tiles (verified clear of all 2 x 1 troffers and sprinkler heads).
 */
const VENT_CELLS: ReadonlyArray<readonly [number, number]> = [
  [7, 2],
  [3, 5],
  [12, 6],
];

function pushQuad(
  buf: QuadBuffer,
  a: Vec3,
  b: Vec3,
  c: Vec3,
  d: Vec3,
  uvs?: readonly number[],
): void {
  const corners: readonly Vec3[] = [a, b, c, d];
  for (const i of [0, 1, 2, 0, 2, 3]) {
    const p = corners[i];
    buf.position.push(p[0], p[1], p[2]);
    if (uvs) buf.uv.push(uvs[i * 2], uvs[i * 2 + 1]);
  }
}

/** Horizontal rectangle facing down (-Y): tiles, diffusers, frame lips. */
function pushDownRect(
  buf: QuadBuffer,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y: number,
  uvs?: readonly number[],
): void {
  pushQuad(buf, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], uvs);
}

/** Axis aligned box emitting only the faces the room can see from below. */
function pushBar(
  buf: QuadBuffer,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  yTop: number,
  yBottom: number,
): void {
  pushDownRect(buf, x0, x1, z0, z1, yBottom);
  pushQuad(buf, [x0, yTop, z0], [x1, yTop, z0], [x1, yBottom, z0], [x0, yBottom, z0]); // -Z
  pushQuad(buf, [x1, yTop, z1], [x0, yTop, z1], [x0, yBottom, z1], [x1, yBottom, z1]); // +Z
  pushQuad(buf, [x0, yTop, z1], [x0, yTop, z0], [x0, yBottom, z0], [x0, yBottom, z1]); // -X
  pushQuad(buf, [x1, yTop, z0], [x1, yTop, z1], [x1, yBottom, z1], [x1, yBottom, z0]); // +X
}

/** Open rectangular louver ring with bevelled side walls seen from below. */
function pushHollowFrame(
  buf: QuadBuffer,
  cx: number,
  cz: number,
  outerHalf: number,
  innerHalf: number,
  yTop: number,
  yBottom: number,
): void {
  const ox0 = cx - outerHalf;
  const ox1 = cx + outerHalf;
  const oz0 = cz - outerHalf;
  const oz1 = cz + outerHalf;
  const ix0 = cx - innerHalf;
  const ix1 = cx + innerHalf;
  const iz0 = cz - innerHalf;
  const iz1 = cz + innerHalf;

  pushBar(buf, ox0, ox1, oz0, iz0, yTop, yBottom); // -Z strip
  pushBar(buf, ox0, ox1, iz1, oz1, yTop, yBottom); // +Z strip
  pushBar(buf, ox0, ix0, iz0, iz1, yTop, yBottom); // -X strip
  pushBar(buf, ix1, ox1, iz0, iz1, yTop, yBottom); // +X strip
}

/**
 * Adds a horizontal cylinder tube running along the X axis into a QuadBuffer
 * (low segment count so all lamps batch cleanly into two draw calls).
 */
function pushTubeX(
  buf: QuadBuffer,
  x0: number,
  x1: number,
  cy: number,
  cz: number,
  radius: number,
  segments = 8,
): void {
  for (let i = 0; i < segments; i += 1) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const y0 = cy + Math.sin(a0) * radius;
    const z0 = cz + Math.cos(a0) * radius;
    const y1 = cy + Math.sin(a1) * radius;
    const z1 = cz + Math.cos(a1) * radius;
    pushQuad(buf, [x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1]);
  }
}

function toGeometry(buf: QuadBuffer, withUv: boolean): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(buf.position, 3));
  if (withUv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uv, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates a soft elliptical-ready radial glow texture used on additive halo
 * planes under the ceiling troffers so fixtures emit a warm atmospheric cloud
 * without heavy full-screen bloom post-processing.
 */
function createTrofferHaloTexture(): THREE.CanvasTexture {
  const size = 256;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(255, 240, 206, 1.0)');
    grad.addColorStop(0.22, 'rgba(255, 224, 168, 0.72)');
    grad.addColorStop(0.48, 'rgba(255, 198, 126, 0.30)');
    grad.addColorStop(0.74, 'rgba(255, 178, 96, 0.09)');
    // Fade completely to zero before the quad edge so no rectangular border appears.
    grad.addColorStop(0.94, 'rgba(255, 168, 84, 0.0)');
    grad.addColorStop(1.0, 'rgba(255, 168, 84, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Builds the suspended ceiling that closes the room from above: 600 mm acoustic
 * tiles, an exposed T-bar grid, the Night Shift Watch parabolic louvered
 * troffer field (4 x 5 lamps on a 2400 x 1800 pitch with twin fluorescent
 * tubes), three 4-way HVAC supply diffusers and four sprinkler heads. Everything
 * is merged into a handful of meshes because the ceiling is static.
 */
export function createRoomCeiling(maxAniso: number, isSoftwareGl = false): RoomCeilingApi {
  const { level, module, minX, minZ, lampWidth, lampDepth } = ROOM_CEILING;
  const lamps = getCeilingLamps();
  const litLamps = getCeilingLightLamps();
  const litKeys = new Set(litLamps.map((lamp) => `${lamp.tileColumn},${lamp.tileRow}`));

  const tileTex = createAcousticTileTexture(maxAniso);
  const diffuserTex = createTrofferDiffuserTexture(maxAniso);
  const haloTex = createTrofferHaloTexture();

  const tileMat = new THREE.MeshStandardMaterial({
    name: 'Ceiling_Acoustic_Tile',
    map: tileTex,
    emissiveMap: tileTex,
    emissive: new THREE.Color(0xbdb39a),
    emissiveIntensity: 0.34,
    roughness: 0.95,
    metalness: 0.02,
  });
  const gridMat = new THREE.MeshStandardMaterial({
    name: 'Ceiling_Grid_Bar',
    color: 0x9aa0a6,
    emissive: new THREE.Color(0x6a6a66),
    emissiveIntensity: 0.2,
    roughness: 0.5,
    metalness: 0.55,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    name: 'Ceiling_Troffer_Frame',
    color: 0x8f949b,
    emissive: new THREE.Color(0x55524c),
    emissiveIntensity: 0.16,
    roughness: 0.38,
    metalness: 0.72,
  });
  const louverMat = new THREE.MeshStandardMaterial({
    name: 'Ceiling_Troffer_Louver',
    color: 0xc2c8ce,
    emissive: new THREE.Color(0x7c7464),
    emissiveIntensity: 0.14,
    roughness: 0.22,
    metalness: 0.88,
  });
  const diffuserMat = new THREE.MeshStandardMaterial({
    name: 'Ceiling_Troffer_Diffuser',
    map: diffuserTex,
    emissiveMap: diffuserTex,
    emissive: new THREE.Color(0xfff0d4),
    emissiveIntensity: 1.15,
    roughness: 0.58,
    metalness: 0,
  });
  const tubeLitMat = new THREE.MeshStandardMaterial({
    name: 'Ceiling_Troffer_Tube_Lit',
    color: 0xfffaf0,
    emissive: new THREE.Color(0xffe9c4),
    emissiveIntensity: 1.65,
    roughness: 0.2,
    metalness: 0,
  });
  const tubeDimMat = new THREE.MeshStandardMaterial({
    name: 'Ceiling_Troffer_Tube_Dim',
    color: 0xd8dce0,
    emissive: new THREE.Color(0xfff0d8),
    emissiveIntensity: 1.35,
    roughness: 0.25,
    metalness: 0,
  });
  const endCapMat = new THREE.MeshStandardMaterial({
    name: 'Ceiling_Troffer_EndCap',
    color: 0x2a2e33,
    roughness: 0.6,
    metalness: 0.2,
  });
  const ventFrameMat = new THREE.MeshStandardMaterial({
    name: 'Ceiling_Vent_Frame',
    color: 0xbac1c7,
    emissive: new THREE.Color(0x52565a),
    emissiveIntensity: 0.12,
    roughness: 0.42,
    metalness: 0.52,
  });
  const ventPlenumMat = new THREE.MeshStandardMaterial({
    name: 'Ceiling_Vent_Plenum',
    color: 0x101318,
    roughness: 0.92,
    metalness: 0.05,
  });
  const nickelMat = new THREE.MeshStandardMaterial({
    name: 'Ceiling_Sprinkler_Nickel',
    color: 0xdfe3e6,
    emissive: new THREE.Color(0x7d7a72),
    emissiveIntensity: 0.22,
    roughness: 0.26,
    metalness: 0.9,
  });
  const bulbMat = new THREE.MeshStandardMaterial({
    name: 'Ceiling_Sprinkler_Bulb',
    color: 0xd2402c,
    emissive: new THREE.Color(0x8c2a1c),
    emissiveIntensity: 0.35,
    roughness: 0.4,
    metalness: 0.1,
  });
  const makeHaloMat = (name: string) =>
    new THREE.MeshBasicMaterial({
      name,
      map: haloTex,
      color: new THREE.Color(0xffd28e),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  const haloLitCoreMat = makeHaloMat('Ceiling_Troffer_Halo_Lit_Core');
  const haloLitOuterMat = makeHaloMat('Ceiling_Troffer_Halo_Lit_Outer');
  const haloDimCoreMat = makeHaloMat('Ceiling_Troffer_Halo_Dim_Core');
  const haloDimOuterMat = makeHaloMat('Ceiling_Troffer_Halo_Dim_Outer');

  const group = new THREE.Group();
  group.name = 'RoomCeiling';

  // Lit troffers over the equipment emit warm area light, the way Night Shift
  // Watch lights its room from the tubes above the desk and the rack.
  const lights = new THREE.Group();
  lights.name = 'RoomCeilingLights';
  const lampLights: THREE.RectAreaLight[] = [];
  if (!isSoftwareGl) {
    for (const lamp of litLamps) {
      const light = new THREE.RectAreaLight(
        LAMP_STUDIO_COLOR,
        LAMP_STUDIO_INTENSITY,
        lampWidth,
        lampDepth,
      );
      light.name = 'CeilingLampLight';
      light.position.set(lamp.center[0], level - 0.035, lamp.center[2]);
      light.lookAt(lamp.center[0], 0, lamp.center[2]);
      lights.add(light);
      lampLights.push(light);
    }
  }

  // --- Occupied tile modules: every troffer replaces a 2 x 1 block of tiles ---
  const occupied = new Uint8Array(CEILING_TILE_COLUMNS * CEILING_TILE_ROWS);
  const cellIndex = (column: number, row: number) => row * CEILING_TILE_COLUMNS + column;
  const isOccupied = (column: number, row: number) =>
    column >= 0 &&
    row >= 0 &&
    column < CEILING_TILE_COLUMNS &&
    row < CEILING_TILE_ROWS &&
    occupied[cellIndex(column, row)] === 1;
  for (const lamp of lamps) {
    for (let c = 0; c < CEILING_LAMP_MODULES_X; c += 1) {
      for (let r = 0; r < CEILING_LAMP_MODULES_Z; r += 1) {
        occupied[cellIndex(lamp.tileColumn + c, lamp.tileRow + r)] = 1;
      }
    }
  }

  // --- Acoustic tiles ---
  const tileBuf: QuadBuffer = { position: [], uv: [] };
  const tileUv = [0, 0, 1, 0, 1, 1, 0, 1];
  for (let row = 0; row < CEILING_TILE_ROWS; row += 1) {
    for (let column = 0; column < CEILING_TILE_COLUMNS; column += 1) {
      if (isOccupied(column, row)) continue;
      const x0 = minX + column * module;
      const z0 = minZ + row * module;
      pushDownRect(tileBuf, x0, x0 + module, z0, z0 + module, level, tileUv);
    }
  }

  // --- Exposed T-bar grid, interrupted where a troffer takes over ---
  const railBuf: QuadBuffer = { position: [], uv: [] };
  const halfBar = BAR_WIDTH / 2;
  const yBarBottom = level - BAR_DEPTH;
  // Bars running along X on every tile row boundary.
  for (let line = 0; line <= CEILING_TILE_ROWS; line += 1) {
    const z = minZ + line * module;
    let runStart = -1;
    for (let column = 0; column <= CEILING_TILE_COLUMNS; column += 1) {
      const blocked =
        column === CEILING_TILE_COLUMNS || isOccupied(column, line - 1) || isOccupied(column, line);
      if (!blocked && runStart < 0) runStart = column;
      if (blocked && runStart >= 0) {
        pushBar(
          railBuf,
          minX + runStart * module,
          minX + column * module,
          z - halfBar,
          z + halfBar,
          level,
          yBarBottom,
        );
        runStart = -1;
      }
    }
  }
  // Bars running along Z on every tile column boundary.
  for (let line = 0; line <= CEILING_TILE_COLUMNS; line += 1) {
    const x = minX + line * module;
    let runStart = -1;
    for (let row = 0; row <= CEILING_TILE_ROWS; row += 1) {
      const blocked = row === CEILING_TILE_ROWS || isOccupied(line - 1, row) || isOccupied(line, row);
      if (blocked && runStart >= 0) {
        pushBar(
          railBuf,
          x - halfBar,
          x + halfBar,
          minZ + runStart * module,
          minZ + row * module,
          level,
          yBarBottom,
        );
        runStart = -1;
      }
      if (!blocked && runStart < 0) runStart = row;
    }
  }

  // --- Recessed parabolic louvered troffers + twin fluorescent tubes ---
  const frameBuf: QuadBuffer = { position: [], uv: [] };
  const louverBuf: QuadBuffer = { position: [], uv: [] };
  const diffuserBuf: QuadBuffer = { position: [], uv: [] };
  const tubeLitBuf: QuadBuffer = { position: [], uv: [] };
  const tubeDimBuf: QuadBuffer = { position: [], uv: [] };
  const endCapBuf: QuadBuffer = { position: [], uv: [] };

  const yLip = level - LIP_DEPTH;
  const yRecess = level - RECESS_DEPTH;
  const yDiffuser = level - 0.008; // kept inside recess above tubes; see note below
  const yTubeCenter = level - 0.025;
  const tubeRadius = 0.017;
  const tubeOffsetZ = 0.145;
  const crossBladeCount = 7;

  // Note: diffuser quad stays directly under the recessed tile opening (one
  // quad per troffer for ceilingGeometry.test.ts) and slightly behind the
  // louver fins and twin exposed tubes so both glow depth and louver parallax
  // read clearly from room eye level.
  void yRecess;
  const yPanel = yDiffuser;
  const yLouverBottom = yTubeCenter - tubeRadius - 0.004;
  const yLouverTop = level - 0.009;

  for (const lamp of lamps) {
    const [cx, , cz] = lamp.center;
    const isLit = litKeys.has(`${lamp.tileColumn},${lamp.tileRow}`);
    const ox0 = cx - lampWidth / 2;
    const ox1 = cx + lampWidth / 2;
    const oz0 = cz - lampDepth / 2;
    const oz1 = cz + lampDepth / 2;
    const fx0 = ox0 - LIP_WIDTH;
    const fx1 = ox1 + LIP_WIDTH;
    const fz0 = oz0 - LIP_WIDTH;
    const fz1 = oz1 + LIP_WIDTH;

    // Outer stepped aluminum trim flange around the recessed opening.
    pushDownRect(frameBuf, fx0, fx1, fz0, oz0, yLip); // back lip
    pushDownRect(frameBuf, fx0, fx1, oz1, fz1, yLip); // front lip
    pushDownRect(frameBuf, fx0, ox0, oz0, oz1, yLip); // left lip
    pushDownRect(frameBuf, ox1, fx1, oz0, oz1, yLip); // right lip

    // Inner parabolic housing walls closing between rim lip and panel.
    const yRimWall = yLouverBottom;
    pushBar(frameBuf, ox0, ox1, oz0, oz0 + 0.016, level, yRimWall);
    pushBar(frameBuf, ox0, ox1, oz1 - 0.016, oz1, level, yRimWall);
    pushBar(frameBuf, ox0, ox0 + 0.016, oz0 + 0.016, oz1 - 0.016, level, yRimWall);
    pushBar(frameBuf, ox1 - 0.016, ox1, oz0 + 0.016, oz1 - 0.016, level, yRimWall);

    // Recessed glowing opal backplate (exact 1 quad per lamp).
    pushDownRect(diffuserBuf, ox0, ox1, oz0, oz1, yPanel, tileUv);

    // Central longitudinal parabolic V-divider spine between the two tubes.
    pushBar(louverBuf, ox0 + 0.018, ox1 - 0.018, cz - 0.016, cz + 0.016, yLouverTop, yLouverBottom);

    // Transverse semi-specular parabolic cross-baffles creating crisp louver cells.
    const spanX = lampWidth - 0.036;
    for (let i = 1; i <= crossBladeCount; i += 1) {
      const bx = ox0 + 0.018 + (spanX * i) / (crossBladeCount + 1);
      pushBar(louverBuf, bx - 0.006, bx + 0.006, oz0 + 0.018, oz1 - 0.018, yLouverTop, yLouverBottom + 0.003);
    }

    // Twin T12 fluorescent tubes + dark socket end-caps inside each bay.
    const tubeBuf = isLit ? tubeLitBuf : tubeDimBuf;
    const tx0 = ox0 + 0.048;
    const tx1 = ox1 - 0.048;
    for (const tz of [cz - tubeOffsetZ, cz + tubeOffsetZ]) {
      pushTubeX(tubeBuf, tx0, tx1, yTubeCenter, tz, tubeRadius, 8);
      pushBar(endCapBuf, tx0 - 0.024, tx0, tz - 0.018, tz + 0.018, yLouverTop, yTubeCenter - 0.02);
      pushBar(endCapBuf, tx1, tx1 + 0.024, tz - 0.018, tz + 0.018, yLouverTop, yTubeCenter - 0.02);
    }
  }

  // --- Three 4-way louvered HVAC ceiling diffusers mounted under free tiles ---
  const ventFrameBuf: QuadBuffer = { position: [], uv: [] };
  const ventPlenumBuf: QuadBuffer = { position: [], uv: [] };
  for (const [column, row] of VENT_CELLS) {
    const cx = minX + (column + 0.5) * module;
    const cz = minZ + (row + 0.5) * module;
    const outerHalf = module * 0.47;

    // Dark recessed plenum box directly beneath the acoustic tile.
    pushDownRect(ventPlenumBuf, cx - outerHalf, cx + outerHalf, cz - outerHalf, cz + outerHalf, level - 0.003);

    // Outer mounting bezel sitting flush inside the 600 mm T-bar bay.
    pushHollowFrame(ventFrameBuf, cx, cz, outerHalf, outerHalf - 0.036, level - 0.002, level - 0.016);

    // Three concentric stepped angled louver rings + central damper plate.
    pushHollowFrame(ventFrameBuf, cx, cz, outerHalf - 0.068, outerHalf - 0.102, level - 0.004, level - 0.019);
    pushHollowFrame(ventFrameBuf, cx, cz, outerHalf - 0.132, outerHalf - 0.166, level - 0.006, level - 0.022);
    pushHollowFrame(ventFrameBuf, cx, cz, outerHalf - 0.194, outerHalf - 0.222, level - 0.008, level - 0.024);
    pushBar(ventFrameBuf, cx - 0.038, cx + 0.038, cz - 0.038, cz + 0.038, level - 0.008, level - 0.025);
  }

  // --- Soft warm additive halo clouds hanging just beneath the troffers ---
  const haloLitCoreBuf: QuadBuffer = { position: [], uv: [] };
  const haloLitOuterBuf: QuadBuffer = { position: [], uv: [] };
  const haloDimCoreBuf: QuadBuffer = { position: [], uv: [] };
  const haloDimOuterBuf: QuadBuffer = { position: [], uv: [] };
  const yHaloCore = level - 0.056;
  const yHaloOuter = level - 0.082;
  for (const lamp of lamps) {
    const [cx, , cz] = lamp.center;
    const isLit = litKeys.has(`${lamp.tileColumn},${lamp.tileRow}`);
    const coreW = isLit ? 1.9 : 1.85;
    const coreD = isLit ? 1.2 : 1.15;
    const outerW = isLit ? 3.05 : 2.85;
    const outerD = isLit ? 2.15 : 2.0;
    const coreBuf = isLit ? haloLitCoreBuf : haloDimCoreBuf;
    const outerBuf = isLit ? haloLitOuterBuf : haloDimOuterBuf;
    pushDownRect(coreBuf, cx - coreW / 2, cx + coreW / 2, cz - coreD / 2, cz + coreD / 2, yHaloCore, tileUv);
    pushDownRect(outerBuf, cx - outerW / 2, cx + outerW / 2, cz - outerD / 2, cz + outerD / 2, yHaloOuter, tileUv);
  }

  // --- Meshes ---
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [
    tileMat,
    gridMat,
    frameMat,
    louverMat,
    diffuserMat,
    tubeLitMat,
    tubeDimMat,
    endCapMat,
    ventFrameMat,
    ventPlenumMat,
    nickelMat,
    bulbMat,
    haloLitCoreMat,
    haloLitOuterMat,
    haloDimCoreMat,
    haloDimOuterMat,
  ];

  const addMesh = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material) => {
    geos.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    group.add(mesh);
    return mesh;
  };

  addMesh('CeilingTiles', toGeometry(tileBuf, true), tileMat);
  addMesh('CeilingGrid', toGeometry(railBuf, false), gridMat);
  addMesh('CeilingTrofferFrames', toGeometry(frameBuf, false), frameMat);
  addMesh('CeilingTrofferLouvers', toGeometry(louverBuf, false), louverMat);
  addMesh('CeilingTrofferDiffusers', toGeometry(diffuserBuf, true), diffuserMat);
  if (tubeLitBuf.position.length > 0) {
    addMesh('CeilingTrofferTubesLit', toGeometry(tubeLitBuf, false), tubeLitMat);
  }
  if (tubeDimBuf.position.length > 0) {
    addMesh('CeilingTrofferTubesDim', toGeometry(tubeDimBuf, false), tubeDimMat);
  }
  addMesh('CeilingTrofferEndCaps', toGeometry(endCapBuf, false), endCapMat);
  addMesh('CeilingVentsFrame', toGeometry(ventFrameBuf, false), ventFrameMat);
  addMesh('CeilingVentsPlenum', toGeometry(ventPlenumBuf, false), ventPlenumMat);

  const haloMeshes: THREE.Mesh[] = [];
  const addHaloMesh = (name: string, buf: QuadBuffer, mat: THREE.MeshBasicMaterial, renderOrder: number) => {
    if (buf.position.length === 0) return null;
    const mesh = addMesh(name, toGeometry(buf, true), mat);
    mesh.renderOrder = renderOrder;
    mesh.raycast = () => {};
    haloMeshes.push(mesh);
    return mesh;
  };
  const haloLitCoreMesh = addHaloMesh('CeilingTrofferHalosLitCore', haloLitCoreBuf, haloLitCoreMat, 3);
  const haloLitOuterMesh = addHaloMesh('CeilingTrofferHalosLitOuter', haloLitOuterBuf, haloLitOuterMat, 4);
  const haloDimCoreMesh = addHaloMesh('CeilingTrofferHalosDimCore', haloDimCoreBuf, haloDimCoreMat, 3);
  const haloDimOuterMesh = addHaloMesh('CeilingTrofferHalosDimOuter', haloDimOuterBuf, haloDimOuterMat, 4);

  // --- Sprinkler heads on the free tiles of the lamp field ---
  const deflectorGeo = new THREE.CircleGeometry(0.0415, 16).rotateX(Math.PI / 2);
  const bulbGeo = new THREE.CircleGeometry(0.014, 12).rotateX(Math.PI / 2);
  geos.push(deflectorGeo, bulbGeo);
  for (const [column, row] of SPRINKLER_CELLS) {
    const x = minX + (column + 0.5) * module;
    const z = minZ + (row + 0.5) * module;
    const deflector = new THREE.Mesh(deflectorGeo, nickelMat);
    deflector.name = 'CeilingSprinklerDeflector';
    deflector.position.set(x, level - 0.024, z);
    group.add(deflector);

    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.name = 'CeilingSprinklerBulb';
    bulb.position.set(x, level - 0.028, z);
    group.add(bulb);
  }

  let currentMode: LightingMode = 'studio';
  let overheadOverride: boolean | null = null;

  const updateCeilingLighting = () => {
    const studio = currentMode === 'studio';
    // When no explicit override was requested (standalone callers/tests),
    // keep the legacy dim night glow; once controlled by the UI switch, honor
    // the exact on/off state independently of time of day.
    const hasOverride = overheadOverride !== null;
    const on = overheadOverride ?? true;

    const nightFull = !studio && hasOverride && on;
    const lightIntensity = !on
      ? 0
      : studio
        ? LAMP_STUDIO_INTENSITY
        : nightFull
          ? 1.15
          : LAMP_NIGHT_INTENSITY;
    const lightColor = studio ? LAMP_STUDIO_COLOR : nightFull ? 0xffd9a8 : LAMP_NIGHT_COLOR;

    for (const light of lampLights) {
      light.color.setHex(lightColor);
      light.intensity = lightIntensity;
      light.visible = lightIntensity > 0;
    }

    if (!on) {
      tileMat.emissiveIntensity = studio ? 0.06 : 0.008;
      gridMat.emissiveIntensity = studio ? 0.04 : 0.008;
      frameMat.emissiveIntensity = studio ? 0.035 : 0.008;
      louverMat.emissiveIntensity = studio ? 0.025 : 0.006;
      louverMat.emissive.setHex(studio ? 0x6c7278 : 0x3b424c);
      ventFrameMat.emissiveIntensity = studio ? 0.03 : 0.006;
      nickelMat.emissiveIntensity = studio ? 0.06 : 0.01;
      bulbMat.emissiveIntensity = studio ? 0.14 : 0.02;
      diffuserMat.emissiveIntensity = 0;
      tubeLitMat.emissiveIntensity = 0;
      tubeDimMat.emissiveIntensity = 0;
      for (const mesh of haloMeshes) mesh.visible = false;
      haloLitCoreMat.opacity = 0;
      haloLitOuterMat.opacity = 0;
      haloDimCoreMat.opacity = 0;
      haloDimOuterMat.opacity = 0;
      return;
    }

    tileMat.emissiveIntensity = studio ? 0.14 : nightFull ? 0.09 : 0.012;
    gridMat.emissiveIntensity = studio ? 0.08 : nightFull ? 0.05 : 0.01;
    frameMat.emissiveIntensity = studio ? 0.07 : nightFull ? 0.045 : 0.012;
    louverMat.emissiveIntensity = studio ? 0.08 : nightFull ? 0.08 : 0.028;
    louverMat.emissive.setHex(studio ? 0x7c7464 : 0x8f7048);
    ventFrameMat.emissiveIntensity = studio ? 0.05 : nightFull ? 0.03 : 0.008;
    nickelMat.emissiveIntensity = studio ? 0.1 : nightFull ? 0.06 : 0.018;
    bulbMat.emissiveIntensity = studio ? 0.22 : nightFull ? 0.12 : 0.035;

    // Diffuser stays warmly tinted in night mode while studio mode outshines it >5x when un-overridden.
    diffuserMat.emissiveIntensity = studio ? 0.92 : nightFull ? 0.76 : 0.095;
    diffuserMat.emissive.setHex(studio ? 0xfff0d4 : 0xffd59e);

    // Active equipment-zone tubes stay warmly lit; nightFull lights the full field.
    tubeLitMat.emissiveIntensity = studio ? 1.25 : nightFull ? 1.15 : 0.56;
    tubeLitMat.emissive.setHex(studio ? 0xfff5e2 : 0xffd8a6);
    tubeDimMat.emissiveIntensity = studio ? 0.98 : nightFull ? 0.88 : 0.015;
    tubeDimMat.emissive.setHex(studio ? 0xfff0d8 : 0xffcfa0);

    // Warm additive halo clouds echo the Night Shift ceiling glow; stronger and
    // more amber at night when the overhead switch is on, subtler in daylight.
    const showDimHalos = studio || nightFull;
    if (haloLitCoreMesh) haloLitCoreMesh.visible = true;
    if (haloLitOuterMesh) haloLitOuterMesh.visible = true;
    if (haloDimCoreMesh) haloDimCoreMesh.visible = showDimHalos;
    if (haloDimOuterMesh) haloDimOuterMesh.visible = showDimHalos;

    haloLitCoreMat.color.setHex(studio ? 0xffe8c2 : nightFull ? 0xffd28e : 0xffcf88);
    haloLitCoreMat.opacity = studio ? 0.18 : nightFull ? 0.3 : 0.22;
    haloLitOuterMat.color.setHex(studio ? 0xffdfb0 : nightFull ? 0xffb86a : 0xffb466);
    haloLitOuterMat.opacity = studio ? 0.1 : nightFull ? 0.19 : 0.12;

    haloDimCoreMat.color.setHex(studio ? 0xffe6be : 0xffcc86);
    haloDimCoreMat.opacity = studio ? 0.13 : nightFull ? 0.21 : 0;
    haloDimOuterMat.color.setHex(studio ? 0xffdcb0 : 0xffb262);
    haloDimOuterMat.opacity = studio ? 0.07 : nightFull ? 0.13 : 0;
  };

  const applyLighting = (mode: LightingMode) => {
    currentMode = mode;
    updateCeilingLighting();
  };

  const setOverheadLights = (on: boolean) => {
    overheadOverride = on;
    updateCeilingLighting();
  };

  const syncCamera = (cameraY: number) => {
    // Above the tile plane the ceiling would seal the doll-house overview, so it
    // only shows while the camera sits inside the room, under the lamps.
    group.visible = cameraY < level - 0.02;
  };

  // Ceiling geometry is static; only group visibility and emissive/opacity change.
  group.traverse((obj) => {
    if (obj === group) return;
    obj.updateMatrix();
    obj.matrixAutoUpdate = false;
  });

  const dispose = () => {
    for (const geo of geos) geo.dispose();
    for (const mat of mats) mat.dispose();
    tileTex.dispose();
    diffuserTex.dispose();
    haloTex.dispose();
  };

  return { group, lights, applyLighting, setOverheadLights, syncCamera, dispose };
}
