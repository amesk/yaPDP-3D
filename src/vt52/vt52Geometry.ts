import * as THREE from 'three';
import { createCrinkleTextures } from '../pdp11/panelTextures';
import { createCrtGlassMaterial } from '../scene/crtGlassMaterial';
import { createCrtRollBandMaterial } from '../scene/crtRollBand';
import { batchStaticSubtree } from '../scene/staticBatching';
import {
  VT52_KEY_UNIT,
  VT52_KEYS,
  VT52_KP_COLS,
  VT52_MAIN_COLS,
  VT52_TOTAL_ROWS,
  VT52KeyDef,
} from './keyLayout';

export interface VT52KeyHandle {
  def: VT52KeyDef;
  group: THREE.Group;
  restLocalY: number;
  travel: number;
  currentPress: number;
  targetPress: number;
}

export interface VT52Assembly {
  root: THREE.Group;
  screenMaterial: THREE.MeshStandardMaterial;
  /** Vertical-hold roll band overlay; uniforms are driven by the device tick. */
  crtRollBandMaterial: THREE.ShaderMaterial;
  keys: Map<string, VT52KeyHandle>;
  keyHitMeshes: THREE.Object3D[];
  keypadGroup: THREE.Group;
  badgeGroup: THREE.Group;
  setKeypadVisible: (visible: boolean) => void;
  dispose: () => void;
}

// ============================================================================
// AUTHORITATIVE 1975 DEC VT52 (DECscope) PROFILE MEASURED FROM SIDE PHOTO
// Real dimensions: W 53.4cm × D 61.2cm × H 35.2cm
// ============================================================================

const TAN_BEVEL_SIZE = 0.0022;
const TAN_BEVEL_THICK = 0.0022;

// Horizontal X partitioning measured directly from front/3/4 reference photos
const X_LEFT = -0.267;
const X_CRT_L = -0.239; // 28 mm left outer tan cheek
const X_CRT_R = 0.047; // 286 mm wide recessed CRT alcove
const X_PANEL_L = 0.067; // 20 mm center tan divider pillar
const X_PANEL_R = 0.235; // 168 mm wide right dark option bay panel (leaves clean tapered outer cheek)
const X_RIGHT = 0.267; // 32 mm right outer tan cheek at deck, tapering inward toward roof
const CRT_CX = (X_CRT_L + X_CRT_R) / 2; // -0.096
const PANEL_CX = (X_PANEL_L + X_PANEL_R) / 2; // +0.151

// Subtle inward frontal draft taper + plush rounded top-left/top-right shoulders (matches photos 102629814 & image_17880812!)
const DRAFT_Y_START = 0.104;
const DRAFT_Y_TOP = 0.352;
const DRAFT_MAX_INSET = 0.014; // 14 mm inward per side (~3.2° mold draft; roof edges at ±0.253)
const DRAFT_ANGLE = Math.atan(DRAFT_MAX_INSET / (DRAFT_Y_TOP - DRAFT_Y_START));
const R_SHOULDER = 0.014; // 14 mm continuous quarter-round radius along both top-left and top-right edges!

function draftInsetAtY(y: number): number {
  return THREE.MathUtils.clamp((y - DRAFT_Y_START) / (DRAFT_Y_TOP - DRAFT_Y_START), 0, 1) * DRAFT_MAX_INSET;
}

function applyOuterDraftX(
  geo: THREE.BufferGeometry,
  side: 'left' | 'right',
  xInnerAnchor: number,
): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  const xOuterBase = side === 'left' ? X_LEFT : X_RIGHT;
  const span = Math.abs(xOuterBase - xInnerAnchor) || 1;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const inset = draftInsetAtY(y);
    if (inset <= 0) continue;
    const w = THREE.MathUtils.clamp(Math.abs(x - xInnerAnchor) / span, 0, 1);
    pos.setX(i, x + (side === 'left' ? 1 : -1) * inset * w);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function computeOutwardNormalsZY(pts: [number, number][]): [number, number][] {
  const n = pts.length;
  const segN: [number, number][] = [];
  for (let i = 0; i < n - 1; i++) {
    const dz = pts[i + 1][0] - pts[i][0];
    const dy = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dz, dy) || 1;
    segN.push([dy / len, -dz / len]);
  }
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    if (i === 0) out.push(segN[0]);
    else if (i === n - 1) out.push(segN[n - 2]);
    else {
      const mz = segN[i - 1][0] + segN[i][0];
      const my = segN[i - 1][1] + segN[i][1];
      const mlen = Math.hypot(mz, my) || 1;
      out.push([mz / mlen, my / mlen]);
    }
  }
  return out;
}

/** Upper perimeter stations from upper front face over brow, roof, and rear shoulder down upper rear wall */
function buildUpperShoulderStations(): {
  pts: [number, number][];
  normals: [number, number][];
  radii: number[];
} {
  const rampSteps = 4;
  const frontStartY = 0.286;
  const frontRamp: [number, number][] = [];
  for (let i = 0; i < rampSteps; i++) {
    const t = i / rampSteps;
    const y = frontStartY + (FRONT_TOP_Y - frontStartY) * t;
    frontRamp.push([frontZAtY(y), y]);
  }

  const browAndRoof = sampleBrowAndRoof(ROOF_REAR_Z); // starts at [FRONT_TOP_Z, FRONT_TOP_Y], ends at [ROOF_REAR_Z, ROOF_REAR_Y]
  const rearShoulder = qCurve([ROOF_REAR_Z, ROOF_REAR_Y], REAR_SHOULDER_CTRL, [REAR_TOP_Z, REAR_TOP_Y], 8);

  const rearEndY = 0.258;
  const rearRamp: [number, number][] = [];
  for (let i = 1; i <= rampSteps; i++) {
    const t = i / rampSteps;
    const y = REAR_TOP_Y + (rearEndY - REAR_TOP_Y) * t;
    const z =
      REAR_HEEL_Z + ((y - REAR_HEEL_Y) / (REAR_TOP_Y - REAR_HEEL_Y)) * (REAR_TOP_Z - REAR_HEEL_Z);
    rearRamp.push([z, y]);
  }

  const pts: [number, number][] = [...frontRamp, ...browAndRoof, ...rearShoulder, ...rearRamp];
  const normals = computeOutwardNormalsZY(pts);

  const frontFullIdx = frontRamp.length; // FRONT_TOP
  const rearFullIdx = frontRamp.length + browAndRoof.length + rearShoulder.length - 1; // REAR_TOP
  const radii: number[] = pts.map((_, i) => {
    if (i < frontFullIdx) {
      const t = i / frontFullIdx;
      return THREE.MathUtils.lerp(TAN_BEVEL_SIZE, R_SHOULDER, t * t * (3 - 2 * t));
    }
    if (i > rearFullIdx) {
      const t = (i - rearFullIdx) / (pts.length - 1 - rearFullIdx);
      return THREE.MathUtils.lerp(R_SHOULDER, TAN_BEVEL_SIZE, t * t * (3 - 2 * t));
    }
    return R_SHOULDER;
  });

  return { pts, normals, radii };
}

/** Builds the trimmed side profile whose outer shoulder sits cleanly inside the rounded shoulder molding */
function buildTrimmedCheekProfile(
  stations: ReturnType<typeof buildUpperShoulderStations>,
): [number, number][] {
  const { pts, normals, radii } = stations;
  const trimmedUpper: [number, number][] = pts.map(([z, y], i) => {
    const [nz, ny] = normals[i];
    const r = radii[i];
    // Account for TAN_BEVEL_SIZE expansion + 0.8mm overlap tucked safely inside shoulderRoll
    const inset = r + 0.0008;
    return [z - nz * inset, y - ny * inset];
  });
  return [
    [REAR_HEEL_Z, REAR_HEEL_Y],
    [SEAM_REAR_KICK_Z, SEAM_REAR_KICK_Y],
    [SEAM_FRONT_Z, SEAM_FRONT_Y],
    ...qCurve([SEAM_FRONT_Z, SEAM_FRONT_Y], [0.305, 0.050], [DECK_FRONT_Z, DECK_FRONT_Y], 7),
    [DECK_REAR_Z, DECK_REAR_Y],
    ...trimmedUpper,
    [REAR_HEEL_Z, REAR_HEEL_Y],
  ];
}

