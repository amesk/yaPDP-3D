import * as THREE from 'three';
import { createCrtGlassMaterial } from '../scene/crtGlassMaterial';
import { createCrtRollBandMaterial } from '../scene/crtRollBand';
import { batchStaticSubtree } from '../scene/staticBatching';
import {
  KEY_TOTAL_COLS,
  KEY_TOTAL_ROWS,
  KEY_UNIT,
  VT100_KEYS,
  VT100KeyDef,
} from './keyLayout';

export interface VT100LedRefs {
  online: THREE.MeshStandardMaterial;
  local: THREE.MeshStandardMaterial;
  kbdLocked: THREE.MeshStandardMaterial;
  l1: THREE.MeshStandardMaterial;
  l2: THREE.MeshStandardMaterial;
  l3: THREE.MeshStandardMaterial;
  l4: THREE.MeshStandardMaterial;
}

export interface VT100KeyHandle {
  def: VT100KeyDef;
  group: THREE.Group;
  restLocalY: number;
  travel: number;
  currentPress: number;
  targetPress: number;
}

export interface VT100Assembly {
  root: THREE.Group;
  screenMaterial: THREE.MeshStandardMaterial;
  /** Vertical-hold roll band overlay; uniforms are driven by the device tick. */
  crtRollBandMaterial: THREE.ShaderMaterial;
  keys: Map<string, VT100KeyHandle>;
  keyHitMeshes: THREE.Object3D[];
  leds: VT100LedRefs;
  dispose: () => void;
}

// ---------- Side Profile Helpers (Exact 1978 DEC VT100 photo silhouette) ----------

// Authoritative bevel & dark wrap-around raise constants (in meters)
const TAN_BEVEL_SIZE = 0.002;
const TAN_BEVEL_THICK = 0.002;
const DARK_BEVEL_SIZE = 0.0015;
const DARK_BEVEL_THICK = 0.0015;
// Dark CRT wrap band rises slightly and uniformly above the light tan shell outer surface
const DARK_RAISE = 0.004;

// Single authoritative front face slope shared by tan shell, chin apron, dark CRT hood & badge!
const FRONT_SLOPE_BOT_Z = 0.160;
const FRONT_SLOPE_BOT_Y = 0.126;
const FRONT_SLOPE_TOP_Z = 0.099;
const FRONT_SLOPE_TOP_Y = 0.344;
const FRONT_DZ = FRONT_SLOPE_BOT_Z - FRONT_SLOPE_TOP_Z; // 0.061
const FRONT_DY = FRONT_SLOPE_TOP_Y - FRONT_SLOPE_BOT_Y; // 0.218
const FRONT_LEN = Math.hypot(FRONT_DZ, FRONT_DY);
const FRONT_SLOPE_ANGLE = -Math.atan2(FRONT_DZ, FRONT_DY); // ~ -0.2728 rad (-15.63 deg)
// Unit outward normal of the sloped front face (+Z forward, +Y slightly up)
const FRONT_NORM_Z = FRONT_DY / FRONT_LEN;
const FRONT_NORM_Y = FRONT_DZ / FRONT_LEN;
// Unit tangent running UP along the sloped front face
const FRONT_TAN_Z = -FRONT_DZ / FRONT_LEN;
const FRONT_TAN_Y = FRONT_DY / FRONT_LEN;

// Shared brow & roof curve parameters (exact C1 tangent continuity with front slope!)
const UPPER_REAR_Z = -0.178;
const ROOF_REAR_Z = -0.148;
const ROOF_REAR_Y = 0.354;
const ROOF_PEAK: [number, number] = [-0.015, 0.366];
const TOP_FRONT_CORNER: [number, number] = [0.070, 0.363];
const BROW_CTRL: [number, number] = [
  FRONT_SLOPE_TOP_Z + FRONT_TAN_Z * 0.020,
  FRONT_SLOPE_TOP_Y + FRONT_TAN_Y * 0.020,
];
const CHIN_START_Z = 0.148;
const CHIN_CTRL_Z = FRONT_SLOPE_BOT_Z + (FRONT_SLOPE_BOT_Y - 0.110) * (FRONT_DZ / FRONT_DY);

/** Exact Z coordinate on the raw tan sloped front face at height y */
function frontZAtY(y: number): number {
  const t = (y - FRONT_SLOPE_BOT_Y) / FRONT_DY;
  return FRONT_SLOPE_BOT_Z - t * FRONT_DZ;
}

/**
 * Helper to extrude a 2D (z, y) side profile along the X axis from x0 to x1.
 * Inside Shape: x_shape = +z_world, y_shape = +y_world.
 * After rotateY(-PI/2): (x_s, y_s, z_e) -> (-z_e, y_s, +x_s).
 * Wait: if we want X to run strictly [x0, x1], simply flip X after rotateY(-PI/2) or use rotateY(+PI/2)!
 * Let's verify rotateY(+PI/2): (x, y, z) -> (z, y, -x).
 * So if we draw Shape with x_shape = -z_world, y_shape = +y_world,
 * and extrude depth = (x1 - x0), then rotateY(+PI/2) and translate X by x0:
 *   x_world = x0 + z_extrude ∈ [x0, x1]
 *   y_world = y_shape
 *   z_world = -(-z_world) = +z_world !!
 * 100% EXACT and zero mirror confusion!
 */
function extrudeSideProfileX(
  zyPoints: [number, number][],
  x0: number,
  x1: number,
  bevel?: { thickness: number; size: number; segments?: number },
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Walk reverse so (-z, y) shape keeps clean outward normals
  zyPoints.forEach(([z, y], idx) => {
    if (idx === 0) shape.moveTo(-z, y);
    else shape.lineTo(-z, y);
  });
  shape.closePath();

  const width = x1 - x0;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: Boolean(bevel),
    bevelThickness: bevel?.thickness ?? 0,
    bevelSize: bevel?.size ?? 0,
    bevelSegments: bevel?.segments ?? 3,
    curveSegments: 16,
  });
  geo.rotateY(Math.PI / 2);
  geo.translate(x0, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

// Smooth quadratic curve sampler for clean side silhouettes
function qCurve(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  steps = 8,
): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    out.push([
      mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0],
      mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1],
    ]);
  }
  return out;
}

/**
 * Samples the exact raw tan upper contour from the top of the front slope, around the rounded brow,
 * and back along the gently arched roof down to `minRearZ`.
 */
function sampleTanBrowAndRoofPoints(minRearZ = ROOF_REAR_Z): [number, number][] {
  const full: [number, number][] = [
    [FRONT_SLOPE_TOP_Z, FRONT_SLOPE_TOP_Y],
    ...qCurve([FRONT_SLOPE_TOP_Z, FRONT_SLOPE_TOP_Y], BROW_CTRL, TOP_FRONT_CORNER, 14),
    ...qCurve(TOP_FRONT_CORNER, ROOF_PEAK, [ROOF_REAR_Z, ROOF_REAR_Y], 16),
  ];
  const out: [number, number][] = [];
  for (let i = 0; i < full.length; i++) {
    const pt = full[i];
    if (pt[0] >= minRearZ) {
      out.push(pt);
    } else {
      if (i > 0) {
        const prev = full[i - 1];
        const t = (minRearZ - prev[0]) / (pt[0] - prev[0]);
        out.push([minRearZ, prev[1] + t * (pt[1] - prev[1])]);
      }
      break;
    }
  }
  return out;
}

/** Evaluates the raw tan roof Y coordinate at a given Z along the arched roof curve */
function sampleTanRoofYAtZ(targetZ: number): number {
  const pts = sampleTanBrowAndRoofPoints(ROOF_REAR_Z);
  for (let i = 1; i < pts.length; i++) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    if (p0[0] >= targetZ && targetZ >= p1[0]) {
      const denom = p1[0] - p0[0];
      if (Math.abs(denom) < 1e-6) return p0[1];
      const t = (targetZ - p0[0]) / denom;
      return p0[1] + t * (p1[1] - p0[1]);
    }
  }
  return ROOF_PEAK[1];
}

