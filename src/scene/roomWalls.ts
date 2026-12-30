import * as THREE from 'three';
import { ROOM_CEILING, ROOM_WALLS } from './roomLayout';
import type { Vec3 } from './roomLayout';
import type { LightingMode } from './views/types';

export interface RoomWallsApi {
  /** Static wall shell: paint bands, skirting board and the ceiling wall angle. */
  group: THREE.Group;
  /** Re-tints the two paint bands and the trims for the lighting mode. */
  applyLighting: (mode: LightingMode) => void;
  dispose: () => void;
}

/** Non-indexed triangle soup; normals are derived from the emitted winding order. */
interface QuadBuffer {
  position: number[];
}

/**
 * One wall run of the open shell. `along x +Y` equals `normal`, so the quad
 * helpers below can emit every face with the room-facing winding.
 */
interface WallRun {
  /** Floor-level corner where the run starts. */
  origin: Vec3;
  /** Unit vector along the run. */
  along: Vec3;
  /** Unit vector pointing from the wall plane into the room. */
  normal: Vec3;
  length: number;
}

/**
 * Wall palette lifted from the Night Shift Watch room: "Paint • blue spruce"
 * dado under "Paint • parchment". Night mode darkens both tones so the dim mood
 * survives while the band, the skirting and the wall angle stay readable.
 */
const UPPER_COLOR = { studio: 0xc6bfa8, night: 0x6f7784 } as const;
const DADO_COLOR = { studio: 0x4a6467, night: 0x2c3f46 } as const;
const SKIRT_COLOR = { studio: 0x3b4e54, night: 0x22323a } as const;
const COVE_COLOR = { studio: 0xa9b0b8, night: 0x7d848c } as const;

/** Three runs of the front-cut room shell: back wall, left wall, right wall. */
function openRoomRuns(minX: number, maxX: number, minZ: number, maxZ: number): WallRun[] {
  const width = maxX - minX;
  const depth = maxZ - minZ;
  return [
    { origin: [minX, 0, minZ], along: [1, 0, 0], normal: [0, 0, 1], length: width },
    { origin: [minX, 0, maxZ], along: [0, 0, -1], normal: [1, 0, 0], length: depth },
    { origin: [maxX, 0, minZ], along: [0, 0, 1], normal: [-1, 0, 0], length: depth },
  ];
}

/** Point on a wall run: `s` metres along the run, `y` up, `out` metres into the room. */
function pointOf(run: WallRun, s: number, y: number, out: number): Vec3 {
  return [
    run.origin[0] + run.along[0] * s + run.normal[0] * out,
    y,
    run.origin[2] + run.along[2] * s + run.normal[2] * out,
  ];
}

function pushQuad(buf: QuadBuffer, a: Vec3, b: Vec3, c: Vec3, d: Vec3): void {
  const corners: readonly Vec3[] = [a, b, c, d];
  for (const i of [0, 1, 2, 0, 2, 3]) {
    const p = corners[i];
    buf.position.push(p[0], p[1], p[2]);
  }
}

/** Vertical face looking into the room, standing `out` metres off the wall plane. */
function pushWallFace(
  buf: QuadBuffer,
  run: WallRun,
  s0: number,
  s1: number,
  y0: number,
  y1: number,
  out: number,
): void {
  pushQuad(
    buf,
    pointOf(run, s0, y0, out),
    pointOf(run, s1, y0, out),
    pointOf(run, s1, y1, out),
    pointOf(run, s0, y1, out),
  );
}

/** Horizontal face looking down (underside of the wall angle). */
function pushSoffit(
  buf: QuadBuffer,
  run: WallRun,
  s0: number,
  s1: number,
  y: number,
  outWall: number,
  outEdge: number,
): void {
  pushQuad(
    buf,
    pointOf(run, s0, y, outWall),
    pointOf(run, s1, y, outWall),
    pointOf(run, s1, y, outEdge),
    pointOf(run, s0, y, outEdge),
  );
}

/** Horizontal face looking up (top edge of the skirting board). */
function pushTopFace(
  buf: QuadBuffer,
  run: WallRun,
  s0: number,
  s1: number,
  y: number,
  outWall: number,
  outEdge: number,
): void {
  pushQuad(
    buf,
    pointOf(run, s0, y, outEdge),
    pointOf(run, s1, y, outEdge),
    pointOf(run, s1, y, outWall),
    pointOf(run, s0, y, outWall),
  );
}