/** Builds a solid, watertight lofted quarter-round shoulder molding wrapping the upper outer cheek edge */
function buildShoulderRollGeometry(
  side: 'left' | 'right',
  xInnerTuck: number,
  stations: ReturnType<typeof buildUpperShoulderStations>,
  arcSegs = 10,
): THREE.BufferGeometry {
  const dir = side === 'left' ? -1 : 1;
  const { pts, normals, radii } = stations;
  const ringLen = arcSegs + 1;

  const positions: number[] = [];
  const indices: number[] = [];

  // 1) Outer curved smooth surface vertices (shared ONLY among curved faces for silky C¹ shading!)
  for (let i = 0; i < pts.length; i++) {
    const [z, y] = pts[i];
    const [nz, ny] = normals[i];
    const r = radii[i];
    const outZ = z + nz * TAN_BEVEL_SIZE;
    const outY = y + ny * TAN_BEVEL_SIZE;
    const baseZ = outZ - nz * r;
    const baseY = outY - ny * r;

    for (let k = 0; k <= arcSegs; k++) {
      const a = (k / arcSegs) * (Math.PI / 2);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const py = baseY + sa * ny * r;
      const pz = baseZ + sa * nz * r;
      const xOuter = side === 'left' ? X_LEFT + draftInsetAtY(py) : X_RIGHT - draftInsetAtY(py);
      const px = xOuter - dir * r * (1 - ca);
      positions.push(px, py, pz);
    }
  }

  for (let i = 0; i < pts.length - 1; i++) {
    const a = i * ringLen;
    const b = (i + 1) * ringLen;
    for (let k = 0; k < arcSegs; k++) {
      const v00 = a + k;
      const v10 = b + k;
      const v01 = a + k + 1;
      const v11 = b + k + 1;
      if (dir > 0) {
        indices.push(v00, v10, v11, v00, v11, v01);
      } else {
        indices.push(v00, v11, v10, v00, v01, v11);
      }
    }
  }

  // 2) Separate crisp flat top return strip bridging inner edge of curve -> xInnerTuck (no normal bleed!)
  const flatBaseIdx = positions.length / 3;
  for (let i = 0; i < pts.length; i++) {
    const [z, y] = pts[i];
    const [nz, ny] = normals[i];
    const r = radii[i];
    const outZ = z + nz * TAN_BEVEL_SIZE;
    const outY = y + ny * TAN_BEVEL_SIZE;
    const xOuterTop = side === 'left' ? X_LEFT + draftInsetAtY(outY) : X_RIGHT - draftInsetAtY(outY);
    const xArcTop = xOuterTop - dir * r;
    positions.push(xArcTop, outY, outZ);
    positions.push(xInnerTuck, outY, outZ);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a0 = flatBaseIdx + i * 2;
    const a1 = a0 + 1;
    const b0 = flatBaseIdx + (i + 1) * 2;
    const b1 = b0 + 1;
    if (dir > 0) {
      indices.push(a0, b0, b1, a0, b1, a1);
    } else {
      indices.push(a0, b1, b0, a0, a1, b1);
    }
  }

  // 3) Inner vertical seal strip tucked inside adjacent body core so zero slits ever show
  const sealBaseIdx = positions.length / 3;
  for (let i = 0; i < pts.length; i++) {
    const [z, y] = pts[i];
    const [nz, ny] = normals[i];
    const r = radii[i];
    const outZ = z + nz * TAN_BEVEL_SIZE;
    const outY = y + ny * TAN_BEVEL_SIZE;
    const baseZ = outZ - nz * (r + 0.004);
    const baseY = outY - ny * (r + 0.004);
    positions.push(xInnerTuck, outY, outZ);
    positions.push(xInnerTuck, baseY, baseZ);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a0 = sealBaseIdx + i * 2;
    const a1 = a0 + 1;
    const b0 = sealBaseIdx + (i + 1) * 2;
    const b1 = b0 + 1;
    if (dir > 0) {
      indices.push(a0, b0, b1, a0, b1, a1);
    } else {
      indices.push(a0, b1, b0, a0, a1, b1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Single authoritative front face slope (measured from side photo: crisp 12.8° rake!)
const FRONT_BOT_Z = 0.106;
const FRONT_BOT_Y = 0.108;
const FRONT_TOP_Z = 0.054;
const FRONT_TOP_Y = 0.336;
const FRONT_DZ = FRONT_BOT_Z - FRONT_TOP_Z; // 0.052
const FRONT_DY = FRONT_TOP_Y - FRONT_BOT_Y; // 0.228
const FRONT_LEN = Math.hypot(FRONT_DZ, FRONT_DY);
const FRONT_SLOPE_ANGLE = -Math.atan2(FRONT_DZ, FRONT_DY); // ~ -0.2242 rad (-12.85 deg)
const FRONT_NORM_Z = FRONT_DY / FRONT_LEN;
const FRONT_NORM_Y = FRONT_DZ / FRONT_LEN;
const FRONT_TAN_Z = -FRONT_DZ / FRONT_LEN;
const FRONT_TAN_Y = FRONT_DY / FRONT_LEN;

// Sleek integrated forward keyboard deck slope (front nose -> base of sloped front face)
const DECK_FRONT_Z = 0.288;
const DECK_FRONT_Y = 0.062;
const DECK_REAR_Z = FRONT_BOT_Z; // 0.106
const DECK_REAR_Y = FRONT_BOT_Y; // 0.108
const DECK_DZ = DECK_FRONT_Z - DECK_REAR_Z; // 0.182
const DECK_DY = DECK_REAR_Y - DECK_FRONT_Y; // 0.046
const DECK_SLOPE_ANGLE = Math.atan2(DECK_DY, DECK_DZ); // ~ +0.2475 rad (+14.18 deg)
const DECK_LEN = Math.hypot(DECK_DZ, DECK_DY);
const DECK_NORM_Z = DECK_DY / DECK_LEN;
const DECK_NORM_Y = DECK_DZ / DECK_LEN;

// Sloped top roof (highest at front brow, declining smoothly toward rear shoulder!)
const BROW_TOP_Z = 0.032;
const BROW_TOP_Y = 0.352;
const ROOF_REAR_Z = -0.246;
const ROOF_REAR_Y = 0.326;
const BROW_CTRL: [number, number] = [
  FRONT_TOP_Z + FRONT_TAN_Z * 0.017,
  FRONT_TOP_Y + FRONT_TAN_Y * 0.017,
];

// Angled rear wall (slopes sharply forward as it rises — iconic trapezoidal wedge!)
const REAR_SHOULDER_CTRL: [number, number] = [-0.268, 0.323];
const REAR_TOP_Z = -0.273;
const REAR_TOP_Y = 0.302;
const REAR_HEEL_Z = -0.308;
const REAR_HEEL_Y = 0.146;

// Sloped parting seam between cream upper shell and dark espresso lower tub base!
const SEAM_FRONT_Z = 0.294;
const SEAM_FRONT_Y = 0.044;
const SEAM_REAR_KICK_Z = -0.244;
const SEAM_REAR_KICK_Y = 0.095;

// Right-side recessed power/breaker bay cutout bounds (measured verbatim from side photo!)
const BAY_Z_FRONT = -0.046;
const BAY_Z_REAR = -0.236;
const BAY_Y_BOT = 0.136;
const BAY_Y_TOP = 0.268;

function frontZAtY(y: number): number {
  const t = (y - FRONT_BOT_Y) / FRONT_DY;
  return FRONT_BOT_Z - t * FRONT_DZ;
}

/** Exact height of the sloped perimeter parting seam at world Z */
function seamYAtZ(z: number): number {
  if (z >= SEAM_REAR_KICK_Z) {
    const t = (SEAM_FRONT_Z - z) / (SEAM_FRONT_Z - SEAM_REAR_KICK_Z);
    return SEAM_FRONT_Y + THREE.MathUtils.clamp(t, 0, 1) * (SEAM_REAR_KICK_Y - SEAM_FRONT_Y);
  }
  const t = (SEAM_REAR_KICK_Z - z) / (SEAM_REAR_KICK_Z - REAR_HEEL_Z);
  return SEAM_REAR_KICK_Y + THREE.MathUtils.clamp(t, 0, 1) * (REAR_HEEL_Y - SEAM_REAR_KICK_Y);
}

// ---------- Curve & Extrusion Helpers ----------

function qCurve(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  steps = 10,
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
 * Extrudes a 2D (z, y) side profile along world X from x0 to x1, with optional inner hole cutouts.
 * Drawing Shape with (-z, y) and applying rotateY(+PI/2) maps:
 *   x_world = x0 + z_extrude ∈ [x0, x1], y_world = y, z_world = +z.
 */
function extrudeSideProfileX(
  zyPoints: [number, number][],
  x0: number,
  x1: number,
  bevel?: { thickness: number; size: number; segments?: number },
  holesZY?: [number, number][][],
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  zyPoints.forEach(([z, y], idx) => {
    if (idx === 0) shape.moveTo(-z, y);
    else shape.lineTo(-z, y);
  });
  shape.closePath();

  if (holesZY) {
    for (const hPts of holesZY) {
      const hole = new THREE.Path();
      hPts.forEach(([z, y], idx) => {
        if (idx === 0) hole.moveTo(-z, y);
        else hole.lineTo(-z, y);
      });
      hole.closePath();
      shape.holes.push(hole);
    }
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: x1 - x0,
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

function sampleBrowAndRoof(minRearZ = ROOF_REAR_Z): [number, number][] {
  const brow = qCurve([FRONT_TOP_Z, FRONT_TOP_Y], BROW_CTRL, [BROW_TOP_Z, BROW_TOP_Y], 14);
  // Subtle crisp straight decline matching the real VT52 side photo
  const roof: [number, number][] = [];
  const roofSteps = 12;
  for (let i = 1; i <= roofSteps; i++) {
    const t = i / roofSteps;
    roof.push([
      BROW_TOP_Z + (ROOF_REAR_Z - BROW_TOP_Z) * t,
      BROW_TOP_Y + (ROOF_REAR_Y - BROW_TOP_Y) * t,
    ]);
  }
  const full: [number, number][] = [[FRONT_TOP_Z, FRONT_TOP_Y], ...brow, ...roof];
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

function sampleRoofYAtZ(targetZ: number): number {
  const pts = sampleBrowAndRoof(ROOF_REAR_Z);
  for (let i = 1; i < pts.length; i++) {
    const p0 = pts[i - 1];
    const p1 = pts[i];
    if (p0[0] >= targetZ && targetZ >= p1[0]) {
      const d = p1[0] - p0[0];
      if (Math.abs(d) < 1e-6) return p0[1];
      return p0[1] + ((targetZ - p0[0]) / d) * (p1[1] - p0[1]);
    }
  }
  return BROW_TOP_Y;
}

function offsetPolylineOutward(pts: [number, number][], dist: number): [number, number][] {
  const n = pts.length;
  if (n < 2) return pts.slice();
  const segN: [number, number][] = [];
  for (let i = 0; i < n - 1; i++) {
    const dz = pts[i + 1][0] - pts[i][0];
    const dy = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dz, dy) || 1;
    segN.push([dy / len, -dz / len]);
  }
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    if (i === 0) {
      out.push([pts[0][0] + segN[0][0] * dist, pts[0][1] + segN[0][1] * dist]);
    } else if (i === n - 1) {
      out.push([pts[n - 1][0] + segN[n - 2][0] * dist, pts[n - 1][1] + segN[n - 2][1] * dist]);
    } else {
      const n0 = segN[i - 1];
      const n1 = segN[i];
      let mz = n0[0] + n1[0];
      let my = n0[1] + n1[1];
      const mlen = Math.hypot(mz, my) || 1;
      mz /= mlen;
      my /= mlen;
      const dot = Math.max(0.55, mz * n0[0] + my * n0[1]);
      const sc = dist / dot;
      out.push([pts[i][0] + mz * sc, pts[i][1] + my * sc]);
    }
  }
  return out;
}

/** Exact 1975 DEC VT52 upper clamshell silhouette matching the side photo! */
function fullUpperShellProfile(): [number, number][] {
  return [
    [REAR_HEEL_Z, REAR_HEEL_Y],
    [SEAM_REAR_KICK_Z, SEAM_REAR_KICK_Y],
    [SEAM_FRONT_Z, SEAM_FRONT_Y],
    ...qCurve([SEAM_FRONT_Z, SEAM_FRONT_Y], [0.305, 0.050], [DECK_FRONT_Z, DECK_FRONT_Y], 7),
    [DECK_REAR_Z, DECK_REAR_Y],
    ...sampleBrowAndRoof(ROOF_REAR_Z),
    ...qCurve([ROOF_REAR_Z, ROOF_REAR_Y], REAR_SHOULDER_CTRL, [REAR_TOP_Z, REAR_TOP_Y], 8),
    [REAR_HEEL_Z, REAR_HEEL_Y],
  ];
}

/** Rear solid shell behind the hollow CRT alcove (trimmed cleanly at z = -0.064 so tilted CRT corners never clip) */
function crtRearShellProfile(): [number, number][] {
  const cutZ = -0.064;
  const roofY = sampleRoofYAtZ(cutZ);
  const roofPts = sampleBrowAndRoof(ROOF_REAR_Z).filter(([z]) => z < cutZ);
  return [
    [REAR_HEEL_Z, REAR_HEEL_Y],
    [SEAM_REAR_KICK_Z, SEAM_REAR_KICK_Y],
    [cutZ, seamYAtZ(cutZ)],
    [cutZ, roofY],
    ...roofPts,
    ...qCurve([ROOF_REAR_Z, ROOF_REAR_Y], REAR_SHOULDER_CTRL, [REAR_TOP_Z, REAR_TOP_Y], 8),
  ];
}

/** Upper brow bridge arching cleanly forward over the recessed CRT cavity */
function crtBrowBridgeProfile(): [number, number][] {
  const browPts = sampleBrowAndRoof(-0.064);
  const undersideTopY = 0.314;
  return [
    [-0.064, undersideTopY],
    [frontZAtY(undersideTopY), undersideTopY],
    ...browPts,
  ];
}

/** Forward keyboard deck + sloped lower sill tray inside the CRT bay */
function crtDeckAndSillProfile(): [number, number][] {
  return [
    [-0.064, seamYAtZ(-0.064)],
    [SEAM_FRONT_Z, SEAM_FRONT_Y],
    ...qCurve([SEAM_FRONT_Z, SEAM_FRONT_Y], [0.305, 0.050], [DECK_FRONT_Z, DECK_FRONT_Y], 7),
    [DECK_REAR_Z, DECK_REAR_Y],
    // Gentle inward 7-panel ribbed sill sloping up beneath the curved 12" CRT glass
    [-0.014, 0.132],
    [-0.064, 0.132],
  ];
}

function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r, hw * 0.85, hh * 0.85);
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  s.lineTo(hw, hh - cr);
  s.quadraticCurveTo(hw, hh, hw - cr, hh);
  s.lineTo(-hw + cr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  s.lineTo(-hw, -hh + cr);
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  return s;
}

function sampleRoundedRectXZ(
  halfW: number,
  zMin: number,
  zMax: number,
  r: number,
  segs = 8,
): [number, number][] {
  const zc = (zMin + zMax) / 2;
  const hz = (zMax - zMin) / 2;
  const cr = Math.min(r, halfW * 0.85, hz * 0.85);
  const corners: [number, number, number][] = [
    [halfW - cr, hz - cr, 0],
    [-halfW + cr, hz - cr, Math.PI / 2],
    [-halfW + cr, -hz + cr, Math.PI],
    [halfW - cr, -hz + cr, Math.PI * 1.5],
  ];
  const pts: [number, number][] = [];
  for (const [cx, cz, startA] of corners) {
    for (let i = 0; i <= segs; i++) {
      const a = startA + (i / segs) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * cr, zc + cz + Math.sin(a) * cr]);
    }
  }
  return pts;
}

/**
 * Sloped boat-hull dark espresso lower tub base hugging `seamYAtZ(z)` all the way around!
 * Accurately reproduces both the thin swept-up front chin and the dramatically kicked-up rear heel
 * visible in the side reference photo.
 */
function buildSlopedLowerTub(): THREE.BufferGeometry {
  const levels = [
    { frac: 0.0, hw: 0.214, zMin: -0.228, zMax: 0.226, r: 0.022 },
    { frac: 0.28, hw: 0.236, zMin: -0.256, zMax: 0.258, r: 0.024 },
    { frac: 0.62, hw: 0.252, zMin: -0.284, zMax: 0.282, r: 0.024 },
    { frac: 1.0, hw: 0.264, zMin: -0.305, zMax: 0.293, r: 0.021 },
  ];

  const FLAT_BASE_Y = 0.006;

  const sampled = levels.map((lv) => {
    const ptsXZ = sampleRoundedRectXZ(lv.hw, lv.zMin, lv.zMax, lv.r, 8);
    return ptsXZ.map(([x, z]): [number, number, number] => {
      const topY = seamYAtZ(z) + 0.002;
      // Keep the entire resting belly (frac === 0) completely flat on the feet at y = 0.006;
      // only the outer sloped rings flare upward to meet the sloped parting seam.
      const y = THREE.MathUtils.lerp(FLAT_BASE_Y, topY, Math.pow(lv.frac, 0.85));
      return [x, y, z];
    });
  });

  const ringLen = sampled[0].length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let ri = 0; ri < sampled.length; ri++) {
    const ring = sampled[ri];
    const v = ri / (sampled.length - 1);
    for (let i = 0; i < ringLen; i++) {
      positions.push(ring[i][0], ring[i][1], ring[i][2]);
      uvs.push(i / ringLen, v);
    }
  }

  // Outward-facing side quads
  for (let ri = 0; ri < sampled.length - 1; ri++) {
    const a = ri * ringLen;
    const b = (ri + 1) * ringLen;
    for (let i = 0; i < ringLen; i++) {
      const next = (i + 1) % ringLen;
      indices.push(a + i, b + i, b + next, a + i, b + next, a + next);
    }
  }

  // Solid bottom cap (-Y outward normal matching clockwise XZ perimeter)
  const botCenterIdx = positions.length / 3;
  positions.push(0, FLAT_BASE_Y, 0.0);
  uvs.push(0.5, 0.5);
  for (let i = 0; i < ringLen; i++) {
    const next = (i + 1) % ringLen;
    indices.push(botCenterIdx, i, next);
  }

  // Solid top cap sealing interior (+Y outward normal)
  const topCenterIdx = positions.length / 3;
  const topBase = (sampled.length - 1) * ringLen;
  positions.push(0, 0.076, -0.02);
  uvs.push(0.5, 0.5);
  for (let i = 0; i < ringLen; i++) {
    const next = (i + 1) % ringLen;
    indices.push(topCenterIdx, topBase + next, topBase + i);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildCrtGasketFrame(
  outerW: number,
  outerH: number,
  outerR: number,
  innerW: number,
  innerH: number,
  innerR: number,
  depth: number,
): THREE.BufferGeometry {
  const shape = createRoundedRectShape(outerW, outerH, outerR);
  const hole = new THREE.Path();
  const hw = innerW / 2;
  const hh = innerH / 2;
  const cr = Math.min(innerR, hw * 0.85, hh * 0.85);
  hole.moveTo(-hw + cr, -hh);
  hole.lineTo(hw - cr, -hh);
  hole.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  hole.lineTo(hw, hh - cr);
  hole.quadraticCurveTo(hw, hh, hw - cr, hh);
  hole.lineTo(-hw + cr, hh);
  hole.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  hole.lineTo(-hw, -hh + cr);
  hole.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.0022,
    bevelSize: 0.0018,
    bevelSegments: 3,
    curveSegments: 16,
  });
  geo.computeVertexNormals();
  return geo;
}

function buildCurvedCrtScreen(width: number, height: number, bulge = 0.017): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, height, 28, 22);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i) / (width * 0.5);
    const ny = pos.getY(i) / (height * 0.5);
    const zOffset = bulge * Math.max(0, 1 - 0.52 * nx * nx - 0.34 * ny * ny - 0.14 * nx * nx * ny * ny);
    pos.setZ(i, zOffset);
  }
  geo.computeVertexNormals();
  return geo;
}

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