/**
 * Offsets an open polyline (walking UP front face -> brow -> BACK along roof)
 * uniformly outward along exact vertex miter normals by `dist`.
 * Interior lies to the LEFT of travel, so outward normal for (dz, dy) is (+dy, -dz).
 */
function offsetPolylineOutward(pts: [number, number][], dist: number): [number, number][] {
  const n = pts.length;
  if (n < 2) return pts.slice();

  const segNormals: [number, number][] = [];
  for (let i = 0; i < n - 1; i++) {
    const dz = pts[i + 1][0] - pts[i][0];
    const dy = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dz, dy) || 1;
    segNormals.push([dy / len, -dz / len]);
  }

  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    if (i === 0) {
      const [nz, ny] = segNormals[0];
      out.push([pts[0][0] + nz * dist, pts[0][1] + ny * dist]);
    } else if (i === n - 1) {
      const [nz, ny] = segNormals[n - 2];
      out.push([pts[n - 1][0] + nz * dist, pts[n - 1][1] + ny * dist]);
    } else {
      const n0 = segNormals[i - 1];
      const n1 = segNormals[i];
      let mz = n0[0] + n1[0];
      let my = n0[1] + n1[1];
      const mlen = Math.hypot(mz, my);
      if (mlen < 1e-6) {
        out.push([pts[i][0] + n0[0] * dist, pts[i][1] + n0[1] * dist]);
      } else {
        mz /= mlen;
        my /= mlen;
        const dot = Math.max(0.5, mz * n0[0] + my * n0[1]);
        const scale = dist / dot;
        out.push([pts[i][0] + mz * scale, pts[i][1] + my * scale]);
      }
    }
  }
  return out;
}

/**
 * Builds the exact upper clamshell side profile (y = 0.110 .. 0.366) from rear z = -0.178 to front.
 * Optionally trims the front back to `frontStopZ` for the hollow CRT bay section!
 */
function upperClamshellProfile(frontStopZ?: number): [number, number][] {
  if (frontStopZ !== undefined) {
    // Rear solid half behind the open CRT recess bay
    const roofY = sampleTanRoofYAtZ(frontStopZ);
    const roofPts = sampleTanBrowAndRoofPoints(ROOF_REAR_Z).filter(([z]) => z < frontStopZ);
    return [
      [UPPER_REAR_Z, 0.110],
      [frontStopZ, 0.110],
      [frontStopZ, roofY],
      ...roofPts,
      ...qCurve([ROOF_REAR_Z, ROOF_REAR_Y], [UPPER_REAR_Z, 0.346], [UPPER_REAR_Z, 0.312], 8),
    ];
  }

  // Full outer profile (right solid panel & left cheek wall!)
  const browAndRoof = sampleTanBrowAndRoofPoints(ROOF_REAR_Z);
  return [
    [UPPER_REAR_Z, 0.110],
    [CHIN_START_Z, 0.110],
    ...qCurve([CHIN_START_Z, 0.110], [CHIN_CTRL_Z, 0.110], [FRONT_SLOPE_BOT_Z, FRONT_SLOPE_BOT_Y], 6),
    ...browAndRoof,
    ...qCurve([ROOF_REAR_Z, ROOF_REAR_Y], [UPPER_REAR_Z, 0.346], [UPPER_REAR_Z, 0.312], 8),
  ];
}

/**
 * Exact lower base side profile matching the photo:
 * Nearly flush sides with the upper shell, deeply stepped back FRONT wall under overhanging chin!
 */
function lowerBaseProfile(): [number, number][] {
  return [
    [-0.170, 0.008],
    [0.072, 0.008],
    ...qCurve([0.072, 0.008], [0.086, 0.008], [0.086, 0.022], 6),
    [0.086, 0.076],
    ...qCurve([0.086, 0.076], [0.086, 0.098], [0.112, 0.104], 6),
    [0.152, 0.104],
    [0.152, 0.110],
    [-0.176, 0.110],
    [-0.176, 0.026],
    ...qCurve([-0.176, 0.026], [-0.176, 0.008], [-0.170, 0.008], 5),
  ];
}

// ---------- Lofted Hollow Funnel Bezel (deep rounded anti-glare CRT shroud) ----------

function sampleRoundedRectLoop(
  w: number,
  yBot: number,
  yTop: number,
  r: number,
  cornerSegs = 8,
): [number, number][] {
  const hw = w / 2;
  const h = yTop - yBot;
  const cr = Math.min(r, hw * 0.9, h * 0.48);
  const yc = (yBot + yTop) / 2;
  const hy = h / 2;

  const corners: [number, number, number][] = [
    [hw - cr, hy - cr, 0],
    [-hw + cr, hy - cr, Math.PI / 2],
    [-hw + cr, -hy + cr, Math.PI],
    [hw - cr, -hy + cr, (Math.PI * 3) / 2],
  ];

  const pts: [number, number][] = [];
  for (const [cx, cy, startAng] of corners) {
    for (let s = 0; s <= cornerSegs; s++) {
      const a = startAng + (s / cornerSegs) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * cr, yc + cy + Math.sin(a) * cr]);
    }
  }
  return pts;
}