function toGeometry(buf: QuadBuffer): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(buf.position, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds the painted room shell: an off-white upper wall over a dark teal dado
 * (the Night Shift Watch two-band paint job), a skirting board standing proud of
 * the wall at the floor and a wall angle tucked under the ceiling tiles. The
 * shell is static and never casts shadows, so every band is one merged mesh.
 */
export function createRoomWalls(): RoomWallsApi {
  const { backZ, sideX, backWidth, sideMinZ, sideMaxZ, height, dadoTop, skirtHeight, skirtDepth } =
    ROOM_WALLS;
  const { coveRise, coveDrop, coveDepth } = ROOM_WALLS;
  const { level: ceilingLevel, minX, maxX, minZ, maxZ } = ROOM_CEILING;

  const upperMat = new THREE.MeshStandardMaterial({
    name: 'Wall_Paint_Upper',
    color: UPPER_COLOR.studio,
    roughness: 0.69,
    metalness: 0,
  });
  const dadoMat = new THREE.MeshStandardMaterial({
    name: 'Wall_Paint_Dado',
    color: DADO_COLOR.studio,
    roughness: 0.51,
    metalness: 0,
  });
  const skirtMat = new THREE.MeshStandardMaterial({
    name: 'Wall_Skirting',
    color: SKIRT_COLOR.studio,
    roughness: 0.45,
    metalness: 0.06,
  });
  const coveMat = new THREE.MeshStandardMaterial({
    name: 'Wall_Ceiling_Angle',
    color: COVE_COLOR.studio,
    roughness: 0.5,
    metalness: 0.55,
  });

  const group = new THREE.Group();
  group.name = 'RoomWalls';

  // Paint and skirting cover the whole wall plane; the side runs continue
  // behind the back wall (hidden by it), exactly like the old flat planes did.
  const sideLength = sideMaxZ - sideMinZ;
  const shellRuns: WallRun[] = [
    {
      origin: [-backWidth / 2, 0, backZ],
      along: [1, 0, 0],
      normal: [0, 0, 1],
      length: backWidth,
    },
    {
      origin: [-sideX, 0, sideMaxZ],
      along: [0, 0, -1],
      normal: [1, 0, 0],
      length: sideLength,
    },
    {
      origin: [sideX, 0, sideMinZ],
      along: [0, 0, 1],
      normal: [-1, 0, 0],
      length: sideLength,
    },
  ];
  // The wall angle frames the ceiling field, so it ends flush with the last
  // row of tiles instead of running past the cutaway front.
  const coveRuns = openRoomRuns(minX, maxX, minZ, maxZ);

  const upperBuf: QuadBuffer = { position: [] };
  const dadoBuf: QuadBuffer = { position: [] };
  const skirtBuf: QuadBuffer = { position: [] };
  const coveBuf: QuadBuffer = { position: [] };

  for (const run of shellRuns) {
    pushWallFace(upperBuf, run, 0, run.length, dadoTop, height, 0);
    pushWallFace(dadoBuf, run, 0, run.length, 0, dadoTop, 0);

    // Skirting board: front face plus a top ledge closing it against the wall.
    pushWallFace(skirtBuf, run, 0, run.length, 0, skirtHeight, skirtDepth);
    pushTopFace(skirtBuf, run, 0, run.length, skirtHeight, 0, skirtDepth);
  }

  for (const run of coveRuns) {
    const yBottom = ceilingLevel - coveDrop;
    pushWallFace(coveBuf, run, 0, run.length, yBottom, ceilingLevel + coveRise, coveDepth);
    pushSoffit(coveBuf, run, 0, run.length, yBottom, 0, coveDepth);
  }

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [upperMat, dadoMat, skirtMat, coveMat];

  const addMesh = (name: string, buf: QuadBuffer, mat: THREE.Material) => {
    const geo = toGeometry(buf);
    geos.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  addMesh('WallPaintUpper', upperBuf, upperMat);
  addMesh('WallPaintDado', dadoBuf, dadoMat);
  addMesh('WallSkirting', skirtBuf, skirtMat);
  addMesh('WallCeilingAngle', coveBuf, coveMat);

  const applyLighting = (mode: LightingMode) => {
    const key = mode === 'studio' ? 'studio' : 'night';
    upperMat.color.setHex(UPPER_COLOR[key]);
    dadoMat.color.setHex(DADO_COLOR[key]);
    skirtMat.color.setHex(SKIRT_COLOR[key]);
    coveMat.color.setHex(COVE_COLOR[key]);
  };

  const dispose = () => {
    for (const geo of geos) geo.dispose();
    for (const mat of mats) mat.dispose();
  };

  return { group, applyLighting, dispose };
}