// ---------- Procedural Pebble Textures & Authentic Graphics ----------

function createPebbleBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  let seed = 197509;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 108 + Math.floor(rand() * 38);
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

/**
 * Exact "[digital] decscope" badge matching the front/side photos!
 */
function createDecscopeBadgeTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 180;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, width, height);

  const letters = ['d', 'i', 'g', 'i', 't', 'a', 'l'];
  const boxW = 48;
  const boxH = 54;
  const gap = 8;
  const totalW = letters.length * boxW + (letters.length - 1) * gap;
  const startX = (width - totalW) / 2;
  const startY = 18;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 40px "DM Sans", Arial, sans-serif';
  letters.forEach((ch, idx) => {
    const x = startX + idx * (boxW + gap);
    ctx.fillStyle = '#ddd7c9';
    ctx.fillRect(x, startY, boxW, boxH);
    ctx.fillStyle = '#24201c';
    ctx.fillText(ch, x + boxW / 2, startY + boxH / 2 + 1);
  });

  ctx.fillStyle = '#ece7da';
  ctx.font = '700 76px "DM Sans", Arial, sans-serif';
  ctx.fillText('decscope', width / 2, 130);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Authentic right-side power switch plate texture (verbatim from the user's side reference photo!).
 */
function createSideSwitchPlateTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 280;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1f2224';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#3c4044';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, width - 8, height - 8);

  ctx.fillStyle = '#e5e7ea';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 38px "DM Sans", Arial, sans-serif';
  ctx.fillText('ON', 130, 88);
  ctx.fillText('OFF', 382, 88);

  ctx.font = '600 21px "DM Sans", Arial, sans-serif';
  ctx.fillStyle = '#cfd4da';
  ctx.fillText('UNSCREW AND REVERSE FOR 240V', width / 2, 168);

  ctx.font = '700 30px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#e5e7ea';
  ctx.fillText('220 VAC 50/60Hz 0.5a', width / 2, 224);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRearPlateTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 144;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#dcd5c6';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#6c6558';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, width - 8, height - 8);

  const letters = ['d', 'i', 'g', 'i', 't', 'a', 'l'];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 20px "DM Sans", Arial, sans-serif';
  letters.forEach((ch, idx) => {
    const x = 18 + idx * 21;
    ctx.fillStyle = '#1b1815';
    ctx.fillRect(x, 18, 18, 24);
    ctx.fillStyle = '#efe9dc';
    ctx.fillText(ch, x + 9, 30);
  });

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1b1815';
  ctx.font = '700 23px "IBM Plex Mono", monospace';
  ctx.fillText('MODEL  VT52 - AA', 184, 31);
  ctx.font = '600 17px "IBM Plex Mono", monospace';
  ctx.fillText('DECSCOPE VIDEO TERMINAL', 22, 66);
  ctx.fillText('VOLTS: 115 / 220 VAC   50/60 Hz', 22, 94);
  ctx.fillText('SN: 52-18407   WATTS: 110', 22, 120);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createInspectionStickerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ede8dc';
  ctx.fillRect(0, 0, 256, 192);
  ctx.strokeStyle = '#aaa290';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 244, 180);

  ctx.fillStyle = '#25211d';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 22px "DM Sans", Arial, sans-serif';
  ctx.fillText('MANUFACTURED', 128, 46);
  ctx.font = '700 32px "IBM Plex Mono", monospace';
  ctx.fillText('NOVEMBER', 128, 92);
  ctx.fillText('1975', 128, 130);
  ctx.font = '500 15px "DM Sans", Arial, sans-serif';
  ctx.fillText('Maynard, Mass. USA', 128, 164);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createKeyTopTexture(def: VT52KeyDef): THREE.CanvasTexture {
  const scale = 128;
  const cw = Math.max(128, Math.round(def.w * scale));
  const ch = Math.max(128, Math.round(def.h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;

  let topCenter = '#312b26';
  let topEdge = '#1f1a17';
  let textColor = '#f4eee0';
  let rimHighlight = 'rgba(255,244,225,0.14)';

  if (def.group === 'teal') {
    topCenter = '#206b85';
    topEdge = '#134659';
    textColor = '#eef7fa';
    rimHighlight = 'rgba(190,235,250,0.22)';
  } else if (def.group === 'red') {
    topCenter = '#cf372a';
    topEdge = '#8f1f17';
    textColor = '#fff4f0';
    rimHighlight = 'rgba(255,215,205,0.22)';
  } else if (def.group === 'keypad') {
    topCenter = '#35312d';
    topEdge = '#221e1b';
    textColor = '#f4efe2';
  }

  const grad = ctx.createRadialGradient(
    cw * 0.5,
    ch * 0.45,
    Math.min(cw, ch) * 0.08,
    cw * 0.5,
    ch * 0.5,
    Math.max(cw, ch) * 0.7,
  );
  grad.addColorStop(0, topCenter);
  grad.addColorStop(1, topEdge);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, cw, ch);

  ctx.strokeStyle = rimHighlight;
  ctx.lineWidth = 4;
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
    ctx.font = `700 ${Math.floor(ch * 0.28)}px "DM Sans", Arial, sans-serif`;
    ctx.fillText(def.subLabel, cw * 0.5, ch * 0.30);
    ctx.font = `700 ${Math.floor(ch * 0.32)}px "DM Sans", Arial, sans-serif`;
    ctx.fillText(lines[0], cw * 0.5, ch * 0.69);
  } else if (lines.length === 2) {
    const fs = Math.min(28, Math.floor(Math.min(cw, ch) * 0.23));
    ctx.font = `700 ${fs}px "DM Sans", Arial, sans-serif`;
    ctx.fillText(lines[0], cw * 0.5, ch * 0.36);
    ctx.fillText(lines[1], cw * 0.5, ch * 0.66);
  } else if (def.label.length === 1) {
    const fs = Math.floor(Math.min(cw, ch) * 0.48);
    ctx.font = `700 ${fs}px "DM Sans", Arial, sans-serif`;
    ctx.fillText(def.label, cw * 0.5, ch * 0.53);
  } else {
    const fs = Math.min(34, Math.floor((cw * 0.76) / Math.max(2.6, def.label.length * 0.65)));
    ctx.font = `700 ${fs}px "DM Sans", Arial, sans-serif`;
    ctx.fillText(def.label, cw * 0.5, ch * 0.52);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================================
// MAIN ASSEMBLY BUILDER — 1975 DEC VT52 (DECscope) EXACT REFERENCE EDITION
// ============================================================================

export function buildVT52Terminal(
  screenCanvas: HTMLCanvasElement,
  maxAnisotropy = 4,
): VT52Assembly {
  const root = new THREE.Group();
  root.name = 'DEC_VT52_Terminal';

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
  // Dark charcoal crinkle enamel for the keyboard faceplate and the right option bay,
  // matching the DEC crinkle finish used on the PDP-11 rack panels.
  const crinkle = createCrinkleTextures();
  const crinkleColorTex = trackTex(crinkle.colorMap);
  const crinkleBumpTex = trackTex(crinkle.bumpMap);
  // ExtrudeGeometry UVs are in metres, so scale the repeat to keep the same physical
  // grain size as the rack crinkle panels (~0.24 m tile).
  const crinkleRepeat = 4.2;
  crinkleColorTex.repeat.set(crinkleRepeat, crinkleRepeat);
  crinkleBumpTex.repeat.set(crinkleRepeat, crinkleRepeat);

  // Rich vintage aged cream-tan ABS plastic matching all reference photos
  const matTan = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'DEC_VT52_Cream_ABS',
      color: 0xd7c194,
      roughness: 0.50,
      metalness: 0.02,
      bumpMap: pebbleBump,
      bumpScale: 0.00034,
    }),
  );

  // Dark espresso-charcoal sloped lower tub base
  const matLowerTub = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'DEC_VT52_Lower_Tub',
      color: 0x332c26,
      roughness: 0.66,
      metalness: 0.04,
      bumpMap: pebbleBump,
      bumpScale: 0.00028,
    }),
  );

  // Matte dark charcoal crinkle front right panel
  const matDarkPanel = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'DEC_VT52_Dark_Panel',
      map: crinkleColorTex,
      bumpMap: crinkleBumpTex,
      bumpScale: 0.0025,
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.06,
      envMapIntensity: 0.24,
    }),
  );

  // Recessed right-side charcoal-slate metal power/breaker bay
  const matSideBay = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'DEC_VT52_Side_Bay_Metal',
      color: 0x393e41,
      roughness: 0.60,
      metalness: 0.22,
      bumpMap: pebbleBump,
      bumpScale: 0.00018,
    }),
  );

  const matKeyboardDeck = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'DEC_VT52_Keyboard_Faceplate',
      map: crinkleColorTex,
      bumpMap: crinkleBumpTex,
      bumpScale: 0.0025,
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.06,
      envMapIntensity: 0.24,
    }),
  );

  const matDarkMatte = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'DEC_Vent_Cavity',
      color: 0x161210,
      roughness: 0.88,
      metalness: 0.02,
    }),
  );

  const matSeam = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'DEC_Mold_Seam',
      color: 0x77664a,
      roughness: 0.78,
      metalness: 0.02,
    }),
  );

  const matGasket = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'CRT_Trim_Gasket',
      color: 0x1d1a18,
      roughness: 0.52,
      metalness: 0.06,
    }),
  );

  const matRubber = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Rubber_Feet_Cable',
      color: 0x181513,
      roughness: 0.9,
      metalness: 0.0,
    }),
  );

  const matMetal = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Brushed_Steel_IO',
      color: 0xc8ccd2,
      roughness: 0.28,
      metalness: 0.88,
    }),
  );

  const matWhiteCap = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Breaker_Button_White',
      color: 0xe4e2dc,
      roughness: 0.35,
      metalness: 0.05,
    }),
  );

  const matKeyCharcoal = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Key_Skirt_Charcoal',
      color: 0x26221e,
      roughness: 0.28,
      metalness: 0.06,
    }),
  );
  const matKeyTeal = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Key_Skirt_Teal',
      color: 0x19576e,
      roughness: 0.28,
      metalness: 0.06,
    }),
  );
  const matKeyRed = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Key_Skirt_Red',
      color: 0xb52b20,
      roughness: 0.28,
      metalness: 0.06,
    }),
  );

  const screenTex = trackTex(new THREE.CanvasTexture(screenCanvas));
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.minFilter = THREE.LinearFilter;
  screenTex.magFilter = THREE.LinearFilter;
  screenTex.generateMipmaps = false;

  const screenMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'VT52_CRT_Phosphor',
      color: 0x000000,
      map: screenTex,
      emissive: 0xffffff,
      emissiveMap: screenTex,
      emissiveIntensity: 0.96,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.0,
      toneMapped: false,
    }),
  );

  const chassis = new THREE.Group();
  chassis.name = 'VT52_Chassis';
  root.add(chassis);

  // =========================================================================
  // 1. SLOPED LOWER DARK ESPRESSO TUB BASE + 4 RUBBER FEET
  // =========================================================================
  const footGeo = trackGeo(new THREE.CylinderGeometry(0.017, 0.019, 0.007, 16));
  [
    [-0.18, 0.18],
    [0.18, 0.18],
    [-0.18, -0.18],
    [0.18, -0.18],
  ].forEach(([fx, fz]) => {
    const foot = new THREE.Mesh(footGeo, matRubber);
    foot.position.set(fx, 0.0035, fz);
    foot.castShadow = true;
    foot.receiveShadow = true;
    chassis.add(foot);
  });

  const lowerTub = new THREE.Mesh(trackGeo(buildSlopedLowerTub()), matLowerTub);
  lowerTub.name = 'Chassis_Lower_Tub';
  lowerTub.castShadow = true;
  lowerTub.receiveShadow = true;
  chassis.add(lowerTub);

  // =========================================================================
  // 2. UPPER CREAM-TAN CLAMSHELL SHELL (Exact Trapezoidal Wedge Profile!)
  // =========================================================================
  const fullProf = fullUpperShellProfile();
  const shoulderStations = buildUpperShoulderStations();
  const trimmedCheekProf = buildTrimmedCheekProfile(shoulderStations);

  // Left outer cheek wall (tapered inward toward roof + plush rounded top-left shoulder!)
  const leftCheek = new THREE.Mesh(
    trackGeo(
      applyOuterDraftX(
        extrudeSideProfileX(trimmedCheekProf, X_LEFT + TAN_BEVEL_THICK, X_CRT_L - TAN_BEVEL_THICK, {
          thickness: TAN_BEVEL_THICK,
          size: TAN_BEVEL_SIZE,
          segments: 2,
        }),
        'left',
        X_CRT_L,
      ),
    ),
    matTan,
  );
  leftCheek.name = 'Chassis_Left_Cheek';
  leftCheek.castShadow = true;
  leftCheek.receiveShadow = true;
  chassis.add(leftCheek);

  const leftShoulderRoll = new THREE.Mesh(
    trackGeo(buildShoulderRollGeometry('left', X_CRT_L + 0.002, shoulderStations, 10)),
    matTan,
  );
  leftShoulderRoll.name = 'Chassis_Left_Rounded_Shoulder';
  leftShoulderRoll.castShadow = true;
  leftShoulderRoll.receiveShadow = true;
  chassis.add(leftShoulderRoll);

  // Center vertical tan divider pillar between CRT bay & dark right panel
  const centerPillar = new THREE.Mesh(
    trackGeo(
      extrudeSideProfileX(fullProf, X_CRT_R + TAN_BEVEL_THICK, X_PANEL_L - TAN_BEVEL_THICK, {
        thickness: TAN_BEVEL_THICK,
        size: TAN_BEVEL_SIZE,
        segments: 3,
      }),
    ),
    matTan,
  );
  centerPillar.name = 'Chassis_Center_Pillar';
  centerPillar.castShadow = true;
  centerPillar.receiveShadow = true;
  chassis.add(centerPillar);

  // Right bay core solid body (inner boundary X_PANEL_L .. X_PANEL_R - 0.002)
  const rightBayCore = new THREE.Mesh(
    trackGeo(
      extrudeSideProfileX(fullProf, X_PANEL_L + TAN_BEVEL_THICK, X_PANEL_R - 0.002, {
        thickness: TAN_BEVEL_THICK,
        size: TAN_BEVEL_SIZE,
        segments: 3,
      }),
    ),
    matTan,
  );
  rightBayCore.name = 'Chassis_Right_Bay_Core';
  rightBayCore.castShadow = true;
  rightBayCore.receiveShadow = true;
  chassis.add(rightBayCore);

  // RIGHT OUTER CHEEK WALL WITH REAL HOLLOW CUTOUT FOR THE SIDE POWER BAY! (Side Photo 1:1!)
  const sideBayHole: [number, number][] = [
    [BAY_Z_FRONT, BAY_Y_BOT],
    [BAY_Z_REAR, BAY_Y_BOT],
    [BAY_Z_REAR, BAY_Y_TOP],
    [BAY_Z_FRONT, BAY_Y_TOP],
  ];
  const rightCheek = new THREE.Mesh(
    trackGeo(
      applyOuterDraftX(
        extrudeSideProfileX(
          trimmedCheekProf,
          X_PANEL_R - 0.002,
          X_RIGHT - TAN_BEVEL_THICK,
          {
            thickness: TAN_BEVEL_THICK,
            size: TAN_BEVEL_SIZE,
            segments: 2,
          },
          [sideBayHole],
        ),
        'right',
        X_PANEL_R,
      ),
    ),
    matTan,
  );
  rightCheek.name = 'Chassis_Right_Cheek_With_Bay';
  rightCheek.castShadow = true;
  rightCheek.receiveShadow = true;
  chassis.add(rightCheek);

  const rightShoulderRoll = new THREE.Mesh(
    trackGeo(buildShoulderRollGeometry('right', X_PANEL_R - 0.002, shoulderStations, 10)),
    matTan,
  );
  rightShoulderRoll.name = 'Chassis_Right_Rounded_Shoulder';
  rightShoulderRoll.castShadow = true;
  rightShoulderRoll.receiveShadow = true;
  chassis.add(rightShoulderRoll);

  // CRT bay rear solid body (behind z = -0.064 so alcove clears tilted CRT corners completely!)
  const crtRear = new THREE.Mesh(
    trackGeo(
      extrudeSideProfileX(crtRearShellProfile(), X_CRT_L - 0.002, X_CRT_R + 0.002, {
        thickness: 0.001,
        size: TAN_BEVEL_SIZE,
        segments: 2,
      }),
    ),
    matTan,
  );
  crtRear.name = 'Chassis_CRT_Rear_Body';
  crtRear.castShadow = true;
  crtRear.receiveShadow = true;
  chassis.add(crtRear);

  // CRT bay upper rounded brow overhang (creates authentic top alcove shadow!)
  const crtBrow = new THREE.Mesh(
    trackGeo(
      extrudeSideProfileX(crtBrowBridgeProfile(), X_CRT_L - 0.002, X_CRT_R + 0.002, {
        thickness: 0.001,
        size: TAN_BEVEL_SIZE,
        segments: 3,
      }),
    ),
    matTan,
  );
  crtBrow.name = 'Chassis_CRT_Brow';
  crtBrow.castShadow = true;
  crtBrow.receiveShadow = true;
  chassis.add(crtBrow);

  // CRT bay lower keyboard deck + sloped 7-panel sill apron
  const crtDeckSill = new THREE.Mesh(
    trackGeo(
      extrudeSideProfileX(crtDeckAndSillProfile(), X_CRT_L - 0.002, X_CRT_R + 0.002, {
        thickness: 0.001,
        size: TAN_BEVEL_SIZE,
        segments: 3,
      }),
    ),
    matTan,
  );
  crtDeckSill.name = 'Chassis_CRT_Sill_And_Deck';
  crtDeckSill.castShadow = true;
  crtDeckSill.receiveShadow = true;
  chassis.add(crtDeckSill);

  // =========================================================================
  // 3. RIGHT-SIDE RECESSED POWER SWITCH / BREAKER BAY & STEPPED LID SEAM
  //    (Reproduced verbatim from the user's crisp right-side reference photo!)
  // =========================================================================
  const bayW = BAY_Z_FRONT - BAY_Z_REAR; // 0.190m
  const bayH = BAY_Y_TOP - BAY_Y_BOT; // 0.132m
  const bayMidZ = (BAY_Z_FRONT + BAY_Z_REAR) / 2; // -0.141
  const bayMidY = (BAY_Y_BOT + BAY_Y_TOP) / 2; // 0.202

  const sideBayGroup = new THREE.Group();
  sideBayGroup.name = 'VT52_Right_Side_Power_Bay';
  sideBayGroup.position.set(X_PANEL_R + 0.002, bayMidY, bayMidZ);
  sideBayGroup.rotation.y = Math.PI / 2; // local +Z faces world +X outward!
  chassis.add(sideBayGroup);

  // Dark slate painted metal backplate deeply recessed inside cutout
  const bayBackPlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(bayW + 0.004, bayH + 0.004, 0.008)),
    matSideBay,
  );
  bayBackPlate.name = 'Side_Bay_Backplate';
  bayBackPlate.position.set(0, 0, -0.002);
  bayBackPlate.receiveShadow = true;
  sideBayGroup.add(bayBackPlate);

  // Subtle serrated/toothed molding bar across top edge of the recessed side bay
  const toothGeo = trackGeo(new THREE.BoxGeometry(0.0022, 0.004, 0.012));
  const numTeeth = 42;
  for (let i = 0; i < numTeeth; i++) {
    const tx = -bayW / 2 + 0.005 + (i / (numTeeth - 1)) * (bayW - 0.010);
    const tooth = new THREE.Mesh(toothGeo, matDarkMatte);
    tooth.position.set(tx, bayH / 2 - 0.001, 0.014);
    sideBayGroup.add(tooth);
  }

  // ON / OFF Slide Power Switch Plate (bottom-left of side bay — front side of terminal!)
  // Remember rotation.y = +PI/2 maps local -X -> world +Z (FRONT toward keyboard!)
  const swTex = trackTex(createSideSwitchPlateTexture());
  const swPlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.064, 0.036, 0.006)),
    trackMat(
      new THREE.MeshStandardMaterial({
        name: 'Side_Power_Switch_Plate',
        map: swTex,
        roughness: 0.45,
        metalness: 0.08,
      }),
    ),
  );
  swPlate.name = 'Side_Power_Switch_Plate';
  swPlate.position.set(-0.048, -0.034, 0.004);
  sideBayGroup.add(swPlate);

  // Sliding black ON/OFF switch actuator right between ON and OFF legends
  const swTrack = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.016, 0.008, 0.004)),
    matDarkMatte,
  );
  swTrack.position.set(-0.048, -0.028, 0.0075);
  sideBayGroup.add(swTrack);

  const swKnob = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.008, 0.010, 0.008)),
    matRubber,
  );
  swKnob.name = 'Power_Switch_Knob';
  swKnob.position.set(-0.052, -0.028, 0.009); // ON position (left)
  sideBayGroup.add(swKnob);

  // 2 chrome mounting screws flanking the switch plate
  const smScrewGeo = trackGeo(new THREE.CylinderGeometry(0.0024, 0.0024, 0.003, 10));
  smScrewGeo.rotateX(Math.PI / 2);
  [-0.075, -0.021].forEach((sx) => {
    const sc = new THREE.Mesh(smScrewGeo, matMetal);
    sc.position.set(sx, -0.028, 0.0075);
    sideBayGroup.add(sc);
  });

  // Circular white push-button circuit breaker with chrome hex nut (bottom-right!)
  const breakerNut = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0085, 0.0085, 0.006, 6)),
    matMetal,
  );
  breakerNut.rotation.x = Math.PI / 2;
  breakerNut.position.set(0.068, -0.040, 0.005);
  sideBayGroup.add(breakerNut);

  const breakerCollar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0062, 0.0062, 0.009, 14)),
    matMetal,
  );
  breakerCollar.rotation.x = Math.PI / 2;
  breakerCollar.position.set(0.068, -0.040, 0.007);
  sideBayGroup.add(breakerCollar);

  const breakerBtn = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0044, 0.0044, 0.011, 14)),
    matWhiteCap,
  );
  breakerBtn.rotation.x = Math.PI / 2;
  breakerBtn.position.set(0.068, -0.040, 0.009);
  sideBayGroup.add(breakerBtn);

  // Stepped L-shaped removable cover seam molding on tapered right side wall (1:1 from side photo!)
  const seamT = 0.0024;
  // Front vertical drop seam from lower edge of rounded shoulder down to y = 0.210 at z = -0.004
  const frontLidZ = -0.004;
  const frontLidBotY = 0.210;
  const hatchRoofY = sampleRoofYAtZ(frontLidZ) + TAN_BEVEL_SIZE;
  const frontDropTopY = hatchRoofY - R_SHOULDER;
  const frontDropMidY = (frontDropTopY + frontLidBotY) / 2;
  const vSeamFront = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(seamT, frontDropTopY - frontLidBotY, 0.0030)),
    matSeam,
  );
  vSeamFront.position.set(X_RIGHT - draftInsetAtY(frontDropMidY) + 0.0005, frontDropMidY, frontLidZ);
  vSeamFront.rotation.z = DRAFT_ANGLE;
  chassis.add(vSeamFront);

  // Horizontal step seam connecting front drop back to the front edge of the side bay cutout
  const hSeamStep = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(seamT, 0.0030, frontLidZ - BAY_Z_FRONT + 0.004)),
    matSeam,
  );
  hSeamStep.position.set(X_RIGHT - draftInsetAtY(frontLidBotY) + 0.0005, frontLidBotY, (frontLidZ + BAY_Z_FRONT) / 2);
  hSeamStep.rotation.z = DRAFT_ANGLE;
  chassis.add(hSeamStep);

  // Rear horizontal seam from rear edge of side bay cutout back to the angled rear wall
  const rearSeamY = 0.210;
  const rearEdgeZAtY =
    REAR_HEEL_Z + ((rearSeamY - REAR_HEEL_Y) / (REAR_TOP_Y - REAR_HEEL_Y)) * (REAR_TOP_Z - REAR_HEEL_Z);
  const hSeamRear = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(seamT, 0.0030, BAY_Z_REAR - rearEdgeZAtY)),
    matSeam,
  );
  hSeamRear.position.set(X_RIGHT - draftInsetAtY(rearSeamY) + 0.0005, rearSeamY, (BAY_Z_REAR + rearEdgeZAtY) / 2);
  hSeamRear.rotation.z = DRAFT_ANGLE;
  chassis.add(hSeamRear);

  // Subtle top-right hatch seam matching roof split + curved arc wrapping over the rounded right shoulder
  const hatchArcStartX = X_RIGHT - draftInsetAtY(hatchRoofY) - R_SHOULDER;
  const hatchSeam = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(hatchArcStartX - 0.057, 0.0024, 0.0030)),
    matSeam,
  );
  hatchSeam.position.set((0.057 + hatchArcStartX) / 2, hatchRoofY + 0.0004, frontLidZ);
  chassis.add(hatchSeam);

  const hatchArcPts: THREE.Vector3[] = [];
  for (let k = 0; k <= 8; k++) {
    const a = (k / 8) * (Math.PI / 2);
    const py = hatchRoofY - R_SHOULDER + Math.sin(a) * R_SHOULDER + Math.sin(a) * 0.0005;
    const px = X_RIGHT - draftInsetAtY(py) - R_SHOULDER * (1 - Math.cos(a)) + Math.cos(a) * 0.0005;
    hatchArcPts.push(new THREE.Vector3(px, py, frontLidZ));
  }
  const hatchArcCurve = new THREE.CatmullRomCurve3(hatchArcPts);
  const hatchArcMesh = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(hatchArcCurve, 12, 0.0014, 6, false)),
    matSeam,
  );
  chassis.add(hatchArcMesh);

  // =========================================================================
  // 4. DEEP RECESSED CRT ALCOVE, 7-PANEL RIBBED SILL & CURVED 12" TUBE
  // =========================================================================
  const alcoveW = X_CRT_R - X_CRT_L; // 0.286m

  const crtBackSeal = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(alcoveW + 0.008, 0.24, 0.010)),
    matDarkMatte,
  );
  // Placed at z = -0.058 (front face -0.053) to clear furthest-back tilted CRT glass corners (-0.0491)
  crtBackSeal.position.set(CRT_CX, 0.220, -0.058);
  chassis.add(crtBackSeal);

  // Angled inner cream-tan alcove cheek walls tapering back to the curved CRT glass
  const makeCheekWedge = (xFront: number, xBack: number) => {
    const geo = new THREE.BufferGeometry();
    const zFT = frontZAtY(0.314);
    const zFB = FRONT_BOT_Z;
    const zBack = -0.022;
    const yTop = 0.314;
    const yBotF = FRONT_BOT_Y;
    const yBotB = 0.132;
    const inward = xFront < CRT_CX;
    const verts = inward
      ? [
          xFront, yBotF, zFB,
          xBack, yBotB, zBack,
          xBack, yTop, zBack,
          xFront, yBotF, zFB,
          xBack, yTop, zBack,
          xFront, yTop, zFT,
        ]
      : [
          xBack, yBotB, zBack,
          xFront, yBotF, zFB,
          xFront, yTop, zFT,
          xBack, yBotB, zBack,
          xFront, yTop, zFT,
          xBack, yTop, zBack,
        ];
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.computeVertexNormals();
    return geo;
  };
  const leftAlcoveCheek = new THREE.Mesh(trackGeo(makeCheekWedge(X_CRT_L, X_CRT_L + 0.010)), matTan);
  leftAlcoveCheek.receiveShadow = true;
  chassis.add(leftAlcoveCheek);
  const rightAlcoveCheek = new THREE.Mesh(trackGeo(makeCheekWedge(X_CRT_R, X_CRT_R - 0.010)), matTan);
  rightAlcoveCheek.receiveShadow = true;
  chassis.add(rightAlcoveCheek);

  // 6 crisp recessed hairline vertical grooves dividing sloped sill apron into 7 panels
  const sillFrontZ = DECK_REAR_Z + 0.001;
  const sillFrontY = DECK_REAR_Y + TAN_BEVEL_SIZE + 0.0006;
  const sillBackZ = -0.014;
  const sillBackY = 0.132 + TAN_BEVEL_SIZE + 0.0006;
  const sillLen = Math.hypot(sillFrontZ - sillBackZ, sillBackY - sillFrontY);
  const sillAngle = Math.atan2(sillBackY - sillFrontY, sillFrontZ - sillBackZ);
  const sillGrooveGeo = trackGeo(new THREE.BoxGeometry(0.0014, 0.0016, sillLen));
  for (let i = 1; i <= 6; i++) {
    const gx = X_CRT_L + (alcoveW * i) / 7;
    const groove = new THREE.Mesh(sillGrooveGeo, matSeam);
    groove.position.set(gx, (sillFrontY + sillBackY) / 2, (sillFrontZ + sillBackZ) / 2);
    groove.rotation.x = sillAngle;
    chassis.add(groove);
  }

  // Tiny dark vertical center notch right beneath bottom lip of CRT glass
  const centerNotch = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.0052, 0.011, 0.006)),
    matDarkMatte,
  );
  centerNotch.position.set(CRT_CX, sillBackY + 0.004, sillBackZ + 0.004);
  centerNotch.rotation.x = -0.18;
  chassis.add(centerNotch);

  // Recessed 12" CRT glass tube filling almost the entire alcove back wall
  const crtGroup = new THREE.Group();
  crtGroup.name = 'VT52_CRT_Assembly';
  crtGroup.position.set(CRT_CX, 0.222, -0.020);
  crtGroup.rotation.x = -0.15;
  chassis.add(crtGroup);

  const crtW = 0.256;
  const crtH = 0.178;
  const crtGasket = new THREE.Mesh(
    trackGeo(buildCrtGasketFrame(alcoveW - 0.006, 0.200, 0.012, crtW - 0.008, crtH - 0.008, 0.028, 0.014)),
    matGasket,
  );
  crtGasket.name = 'CRT_Bezel_Gasket';
  crtGasket.position.set(0, 0, -0.018);
  crtGroup.add(crtGasket);

  const crtScreenMesh = new THREE.Mesh(
    trackGeo(buildCurvedCrtScreen(crtW, crtH, 0.017)),
    screenMaterial,
  );
  crtScreenMesh.name = 'VT52_CRT_Screen';
  crtScreenMesh.position.set(0, 0, -0.016);
  crtGroup.add(crtScreenMesh);

  const crtGlassMat = trackMat(createCrtGlassMaterial('CRT_Glass_Overlay'));
  const crtGlass = new THREE.Mesh(
    trackGeo(buildCurvedCrtScreen(crtW, crtH, 0.0182)),
    crtGlassMat,
  );
  crtGlass.name = 'VT52_CRT_Glass';
  crtGlass.position.set(0, 0, -0.013);
  crtGlass.renderOrder = 2;
  crtGroup.add(crtGlass);

  // Vertical-hold roll band sitting between the phosphor screen and the glass
  const crtRollBandMat = trackMat(createCrtRollBandMaterial('CRT_Roll_Band'));
  const crtRollBand = new THREE.Mesh(
    trackGeo(buildCurvedCrtScreen(crtW, crtH, 0.0176)),
    crtRollBandMat,
  );
  crtRollBand.name = 'VT52_CRT_Roll_Band';
  crtRollBand.position.set(0, 0, -0.0145);
  crtRollBand.renderOrder = 3;
  crtGroup.add(crtRollBand);

  // =========================================================================
  // 5. RIGHT-SIDE DARK ESPRESSO FRONT PANEL + PROTRUDING DOCUMENT LEDGE
  // =========================================================================
  const panelMidY = 0.214;
  const panelW = X_PANEL_R - X_PANEL_L - 0.003; // 0.171m
  const panelH = 0.214; // spans cleanly from deck junction right up beneath brow louvers!
  const panelDepth = 0.008;
  const panelNormalOffset = TAN_BEVEL_SIZE + 0.0002;

  const rightPanelGroup = new THREE.Group();
  rightPanelGroup.name = 'VT52_Right_Option_Panel';
  rightPanelGroup.position.set(
    PANEL_CX,
    panelMidY + FRONT_NORM_Y * panelNormalOffset,
    frontZAtY(panelMidY) + FRONT_NORM_Z * panelNormalOffset,
  );
  rightPanelGroup.rotation.x = FRONT_SLOPE_ANGLE;
  chassis.add(rightPanelGroup);

  const darkPanelMesh = new THREE.Mesh(
    trackGeo(
      new THREE.ExtrudeGeometry(createRoundedRectShape(panelW, panelH, 0.010), {
        depth: panelDepth,
        bevelEnabled: true,
        bevelThickness: 0.0022,
        bevelSize: 0.0020,
        bevelSegments: 3,
        curveSegments: 14,
      }),
    ),
    matDarkPanel,
  );
  darkPanelMesh.name = 'Right_Dark_Option_Faceplate';
  darkPanelMesh.position.z = -0.004;
  darkPanelMesh.castShadow = true;
  darkPanelMesh.receiveShadow = true;
  rightPanelGroup.add(darkPanelMesh);

  // Integrated protruding horizontal document / copy-holder shelf (matches side photo!).
  // Same dark crinkle material as the panel overlay so the strip reads as one molded part.
  const ledgeMesh = new THREE.Mesh(
    trackGeo(
      new THREE.ExtrudeGeometry(createRoundedRectShape(panelW - 0.002, 0.0082, 0.0022), {
        depth: 0.020,
        bevelEnabled: true,
        bevelThickness: 0.0014,
        bevelSize: 0.0012,
        bevelSegments: 2,
        curveSegments: 8,
      }),
    ),
    matDarkPanel,
  );
  ledgeMesh.name = 'Right_Panel_Document_Ledge';
  ledgeMesh.position.set(0, -panelH * 0.365, 0.003);
  ledgeMesh.castShadow = true;
  ledgeMesh.receiveShadow = true;
  rightPanelGroup.add(ledgeMesh);

  const ledgeLip = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(panelW - 0.008, 0.0024, 0.018)),
    matDarkPanel,
  );
  ledgeLip.position.set(0, -panelH * 0.365 + 0.0042, 0.013);
  rightPanelGroup.add(ledgeLip);

  // =========================================================================
  // 6. FULL-WIDTH TOP-FRONT BROW LOUVERS, LEFT SHOULDER VENTS & ROOF SEAMS
  // =========================================================================
  const browAnchors: [number, number][] = [
    [frontZAtY(FRONT_TOP_Y - 0.007), FRONT_TOP_Y - 0.007],
    ...sampleBrowAndRoof(BROW_TOP_Z - 0.006),
  ];
  const browSlotPts = browAnchors.slice(0, 12);
  const browOuter = offsetPolylineOutward(browSlotPts, TAN_BEVEL_SIZE + 0.0009);
  const browInner = offsetPolylineOutward(browSlotPts, -0.004).reverse();
  const browSlotShape = [...browInner, ...browOuter];

  // Left section (above CRT alcove): subtle narrow molded vertical louver recesses
  const leftBrowSlotGeo = trackGeo(extrudeSideProfileX(browSlotShape, -0.0014, 0.0014));
  for (let i = 0; i < 31; i++) {
    const vx = X_CRT_L + 0.004 + i * 0.0094;
    if (vx > X_PANEL_L - 0.006) break;
    const slot = new THREE.Mesh(leftBrowSlotGeo, matSeam);
    slot.position.x = vx;
    chassis.add(slot);
  }

  // Right section (above dark panel): deep crisp black open vertical slots
  const rightBrowSlotGeo = trackGeo(extrudeSideProfileX(browSlotShape, -0.0021, 0.0021));
  for (let i = 0; i < 19; i++) {
    const vx = X_PANEL_L + 0.006 + i * 0.0094;
    if (vx > X_PANEL_R - 0.003) break;
    const slot = new THREE.Mesh(rightBrowSlotGeo, matDarkMatte);
    slot.position.x = vx;
    chassis.add(slot);
  }

  // Left-edge roof shoulder cooling louver strip conformed 0.4 mm flush to the rounded top-left shoulder!
  {
    const rDz = ROOF_REAR_Z - BROW_TOP_Z;
    const rDy = ROOF_REAR_Y - BROW_TOP_Y;
    const rLen = Math.hypot(rDz, rDy) || 1;
    const rNz = rDy / rLen; // ~ -0.0931
    const rNy = -rDz / rLen; // ~ +0.9957
    const slotHalfW = 0.0012;
    const arcSegs = 6;
    const aStart = 0.68;
    const aEnd = 1.48;
    const lift = 0.0004; // sits flush 0.4 mm on top of the exact rounded surface

    const pos: number[] = [];
    const idx: number[] = [];

    for (let i = 0; i < 34; i++) {
      const vz = 0.016 - i * 0.0074;
      const outZ = vz + rNz * TAN_BEVEL_SIZE;
      const outY = sampleRoofYAtZ(vz) + rNy * TAN_BEVEL_SIZE;
      const baseZ = outZ - rNz * R_SHOULDER;
      const baseY = outY - rNy * R_SHOULDER;
      const baseVert = pos.length / 3;

      for (let k = 0; k <= arcSegs; k++) {
        const a = aStart + (k / arcSegs) * (aEnd - aStart);
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const py = baseY + sa * rNy * R_SHOULDER + sa * rNy * lift;
        const pz = baseZ + sa * rNz * R_SHOULDER + sa * rNz * lift;
        const px = X_LEFT + draftInsetAtY(py) + R_SHOULDER * (1 - ca) - ca * lift;
        // Front (+slotHalfW) and rear (-slotHalfW) edges along Z
        pos.push(px, py, pz - slotHalfW);
        pos.push(px, py, pz + slotHalfW);
      }

      for (let k = 0; k < arcSegs; k++) {
        const a0 = baseVert + k * 2;     // z0, k
        const b0 = a0 + 1;               // z1, k
        const a1 = baseVert + (k + 1) * 2; // z0, k+1
        const b1 = a1 + 1;               // z1, k+1
        // Outward normal (-X, +Y): (b0 - a0) x (a1 - a0)
        idx.push(a0, b0, b1, a0, b1, a1);
      }
    }

    const shoulderLouversGeo = trackGeo(new THREE.BufferGeometry());
    shoulderLouversGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    shoulderLouversGeo.setIndex(idx);
    shoulderLouversGeo.computeVertexNormals();
    const shoulderLouvers = new THREE.Mesh(shoulderLouversGeo, matSeam);
    shoulderLouvers.name = 'Left_Shoulder_Louvers';
    chassis.add(shoulderLouvers);
  }

  // Front-to-back center roof divider seam above pillar
  const roofSeamPts = sampleBrowAndRoof(ROOF_REAR_Z).filter(([z]) => z <= BROW_TOP_Z + 0.004);
  const seamOut = offsetPolylineOutward(roofSeamPts, TAN_BEVEL_SIZE + 0.0006);
  const seamIn = offsetPolylineOutward(roofSeamPts, -0.002).reverse();
  const centerRoofSeam = new THREE.Mesh(
    trackGeo(extrudeSideProfileX([...seamIn, ...seamOut], 0.0555, 0.0585)),
    matSeam,
  );
  centerRoofSeam.name = 'Roof_Center_Seam';
  chassis.add(centerRoofSeam);

  // =========================================================================
  // 7. CLEAN REAR PANEL (Rear Vents, VT52 Nameplate, RS-232C / AUX & Cord)
  //    (Power switch & circuit breaker are authentically on the RIGHT side bay!)
  // =========================================================================
  const rearSlopeAngle = Math.atan2(REAR_TOP_Z - REAR_HEEL_Z, REAR_TOP_Y - REAR_HEEL_Y); // ~ +0.2207 rad
  const rearMidZ = (REAR_HEEL_Z + REAR_TOP_Z) / 2;
  const rearMidY = (REAR_HEEL_Y + REAR_TOP_Y) / 2;
  const rearGroup = new THREE.Group();
  rearGroup.name = 'Chassis_Rear_IO';
  rearGroup.position.set(0, rearMidY, rearMidZ - TAN_BEVEL_SIZE - 0.001);
  rearGroup.rotation.y = Math.PI;
  rearGroup.rotation.x = rearSlopeAngle;
  chassis.add(rearGroup);

  // Upper rear cooling vent louver slots across angled rear shoulder
  const rearSlotGeo = trackGeo(new THREE.BoxGeometry(0.0036, 0.044, 0.004));
  for (let i = 0; i < 42; i++) {
    const lx = X_LEFT + 0.032 + i * 0.0118;
    if (lx > X_RIGHT - 0.032) break;
    if (lx > 0.044 && lx < 0.072) continue;
    const slot = new THREE.Mesh(rearSlotGeo, matDarkMatte);
    slot.position.set(lx, 0.044, 0.001);
    rearGroup.add(slot);
  }

  // Rear recessed brushed-metal I/O bay plate (centered on lower rear wall)
  const ioPlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.240, 0.078, 0.008)),
    matDarkMatte,
  );
  ioPlate.position.set(-0.02, -0.028, 0.001);
  rearGroup.add(ioPlate);

  // EIA RS-232C DB-25 female connector
  const db25 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.052, 0.016, 0.010)), matMetal);
  db25.position.set(-0.075, -0.014, 0.006);
  rearGroup.add(db25);
  const db25Core = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.010, 0.009)), matRubber);
  db25Core.position.set(-0.075, -0.014, 0.009);
  rearGroup.add(db25Core);

  // 20mA Current Loop / AUX printer port
  const auxPort = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.016, 0.010)), matMetal);
  auxPort.position.set(-0.015, -0.014, 0.006);
  rearGroup.add(auxPort);
  const auxCore = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.010, 0.009)), matRubber);
  auxCore.position.set(-0.015, -0.014, 0.009);
  rearGroup.add(auxCore);

  // Silver DEC VT52 serial & electrical nameplate
  const plateTex = trackTex(createRearPlateTexture());
  const plateMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.148, 0.042)),
    trackMat(
      new THREE.MeshStandardMaterial({
        name: 'DEC_VT52_Rear_Nameplate',
        map: plateTex,
        roughness: 0.42,
        metalness: 0.15,
      }),
    ),
  );
  plateMesh.position.set(0.042, -0.044, 0.0058);
  rearGroup.add(plateMesh);

  // Cream "MANUFACTURED NOVEMBER 1975" sticker
  const mfgTex = trackTex(createInspectionStickerTexture());
  const mfgMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.046, 0.034)),
    trackMat(
      new THREE.MeshStandardMaterial({
        name: 'DEC_VT52_Mfg_Sticker',
        map: mfgTex,
        roughness: 0.65,
        metalness: 0.0,
      }),
    ),
  );
  mfgMesh.position.set(0.168, -0.022, 0.003);
  rearGroup.add(mfgMesh);

  // Gray power cable exiting underneath the right-rear base edge (matches side reference photo!)
  const cordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.165, 0.018, -0.215),
    new THREE.Vector3(0.215, 0.008, -0.245),
    new THREE.Vector3(0.285, 0.005, -0.230),
    new THREE.Vector3(0.295, 0.005, -0.060),
    new THREE.Vector3(0.320, 0.005, 0.080),
  ]);
  const cordMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'AC_Power_Cord',
      color: 0x62666a,
      roughness: 0.80,
      metalness: 0.04,
    }),
  );
  const cordMesh = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(cordCurve, 32, 0.0042, 10, false)), cordMat);
  cordMesh.name = 'VT52_Power_Cord';
  cordMesh.castShadow = true;
  chassis.add(cordMesh);

  // =========================================================================
  // 8. INTEGRATED SLOPED DARK ESPRESSO KEYBOARD DECK & 68 AUTHENTIC KEYCAPS
  // =========================================================================
  const deckMidZ = (DECK_FRONT_Z + DECK_REAR_Z) / 2; // 0.197
  const deckMidY = (DECK_FRONT_Y + DECK_REAR_Y) / 2; // 0.085
  const deckLift = TAN_BEVEL_SIZE + 0.0014;

  const keyBed = new THREE.Group();
  keyBed.name = 'VT52_Keyboard_Deck';
  keyBed.position.set(0, deckMidY + DECK_NORM_Y * deckLift, deckMidZ + DECK_NORM_Z * deckLift);
  keyBed.rotation.x = DECK_SLOPE_ANGLE;
  chassis.add(keyBed);

  // Wide sleek dark espresso faceplate snugly framed by slim raised tan rim
  const faceplateW = 0.502;
  const faceplateD = 0.144;
  const faceplateGeo = trackGeo(
    new THREE.ExtrudeGeometry(createRoundedRectShape(faceplateW, faceplateD, 0.011), {
      depth: 0.006,
      bevelEnabled: true,
      bevelThickness: 0.0014,
      bevelSize: 0.0014,
      bevelSegments: 2,
      curveSegments: 14,
    }),
  );
  faceplateGeo.rotateX(-Math.PI / 2);
  const faceplateMesh = new THREE.Mesh(faceplateGeo, matKeyboardDeck);
  faceplateMesh.name = 'Keyboard_Dark_Faceplate';
  faceplateMesh.position.set(0, -0.004, 0.001);
  faceplateMesh.receiveShadow = true;
  keyBed.add(faceplateMesh);

  const keyMainGroup = new THREE.Group();
  keyMainGroup.name = 'VT52_Keys_Main';
  keyMainGroup.position.set(-0.089, 0.0025, 0.002);
  keyBed.add(keyMainGroup);

  const keypadGroup = new THREE.Group();
  keypadGroup.name = 'VT52_Keys_Keypad';
  keypadGroup.position.set(0.105, 0.0025, 0.002);
  keyBed.add(keypadGroup);

  // Iconic "[digital] decscope" badge sitting cleanly right beside keypad (matches both photos!)
  const badgeGroup = new THREE.Group();
  badgeGroup.name = 'VT52_Decscope_Badge';
  const badgeTex = trackTex(createDecscopeBadgeTexture());
  const badgeMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.072, 0.025)),
    trackMat(
      new THREE.MeshStandardMaterial({
        name: 'DEC_Decscope_Badge',
        map: badgeTex,
        transparent: true,
        roughness: 0.42,
        metalness: 0.06,
      }),
    ),
  );
  badgeMesh.rotation.x = -Math.PI / 2;
  badgeMesh.position.set(0.198, 0.0038, 0.024);
  badgeGroup.add(badgeMesh);
  keyBed.add(badgeGroup);

  // Build all 68 sculpted tapered keycaps (53 main + 15 keypad)
  const keyHandles = new Map<string, VT52KeyHandle>();
  const keyHitMeshes: THREE.Object3D[] = [];

  const mainOriginX = -(VT52_MAIN_COLS * VT52_KEY_UNIT) / 2;
  const kpOriginX = -(VT52_KP_COLS * VT52_KEY_UNIT) / 2;
  const originZ = -(VT52_TOTAL_ROWS * VT52_KEY_UNIT) / 2;
  const gap = 0.0020;
  const keyHeight = 0.0130;

  const skirtMatForGroup = (group: VT52KeyDef['group']) => {
    if (group === 'teal') return matKeyTeal;
    if (group === 'red') return matKeyRed;
    return matKeyCharcoal;
  };

  for (const def of VT52_KEYS) {
    const botW = def.w * VT52_KEY_UNIT - gap;
    const botD = def.h * VT52_KEY_UNIT - gap;
    const topW = Math.max(0.006, botW - 0.0040);
    const topD = Math.max(0.006, botD - 0.0040);

    const parentGroup = def.block === 'main' ? keyMainGroup : keypadGroup;
    const originX = def.block === 'main' ? mainOriginX : kpOriginX;
    const cx = originX + (def.col + def.w / 2) * VT52_KEY_UNIT;
    const cz = originZ + (def.row + def.h / 2) * VT52_KEY_UNIT;
    const restY = 0.0012;

    const kGroup = new THREE.Group();
    kGroup.name = `Key_${def.id}`;
    kGroup.position.set(cx, restY, cz);
    kGroup.userData = {
      keyId: def.id,
      vtSequence: def.vtSequence,
      label: def.label,
      block: def.block,
      pressAxis: [0, -1, 0],
      pressTravel: 0.0042,
    };

    const skirtGeo = trackGeo(buildTaperedKeyGeometry(topW, topD, botW, botD, keyHeight));
    const skirtMesh = new THREE.Mesh(skirtGeo, skirtMatForGroup(def.group));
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
        roughness: 0.28,
        metalness: 0.05,
      }),
    );
    const topPlaneGeo = trackGeo(new THREE.PlaneGeometry(topW * 0.99, topD * 0.99));
    topPlaneGeo.rotateX(-Math.PI / 2);
    const topMesh = new THREE.Mesh(topPlaneGeo, topMat);
    topMesh.name = `Key_${def.id}_Top`;
    topMesh.position.set(0, keyHeight + 0.0002, 0);
    topMesh.userData = { keyId: def.id };
    kGroup.add(topMesh);

    parentGroup.add(kGroup);
    keyHitMeshes.push(skirtMesh, topMesh);

    keyHandles.set(def.id, {
      def,
      group: kGroup,
      restLocalY: restY,
      travel: 0.0042,
      currentPress: 0,
      targetPress: 0,
    });
  }

  const setKeypadVisible = (visible: boolean) => {
    keypadGroup.visible = visible;
    badgeGroup.visible = visible;
  };

  // Batch static unnamed chassis parts while leaving all animated keys,
  // keypad/badge visibility groups, raycast targets, named nodes, and CRT mats intact.
  const dynamicRoots: THREE.Object3D[] = [keypadGroup, badgeGroup];
  keyHandles.forEach((h) => dynamicRoots.push(h.group));
  const batchResult = batchStaticSubtree(root, {
    dynamicRoots,
    dynamicMaterials: [screenMaterial, crtRollBandMat],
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
    keypadGroup,
    badgeGroup,
    setKeypadVisible,
    dispose,
  };
}