function buildHollowFunnel(
  outerW: number,
  outerH: number,
  outerR: number,
  innerW: number,
  innerH: number,
  innerR: number,
  frontZ: number,
  backZ: number,
  cornerSegs = 8,
): THREE.BufferGeometry {
  const fOuter = sampleRoundedRectLoop(outerW, -outerH / 2, outerH / 2, outerR, cornerSegs);
  const fLip = sampleRoundedRectLoop(
    outerW - 0.016,
    -outerH / 2 + 0.012,
    outerH / 2 - 0.012,
    Math.max(0.008, outerR - 0.006),
    cornerSegs,
  );
  const fInner = sampleRoundedRectLoop(innerW, -innerH / 2, innerH / 2, innerR, cornerSegs);
  const ringLen = fOuter.length;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const addRing = (pts: [number, number][], z: number, v: number) => {
    const base = positions.length / 3;
    for (let i = 0; i < ringLen; i++) {
      positions.push(pts[i][0], pts[i][1], z);
      uvs.push(i / ringLen, v);
    }
    return base;
  };

  const rOuterBack = addRing(fOuter, backZ - 0.018, 0);
  const rOuterFront = addRing(fOuter, frontZ, 0.35);
  const rLip = addRing(fLip, frontZ + 0.0012, 0.55);
  const rInnerBack = addRing(fInner, backZ, 1.0);

  const connect = (rowA: number, rowB: number) => {
    for (let i = 0; i < ringLen; i++) {
      const next = (i + 1) % ringLen;
      indices.push(rowA + i, rowA + next, rowB + next, rowA + i, rowB + next, rowB + i);
    }
  };

  connect(rOuterBack, rOuterFront);
  connect(rOuterFront, rLip);
  connect(rLip, rInnerBack);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ---------- Procedural Pebble Grain Texture ----------

function createPebbleBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  let seed = 197808;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 114 + Math.floor(rand() * 30);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

// ---------- Iconic Small DEC "digital VT100" Badge (exact photo placement & size!) ----------

function createDigitalBadgeTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 112;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Matte black backplate: dead-flat black so the badge never picks up a gloss sheen
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  // Subtle bronze-tan frame border
  ctx.strokeStyle = '#75614a';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, width - 8, height - 8);

  // 7 tiny iconic square "digital" boxes
  const letters = ['d', 'i', 'g', 'i', 't', 'a', 'l'];
  const box = 42;
  const gap = 5;
  const startX = 18;
  const startY = Math.floor((height - box) / 2);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 32px "DM Sans", Arial, sans-serif';
  letters.forEach((ch, idx) => {
    const x = startX + idx * (box + gap);
    ctx.fillStyle = '#e8d7b8';
    ctx.fillRect(x, startY, box, box);
    ctx.fillStyle = '#1b1715';
    ctx.fillText(ch, x + box / 2, startY + box / 2 + 1);
  });

  // Classic red-terracotta "VT100" lettering right next to digital logo
  ctx.textAlign = 'left';
  ctx.fillStyle = '#d45a3d';
  ctx.font = '700 44px "DM Sans", Arial, sans-serif';
  ctx.fillText('VT100', 356, height / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------- Rear DEC serial nameplate (authentic light silver-gray sticker!) ----------

function createRearPlateTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#dcd7c9';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#736c5e';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, width - 8, height - 8);

  // Tiny digital logo boxes
  const letters = ['d', 'i', 'g', 'i', 't', 'a', 'l'];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 18px "DM Sans", Arial, sans-serif';
  letters.forEach((ch, idx) => {
    const x = 18 + idx * 20;
    ctx.fillStyle = '#1b1816';
    ctx.fillRect(x, 18, 17, 22);
    ctx.fillStyle = '#efeae0';
    ctx.fillText(ch, x + 8.5, 29.5);
  });

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1b1816';
  ctx.font = '700 22px "IBM Plex Mono", monospace';
  ctx.fillText('MODEL  VT100 - AA', 176, 30);

  ctx.font = '600 16px "IBM Plex Mono", monospace';
  ctx.fillText('Hz  50/60', 22, 68);
  ctx.fillText('V   120/220-240', 176, 68);
  ctx.fillText('SN  KCP 21788', 22, 96);
  ctx.fillText('W   95   A  2.0 / 1.3', 176, 96);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createManufacturedStickerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ece9df';
  ctx.fillRect(0, 0, 256, 192);
  ctx.strokeStyle = '#b4ad9d';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 244, 180);

  ctx.fillStyle = '#24211e';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 24px "DM Sans", Arial, sans-serif';
  ctx.fillText('MANUFACTURED', 128, 52);
  ctx.font = '700 32px "IBM Plex Mono", monospace';
  ctx.fillText('AUGUST', 128, 96);
  ctx.fillText('1980', 128, 134);
  ctx.font = '500 15px "DM Sans", Arial, sans-serif';
  ctx.fillText('South Beach P.F.A.', 128, 166);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createQcStampTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 160, 128);
  ctx.strokeStyle = 'rgba(42, 46, 52, 0.72)';
  ctx.lineWidth = 6;
  ctx.strokeRect(12, 16, 136, 96);
  ctx.fillStyle = 'rgba(42, 46, 52, 0.78)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 34px "IBM Plex Mono", monospace';
  ctx.fillText('H.P.', 80, 46);
  ctx.fillText('202', 80, 86);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createKeyboardLedLegendTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 768, 64);

  ctx.fillStyle = '#ddd3be';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 19px "DM Sans", Arial, sans-serif';
  const labels = ['ON LINE', 'LOCAL', 'KBD LOCKED', 'L1', 'L2', 'L3', 'L4'];
  labels.forEach((lbl, i) => {
    const x = 68 + i * 105;
    ctx.fillText(lbl, x, 32);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------- Authentic Dark Espresso Sculpted Keycaps (matching the real photo!) ----------

function createKeyTopTexture(def: VT100KeyDef): THREE.CanvasTexture {
  const scale = 128;
  const cw = Math.max(128, Math.round(def.w * scale));
  const ch = Math.max(128, Math.round(def.h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;

  // Authentic glossy dark espresso-umber keycap tops (slight subtle hue variation on special keys)
  let topCenter = '#322b25';
  let topEdge = '#1e1915';
  let textColor = '#f4ebd9';

  if (def.id === 'SETUP' || def.id === 'BREAK') {
    topCenter = '#433329';
    topEdge = '#271e18';
    textColor = '#ffd4a3';
  } else if (def.group === 'modifier') {
    topCenter = '#2d2621';
    topEdge = '#1a1512';
  }

  const grad = ctx.createRadialGradient(
    cw / 2,
    ch / 2,
    Math.min(cw, ch) * 0.08,
    cw / 2,
    ch / 2,
    Math.max(cw, ch) * 0.68,
  );
  grad.addColorStop(0, topCenter);
  grad.addColorStop(1, topEdge);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, cw, ch);

  // Subtle glossy dish rim catchlight
  ctx.strokeStyle = 'rgba(255,244,225,0.12)';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, cw - 8, ch - 8);

  if (!def.label) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const lines = def.label.split('\n');
  if (def.subLabel) {
    ctx.font = `600 ${Math.floor(ch * 0.27)}px "DM Sans", Arial, sans-serif`;
    ctx.fillText(def.subLabel, cw * 0.5, ch * 0.3);
    ctx.font = `600 ${Math.floor(ch * 0.31)}px "DM Sans", Arial, sans-serif`;
    ctx.fillText(lines[0], cw * 0.5, ch * 0.68);
  } else if (lines.length === 2) {
    const fs = Math.min(26, Math.floor(Math.min(cw, ch) * 0.22));
    ctx.font = `600 ${fs}px "DM Sans", Arial, sans-serif`;
    ctx.fillText(lines[0], cw * 0.5, ch * 0.37);
    ctx.fillText(lines[1], cw * 0.5, ch * 0.65);
  } else if (def.label.length === 1) {
    const fs = Math.floor(Math.min(cw, ch) * 0.44);
    ctx.font = `600 ${fs}px "DM Sans", Arial, sans-serif`;
    ctx.fillText(def.label, cw * 0.5, ch * 0.52);
  } else {
    const fs = Math.min(32, Math.floor((cw * 0.72) / Math.max(2.6, def.label.length * 0.68)));
    ctx.font = `600 ${fs}px "DM Sans", Arial, sans-serif`;
    ctx.fillText(def.label, cw * 0.5, ch * 0.52);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------- Sculpted Tapered Keycap Geometry ----------

function buildTaperedKeyGeometry(
  topW: number,
  topD: number,
  botW: number,
  botD: number,
  height: number,
): THREE.BufferGeometry {
  const hwT = topW / 2;
  const hdT = topD / 2;
  const hwB = botW / 2;
  const hdB = botD / 2;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
  ) => {
    const base = positions.length / 3;
    positions.push(...p0, ...p1, ...p2, ...p3);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  pushQuad([-hwB, 0, hdB], [hwB, 0, hdB], [hwT, height, hdT], [-hwT, height, hdT]);
  pushQuad([hwB, 0, -hdB], [-hwB, 0, -hdB], [-hwT, height, -hdT], [hwT, height, -hdT]);
  pushQuad([-hwB, 0, -hdB], [-hwB, 0, hdB], [-hwT, height, hdT], [-hwT, height, -hdT]);
  pushQuad([hwB, 0, hdB], [hwB, 0, -hdB], [hwT, height, -hdT], [hwT, height, hdT]);
  pushQuad([-hwB, 0, -hdB], [hwB, 0, -hdB], [hwB, 0, hdB], [-hwB, 0, hdB]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ---------- Curved 12-inch CRT Tube Face ----------

function buildCurvedCrtScreen(width: number, height: number, bulge = 0.017): THREE.BufferGeometry {
  const segX = 28;
  const segY = 20;
  const geo = new THREE.PlaneGeometry(width, height, segX, segY);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const nx = x / (width * 0.5);
    const ny = y / (height * 0.5);
    const zOffset = bulge * Math.max(0, 1 - 0.55 * nx * nx - 0.35 * ny * ny - 0.1 * nx * nx * ny * ny);
    pos.setZ(i, zOffset);
  }
  geo.computeVertexNormals();
  return geo;
}

// ---------- Main Assembly Builder (1:1 Faithful to Reference DEC VT100 Photo!) ----------

export function buildVT100Terminal(
  screenCanvas: HTMLCanvasElement,
  maxAnisotropy = 4,
): VT100Assembly {
  const root = new THREE.Group();
  root.name = 'DEC_VT100_Terminal';

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableTexs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    t.anisotropy = maxAnisotropy;
    disposableTexs.push(t);
    return t;
  };

  const pebbleBump = trackTex(createPebbleBumpTexture());

  // Authentic cream-biscuit DEC VT100 ABS plastic matching the reference photo & renders
  const matTan = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'DEC_VT100_Tan_ABS',
      color: 0xd7be8f,
      roughness: 0.56,
      metalness: 0.02,
      bumpMap: pebbleBump,
      bumpScale: 0.00028,
    }),
  );

  // Sleek satin charcoal-espresso wrap-around hood & keyboard faceplate catching soft room reflections
  const matDarkShell = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'DEC_Dark_Umber_Hood',
      color: 0x22201e,
      roughness: 0.30,
      metalness: 0.08,
      bumpMap: pebbleBump,
      bumpScale: 0.00018,
    }),
  );

  const matDarkMatte = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'DEC_Recess_Matte',
      color: 0x1d1815,
      roughness: 0.78,
      metalness: 0.02,
    }),
  );

  const matRubber = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Rubber_Feet_Cable',
      color: 0x171412,
      roughness: 0.9,
      metalness: 0.0,
    }),
  );

  const matKeyBody = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'DEC_Keycap_Espresso',
      color: 0x27211c,
      roughness: 0.34,
      metalness: 0.05,
    }),
  );

  const matMetal = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Brushed_Steel_IO',
      color: 0xc2c6cc,
      roughness: 0.3,
      metalness: 0.86,
    }),
  );

  const matBrass = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Brass_Pins',
      color: 0xd9a84e,
      roughness: 0.28,
      metalness: 0.92,
    }),
  );

  const matRockerRed = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'AC_Switch_Red',
      color: 0xc93524,
      roughness: 0.42,
      metalness: 0.04,
    }),
  );

  const screenTex = trackTex(new THREE.CanvasTexture(screenCanvas));
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.minFilter = THREE.LinearFilter;
  screenTex.magFilter = THREE.LinearFilter;
  screenTex.generateMipmaps = false;

  const screenMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'VT100_CRT_Phosphor',
      color: 0x000000,
      map: screenTex,
      emissive: 0xffffff,
      emissiveMap: screenTex,
      emissiveIntensity: 1.0,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.0,
      toneMapped: false,
    }),
  );

  // =========================================================================
  // 1. ASYMMETRIC DEC VT100 MONITOR UNIT (EXACTLY matching the reference photo!)
  //    Total width: 0.458m (x ∈ [-0.229, +0.229])
  //    CRT dark band on LEFT: x ∈ [-0.211, +0.081] (center x = -0.065)
  //    Solid blank tan panel on RIGHT: x ∈ [+0.081, +0.229] (holds [digital] VT100 badge!)
  // =========================================================================
  const chassis = new THREE.Group();
  chassis.name = 'VT100_Chassis';
  chassis.position.set(0, 0, -0.14);
  root.add(chassis);

  // Horizontal X split coordinates
  const X_LEFT = -0.228;
  const X_CRT_L = -0.208; // thin 20mm raised tan cheek wall on far left!
  const X_CRT_R = 0.084; // boundary between dark CRT wrap band and right solid tan panel
  const X_RIGHT = 0.228;
  const CRT_CX = (X_CRT_L + X_CRT_R) / 2; // -0.062

  // 4 rubber feet sitting flush on desk y = 0
  const footGeo = trackGeo(new THREE.CylinderGeometry(0.015, 0.017, 0.008, 16));
  [
    [-0.17, 0.03],
    [0.17, 0.03],
    [-0.17, -0.14],
    [0.17, -0.14],
  ].forEach(([fx, fz]) => {
    const foot = new THREE.Mesh(footGeo, matRubber);
    foot.position.set(fx, 0.004, fz);
    foot.castShadow = true;
    foot.receiveShadow = true;
    chassis.add(foot);
  });

  // Lower base chassis in SAME warm golden-tan plastic, deeply recessed under front chin!
  const baseGeo = trackGeo(
    extrudeSideProfileX(lowerBaseProfile(), X_LEFT + 0.004, X_RIGHT - 0.004, {
      thickness: 0.005,
      size: 0.003,
      segments: 3,
    }),
  );
  const baseMesh = new THREE.Mesh(baseGeo, matTan);
  baseMesh.name = 'Chassis_Lower_Base';
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  chassis.add(baseMesh);

  // Crisp dark horizontal parting seam wrapping ENTIRE perimeter at y = 0.109.
  // The band must stay strictly proud of BOTH shells, otherwise it lands on
  // their planes and z-fights as a flickering dark stripe. Outer planes of the
  // neighbours (bevel included): upper clamshell rear z = -0.180, sides
  // x = +-0.228; lower base rear z = -0.179, front z = 0.155, sides x = +-0.229.
  // Keeping the band at 0.461 x 0.339 centred on z = -0.0125 puts its rear at
  // -0.182, its front at 0.157 and its sides at +-0.2305: 1.5 to 3 mm outside
  // every neighbouring face, so no plane is shared.
  const seamBand = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.461, 0.005, 0.339)),
    matDarkMatte,
  );
  seamBand.name = 'Chassis_Parting_Seam';
  seamBand.position.set(0, 0.109, -0.0125);
  chassis.add(seamBand);

  // Part A: RIGHT SOLID TAN FRONT/REAR PANEL (iconic blank sloped panel on right 32%!)
  // Compensate X for TAN_BEVEL_THICK so inner face sits EXACTLY at X_CRT_R and outer at X_RIGHT.
  const rightPanelGeo = trackGeo(
    extrudeSideProfileX(
      upperClamshellProfile(),
      X_CRT_R + TAN_BEVEL_THICK,
      X_RIGHT - TAN_BEVEL_THICK,
      {
        thickness: TAN_BEVEL_THICK,
        size: TAN_BEVEL_SIZE,
        segments: 3,
      },
    ),
  );
  const rightPanel = new THREE.Mesh(rightPanelGeo, matTan);
  rightPanel.name = 'Chassis_Right_Panel';
  rightPanel.castShadow = true;
  rightPanel.receiveShadow = true;
  chassis.add(rightPanel);

  // Part B: LEFT THIN TAN OUTER CHEEK LIP (20mm wide raised rim flanking left of CRT!)
  const leftCheekGeo = trackGeo(
    extrudeSideProfileX(
      upperClamshellProfile(),
      X_LEFT + TAN_BEVEL_THICK,
      X_CRT_L - TAN_BEVEL_THICK,
      {
        thickness: TAN_BEVEL_THICK,
        size: TAN_BEVEL_SIZE,
        segments: 3,
      },
    ),
  );
  const leftCheek = new THREE.Mesh(leftCheekGeo, matTan);
  leftCheek.name = 'Chassis_Left_Cheek';
  leftCheek.castShadow = true;
  leftCheek.receiveShadow = true;
  chassis.add(leftCheek);

  // Part C: REAR MAIN TAN BODY behind the CRT bay (cut at z = +0.032 so tilted CRT + backing stay 100% unobstructed!)
  const rearBayGeo = trackGeo(
    extrudeSideProfileX(upperClamshellProfile(0.032), X_CRT_L - 0.002, X_CRT_R + 0.002, {
      thickness: 0.001,
      size: TAN_BEVEL_SIZE,
      segments: 2,
    }),
  );
  const rearBay = new THREE.Mesh(rearBayGeo, matTan);
  rearBay.name = 'Chassis_Main_Shell';
  rearBay.castShadow = true;
  rearBay.receiveShadow = true;
  chassis.add(rearBay);

  // Part D: BOTTOM TAN SLOPED CHIN APRON directly below the dark CRT wrap band!
  // Same bevel size & exact slope line so it is 100% flush with leftCheek & rightPanel!
  const chinTopY = 0.166; // +TAN_BEVEL_SIZE => outer top edge sits cleanly at y = 0.168 under dark bezel
  const lowerApronProfile: [number, number][] = [
    [0.032, 0.110],
    [CHIN_START_Z, 0.110],
    ...qCurve([CHIN_START_Z, 0.110], [CHIN_CTRL_Z, 0.110], [FRONT_SLOPE_BOT_Z, FRONT_SLOPE_BOT_Y], 6),
    [frontZAtY(chinTopY), chinTopY],
    [0.032, chinTopY],
  ];
  const lowerApronGeo = trackGeo(
    extrudeSideProfileX(lowerApronProfile, X_CRT_L - 0.001, X_CRT_R + 0.001, {
      thickness: 0.001,
      size: TAN_BEVEL_SIZE,
      segments: 3,
    }),
  );
  const lowerApron = new THREE.Mesh(lowerApronGeo, matTan);
  lowerApron.name = 'Chassis_Front_Chin';
  lowerApron.castShadow = true;
  lowerApron.receiveShadow = true;
  chassis.add(lowerApron);

  // Part E: ICONIC DARK CHARCOAL-BROWN WRAP-AROUND ROOF & CRT BAND!!
  // Offset uniformly along the EXACT outward unit normals of the tan brow + roof curve
  // so the dark band rises evenly by DARK_RAISE (4mm) above the tan shell everywhere!
  const darkOuterOffset = TAN_BEVEL_SIZE + DARK_RAISE - DARK_BEVEL_SIZE; // 0.0045 (+0.0015 bevel => +0.0060 total!)
  const browRoofTanPts = sampleTanBrowAndRoofPoints(-0.128);
  const darkAnchorPts: [number, number][] = [
    [frontZAtY(FRONT_SLOPE_TOP_Y - 0.005), FRONT_SLOPE_TOP_Y - 0.005],
    ...browRoofTanPts,
  ];
  const darkOuterPts = offsetPolylineOutward(darkAnchorPts, darkOuterOffset);
  // Tuck the hidden overlap lip 0.2mm behind CRT_Hood_Funnel's front plane to prevent z-fighting
  darkOuterPts[0] = [
    darkOuterPts[0][0] - FRONT_NORM_Z * 0.0002,
    darkOuterPts[0][1] - FRONT_NORM_Y * 0.0002,
  ];
  const darkInnerPts = offsetPolylineOutward(darkAnchorPts, -0.006).reverse();
  const topBandProfile: [number, number][] = [...darkInnerPts, ...darkOuterPts];

  const topBandGeo = trackGeo(
    extrudeSideProfileX(
      topBandProfile,
      X_CRT_L + DARK_BEVEL_THICK,
      X_CRT_R - DARK_BEVEL_THICK,
      {
        thickness: DARK_BEVEL_THICK,
        size: DARK_BEVEL_SIZE,
        segments: 3,
      },
    ),
  );
  const topDarkBand = new THREE.Mesh(topBandGeo, matDarkShell);
  topDarkBand.name = 'CRT_Dark_Top_Band';
  topDarkBand.castShadow = true;
  topDarkBand.receiveShadow = true;
  chassis.add(topDarkBand);

  // Sloped Front CRT Surround + Deep Rounded Anti-Glare Funnel
  // Exact same slope angle & normal offset (+TAN_BEVEL_SIZE + DARK_RAISE) as topDarkBand!
  const crtBotY = 0.168;
  const crtTopY = FRONT_SLOPE_TOP_Y;
  const crtMidY = (crtBotY + crtTopY) / 2; // 0.256
  const totalFrontOffset = TAN_BEVEL_SIZE + DARK_RAISE; // 0.006m from raw tan slope => +4mm above tan outer face
  const frontGroup = new THREE.Group();
  frontGroup.name = 'VT100_Front_CRT_Assembly';
  frontGroup.position.set(
    CRT_CX,
    crtMidY + FRONT_NORM_Y * totalFrontOffset,
    frontZAtY(crtMidY) + FRONT_NORM_Z * totalFrontOffset,
  );
  frontGroup.rotation.x = FRONT_SLOPE_ANGLE;
  chassis.add(frontGroup);

  const bandW = X_CRT_R - X_CRT_L; // 0.292m (flush with leftCheek & rightPanel!)
  const bandH = (crtTopY - crtBotY) / FRONT_TAN_Y; // exact butt-joint from chin y=0.168 to brow start y=0.344!

  // Deep smooth dark charcoal funnel bezel sweeping inward to the curved 12" CRT glass
  // frontZ = 0 places the flat dark face EXACTLY +DARK_RAISE above the tan panel surface!
  const funnelGeo = trackGeo(
    buildHollowFunnel(bandW, bandH, 0.0035, 0.244, 0.156, 0.026, 0.0, -0.036, 8),
  );
  const funnelMesh = new THREE.Mesh(funnelGeo, matDarkShell);
  funnelMesh.name = 'CRT_Hood_Funnel';
  funnelMesh.receiveShadow = true;
  frontGroup.add(funnelMesh);

  // Dark backing plate sealing CRT bay behind the curved tube (safely in front of rearBay z=0.032)
  const crtBack = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(bandW, bandH, 0.014)),
    matDarkMatte,
  );
  crtBack.position.set(0, 0, -0.048);
  frontGroup.add(crtBack);

  // CURVED 12" CRT ACTIVE SCREEN (80x25 CanvasTexture — 100% OPEN & UNOBSTRUCTED!)
  const crtWidth = 0.254;
  const crtHeight = 0.166;
  const crtScreenGeo = trackGeo(buildCurvedCrtScreen(crtWidth, crtHeight, 0.016));
  const crtScreenMesh = new THREE.Mesh(crtScreenGeo, screenMaterial);
  crtScreenMesh.name = 'VT100_CRT_Screen';
  crtScreenMesh.position.set(0, 0, -0.037);
  frontGroup.add(crtScreenMesh);

  // Curved CRT glass dome using view-dependent Fresnel and off-axis overhead reflections
  const crtGlassGeo = trackGeo(buildCurvedCrtScreen(crtWidth, crtHeight, 0.017));
  const crtGlassMat = trackMat(createCrtGlassMaterial('CRT_Glass_Overlay'));
  const crtGlass = new THREE.Mesh(crtGlassGeo, crtGlassMat);
  crtGlass.name = 'VT100_CRT_Glass';
  crtGlass.position.set(0, 0, -0.034);
  crtGlass.renderOrder = 2;
  frontGroup.add(crtGlass);

  // Vertical-hold roll band sitting between the phosphor screen and the glass
  const crtRollBandMat = trackMat(createCrtRollBandMaterial('CRT_Roll_Band'));
  const crtRollBandGeo = trackGeo(buildCurvedCrtScreen(crtWidth, crtHeight, 0.0168));
  const crtRollBand = new THREE.Mesh(crtRollBandGeo, crtRollBandMat);
  crtRollBand.name = 'VT100_CRT_Roll_Band';
  crtRollBand.position.set(0, 0, -0.0355);
  crtRollBand.renderOrder = 3;
  frontGroup.add(crtRollBand);

  // ICONIC SMALL "[digital] VT100" BADGE seated flush on the sloped right tan panel!
  const badgeTex = trackTex(createDigitalBadgeTexture());
  // Matte black badge backplate: fully rough, non-metallic and without env reflections
  const badgeMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'DEC_Front_Badge',
      map: badgeTex,
      roughness: 1,
      metalness: 0,
      envMapIntensity: 0,
    }),
  );
  const badgeY = 0.188;
  const badgeDepth = 0.003;
  const badgeOffset = TAN_BEVEL_SIZE + badgeDepth * 0.5;
  const frontBadge = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.068, 0.015, badgeDepth)),
    badgeMat,
  );
  frontBadge.name = 'Chassis_Digital_Badge';
  frontBadge.position.set(
    X_CRT_R + 0.048,
    badgeY + FRONT_NORM_Y * badgeOffset,
    frontZAtY(badgeY) + FRONT_NORM_Z * badgeOffset,
  );
  frontBadge.rotation.x = FRONT_SLOPE_ANGLE;
  chassis.add(frontBadge);

  // Top-right cooling louver grille block (dense narrow parallel slots across right roof!)
  const topVentSlotGeo = trackGeo(new THREE.BoxGeometry(0.098, 0.0024, 0.0032));
  for (let i = 0; i < 16; i++) {
    const vz = -0.022 - i * 0.0076;
    const slot = new THREE.Mesh(topVentSlotGeo, matDarkMatte);
    slot.position.set(X_CRT_R + 0.068, sampleTanRoofYAtZ(vz) + TAN_BEVEL_SIZE + 0.0002, vz);
    chassis.add(slot);
  }

  // Authentic curved wrap-around upper rear cooling louvers across the CRT side (rear view right!)
  const rearLouverPts: [number, number][] = [
    ...qCurve([ROOF_REAR_Z, ROOF_REAR_Y], [UPPER_REAR_Z, 0.346], [UPPER_REAR_Z, 0.312], 8),
    [UPPER_REAR_Z, 0.278],
  ];
  const rearLouverOuter = offsetPolylineOutward(
    [[ROOF_REAR_Z + 0.014, sampleTanRoofYAtZ(ROOF_REAR_Z + 0.014)], ...rearLouverPts],
    TAN_BEVEL_SIZE + 0.0005,
  );
  const rearLouverInner = offsetPolylineOutward(
    [[ROOF_REAR_Z + 0.014, sampleTanRoofYAtZ(ROOF_REAR_Z + 0.014)], ...rearLouverPts],
    -0.002,
  ).reverse();
  const rearLouverShape = [...rearLouverInner, ...rearLouverOuter];
  const rearLouverGeo = trackGeo(extrudeSideProfileX(rearLouverShape, -0.0018, 0.0018));
  for (let i = 0; i < 30; i++) {
    const lx = X_LEFT + 0.022 + i * 0.0094;
    if (lx > X_CRT_R - 0.002) break;
    const slotMesh = new THREE.Mesh(rearLouverGeo, matDarkMatte);
    slotMesh.position.x = lx;
    chassis.add(slotMesh);
  }

  // Rear view LEFT side (+X, behind blank front-right panel): tall vertical STP / Logic I/O door
  const rearIO = new THREE.Group();
  rearIO.name = 'Chassis_Rear_IO';
  rearIO.position.set(0, 0, UPPER_REAR_Z - TAN_BEVEL_SIZE);
  rearIO.rotation.y = Math.PI;
  chassis.add(rearIO);

  // Remember: because rearIO is rotated PI around Y, rearIO local +X maps to world -X (viewer RIGHT from rear)!
  // So viewer LEFT from rear (world +X) is negative local X in rearIO.
  const doorShape = new THREE.Shape();
  const dw = 0.104;
  const dh = 0.252;
  const dr = 0.012;
  doorShape.moveTo(-dw / 2 + dr, -dh / 2);
  doorShape.lineTo(dw / 2 - dr, -dh / 2);
  doorShape.quadraticCurveTo(dw / 2, -dh / 2, dw / 2, -dh / 2 + dr);
  doorShape.lineTo(dw / 2, dh / 2 - dr);
  doorShape.quadraticCurveTo(dw / 2, dh / 2, dw / 2 - dr, dh / 2);
  doorShape.lineTo(-dw / 2 + dr, dh / 2);
  doorShape.quadraticCurveTo(-dw / 2, dh / 2, -dw / 2, dh / 2 - dr);
  doorShape.lineTo(-dw / 2, -dh / 2 + dr);
  doorShape.quadraticCurveTo(-dw / 2, -dh / 2, -dw / 2 + dr, -dh / 2);

  const doorCx = -0.156; // world +0.156 (viewer's LEFT when looking at the rear!)
  const doorCy = 0.162;

  const doorGroove = new THREE.Mesh(
    trackGeo(new THREE.ExtrudeGeometry(doorShape, { depth: 0.002, bevelEnabled: false })),
    matDarkMatte,
  );
  doorGroove.scale.set(1.045, 1.022, 1);
  doorGroove.position.set(doorCx, doorCy, -0.0005);
  rearIO.add(doorGroove);

  const doorPanel = new THREE.Mesh(
    trackGeo(
      new THREE.ExtrudeGeometry(doorShape, {
        depth: 0.004,
        bevelEnabled: true,
        bevelThickness: 0.001,
        bevelSize: 0.001,
        bevelSegments: 2,
      }),
    ),
    matTan,
  );
  doorPanel.name = 'Rear_IO_Access_Door';
  doorPanel.position.set(doorCx, doorCy, 0.0002);
  doorPanel.castShadow = true;
  doorPanel.receiveShadow = true;
  rearIO.add(doorPanel);

  // 4 chrome Phillips corner screws on the vertical I/O door
  const screwGeo = trackGeo(new THREE.CylinderGeometry(0.0036, 0.0036, 0.003, 12));
  screwGeo.rotateX(Math.PI / 2);
  [
    [doorCx - 0.041, doorCy + 0.112],
    [doorCx + 0.041, doorCy + 0.112],
    [doorCx - 0.041, doorCy - 0.112],
    [doorCx + 0.041, doorCy - 0.112],
  ].forEach(([sx, sy]) => {
    const screw = new THREE.Mesh(screwGeo, matMetal);
    screw.position.set(sx, sy, 0.0052);
    rearIO.add(screw);
  });

  // Recessed vertical I/O bay along inner edge of the door (DB-25 + 2 BNCs + keyboard jack)
  const ioSlotX = doorCx + 0.036; // world +0.120
  const ioBay = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.022, 0.104, 0.008)),
    matDarkMatte,
  );
  ioBay.position.set(ioSlotX, 0.098, 0.0028);
  rearIO.add(ioBay);

  // Vertical DB-25 serial connector
  const db25 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.015, 0.046, 0.009)), matMetal);
  db25.position.set(ioSlotX, 0.124, 0.006);
  rearIO.add(db25);
  const db25Inner = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.009, 0.038, 0.008)), matRubber);
  db25Inner.position.set(ioSlotX, 0.124, 0.0085);
  rearIO.add(db25Inner);

  // 2 stacked metallic BNC jacks (VIDEO IN / MODEM)
  const bncGeo = trackGeo(new THREE.CylinderGeometry(0.0056, 0.0056, 0.014, 16));
  bncGeo.rotateX(Math.PI / 2);
  [0.088, 0.072].forEach((by) => {
    const bnc = new THREE.Mesh(bncGeo, matMetal);
    bnc.position.set(ioSlotX, by, 0.008);
    rearIO.add(bnc);
  });

  // Keyboard modular jack at bottom of vertical I/O bay
  const kbdJack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.014, 0.010)), matRubber);
  kbdJack.position.set(ioSlotX, 0.056, 0.006);
  rearIO.add(kbdJack);

  // Rear view RIGHT side (-X, below parting seam): fuse cap, voltage toggle, labels, AC IEC plate
  // Black knurled fuse holder
  const fuseHolder = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.010, 0.010, 0.014, 14)),
    matRubber,
  );
  fuseHolder.rotation.x = Math.PI / 2;
  fuseHolder.position.set(0.072, 0.086, 0.008);
  rearIO.add(fuseHolder);

  // Chrome voltage selector toggle switch
  const togglePlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.010, 0.022, 0.004)),
    matDarkMatte,
  );
  togglePlate.position.set(0.118, 0.084, 0.0);
  rearIO.add(togglePlate);
  const toggleBat = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0022, 0.0028, 0.012, 10)),
    matMetal,
  );
  toggleBat.rotation.x = Math.PI / 2 + 0.35;
  toggleBat.position.set(0.118, 0.086, 0.0045);
  rearIO.add(toggleBat);

  // Authentic light-silver DEC serial nameplate
  const plateTex = trackTex(createRearPlateTexture());
  const plateMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'DEC_Rear_Nameplate',
      map: plateTex,
      roughness: 0.42,
      metalness: 0.14,
    }),
  );
  const plateMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.118, 0.030)), plateMat);
  plateMesh.position.set(0.092, 0.056, -0.0005);
  rearIO.add(plateMesh);

  // White "MANUFACTURED AUGUST 1980" inspection sticker
  const mfgTex = trackTex(createManufacturedStickerTexture());
  const mfgMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'DEC_Mfg_Sticker',
      map: mfgTex,
      roughness: 0.65,
      metalness: 0.0,
    }),
  );
  const mfgMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.044, 0.032)), mfgMat);
  mfgMesh.position.set(-0.005, 0.062, -0.0005);
  rearIO.add(mfgMesh);

  // Tilted H.P. 202 QC stamp
  const qcTex = trackTex(createQcStampTexture());
  const qcMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'DEC_QC_Stamp',
      map: qcTex,
      transparent: true,
      roughness: 0.78,
      metalness: 0.0,
    }),
  );
  const qcMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.034, 0.026)), qcMat);
  qcMesh.position.set(-0.066, 0.068, -0.0005);
  qcMesh.rotation.z = -0.26;
  rearIO.add(qcMesh);

  // Dark recessed bottom AC power inlet plate with IEC C14 3-prong socket & locking screw
  const acPlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.092, 0.028, 0.008)),
    matDarkMatte,
  );
  acPlate.position.set(0.094, 0.022, -0.0005);
  rearIO.add(acPlate);

  const acScrew = new THREE.Mesh(screwGeo, matMetal);
  acScrew.position.set(0.060, 0.022, 0.0038);
  rearIO.add(acScrew);

  const iecSocket = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.032, 0.020, 0.008)),
    matRubber,
  );
  iecSocket.position.set(0.114, 0.022, 0.0025);
  rearIO.add(iecSocket);
  const pinGeo = trackGeo(new THREE.BoxGeometry(0.0026, 0.006, 0.006));
  [-0.008, 0, 0.008].forEach((px, idx) => {
    const pin = new THREE.Mesh(pinGeo, matBrass);
    pin.position.set(0.114 + px, idx === 1 ? 0.026 : 0.019, 0.005);
    rearIO.add(pin);
  });

  // =========================================================================
  // 2. DETACHED DEC VT100 KEYBOARD (exact photo look!)
  //    Golden-tan wedge shell with crisp horizontal parting seam,
  //    continuous dark espresso faceplate, ALL 83 glossy dark espresso keycaps!
  // =========================================================================
  const keyboard = new THREE.Group();
  keyboard.name = 'VT100_Keyboard';
  keyboard.position.set(0, 0, 0.198);
  root.add(keyboard);

  // Rubber feet flush on desk y = 0
  const kbdFootGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.012, 0.004, 14));
  [
    [-0.195, 0.072],
    [0.195, 0.072],
    [-0.195, -0.072],
    [0.195, -0.072],
  ].forEach(([fx, fz]) => {
    const foot = new THREE.Mesh(kbdFootGeo, matRubber);
    foot.position.set(fx, 0.002, fz);
    foot.castShadow = true;
    foot.receiveShadow = true;
    keyboard.add(foot);
  });

  // Lower base half of keyboard shell (up to parting seam y = 0.019)
  const kbdBotProfile: [number, number][] = [
    [-0.095, 0.004],
    [0.096, 0.004],
    ...qCurve([0.096, 0.004], [0.104, 0.005], [0.104, 0.018], 5),
    [-0.099, 0.018],
    ...qCurve([-0.099, 0.018], [-0.102, 0.004], [-0.095, 0.004], 4),
  ];
  const kbdBotMesh = new THREE.Mesh(
    trackGeo(
      extrudeSideProfileX(kbdBotProfile, -0.222, 0.222, {
        thickness: 0.006,
        size: 0.002,
        segments: 3,
      }),
    ),
    matTan,
  );
  kbdBotMesh.name = 'Keyboard_Lower_Shell';
  kbdBotMesh.castShadow = true;
  kbdBotMesh.receiveShadow = true;
  keyboard.add(kbdBotMesh);

  // Crisp dark parting seam wrapping keyboard waist
  const kbdSeam = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.456, 0.003, 0.205)),
    matDarkMatte,
  );
  kbdSeam.position.set(0, 0.0195, 0.002);
  keyboard.add(kbdSeam);

  // Upper sloped wedge lid of keyboard (smooth continuous slope matching the photo!)
  const kbdTopProfile: [number, number][] = [
    [-0.099, 0.021],
    [0.103, 0.021],
    ...qCurve([0.103, 0.021], [0.102, 0.032], [0.090, 0.036], 6),
    [-0.072, 0.071],
    ...qCurve([-0.072, 0.071], [-0.094, 0.074], [-0.099, 0.056], 6),
  ];
  const kbdTopMesh = new THREE.Mesh(
    trackGeo(
      extrudeSideProfileX(kbdTopProfile, -0.222, 0.222, {
        thickness: 0.006,
        size: 0.003,
        segments: 3,
      }),
    ),
    matTan,
  );
  kbdTopMesh.name = 'Keyboard_Upper_Shell';
  kbdTopMesh.castShadow = true;
  kbdTopMesh.receiveShadow = true;
  keyboard.add(kbdTopMesh);

  // Continuous sloped dark espresso faceplate & key bed (exact rounded corners!)
  const keySlopeAngle = Math.atan2(0.071 - 0.036, 0.09 - -0.072); // ~0.213 rad (12.2 deg)
  const keyPlane = new THREE.Group();
  keyPlane.name = 'VT100_Key_Bed';
  keyPlane.position.set(0, 0.0555, 0.006);
  keyPlane.rotation.x = keySlopeAngle;
  keyboard.add(keyPlane);

  const plateW = KEY_TOTAL_COLS * KEY_UNIT + 0.028;
  const plateD = KEY_TOTAL_ROWS * KEY_UNIT + 0.044;
  const plateShape = new THREE.Shape();
  const pr = 0.012;
  plateShape.moveTo(-plateW / 2 + pr, -plateD / 2);
  plateShape.lineTo(plateW / 2 - pr, -plateD / 2);
  plateShape.quadraticCurveTo(plateW / 2, -plateD / 2, plateW / 2, -plateD / 2 + pr);
  plateShape.lineTo(plateW / 2, plateD / 2 - pr);
  plateShape.quadraticCurveTo(plateW / 2, plateD / 2, plateW / 2 - pr, plateD / 2);
  plateShape.lineTo(-plateW / 2 + pr, plateD / 2);
  plateShape.quadraticCurveTo(-plateW / 2, plateD / 2, -plateW / 2, plateD / 2 - pr);
  plateShape.lineTo(-plateW / 2, -plateD / 2 + pr);
  plateShape.quadraticCurveTo(-plateW / 2, -plateD / 2, -plateW / 2 + pr, -plateD / 2);

  const plateGeo = trackGeo(
    new THREE.ExtrudeGeometry(plateShape, {
      depth: 0.006,
      bevelEnabled: true,
      bevelThickness: 0.0015,
      bevelSize: 0.0015,
      bevelSegments: 2,
    }),
  );
  plateGeo.rotateX(-Math.PI / 2);
  const faceplateMesh = new THREE.Mesh(plateGeo, matDarkShell);
  faceplateMesh.name = 'Keyboard_Dark_Faceplate';
  faceplateMesh.position.set(0, -0.004, 0.004);
  faceplateMesh.receiveShadow = true;
  keyPlane.add(faceplateMesh);

  // Authentic recessed tiny status LED row integrated cleanly into upper strip of dark faceplate
  const makeLedMat = (name: string, colorHex: number, initiallyOn: boolean) =>
    trackMat(
      new THREE.MeshStandardMaterial({
        name,
        color: initiallyOn ? colorHex : 0x3b1f1b,
        emissive: colorHex,
        emissiveIntensity: initiallyOn ? 1.85 : 0.0,
        roughness: 0.2,
        metalness: 0.05,
        toneMapped: false,
      }),
    );

  const leds: VT100LedRefs = {
    online: makeLedMat('LED_ONLINE', 0xff9b24, true),
    local: makeLedMat('LED_LOCAL', 0xff3b28, false),
    kbdLocked: makeLedMat('LED_KBD_LOCKED', 0xff2b20, false),
    l1: makeLedMat('LED_L1', 0xff4532, false),
    l2: makeLedMat('LED_L2', 0xff4532, false),
    l3: makeLedMat('LED_L3', 0xff4532, false),
    l4: makeLedMat('LED_L4', 0xff4532, false),
  };

  const ledList = [
    { key: 'online', mat: leds.online },
    { key: 'local', mat: leds.local },
    { key: 'kbdLocked', mat: leds.kbdLocked },
    { key: 'l1', mat: leds.l1 },
    { key: 'l2', mat: leds.l2 },
    { key: 'l3', mat: leds.l3 },
    { key: 'l4', mat: leds.l4 },
  ];
  const ledGeo = trackGeo(new THREE.CylinderGeometry(0.0028, 0.0028, 0.005, 14));
  ledList.forEach((item, i) => {
    const ledMesh = new THREE.Mesh(ledGeo, item.mat);
    ledMesh.name = `LED_${item.key.toUpperCase()}`;
    ledMesh.position.set(-0.165 + i * 0.017, 0.0038, -0.053);
    keyPlane.add(ledMesh);
  });

  // Tiny crisp legend strip directly behind the recessed status LEDs
  const ledLegendTex = trackTex(createKeyboardLedLegendTexture());
  const ledLegendMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Keyboard_LED_Legends',
      map: ledLegendTex,
      transparent: true,
      roughness: 0.5,
      metalness: 0.0,
    }),
  );
  const ledLegendGeo = trackGeo(new THREE.PlaneGeometry(0.124, 0.010));
  ledLegendGeo.rotateX(-Math.PI / 2);
  const ledLegendMesh = new THREE.Mesh(ledLegendGeo, ledLegendMat);
  ledLegendMesh.position.set(-0.114, 0.0037, -0.061);
  keyPlane.add(ledLegendMesh);

  // =========================================================================
  // 3. ALL 83 INDIVIDUAL SCULPTED GLOSSY DARK ESPRESSO KEYCAPS (Key_<ID>)
  // =========================================================================
  const keysGroup = new THREE.Group();
  keysGroup.name = 'VT100_Keys';
  keysGroup.position.set(0, 0.002, 0.006);
  keyPlane.add(keysGroup);

  const keyHandles = new Map<string, VT100KeyHandle>();
  const keyHitMeshes: THREE.Object3D[] = [];

  const originX = -(KEY_TOTAL_COLS * KEY_UNIT) / 2;
  const originZ = -(KEY_TOTAL_ROWS * KEY_UNIT) / 2;
  const gap = 0.0022;
  const keyHeight = 0.0115;

  for (const def of VT100_KEYS) {
    const botW = def.w * KEY_UNIT - gap;
    const botD = def.h * KEY_UNIT - gap;
    const topW = botW - 0.0038;
    const topD = botD - 0.0038;

    const cx = originX + (def.col + def.w / 2) * KEY_UNIT;
    const cz = originZ + (def.row + def.h / 2) * KEY_UNIT;
    const restY = 0.0012;

    const kGroup = new THREE.Group();
    kGroup.name = `Key_${def.id}`;
    kGroup.position.set(cx, restY, cz);
    kGroup.userData = {
      keyId: def.id,
      vtSequence: def.vtSequence,
      label: def.label,
      pressAxis: [0, -1, 0],
      pressTravel: 0.0038,
    };

    const skirtGeo = trackGeo(buildTaperedKeyGeometry(topW, topD, botW, botD, keyHeight));
    const skirtMesh = new THREE.Mesh(skirtGeo, matKeyBody);
    skirtMesh.name = `Key_${def.id}_Body`;
    skirtMesh.castShadow = true;
    skirtMesh.receiveShadow = true;
    skirtMesh.userData = { keyId: def.id };
    kGroup.add(skirtMesh);

    const topTex = trackTex(createKeyTopTexture(def));
    const topMat = trackMat(
      new THREE.MeshStandardMaterial({
        name: `KeyTop_${def.id}`,
        map: topTex,
        roughness: 0.34,
        metalness: 0.04,
      }),
    );
    const topPlaneGeo = trackGeo(new THREE.PlaneGeometry(topW * 0.99, topD * 0.99));
    topPlaneGeo.rotateX(-Math.PI / 2);
    const topMesh = new THREE.Mesh(topPlaneGeo, topMat);
    topMesh.name = `Key_${def.id}_Top`;
    topMesh.position.set(0, keyHeight + 0.0002, 0);
    topMesh.userData = { keyId: def.id };
    kGroup.add(topMesh);

    keysGroup.add(kGroup);
    keyHitMeshes.push(skirtMesh, topMesh);

    keyHandles.set(def.id, {
      def,
      group: kGroup,
      restLocalY: restY,
      travel: 0.0038,
      currentPress: 0,
      targetPress: 0,
    });
  }

  // =========================================================================
  // 4. COILED TELEPHONE-STYLE KEYBOARD CORD
  // =========================================================================
  const cableGroup = new THREE.Group();
  cableGroup.name = 'VT100_Cable';
  root.add(cableGroup);

  const curvePts: THREE.Vector3[] = [];
  // Route coiled cord naturally along right side of monitor back to the rear I/O keyboard jack.
  // The path has to clear the shell: the lower base reaches x = 0.229 and its
  // rear face sits at z = -0.319, so the cord runs 1.5 cm outside the flank and
  // only turns inward once it is well behind the rear face. The old spine cut
  // the rear-right bottom corner of the base by up to 12 mm.
  const start = new THREE.Vector3(0.175, 0.032, 0.098);
  const end = new THREE.Vector3(0.120, 0.056, -0.324);
  const spine = new THREE.CatmullRomCurve3([
    start,
    new THREE.Vector3(0.240, 0.026, 0.06),
    new THREE.Vector3(0.249, 0.02, -0.145),
    new THREE.Vector3(0.249, 0.022, -0.285),
    new THREE.Vector3(0.24, 0.032, -0.342),
    new THREE.Vector3(0.17, 0.048, -0.358),
    end,
  ]);
  const totalSamples = 180;
  const coils = 18;
  const coilRadius = 0.009;
  const upVec = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= totalSamples; i++) {
    const t = i / totalSamples;
    const basePt = spine.getPoint(t);
    const tangent = spine.getTangent(t);
    const normal = new THREE.Vector3().crossVectors(tangent, upVec).normalize();
    const binormal = new THREE.Vector3().crossVectors(tangent, normal).normalize();

    const env =
      Math.sin(Math.min(1, t / 0.12) * Math.PI * 0.5) *
      Math.sin(Math.min(1, (1 - t) / 0.12) * Math.PI * 0.5);
    const angle = t * coils * Math.PI * 2;
    const r = coilRadius * env;

    const pt = basePt
      .clone()
      .addScaledVector(normal, Math.cos(angle) * r)
      .addScaledVector(binormal, Math.sin(angle) * r);
    pt.y = Math.max(0.005, pt.y);
    curvePts.push(pt);
  }

  const coilCurve = new THREE.CatmullRomCurve3(curvePts);
  const coilGeo = trackGeo(new THREE.TubeGeometry(coilCurve, 260, 0.0028, 8, false));
  const coilMesh = new THREE.Mesh(coilGeo, matRubber);
  coilMesh.name = 'Keyboard_Coiled_Cord';
  coilMesh.castShadow = true;
  coilMesh.receiveShadow = true;
  cableGroup.add(coilMesh);

  // Batch static unnamed chassis parts while leaving all animated keys,
  // raycast targets, named nodes, LED materials, and CRT materials intact.
  const dynamicRoots: THREE.Object3D[] = [];
  keyHandles.forEach((h) => dynamicRoots.push(h.group));
  const batchResult = batchStaticSubtree(root, {
    dynamicRoots,
    dynamicMaterials: [
      screenMaterial,
      crtRollBandMat,
      leds.online,
      leds.local,
      leds.kbdLocked,
      leds.l1,
      leds.l2,
      leds.l3,
      leds.l4,
    ],
    skipMeshes: keyHitMeshes,
    freezeMatrices: true,
  });
  disposableGeos.push(...batchResult.mergedGeometries);

  const dispose = () => {
    disposableGeos.forEach((g) => g.dispose());
    disposableMats.forEach((m) => m.dispose());
    disposableTexs.forEach((t) => t.dispose());
  };

  return {
    root,
    screenMaterial,
    crtRollBandMaterial: crtRollBandMat,
    keys: keyHandles,
    keyHitMeshes,
    leds,
    dispose,
  };
}
