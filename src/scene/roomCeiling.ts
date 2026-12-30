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
/** Troffer frame lip: visible face width and how far the diffuser sits behind it. */
const LIP_WIDTH = 0.02;
const LIP_DEPTH = 0.012;
/** Warm tube light of the lit troffers, close to the Night Shift Watch palette. */
const LAMP_STUDIO_COLOR = 0xfff1da;
const LAMP_NIGHT_COLOR = 0xffd7a4;
const LAMP_STUDIO_INTENSITY = 1.2;
// Night shift: the troffers only add a warm pool over the equipment. At the old
// 0.7 the whole ceiling read as "every office lamp on" and flattened the room.
const LAMP_NIGHT_INTENSITY = 0.45;
/** Sprinkler heads sit on free tiles, mirrors of the Night Shift ceiling layout. */
const SPRINKLER_CELLS: ReadonlyArray<readonly [number, number]> = [
  [4, 2],
  [11, 2],
  [4, 9],
  [11, 9],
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

function toGeometry(buf: QuadBuffer, withUv: boolean): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(buf.position, 3));
  if (withUv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uv, 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds the suspended ceiling that closes the room from above: 600 mm acoustic
 * tiles, an exposed T-bar grid, the Night Shift Watch troffer field (4 x 5 lamps
 * on a 2400 x 1800 pitch) and its four sprinkler heads. Everything is merged into
 * a handful of meshes because the whole ceiling is static and never casts shadows.
 */
export function createRoomCeiling(maxAniso: number, isSoftwareGl = false): RoomCeilingApi {
  const { level, module, minX, minZ, lampWidth, lampDepth } = ROOM_CEILING;
  const lamps = getCeilingLamps();

  const tileTex = createAcousticTileTexture(maxAniso);
  const diffuserTex = createTrofferDiffuserTexture(maxAniso);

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
    roughness: 0.42,
    metalness: 0.72,
  });
  const diffuserMat = new THREE.MeshStandardMaterial({
    name: 'Ceiling_Troffer_Diffuser',
    map: diffuserTex,
    emissiveMap: diffuserTex,
    emissive: new THREE.Color(0xfff0d4),
    emissiveIntensity: 1,
    roughness: 0.62,
    metalness: 0,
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

  const group = new THREE.Group();
  group.name = 'RoomCeiling';

  // Lit troffers over the equipment emit warm area light, the way Night Shift
  // Watch lights its room from the tubes above the desk and the rack.
  const lights = new THREE.Group();
  lights.name = 'RoomCeilingLights';
  const lampLights: THREE.RectAreaLight[] = [];
  if (!isSoftwareGl) {
    for (const lamp of getCeilingLightLamps()) {
      const light = new THREE.RectAreaLight(
        LAMP_STUDIO_COLOR,
        LAMP_STUDIO_INTENSITY,
        lampWidth,
        lampDepth,
      );
      light.name = 'CeilingLampLight';
      light.position.set(lamp.center[0], level - 0.03, lamp.center[2]);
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

  // --- Recessed troffers: gunmetal frame + opal diffuser ---
  const frameBuf: QuadBuffer = { position: [], uv: [] };
  const diffuserBuf: QuadBuffer = { position: [], uv: [] };
  const yLip = level - LIP_DEPTH;
  const yDiffuser = level - LIP_DEPTH * 0.5;
  for (const lamp of lamps) {
    const [cx, , cz] = lamp.center;
    const ox0 = cx - lampWidth / 2;
    const ox1 = cx + lampWidth / 2;
    const oz0 = cz - lampDepth / 2;
    const oz1 = cz + lampDepth / 2;
    const fx0 = ox0 - LIP_WIDTH;
    const fx1 = ox1 + LIP_WIDTH;
    const fz0 = oz0 - LIP_WIDTH;
    const fz1 = oz1 + LIP_WIDTH;

    pushDownRect(frameBuf, fx0, fx1, fz0, oz0, yLip); // back lip
    pushDownRect(frameBuf, fx0, fx1, oz1, fz1, yLip); // front lip
    pushDownRect(frameBuf, fx0, ox0, oz0, oz1, yLip); // left lip
    pushDownRect(frameBuf, ox1, fx1, oz0, oz1, yLip); // right lip

    // Inner baffle walls closing the recess between the lip and the diffuser.
    pushQuad(frameBuf, [ox1, yDiffuser, oz0], [ox0, yDiffuser, oz0], [ox0, yLip, oz0], [ox1, yLip, oz0]);
    pushQuad(frameBuf, [ox0, yDiffuser, oz1], [ox1, yDiffuser, oz1], [ox1, yLip, oz1], [ox0, yLip, oz1]);
    pushQuad(frameBuf, [ox0, yDiffuser, oz0], [ox0, yDiffuser, oz1], [ox0, yLip, oz1], [ox0, yLip, oz0]);
    pushQuad(frameBuf, [ox1, yDiffuser, oz1], [ox1, yDiffuser, oz0], [ox1, yLip, oz0], [ox1, yLip, oz1]);

    pushDownRect(diffuserBuf, ox0, ox1, oz0, oz1, yDiffuser, tileUv);
  }

  // --- Meshes ---
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [tileMat, gridMat, frameMat, diffuserMat, nickelMat, bulbMat];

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
  addMesh('CeilingTrofferDiffusers', toGeometry(diffuserBuf, true), diffuserMat);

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

  const applyLighting = (mode: LightingMode) => {
    const studio = mode === 'studio';
    for (const light of lampLights) {
      light.color.setHex(studio ? LAMP_STUDIO_COLOR : LAMP_NIGHT_COLOR);
      light.intensity = studio ? LAMP_STUDIO_INTENSITY : LAMP_NIGHT_INTENSITY;
    }
    tileMat.emissiveIntensity = studio ? 0.34 : 0.035;
    gridMat.emissiveIntensity = studio ? 0.2 : 0.03;
    frameMat.emissiveIntensity = studio ? 0.16 : 0.025;
    nickelMat.emissiveIntensity = studio ? 0.22 : 0.04;
    bulbMat.emissiveIntensity = studio ? 0.35 : 0.06;
    diffuserMat.emissiveIntensity = studio ? 1 : 0.04;
    diffuserMat.emissive.setHex(studio ? 0xfff0d4 : 0x8fa4bd);
  };

  const syncCamera = (cameraY: number) => {
    // Above the tile plane the ceiling would seal the doll-house overview, so it
    // only shows while the camera sits inside the room, under the lamps.
    group.visible = cameraY < level - 0.02;
  };

  const dispose = () => {
    for (const geo of geos) geo.dispose();
    for (const mat of mats) mat.dispose();
    tileTex.dispose();
    diffuserTex.dispose();
  };

  return { group, lights, applyLighting, syncCamera, dispose };
}
