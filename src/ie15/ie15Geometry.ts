import * as THREE from 'three';
import { createCrinkleTextures } from '../pdp11/panelTextures';
import { createCrtGlassMaterial } from '../scene/crtGlassMaterial';
import { createCrtRollBandMaterial } from '../scene/crtRollBand';
import {
  IE15_INDICATORS,
  IE15_KEY_UNIT,
  IE15_KEYS,
  IE15IndicatorId,
  IE15KeyDef,
} from './keyLayout';

export interface IE15KeyHandle {
  def: IE15KeyDef;
  group: THREE.Group;
  restLocalY: number;
  travel: number;
  currentPress: number;
  targetPress: number;
}

export interface IE15PowerButtonHandle {
  mesh: THREE.Mesh;
  /** Panel-plane Z of the released push button. */
  restZ: number;
  /** Inward travel along -Z when fully depressed. */
  travel: number;
  currentPress: number;
  targetPress: number;
}

export interface IE15IndicatorState {
  LAT: boolean;
  NR: boolean;
  PCH: boolean;
  DUP: boolean;
  LIN: boolean;
  RED: boolean;
  SDV: boolean;
  PRD: boolean;
}

export interface IE15Assembly {
  root: THREE.Group;
  screenMaterial: THREE.MeshStandardMaterial;
  crtRollBandMaterial: THREE.ShaderMaterial;
  keys: Map<string, IE15KeyHandle>;
  keyHitMeshes: THREE.Object3D[];
  /** Momentary "СЕТЬ" push button on the electronics unit front panel. */
  powerButton: IE15PowerButtonHandle;
  setIndicators: (state: IE15IndicatorState) => void;
  setPowerOn: (on: boolean) => void;
  setBrightness: (value: number) => void;
  dispose: () => void;
}

// ============================================================================
// AUTHORITATIVE DIMENSIONS — ELEKTRONIKA 15IE-00-013 (MATCHING USER PHOTOS)
// Local origin: desk surface center (y = 0). +Z faces the operator.
// ============================================================================

export const BASE_W = 0.48;
export const BASE_D = 0.36;
export const BASE_FEET_H = 0.008;
export const BASE_H = 0.102;
export const BASE_CENTER_Z = -0.058; // z ∈ [-0.238, +0.122]
export const BASE_TOP_Y = BASE_FEET_H + BASE_H; // 0.110 m

const MON_FRONT_W = 0.415;
const MON_FRONT_H = 0.286;
const MON_FRONT_R = 0.046;
const MON_REAR_W = 0.328;
const MON_REAR_H = 0.148; // Sleek flattened rear silhouette matching image_7cac0a04 (W:H ≈ 2.2:1)
const MON_REAR_R = 0.036;
const MON_FRONT_Z = 0.132; // relative to MONITOR_PIVOT_Z
export const MON_REAR_Z = -0.220;

export function getMonitorShellDimsAtZ(z: number): { w: number; h: number; r: number } {
  const t = THREE.MathUtils.clamp((MON_FRONT_Z - z) / (MON_FRONT_Z - MON_REAR_Z), 0, 1);
  return {
    w: THREE.MathUtils.lerp(MON_FRONT_W, MON_REAR_W, t),
    h: THREE.MathUtils.lerp(MON_FRONT_H, MON_REAR_H, t),
    r: THREE.MathUtils.lerp(MON_FRONT_R, MON_REAR_R, t),
  };
}

const STAND_PLATE_THICK = 0.011;
const STAND_TOP_Y = BASE_TOP_Y + STAND_PLATE_THICK; // 0.121 m
const PIVOT_DIMS = getMonitorShellDimsAtZ(0); // exact monitor shell width/height at pivot plane z=0
export const MONITOR_PIVOT_Y = STAND_TOP_Y + PIVOT_DIMS.h / 2 + 0.032; // clears tilted front lip above stand plate
export const MONITOR_PIVOT_Z = -0.055;
const MONITOR_TILT_X = -0.055; // ~3.1 deg ergonomic backward tilt

const CRT_W = 0.242;
const CRT_H = 0.172;
const CRT_CX = -0.042;
const CRT_CY = 0.0;
const CRT_APERTURE_R = 0.030;

export const KB_W = 0.506;
export const KB_D = 0.222;
export const KB_CENTER_Z = 0.256; // z ∈ [+0.145, +0.367]
export const KB_FRONT_H = 0.022; // Low sleek front edge (photo dadf4937)
export const KB_REAR_H = 0.056; // Gentle ~8.7 deg ergonomic slope
export const KB_SLOPE_ANGLE = Math.atan2(KB_REAR_H - KB_FRONT_H, KB_D);
const KB_FACE_MID_Y = (KB_FRONT_H + KB_REAR_H) / 2;

// ---------- Keyboard cord & rear-panel RP14 socket ----------

/** Radius of the white PVC-jacketed keyboard cord (Ø 9.2 mm). */
export const KEYBOARD_CORD_RADIUS = 0.0046;
/** Keyboard cord exit point on the keyboard rear wall (keyboard-local X). */
export const KEYBOARD_CORD_EXIT_X = 0.196;
/** Rear-panel RP14 flat two-row keyboard connector, bolted to the base unit rear wall. */
export const RP14_CONNECTOR_X = 0.166;
export const RP14_CONNECTOR_Y = BASE_FEET_H + BASE_H * 0.42;
export const RP14_CONNECTOR_Z = BASE_CENTER_Z - BASE_D / 2;
/** Half-length of the grey metal plug hood along its long (X) axis. */
export const RP14_SHROUD_HALF_W = 0.026;
/** Depth of the plug hood rearward from the panel plane. */
export const RP14_SHROUD_DEPTH = 0.024;
/** Cord exit through the hood's small end wall, close to its rear (contact-free) edge. */
export const RP14_CORD_EXIT_X = RP14_CONNECTOR_X + RP14_SHROUD_HALF_W;
export const RP14_CORD_EXIT_Y = RP14_CONNECTOR_Y;
export const RP14_CORD_EXIT_Z = RP14_CONNECTOR_Z - 0.020;

// ---------- Parametric Geometry Helpers ----------

function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r, hw * 0.9, hh * 0.9);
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

/**
 * Exact continuous CCW perimeter of either the upper or lower half of a rounded
 * rectangle, cleanly terminating on the left/right vertical side walls at ±slotHalfGap.
 * No atan2 sorting or filtering gaps — guarantees watertight side walls.
 */
function sampleHalfRoundedRectCCW(
  w: number,
  h: number,
  r: number,
  half: 'upper' | 'lower',
  slotHalfGap: number,
  arcSegs = 12,
  sideSegs = 4,
  flatSegs = 10,
): [number, number][] {
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r, hw * 0.85, hh * 0.85);
  const pts: [number, number][] = [];

  if (half === 'upper') {
    const yStart = Math.min(slotHalfGap, hh - cr);
    // 1. Right flank upward
    for (let i = 0; i <= sideSegs; i++) {
      pts.push([hw, THREE.MathUtils.lerp(yStart, hh - cr, i / sideSegs)]);
    }
    // 2. Top-right arc (0 -> pi/2)
    for (let i = 1; i <= arcSegs; i++) {
      const a = (i / arcSegs) * (Math.PI / 2);
      pts.push([hw - cr + Math.cos(a) * cr, hh - cr + Math.sin(a) * cr]);
    }
    // 3. Top flat edge right -> left
    for (let i = 1; i <= flatSegs; i++) {
      pts.push([THREE.MathUtils.lerp(hw - cr, -hw + cr, i / flatSegs), hh]);
    }
    // 4. Top-left arc (pi/2 -> pi)
    for (let i = 1; i <= arcSegs; i++) {
      const a = Math.PI / 2 + (i / arcSegs) * (Math.PI / 2);
      pts.push([-hw + cr + Math.cos(a) * cr, hh - cr + Math.sin(a) * cr]);
    }
    // 5. Left flank downward to +yStart
    for (let i = 1; i <= sideSegs; i++) {
      pts.push([-hw, THREE.MathUtils.lerp(hh - cr, yStart, i / sideSegs)]);
    }
  } else {
    const yStart = Math.max(-slotHalfGap, -hh + cr);
    // 1. Left flank downward
    for (let i = 0; i <= sideSegs; i++) {
      pts.push([-hw, THREE.MathUtils.lerp(yStart, -hh + cr, i / sideSegs)]);
    }
    // 2. Bottom-left arc (pi -> 3pi/2)
    for (let i = 1; i <= arcSegs; i++) {
      const a = Math.PI + (i / arcSegs) * (Math.PI / 2);
      pts.push([-hw + cr + Math.cos(a) * cr, -hh + cr + Math.sin(a) * cr]);
    }
    // 3. Bottom flat edge left -> right
    for (let i = 1; i <= flatSegs; i++) {
      pts.push([THREE.MathUtils.lerp(-hw + cr, hw - cr, i / flatSegs), -hh]);
    }
    // 4. Bottom-right arc (3pi/2 -> 2pi)
    for (let i = 1; i <= arcSegs; i++) {
      const a = Math.PI * 1.5 + (i / arcSegs) * (Math.PI / 2);
      pts.push([hw - cr + Math.cos(a) * cr, -hh + cr + Math.sin(a) * cr]);
    }
    // 5. Right flank upward to yStart
    for (let i = 1; i <= sideSegs; i++) {
      pts.push([hw, THREE.MathUtils.lerp(-hh + cr, yStart, i / sideSegs)]);
    }
  }

  return pts;
}

/** Exact closed 360-degree CCW rounded-rectangle ring. */
function sampleFullRoundedRectCCW(
  w: number,
  h: number,
  r: number,
  arcSegs = 12,
): [number, number][] {
  const hw = w / 2;
  const hh = h / 2;
  const cr = Math.min(r, hw * 0.9, hh * 0.9);
  const corners: [number, number, number][] = [
    [hw - cr, hh - cr, 0],
    [-hw + cr, hh - cr, Math.PI / 2],
    [-hw + cr, -hh + cr, Math.PI],
    [hw - cr, -hh + cr, Math.PI * 1.5],
  ];
  const pts: [number, number][] = [];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= arcSegs; i++) {
      const a = a0 + (i / arcSegs) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * cr, cy + Math.sin(a) * cr]);
    }
  }
  return pts;
}

/**
 * Watertight tapered olive-gray upper or lower half-shell of the 15IE-00-013 CRT
 * monitor hood, leaving only the crisp horizontal side parting seam seen in photos 2–4.
 */
function buildHalfMonitorShell(
  half: 'upper' | 'lower',
  slotHalfGap: number,
  wallThick: number,
): THREE.BufferGeometry {
  const zStations = [MON_FRONT_Z, 0.055, -0.055, MON_REAR_Z];
  const outerRings: [number, number, number][][] = [];
  const innerRings: [number, number, number][][] = [];

  for (const z of zStations) {
    const { w, h, r } = getMonitorShellDimsAtZ(z);
    const outer = sampleHalfRoundedRectCCW(w, h, r, half, slotHalfGap);
    const inner = sampleHalfRoundedRectCCW(
      w - wallThick * 2,
      h - wallThick * 2,
      Math.max(0.01, r - wallThick),
      half,
      slotHalfGap,
    );
    outerRings.push(outer.map(([x, y]) => [x, y, z]));
    innerRings.push(inner.map(([x, y]) => [x, y, z]));
  }

  const N = outerRings[0].length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const addQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    u0 = 0,
    v0 = 0,
    u1 = 1,
    v1 = 1,
  ) => {
    const base = positions.length / 3;
    positions.push(...p0, ...p1, ...p2, ...p3);
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  for (let s = 0; s < outerRings.length - 1; s++) {
    const oA = outerRings[s];
    const oB = outerRings[s + 1];
    const iA = innerRings[s];
    const iB = innerRings[s + 1];
    const v0 = s / (outerRings.length - 1);
    const v1 = (s + 1) / (outerRings.length - 1);

    for (let k = 0; k < N - 1; k++) {
      const u0 = k / (N - 1);
      const u1 = (k + 1) / (N - 1);
      // Outward-facing shell wall: (B) x (T_ccw) = outward normal
      addQuad(oA[k], oB[k], oB[k + 1], oA[k + 1], u0, v0, u1, v1);
      // Inward-facing inner wall
      addQuad(iA[k], iA[k + 1], iB[k + 1], iB[k], u0, v0, u1, v1);
    }

    // Horizontal slot edge caps — outward normals pointing directly into the side seam
    addQuad(oA[0], iA[0], iB[0], oB[0]);
    addQuad(oA[N - 1], oB[N - 1], iB[N - 1], iA[N - 1]);
  }

  // Front rim face (outward +Z)
  const oF = outerRings[0];
  const iF = innerRings[0];
  for (let k = 0; k < N - 1; k++) {
    addQuad(iF[k], oF[k], oF[k + 1], iF[k + 1]);
  }

  // Rear rim face (outward -Z)
  const last = outerRings.length - 1;
  const oR = outerRings[last];
  const iR = innerRings[last];
  for (let k = 0; k < N - 1; k++) {
    addQuad(oR[k], iR[k], iR[k + 1], oR[k + 1]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Watertight tapered dark inner chassis spanning the monitor side/top/bottom walls
 * to completely seal the left/right parting seams — while leaving the CRT aperture
 * wide open by placing the interior bulkhead cap far behind the recessed CRT screen.
 */
function buildSolidMonitorCoreGeometry(
  wallThick: number,
  bulkheadZ: number,
): THREE.BufferGeometry {
  const zF = MON_FRONT_Z - 0.010;
  const zR = MON_REAR_Z + 0.004;
  const dF = getMonitorShellDimsAtZ(zF);
  const dB = getMonitorShellDimsAtZ(bulkheadZ);
  const dR = getMonitorShellDimsAtZ(zR);

  // Sit 2.5 mm inside outer shell skin (inside the 7.5 mm wall thickness) to prevent Z-fighting.
  const inset = Math.max(0.003, wallThick * 0.65);
  const oF = sampleFullRoundedRectCCW(dF.w - inset * 2, dF.h - inset * 2, Math.max(0.01, dF.r - inset), 12);
  const oB = sampleFullRoundedRectCCW(dB.w - inset * 2, dB.h - inset * 2, Math.max(0.01, dB.r - inset), 12);
  const oR = sampleFullRoundedRectCCW(dR.w - inset * 2, dR.h - inset * 2, Math.max(0.01, dR.r - inset), 12);
  const N = oF.length;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const addQuad = (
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

  for (let i = 0; i < N; i++) {
    const next = (i + 1) % N;
    // Outer wall runs continuously from front bezel edge to rear panel (seals side parting seam)
    addQuad(
      [oF[i][0], oF[i][1], zF],
      [oR[i][0], oR[i][1], zR],
      [oR[next][0], oR[next][1], zR],
      [oF[next][0], oF[next][1], zF],
    );
    // Inward-facing inner wall from front rim back to the bulkhead cap
    addQuad(
      [oF[i][0], oF[i][1], zF],
      [oF[next][0], oF[next][1], zF],
      [oB[next][0], oB[next][1], bulkheadZ],
      [oB[i][0], oB[i][1], bulkheadZ],
    );
  }

  // Interior dark bulkhead cap placed WELL BEHIND the recessed CRT tube (zero screen occlusion!)
  const bCenter = positions.length / 3;
  positions.push(0, 0, bulkheadZ);
  uvs.push(0.5, 0.5);
  for (let i = 0; i < N; i++) {
    const next = (i + 1) % N;
    const a = positions.length / 3;
    positions.push(oB[i][0], oB[i][1], bulkheadZ, oB[next][0], oB[next][1], bulkheadZ);
    uvs.push(0, 0, 1, 1);
    indices.push(bCenter, a, a + 1);
  }

  // Rear cap (outward -Z)
  const rCenter = positions.length / 3;
  positions.push(0, 0, zR);
  uvs.push(0.5, 0.5);
  for (let i = 0; i < N; i++) {
    const next = (i + 1) % N;
    const a = positions.length / 3;
    positions.push(oR[i][0], oR[i][1], zR, oR[next][0], oR[next][1], zR);
    uvs.push(0, 0, 1, 1);
    indices.push(rCenter, a + 1, a);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Molded matte-black front faceplate + deeply recessed curved CRT funnel collar
 * that wraps tightly onto the pillowed 31ЛМ7И glass perimeter with zero gap.
 */
function buildFrontBezelFaceplate(): THREE.BufferGeometry {
  const outerW = MON_FRONT_W - 0.014;
  const outerH = MON_FRONT_H - 0.014;
  const outerR = MON_FRONT_R - 0.005;
  const outer = createRoundedRectShape(outerW, outerH, outerR);

  const hole = new THREE.Path();
  const hw = CRT_W / 2;
  const hh = CRT_H / 2;
  const cr = CRT_APERTURE_R;
  hole.moveTo(CRT_CX - hw + cr, CRT_CY - hh);
  hole.lineTo(CRT_CX + hw - cr, CRT_CY - hh);
  hole.quadraticCurveTo(CRT_CX + hw, CRT_CY - hh, CRT_CX + hw, CRT_CY - hh + cr);
  hole.lineTo(CRT_CX + hw, CRT_CY + hh - cr);
  hole.quadraticCurveTo(CRT_CX + hw, CRT_CY + hh, CRT_CX + hw - cr, CRT_CY + hh);
  hole.lineTo(CRT_CX - hw + cr, CRT_CY + hh);
  hole.quadraticCurveTo(CRT_CX - hw, CRT_CY + hh, CRT_CX - hw, CRT_CY + hh - cr);
  hole.lineTo(CRT_CX - hw, CRT_CY - hh + cr);
  hole.quadraticCurveTo(CRT_CX - hw, CRT_CY - hh, CRT_CX - hw + cr, CRT_CY - hh);
  outer.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.0022,
    bevelSize: 0.002,
    bevelSegments: 3,
    curveSegments: 20,
  });
  geo.computeVertexNormals();
  return geo;
}

/** Deep sculpted funnel collar sloping sharply inward from the faceplate back past the curved CRT glass. */
function buildBezelFunnelCollar(): THREE.BufferGeometry {
  const stations = [
    { z: 0.009, w: CRT_W + 0.004, h: CRT_H + 0.004, r: CRT_APERTURE_R + 0.002 },
    { z: -0.004, w: CRT_W - 0.004, h: CRT_H - 0.004, r: CRT_APERTURE_R - 0.001 },
    { z: -0.017, w: CRT_W - 0.010, h: CRT_H - 0.010, r: CRT_APERTURE_R - 0.003 },
    { z: -0.030, w: CRT_W - 0.015, h: CRT_H - 0.015, r: CRT_APERTURE_R - 0.004 },
    { z: -0.042, w: CRT_W - 0.018, h: CRT_H - 0.018, r: CRT_APERTURE_R - 0.005 },
  ];

  const rings = stations.map((st) =>
    sampleFullRoundedRectCCW(st.w, st.h, st.r, 12).map(([x, y]): [number, number, number] => [
      CRT_CX + x,
      CRT_CY + y,
      st.z,
    ]),
  );
  const N = rings[0].length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s < rings.length - 1; s++) {
    const rA = rings[s];
    const rB = rings[s + 1];
    for (let i = 0; i < N; i++) {
      const next = (i + 1) % N;
      const base = positions.length / 3;
      // Funnel inner face looks INWARD toward CRT center: reversed winding (T x B)
      positions.push(...rA[i], ...rA[next], ...rB[next], ...rB[i]);
      uvs.push(i / N, s / (rings.length - 1), (i + 1) / N, s / (rings.length - 1), (i + 1) / N, (s + 1) / (rings.length - 1), i / N, (s + 1) / (rings.length - 1));
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Oversized pillow-curved CRT face whose edges tuck securely behind the recessed
 * bezel funnel collar (zero air gap from every angle!), while UV [0..1] stays mapped
 * cleanly onto the visible aperture window so no text is clipped.
 */
function buildTightCrtSurface(
  meshW: number,
  meshH: number,
  uvW: number,
  uvH: number,
  bulge = 0.022,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(meshW, meshH, 32, 24);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const nx = x / (meshW * 0.5);
    const ny = y / (meshH * 0.5);
    const zOffset = bulge * Math.max(0, 1 - 0.55 * nx * nx - 0.35 * ny * ny - 0.1 * nx * nx * ny * ny);
    pos.setZ(i, zOffset);
    // Keep text UV tightly registered inside the visible bezel opening
    uv.setXY(i, 0.5 + x / uvW, 0.5 + y / uvH);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Continuous bent U-shaped sheet-metal monitor cradle matching photos 2, 3 & 4:
 * rests flat on top of the electronics base unit (never pokes through it),
 * curves smoothly up around the tapered flanks at z=0, and terminates in
 * rounded semicircular pivot ears tightly hugging the monitor shell.
 */
function buildUBracketGeometry(
  innerHalfW: number,
  armTopY: number,
  strapThick: number,
  strapDepth: number,
): THREE.BufferGeometry {
  const outerHalfW = innerHalfW + strapThick;
  const innerBendR = 0.044;
  const outerBendR = innerBendR + strapThick;

  // Build continuous CCW path staying strictly outside [-innerHalfW, +innerHalfW]
  const shape = new THREE.Shape();
  shape.moveTo(-outerHalfW + outerBendR, 0);
  shape.lineTo(outerHalfW - outerBendR, 0);
  shape.absarc(outerHalfW - outerBendR, outerBendR, outerBendR, -Math.PI / 2, 0, false);
  // Right outer arm straight up to pivot height
  shape.lineTo(outerHalfW, armTopY);
  // Flat narrow strap top edge (rounded boss cap is added separately in YZ plane)
  shape.lineTo(innerHalfW, armTopY);
  // Right inner arm down to inner bend
  shape.lineTo(innerHalfW, strapThick + innerBendR);
  shape.absarc(innerHalfW - innerBendR, strapThick + innerBendR, innerBendR, 0, -Math.PI / 2, true);
  shape.lineTo(-innerHalfW + innerBendR, strapThick);
  shape.absarc(-innerHalfW + innerBendR, strapThick + innerBendR, innerBendR, -Math.PI / 2, -Math.PI, true);
  shape.lineTo(-innerHalfW, armTopY);
  shape.lineTo(-outerHalfW, armTopY);
  shape.lineTo(-outerHalfW, outerBendR);
  shape.absarc(-outerHalfW + outerBendR, outerBendR, outerBendR, Math.PI, Math.PI * 1.5, false);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: strapDepth,
    bevelEnabled: true,
    bevelThickness: 0.0016,
    bevelSize: 0.0012,
    bevelSegments: 2,
    curveSegments: 20,
  });
  geo.translate(0, 0, -strapDepth / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Low flat turntable base plate sitting underneath the U-bracket on top of the
 * electronics unit (clearly seen in photos 1, 3 & 4). The four corners are rolled
 * off with elliptical fillets: the real stand has no sharp corner, and the fillet
 * semi-axes (48 mm along the width, 36 mm along the depth) match the footprint of
 * the former octagonal chamfer, so the plate's outline, size and position are
 * unchanged — only the straight cuts became radii.
 */
function buildStandFootPlate(w: number, d: number, h: number): THREE.BufferGeometry {
  const hw = w / 2;
  const hd = d / 2;
  // Fillet semi-axes across the width (X) and the depth (Y of the shape)
  const rx = 0.048;
  const ry = 0.036;

  const shape = new THREE.Shape();
  // Bottom edge, left to right, then bottom-right fillet (quarter arc, CCW)
  shape.moveTo(-hw + rx, -hd);
  shape.lineTo(hw - rx, -hd);
  shape.absellipse(hw - rx, -hd + ry, rx, ry, -Math.PI / 2, 0, false, 0);
  // Right edge, bottom to top, then top-right fillet
  shape.lineTo(hw, hd - ry);
  shape.absellipse(hw - rx, hd - ry, rx, ry, 0, Math.PI / 2, false, 0);
  // Top edge, right to left, then top-left fillet
  shape.lineTo(-hw + rx, hd);
  shape.absellipse(-hw + rx, hd - ry, rx, ry, Math.PI / 2, Math.PI, false, 0);
  // Left edge, top to bottom, then bottom-left fillet closing onto the start point
  shape.lineTo(-hw, -hd + ry);
  shape.absellipse(-hw + rx, -hd + ry, rx, ry, Math.PI, Math.PI * 1.5, false, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: h,
    bevelEnabled: true,
    bevelThickness: 0.0015,
    bevelSize: 0.0015,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Grey sheet-metal hood of the mated RP14 plug: a flat rounded rectangular shell
 * extruded rearward from the panel plane, with soft bevels all round and a short
 * rear face so the cord can leave through its small end wall.
 */
function buildRp14ShroudGeometry(
  width: number,
  height: number,
  depth: number,
): THREE.BufferGeometry {
  const bevel = 0.001;
  const shape = createRoundedRectShape(width - bevel * 2, height - bevel * 2, height * 0.38);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 8,
  });
  // Extrusion runs along +Z; flip it so the hood reaches rearward (-Z) from the panel.
  geo.translate(0, 0, -(depth - bevel));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Rounded-corner half-shell for the electronics base unit (matching photo 4's
 * horizontal mid-seam and rounded left/right rolled sheet-metal corners!).
 */
function buildBaseHalfShell(
  half: 'upper' | 'lower',
  slotHalfGap: number,
  wallThick: number,
): THREE.BufferGeometry {
  const r = 0.018;
  const outer = sampleHalfRoundedRectCCW(BASE_W, BASE_H, r, half, slotHalfGap, 10, 3, 8);
  const inner = sampleHalfRoundedRectCCW(
    BASE_W - wallThick * 2,
    BASE_H - wallThick * 2,
    Math.max(0.006, r - wallThick),
    half,
    slotHalfGap,
    10,
    3,
    8,
  );
  const N = outer.length;
  const zF = BASE_D / 2;
  const zR = -BASE_D / 2;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const addQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    u0 = 0,
    v0 = 0,
    u1 = 1,
    v1 = 1,
  ) => {
    const base = positions.length / 3;
    positions.push(...p0, ...p1, ...p2, ...p3);
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  for (let k = 0; k < N - 1; k++) {
    const u0 = k / (N - 1);
    const u1 = (k + 1) / (N - 1);
    addQuad(
      [outer[k][0], outer[k][1], zF],
      [outer[k][0], outer[k][1], zR],
      [outer[k + 1][0], outer[k + 1][1], zR],
      [outer[k + 1][0], outer[k + 1][1], zF],
      u0,
      0,
      u1,
      1,
    );
    addQuad(
      [inner[k][0], inner[k][1], zF],
      [inner[k + 1][0], inner[k + 1][1], zF],
      [inner[k + 1][0], inner[k + 1][1], zR],
      [inner[k][0], inner[k][1], zR],
      u0,
      0,
      u1,
      1,
    );
  }
  // Slot edges
  addQuad(
    [outer[0][0], outer[0][1], zF],
    [inner[0][0], inner[0][1], zF],
    [inner[0][0], inner[0][1], zR],
    [outer[0][0], outer[0][1], zR],
  );
  addQuad(
    [outer[N - 1][0], outer[N - 1][1], zF],
    [outer[N - 1][0], outer[N - 1][1], zR],
    [inner[N - 1][0], inner[N - 1][1], zR],
    [inner[N - 1][0], inner[N - 1][1], zF],
  );
  // Front & rear rims
  for (let k = 0; k < N - 1; k++) {
    addQuad(
      [inner[k][0], inner[k][1], zF],
      [outer[k][0], outer[k][1], zF],
      [outer[k + 1][0], outer[k + 1][1], zF],
      [inner[k + 1][0], inner[k + 1][1], zF],
    );
    addQuad(
      [outer[k][0], outer[k][1], zR],
      [inner[k][0], inner[k][1], zR],
      [inner[k + 1][0], inner[k + 1][1], zR],
      [outer[k + 1][0], outer[k + 1][1], zR],
    );
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Low-profile sculpted keyboard enclosure matching photo `image_dadf4937.png`:
 * - Uses `rotateY(-Math.PI / 2)` so rear (-hd) is HIGH (KB_REAR_H = 0.056) and
 *   front (+hd) is LOW (KB_FRONT_H = 0.022), aligning EXACTLY with deckPlane.rotation.x!
 * - Rounded front/rear edges rather than a sharp doorstop wedge.
 */
function buildKeyboardTrayGeometry(
  width: number,
  depth: number,
  frontH: number,
  rearH: number,
): THREE.BufferGeometry {
  const hd = depth / 2;
  const lip = 0.008;
  const shape = new THREE.Shape();
  // With rotateY(-Math.PI / 2): shape.x -> +Z_world!
  // So x = -hd is REAR (tall), x = +hd is FRONT (low).
  shape.moveTo(-hd + 0.012, 0); // recessed bottom rear
  shape.lineTo(hd - 0.008, 0); // bottom front
  shape.quadraticCurveTo(hd, 0, hd, lip); // rounded lower front pan edge
  shape.lineTo(hd, frontH - 0.004); // short vertical front edge
  shape.quadraticCurveTo(hd, frontH, hd - 0.006, frontH); // smooth front top roll
  shape.lineTo(-hd + 0.006, rearH); // gentle sloped deck rising toward rear
  shape.quadraticCurveTo(-hd, rearH, -hd, rearH - 0.008); // rounded rear top corner
  shape.lineTo(-hd, lip + 0.006); // vertical back panel
  shape.quadraticCurveTo(-hd, 0, -hd + 0.012, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.0022,
    bevelSize: 0.0022,
    bevelSegments: 2,
  });
  // Rotate so shape X runs along +Z (rear=-hd high, front=+hd low), extrude along -X.
  geo.rotateY(-Math.PI / 2);
  geo.translate(width / 2, 0, 0);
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

/** Ribbed Soviet bakelite/ABS rotary knob matching photos 2 & closeup. */
function createKnurledKnob(
  radius: number,
  height: number,
  ribCount: number,
  mat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(radius * 0.92, radius, height, 24)),
    mat,
  );
  base.rotation.x = Math.PI / 2;
  base.position.z = height / 2;
  g.add(base);

  const ribGeo = trackGeo(new THREE.BoxGeometry(radius * 0.16, radius * 0.16, height * 0.92));
  for (let i = 0; i < ribCount; i++) {
    const a = (i / ribCount) * Math.PI * 2;
    const rib = new THREE.Mesh(ribGeo, mat);
    rib.position.set(
      Math.cos(a) * radius * 0.93,
      Math.sin(a) * radius * 0.93,
      height * 0.48,
    );
    rib.rotation.z = a;
    g.add(rib);
  }
  return g;
}

// ---------- Procedural Canvas Textures ----------

function createHammeredBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  let seed = 198415;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 112 + Math.floor(rand() * 34);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  return tex;
}

function createFryazinoLogoTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e8e5db';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#333432';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, size - 16, size - 16);

  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.strokeStyle = '#2c2d2b';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(22, -82);
  ctx.lineTo(-22, 82);
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, 0, 62, 34, -0.35, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createKnobLabelTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 68;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e8e3d5';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#32302b';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);
  ctx.fillStyle = '#181816';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 34px "DM Sans", Arial, sans-serif';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPowerBadgeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 80;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#141514';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#e3e0d5';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);
  ctx.fillStyle = '#edeae0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 40px "DM Sans", Arial, sans-serif';
  ctx.fillText('СЕТЬ', 92, 42);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Sculpted protruding high-voltage plastic shield graphics matching photo 3 (`image_7cac0a04.png`):
 * bright red downward lightning bolt on viewer's left, embossed warning captions,
 * central circular knock-out recess contour.
 */
function createMonitorRearCoverTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#171918';
  ctx.fillRect(0, 0, w, h);

  // Subtle molded perimeter groove
  ctx.strokeStyle = '#2c2f2c';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(10, 10, w - 20, h - 20, 34);
  ctx.stroke();

  // Bright red lightning bolt with downward arrow tip (photo 3!)
  ctx.fillStyle = '#da2a20';
  ctx.beginPath();
  ctx.moveTo(46, 22);
  ctx.lineTo(62, 22);
  ctx.lineTo(48, 72);
  ctx.lineTo(64, 72);
  ctx.lineTo(46, 118);
  ctx.lineTo(54, 116);
  ctx.lineTo(36, 140);
  ctx.lineTo(34, 110);
  ctx.lineTo(41, 115);
  ctx.lineTo(48, 82);
  ctx.lineTo(33, 82);
  ctx.closePath();
  ctx.fill();

  // Left embossed warning text
  ctx.fillStyle = '#5a5d5a';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 13px "DM Sans", Arial, sans-serif';
  ctx.fillText('ВНИМАНИЕ!', 144, 68);
  ctx.fillText('ВЫСОКОЕ НАПРЯЖЕНИЕ!', 144, 88);

  // Central molded circular knock-out recess
  ctx.strokeStyle = '#333633';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(256, 80, 32, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#141615';
  ctx.beginPath();
  ctx.arc(256, 80, 29, 0, Math.PI * 2);
  ctx.fill();

  // Right embossed warning text block
  ctx.fillStyle = '#5a5d5a';
  ctx.textAlign = 'center';
  ctx.font = '600 11px "DM Sans", Arial, sans-serif';
  ctx.fillText('РАБОТАТЬ СО СНЯТЫМ КОЖУХОМ', 392, 48);
  ctx.fillText('КАТЕГОРИЧЕСКИ ЗАПРЕЩАЕТСЯ!', 392, 65);
  ctx.fillText('СОХРАНЯЮТСЯ ОСТАТОЧНЫЕ ЗАРЯДЫ', 392, 92);
  ctx.fillText('ОПАСНО ДЛЯ ЖИЗНИ', 392, 109);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Bottom-left white/silver "МОНИТОР" nameplate matching photo 3 (`image_7cac0a04.png`). */
function createMonitorNameplateTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 68;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#d9d6ca';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#252624';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  // Small dark square with Fryazino emblem on left
  ctx.fillStyle = '#1c1d1b';
  ctx.fillRect(8, 8, 52, 52);
  ctx.strokeStyle = '#e5e2d7';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(39, 16);
  ctx.lineTo(29, 52);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(34, 34, 15, 8, -0.35, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#161614';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 26px "DM Sans", Arial, sans-serif';
  ctx.fillText('МОНИТОР', 156, 26);
  ctx.fillStyle = '#222220';
  ctx.fillRect(84, 43, 128, 12);
  ctx.fillStyle = '#dad7cb';
  ctx.font = '600 10px "IBM Plex Mono", monospace';
  ctx.fillText('15ИЭ-00-013  1985', 148, 49);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Protruding molded rear high-voltage cover shell (photo 3: rounded pill-cornered relief!). */
function buildRearHvCoverGeometry(
  w: number,
  h: number,
  r: number,
  depth: number,
): THREE.BufferGeometry {
  const shape = createRoundedRectShape(w, h, r);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 4,
    curveSegments: 20,
  });
  geo.computeVertexNormals();
  return geo;
}

/** Keyboard faceplate graphics: "ЭЛЕКТРОНИКА" + 8 indicator captions. */
function createKeyboardLegendTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 450;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = '#ece9df';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '700 18px "DM Sans", Arial, sans-serif';
  ctx.fillText('ЭЛЕКТРОНИКА', 28, 22);

  ctx.textAlign = 'center';
  ctx.font = '700 16px "DM Sans", Arial, sans-serif';
  for (const ind of IE15_INDICATORS) {
    ctx.fillStyle = ind.pdp11Active ? '#ece9df' : '#a8a79e';
    ctx.fillText(ind.label, ind.xFrac * w, 92);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Dual-legend keycap texture tuned to match both user photos (`image_3713a123` + `image_dadf4937`). */
function createKeyTopTexture(def: IE15KeyDef): THREE.CanvasTexture {
  const scale = 128;
  const cw = Math.max(128, Math.round(def.w * scale));
  const ch = Math.max(128, Math.round(def.h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;

  let topCenter = '#f0ece0';
  let topEdge = '#d8d2bf';
  let primaryColor = '#1c1b18';
  let secondaryColor = '#3f3d36';
  let rimColor = 'rgba(255,255,248,0.5)';

  if (def.group === 'yellowed') {
    topCenter = '#ebd89a';
    topEdge = '#d4bd74';
    primaryColor = '#1b1811';
    secondaryColor = '#433b27';
  } else if (def.group === 'olive') {
    // Authentic light warm-gray/olive-gray function & modifier caps (photo dadf4937!)
    topCenter = '#b4b2a5';
    topEdge = '#949285';
    primaryColor = '#1e1d1a';
    secondaryColor = '#34322d';
    rimColor = 'rgba(255,255,245,0.28)';
  }

  const grad = ctx.createRadialGradient(
    cw * 0.5,
    ch * 0.44,
    Math.min(cw, ch) * 0.08,
    cw * 0.5,
    ch * 0.5,
    Math.max(cw, ch) * 0.72,
  );
  grad.addColorStop(0, topCenter);
  grad.addColorStop(1, topEdge);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, cw, ch);

  ctx.strokeStyle = rimColor;
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, cw - 8, ch - 8);

  if (!def.label) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const lines = def.label.split('\n');
  if (def.subLabel) {
    ctx.fillStyle = primaryColor;
    ctx.font = `700 ${Math.floor(ch * 0.34)}px "DM Sans", Arial, sans-serif`;
    ctx.fillText(def.label, cw * 0.44, ch * 0.33);
    ctx.fillStyle = secondaryColor;
    ctx.font = `700 ${Math.floor(ch * 0.29)}px "IBM Plex Mono", monospace`;
    ctx.fillText(def.subLabel, cw * 0.58, ch * 0.71);
  } else if (lines.length === 2) {
    const fs = Math.min(28, Math.floor(Math.min(cw, ch) * 0.24));
    ctx.fillStyle = primaryColor;
    ctx.font = `700 ${fs}px "DM Sans", Arial, sans-serif`;
    ctx.fillText(lines[0], cw * 0.5, ch * 0.35);
    ctx.fillText(lines[1], cw * 0.5, ch * 0.67);
  } else if (def.label.length === 1) {
    const fs = Math.floor(Math.min(cw, ch) * 0.50);
    ctx.fillStyle = primaryColor;
    ctx.font = `700 ${fs}px "DM Sans", Arial, sans-serif`;
    ctx.fillText(def.label, cw * 0.5, ch * 0.52);
  } else {
    const fs = Math.min(34, Math.floor((cw * 0.78) / Math.max(2.6, def.label.length * 0.68)));
    ctx.fillStyle = primaryColor;
    ctx.font = `700 ${fs}px "DM Sans", Arial, sans-serif`;
    ctx.fillText(def.label, cw * 0.5, ch * 0.52);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRearPlateTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 148;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#c8c4b5';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#38362e';
  ctx.lineWidth = 4;
  ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);
  ctx.fillStyle = '#1b1a16';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '700 28px "IBM Plex Mono", monospace';
  ctx.fillText('ЭЛЕКТРОНИКА 15ИЭ-00-013', 24, 40);
  ctx.font = '600 20px "IBM Plex Mono", monospace';
  ctx.fillText('СТЫК С2 / ИРПС · 220В 50Гц', 24, 82);
  ctx.fillText('ГОСТ 22585 · ЗАВ. № 048217', 24, 118);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Side cooling louver pattern seen on the electronics base unit flanks (photo 4). */
function createSideVentTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (let x = 22; x < canvas.width - 22; x += 12) {
    ctx.fillStyle = 'rgba(20, 20, 18, 0.72)';
    ctx.fillRect(x, 12, 4, 40);
    ctx.fillStyle = 'rgba(235, 232, 220, 0.22)';
    ctx.fillRect(x + 4, 12, 1.5, 40);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Top rear louver strips seen on the monitor hood (photo 3: two dense horizontal rows!). */
function createTopVentTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const rowY of [58, 182]) {
    for (let x = 32; x < canvas.width - 32; x += 11) {
      ctx.fillStyle = 'rgba(18, 19, 17, 0.88)';
      ctx.fillRect(x, rowY, 4.5, 22);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================================
// MAIN ASSEMBLY BUILDER — ELEKTRONIKA 15IE-00-013
// ============================================================================

export function buildIE15Terminal(
  screenCanvas: HTMLCanvasElement,
  maxAnisotropy = 4,
): IE15Assembly {
  const root = new THREE.Group();
  root.name = 'IE15_00_013_Terminal';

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

  const bumpTex = trackTex(createHammeredBumpTexture());
  const crinkle = createCrinkleTextures();
  const crinkleColorTex = trackTex(crinkle.colorMap);
  const crinkleBumpTex = trackTex(crinkle.bumpMap);
  crinkleColorTex.repeat.set(4.5, 4.5);
  crinkleBumpTex.repeat.set(4.5, 4.5);

  const matOliveMetal = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'IE15_Olive_Enamel',
      color: 0x999583,
      roughness: 0.46,
      metalness: 0.16,
      bumpMap: bumpTex,
      bumpScale: 0.00028,
    }),
  );

  const matBracket = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'IE15_Bracket_Enamel',
      color: 0x928e7c,
      roughness: 0.48,
      metalness: 0.22,
      bumpMap: bumpTex,
      bumpScale: 0.00024,
    }),
  );

  const matDarkPanel = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'IE15_Dark_Charcoal',
      map: crinkleColorTex,
      bumpMap: crinkleBumpTex,
      bumpScale: 0.0018,
      color: 0x8e928f,
      roughness: 0.84,
      metalness: 0.05,
      envMapIntensity: 0.25,
    }),
  );

  const matBezelRubber = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'IE15_CRT_Bezel_Rubber',
      color: 0x171817,
      roughness: 0.72,
      metalness: 0.04,
      envMapIntensity: 0.22,
    }),
  );

  const matDeepCavity = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'IE15_Cavity_Black',
      color: 0x111211,
      roughness: 0.92,
      metalness: 0.02,
    }),
  );

  const matKnobBlack = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'IE15_Knob_Black',
      color: 0x1a1b1a,
      roughness: 0.42,
      metalness: 0.08,
    }),
  );

  const matRubber = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'IE15_Rubber',
      color: 0x171716,
      roughness: 0.92,
      metalness: 0.0,
    }),
  );

  const matPowerRed = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'IE15_Power_Switch_Red',
      color: 0xc9261d,
      emissive: 0x80120c,
      emissiveIntensity: 0.35,
      roughness: 0.34,
      metalness: 0.04,
    }),
  );

  const matChrome = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'IE15_Chrome',
      color: 0xc8ccd1,
      roughness: 0.25,
      metalness: 0.88,
    }),
  );

  const matBrass = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'IE15_Brass',
      color: 0xa4884c,
      roughness: 0.38,
      metalness: 0.72,
    }),
  );

  const matCordPvc = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'IE15_Keyboard_Cord',
      color: 0xd9d7cd, // white matte PVC jacket, slightly aged
      roughness: 0.82,
      metalness: 0.02,
    }),
  );

  const matShroudGrey = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'IE15_RP14_Shroud_Grey_Metal',
      color: 0x8e9291, // grey sheet-metal plug hood
      roughness: 0.45,
      metalness: 0.58,
    }),
  );

  const matKeyIvory = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'IE15_Key_Skirt_Ivory',
      color: 0xdcd7c6,
      roughness: 0.34,
      metalness: 0.03,
    }),
  );
  const matKeyYellowed = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'IE15_Key_Skirt_Yellowed',
      color: 0xd9c282,
      roughness: 0.34,
      metalness: 0.03,
    }),
  );
  const matKeyGray = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'IE15_Key_Skirt_Gray',
      color: 0x979588,
      roughness: 0.36,
      metalness: 0.05,
    }),
  );

  const screenTex = trackTex(new THREE.CanvasTexture(screenCanvas));
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.minFilter = THREE.LinearFilter;
  screenTex.magFilter = THREE.LinearFilter;
  screenTex.generateMipmaps = false;

  const screenMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'IE15_CRT_Phosphor',
      color: 0x000000,
      map: screenTex,
      emissive: 0xffffff,
      emissiveMap: screenTex,
      emissiveIntensity: 0.96,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.0,
      toneMapped: false,
    }),
  );

  // =========================================================================
  // 1. BASE ELECTRONICS UNIT (Блок электроники — rounded split half-shells!)
  // =========================================================================
  const baseGroup = new THREE.Group();
  baseGroup.name = 'IE15_Base_Unit';
  root.add(baseGroup);

  const footGeo = trackGeo(new THREE.CylinderGeometry(0.016, 0.018, BASE_FEET_H, 16));
  [
    [-BASE_W / 2 + 0.045, BASE_CENTER_Z + BASE_D / 2 - 0.045],
    [BASE_W / 2 - 0.045, BASE_CENTER_Z + BASE_D / 2 - 0.045],
    [-BASE_W / 2 + 0.045, BASE_CENTER_Z - BASE_D / 2 + 0.045],
    [BASE_W / 2 - 0.045, BASE_CENTER_Z - BASE_D / 2 + 0.045],
  ].forEach(([fx, fz]) => {
    const foot = new THREE.Mesh(footGeo, matRubber);
    foot.position.set(fx, BASE_FEET_H / 2, fz);
    foot.castShadow = true;
    foot.receiveShadow = true;
    baseGroup.add(foot);
  });

  const baseMidY = BASE_FEET_H + BASE_H / 2;
  // Solid inner dark core filling the mid-seam and sealing both ends. Its front face
  // stops behind the recessed faceplate so the two dark surfaces never z-fight, and the
  // ring it leaves around the plate reads as the shadowed edge of the shell opening.
  const baseCore = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(BASE_W - 0.014, BASE_H - 0.012, BASE_D - 0.016)),
    matDeepCavity,
  );
  baseCore.name = 'Base_Unit_Core';
  baseCore.position.set(0, baseMidY, BASE_CENTER_Z - 0.002);
  baseGroup.add(baseCore);

  const baseUpper = new THREE.Mesh(
    trackGeo(buildBaseHalfShell('upper', 0.0025, 0.006)),
    matOliveMetal,
  );
  baseUpper.position.set(0, baseMidY, BASE_CENTER_Z);
  baseUpper.castShadow = true;
  baseUpper.receiveShadow = true;
  baseGroup.add(baseUpper);

  const baseLower = new THREE.Mesh(
    trackGeo(buildBaseHalfShell('lower', 0.0025, 0.006)),
    matOliveMetal,
  );
  baseLower.position.set(0, baseMidY, BASE_CENTER_Z);
  baseLower.castShadow = true;
  baseLower.receiveShadow = true;
  baseGroup.add(baseLower);

  // Side cooling vent louvers (photo 4!)
  const sideVentMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: trackTex(createSideVentTexture()),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  [-1, 1].forEach((side) => {
    const vent = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(BASE_D - 0.055, 0.036)), sideVentMat);
    vent.position.set(side * (BASE_W / 2 + 0.001), BASE_FEET_H + 0.025, BASE_CENTER_Z);
    vent.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    baseGroup.add(vent);
  });

  // Recessed matte black front faceplate inset inside the rounded olive rim.
  // The whole front-panel assembly (plate, screws, badge and power button) has to sit
  // BEHIND the shell front plane (rim Z): whatever stood proud of the rim showed up as
  // black "tails" in the corners and as a step in the parting seam of the two half-shells.
  // The 6 mm recess gives the power button room to stand out and still latch inward.
  const baseRimZ = BASE_CENTER_Z + BASE_D / 2; // shell front plane (0.122 m)
  const baseFrontRecess = 0.006;
  const baseFrontThick = 0.008;
  const baseFrontFaceZ = baseRimZ - baseFrontRecess; // visible face, 6 mm behind the rim
  const baseFront = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(BASE_W - 0.022, BASE_H - 0.020, baseFrontThick)),
    matDarkPanel,
  );
  baseFront.name = 'Base_Unit_Front_Panel';
  baseFront.position.set(0, baseMidY, baseFrontFaceZ - baseFrontThick / 2);
  baseFront.receiveShadow = true;
  baseGroup.add(baseFront);

  const screwGeo = trackGeo(new THREE.CylinderGeometry(0.0038, 0.0038, 0.004, 12));
  [
    [-BASE_W / 2 + 0.022, BASE_FEET_H + 0.018],
    [BASE_W / 2 - 0.022, BASE_FEET_H + 0.018],
    [-BASE_W / 2 + 0.022, BASE_TOP_Y - 0.018],
    [BASE_W / 2 - 0.022, BASE_TOP_Y - 0.018],
  ].forEach(([sx, sy]) => {
    const screw = new THREE.Mesh(screwGeo, matChrome);
    screw.rotation.x = Math.PI / 2;
    // Ride on the recessed faceplate (same 1 mm embedment, 3 mm proud of it).
    screw.position.set(sx, sy, baseFrontFaceZ + 0.001);
    baseGroup.add(screw);
  });

  // White-bordered "POWER" badge + red illuminated rocker switch (photo 1 & 4!)
  // Compact 48 x 15 mm plate (matches the 3.2:1 badge canvas) sitting in the upper-right
  // corner of the front panel, clear of the panel screws and the shell corner radii.
  const powerBadge = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.048, 0.015)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: trackTex(createPowerBadgeTexture()),
        roughness: 0.45,
        metalness: 0.05,
      }),
    ),
  );
  powerBadge.name = 'IE15_Power_Badge';
  powerBadge.position.set(0.176, BASE_FEET_H + BASE_H * 0.72, baseFrontFaceZ + 0.0015);
  baseGroup.add(powerBadge);

  // Horizontal 14 x 8 mm latching push button in the free right side of the badge frame.
  // Square to the panel: released its cap stops 1 mm behind the shell rim, latched
  // (power on) it sinks 3 mm and stays 0.5 mm proud of the badge plane, so the button
  // stays readable in both states and never breaks the rim silhouette.
  const powerButtonDepth = 0.006;
  const powerButtonMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.014, 0.008, powerButtonDepth)),
    matPowerRed,
  );
  powerButtonMesh.name = 'IE15_Power_Button';
  const powerButtonRestFaceZ = baseRimZ - 0.001;
  const powerButtonRestZ = powerButtonRestFaceZ - powerButtonDepth / 2;
  powerButtonMesh.position.set(0.189, BASE_FEET_H + BASE_H * 0.72, powerButtonRestZ);
  powerButtonMesh.userData.controlId = 'IE15_POWER';
  baseGroup.add(powerButtonMesh);
  const powerButton: IE15PowerButtonHandle = {
    mesh: powerButtonMesh,
    restZ: powerButtonRestZ,
    travel: 0.003,
    currentPress: 0,
    targetPress: 0,
  };

  const rearPlate = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.18, 0.052)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: trackTex(createRearPlateTexture()),
        roughness: 0.42,
        metalness: 0.35,
      }),
    ),
  );
  rearPlate.rotation.y = Math.PI;
  rearPlate.position.set(-0.08, BASE_FEET_H + BASE_H * 0.55, BASE_CENTER_Z - BASE_D / 2 - 0.001);
  baseGroup.add(rearPlate);

  // =========================================================================
  // 2. MONITOR STAND (Continuous Bent U-Bracket Cradle resting ON base unit!)
  // =========================================================================
  const standGroup = new THREE.Group();
  standGroup.name = 'IE15_Monitor_Stand';
  root.add(standGroup);

  // Wide rounded-corner turntable base sitting flush on y = BASE_TOP_Y
  const footPlate = new THREE.Mesh(
    trackGeo(buildStandFootPlate(0.355, 0.205, STAND_PLATE_THICK)),
    matBracket,
  );
  footPlate.position.set(0, BASE_TOP_Y, MONITOR_PIVOT_Z + 0.004);
  footPlate.castShadow = true;
  footPlate.receiveShadow = true;
  standGroup.add(footPlate);

  // Continuous bent U-bracket wrapping snugly around the exact monitor width at z = 0
  const bracketStrapThick = 0.010;
  const bracketStrapDepth = 0.060;
  const bracketInnerHalfW = PIVOT_DIMS.w / 2 + 0.003; // 3 mm snug clearance on each flank
  const bracketArmTopY = MONITOR_PIVOT_Y - BASE_TOP_Y;
  const uBracket = new THREE.Mesh(
    trackGeo(buildUBracketGeometry(bracketInnerHalfW, bracketArmTopY, bracketStrapThick, bracketStrapDepth)),
    matBracket,
  );
  uBracket.name = 'Monitor_U_Bracket';
  uBracket.position.set(0, BASE_TOP_Y, MONITOR_PIVOT_Z);
  uBracket.castShadow = true;
  uBracket.receiveShadow = true;
  standGroup.add(uBracket);

  // Semicircular rounded top ear caps along the strap depth (YZ plane, photos 2 & 4!)
  const earCapGeo = trackGeo(
    new THREE.CylinderGeometry(
      bracketStrapDepth / 2,
      bracketStrapDepth / 2,
      bracketStrapThick + 0.0024,
      24,
      1,
      false,
      0,
      Math.PI,
    ),
  );
  [-1, 1].forEach((side) => {
    const cap = new THREE.Mesh(earCapGeo, matBracket);
    // CylinderGeometry theta 0..PI faces +X; rotZ=+PI/2 maps +X -> +Y (arch UP in YZ plane).
    cap.rotation.set(0, 0, Math.PI / 2);
    cap.position.set(side * (bracketInnerHalfW + bracketStrapThick / 2), MONITOR_PIVOT_Y, MONITOR_PIVOT_Z);
    cap.castShadow = true;
    cap.receiveShadow = true;
    standGroup.add(cap);
  });

  // Right side: large black knurled tilt lock knob (photo 2: image_36ef708c!)
  const rightKnob = createKnurledKnob(0.025, 0.024, 22, matKnobBlack, trackGeo);
  rightKnob.rotation.y = Math.PI / 2;
  rightKnob.position.set(bracketInnerHalfW + bracketStrapThick, MONITOR_PIVOT_Y, MONITOR_PIVOT_Z);
  standGroup.add(rightKnob);

  // Left side: steel pivot bolt & washer (photo 4: image_3e4498b9!)
  const leftWasher = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.004, 20)),
    matChrome,
  );
  leftWasher.rotation.z = Math.PI / 2;
  leftWasher.position.set(-bracketInnerHalfW - bracketStrapThick - 0.002, MONITOR_PIVOT_Y, MONITOR_PIVOT_Z);
  standGroup.add(leftWasher);

  const leftBolt = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.006, 16)),
    matChrome,
  );
  leftBolt.rotation.z = Math.PI / 2;
  leftBolt.position.set(-bracketInnerHalfW - bracketStrapThick - 0.005, MONITOR_PIVOT_Y, MONITOR_PIVOT_Z);
  standGroup.add(leftBolt);

  // =========================================================================
  // 3. MONITOR HEAD (Watertight Half-Shells + Solid Core + Tight CRT Glass!)
  // =========================================================================
  const monitorHead = new THREE.Group();
  monitorHead.name = 'IE15_Monitor_Head';
  monitorHead.position.set(0, MONITOR_PIVOT_Y, MONITOR_PIVOT_Z);
  monitorHead.rotation.x = MONITOR_TILT_X;
  root.add(monitorHead);

  const shellWallThick = 0.0075;
  const upperShell = new THREE.Mesh(
    trackGeo(buildHalfMonitorShell('upper', 0.0065, shellWallThick)),
    matOliveMetal,
  );
  upperShell.name = 'Monitor_Upper_Shell';
  upperShell.castShadow = true;
  upperShell.receiveShadow = true;
  monitorHead.add(upperShell);

  const lowerShell = new THREE.Mesh(
    trackGeo(buildHalfMonitorShell('lower', 0.0065, shellWallThick)),
    matOliveMetal,
  );
  lowerShell.name = 'Monitor_Lower_Shell';
  lowerShell.castShadow = true;
  lowerShell.receiveShadow = true;
  monitorHead.add(lowerShell);

  // Solid dark inner chassis sealing ALL sides & parting slots — front bulkhead sits far BEHIND CRT!
  const bezelZ = MON_FRONT_Z - 0.018; // 0.114 m (front faceplate surface sits at 0.1242 m, recessed 8 mm inside olive rim)
  const bulkheadZ = bezelZ - 0.048; // 0.066 m — strictly behind CRT tube so nothing blocks the phosphor!
  const coreMesh = new THREE.Mesh(
    trackGeo(buildSolidMonitorCoreGeometry(shellWallThick, bulkheadZ)),
    matDeepCavity,
  );
  coreMesh.name = 'Monitor_Inner_Core';
  monitorHead.add(coreMesh);

  // Top cooling louver strips hugging the tapered olive roof (photo 3!)
  const topVentMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: trackTex(createTopVentTexture()),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  const topVent = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.265, 0.24)), topVentMat);
  const topSlope = Math.atan2((MON_FRONT_H - MON_REAR_H) / 2, MON_FRONT_Z - MON_REAR_Z);
  // Negative offset pitches rear edge DOWN to match the steeply tapering top wall!
  topVent.rotation.x = -Math.PI / 2 - topSlope;
  topVent.position.set(0, (MON_FRONT_H + MON_REAR_H) / 4 + 0.0014, (MON_FRONT_Z + MON_REAR_Z) / 2);
  monitorHead.add(topVent);

  // Detailed sculpted rear panel matching photo 3 (`image_7cac0a04.png`)
  const rearDims = getMonitorShellDimsAtZ(MON_REAR_Z);
  const rearFlatW = rearDims.w - 0.022;
  const rearFlatH = rearDims.h - 0.022;
  const rearFlatR = Math.max(0.018, rearDims.r - 0.009);
  const rearBackplate = new THREE.Mesh(
    trackGeo(
      new THREE.ExtrudeGeometry(createRoundedRectShape(rearFlatW, rearFlatH, rearFlatR), {
        depth: 0.006,
        bevelEnabled: false,
        curveSegments: 16,
      }),
    ),
    matDarkPanel,
  );
  rearBackplate.name = 'Monitor_Rear_Backplate';
  rearBackplate.position.set(0, 0, MON_REAR_Z + 0.002);
  monitorHead.add(rearBackplate);

  // Prominent protruding molded black plastic high-voltage cover (photo 3!)
  const hvW = rearFlatW * 0.84;
  const hvH = rearFlatH * 0.62;
  const hvR = Math.min(0.024, hvH * 0.34);
  const hvDepth = 0.022; // protrudes ~30 mm including bevels rearward from the flat back wall
  const matHvPlastic = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'IE15_Rear_HV_Plastic',
      color: 0x181a19,
      roughness: 0.42,
      metalness: 0.06,
    }),
  );
  const hvCover = new THREE.Mesh(
    trackGeo(buildRearHvCoverGeometry(hvW, hvH, hvR, hvDepth)),
    matHvPlastic,
  );
  hvCover.name = 'Monitor_Rear_HV_Cover';
  hvCover.rotation.y = Math.PI; // extrude rearward (-Z)
  hvCover.position.set(0, rearFlatH * 0.145, MON_REAR_Z + 0.002);
  hvCover.castShadow = true;
  hvCover.receiveShadow = true;
  monitorHead.add(hvCover);

  // Red lightning bolt, central circular recess & embossed high-voltage warning caption
  // Rounded ShapeGeometry matches the pillowed HV cover contour with zero protruding square corners!
  const hvFaceW = hvW - 0.014;
  const hvFaceH = hvH - 0.012;
  const hvFaceGeo = trackGeo(
    new THREE.ShapeGeometry(
      createRoundedRectShape(hvFaceW, hvFaceH, Math.max(0.014, hvR - 0.006)),
      20,
    ),
  );
  const hvUv = hvFaceGeo.attributes.uv;
  const hvPos = hvFaceGeo.attributes.position;
  for (let i = 0; i < hvPos.count; i++) {
    hvUv.setXY(i, 0.5 + hvPos.getX(i) / hvFaceW, 0.5 + hvPos.getY(i) / hvFaceH);
  }
  const hvFace = new THREE.Mesh(
    hvFaceGeo,
    trackMat(
      new THREE.MeshStandardMaterial({
        map: trackTex(createMonitorRearCoverTexture()),
        roughness: 0.46,
        metalness: 0.04,
      }),
    ),
  );
  hvFace.rotation.y = Math.PI;
  hvFace.position.set(0, rearFlatH * 0.145, MON_REAR_Z - hvDepth - 0.0065);
  monitorHead.add(hvFace);

  // 4 chrome mounting screws near the 4 corners of the flat backplate (photo 3!)
  const rearScrewGeo = trackGeo(new THREE.CylinderGeometry(0.0028, 0.0028, 0.003, 10));
  [
    [-rearFlatW * 0.45, rearFlatH * 0.34],
    [rearFlatW * 0.45, rearFlatH * 0.34],
    [-rearFlatW * 0.45, -rearFlatH * 0.34],
    [rearFlatW * 0.45, -rearFlatH * 0.34],
  ].forEach(([sx, sy]) => {
    const screw = new THREE.Mesh(rearScrewGeo, matChrome);
    screw.rotation.x = Math.PI / 2;
    screw.position.set(sx, sy, MON_REAR_Z + 0.0005);
    monitorHead.add(screw);
  });

  // Lower connector strip — note from REAR view (-Z looking +Z), +X is viewer's LEFT, -X is RIGHT!
  const lowerY = -rearFlatH * 0.34;
  // Bottom-left: white/silver "МОНИТОР" nameplate
  const monBadge = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.068, 0.018)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: trackTex(createMonitorNameplateTexture()),
        roughness: 0.42,
        metalness: 0.25,
      }),
    ),
  );
  monBadge.rotation.y = Math.PI;
  monBadge.position.set(rearFlatW * 0.295, lowerY, MON_REAR_Z + 0.001);
  monitorHead.add(monBadge);

  // Center-right: grounding stud + chrome coaxial video jack
  const groundStud = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0026, 0.0026, 0.009, 10)),
    matChrome,
  );
  groundStud.rotation.x = Math.PI / 2;
  groundStud.position.set(-0.012, lowerY, MON_REAR_Z - 0.003);
  monitorHead.add(groundStud);

  const rearCoax = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0052, 0.0052, 0.013, 14)),
    matChrome,
  );
  rearCoax.rotation.x = Math.PI / 2;
  rearCoax.position.set(-0.028, lowerY, MON_REAR_Z - 0.005);
  monitorHead.add(rearCoax);

  // Bottom-right: brass multi-pin D-sub connector
  const rearDsub = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.032, 0.013, 0.011)),
    matBrass,
  );
  rearDsub.position.set(-rearFlatW * 0.29, lowerY, MON_REAR_Z - 0.004);
  monitorHead.add(rearDsub);

  // Matte-black front faceplate nested cleanly inside the outer olive shell lip
  const bezelMesh = new THREE.Mesh(trackGeo(buildFrontBezelFaceplate()), matDarkPanel);
  bezelMesh.name = 'IE15_CRT_Bezel';
  bezelMesh.position.set(0, 0, bezelZ);
  bezelMesh.castShadow = true;
  bezelMesh.receiveShadow = true;
  monitorHead.add(bezelMesh);

  // Deeply recessed continuous matte-black funnel collar hugging the curved CRT glass tightly!
  const funnelCollar = new THREE.Mesh(trackGeo(buildBezelFunnelCollar()), matBezelRubber);
  funnelCollar.name = 'IE15_CRT_Bezel_Funnel';
  funnelCollar.position.set(0, 0, bezelZ);
  funnelCollar.receiveShadow = true;
  monitorHead.add(funnelCollar);

  // Oversized pillow-curved 31ЛМ7И CRT surface deeply recessed behind the front bezel (ZERO gap, ZERO occlusion!)
  const crtMeshW = CRT_W + 0.044;
  const crtMeshH = CRT_H + 0.044;
  const screenMesh = new THREE.Mesh(
    trackGeo(buildTightCrtSurface(crtMeshW, crtMeshH, CRT_W * 0.94, CRT_H * 0.94, 0.024)),
    screenMaterial,
  );
  screenMesh.name = 'IE15_CRT_Screen';
  // Center sits at bezelZ - 0.012 (22 mm recessed behind front faceplate at bezelZ + 0.0102!)
  screenMesh.position.set(CRT_CX, CRT_CY, bezelZ - 0.036);
  monitorHead.add(screenMesh);

  const crtRollBandMaterial = trackMat(createCrtRollBandMaterial());
  const rollBandMesh = new THREE.Mesh(
    trackGeo(buildTightCrtSurface(crtMeshW, crtMeshH, CRT_W * 0.94, CRT_H * 0.94, 0.0242)),
    crtRollBandMaterial,
  );
  rollBandMesh.position.set(CRT_CX, CRT_CY, bezelZ - 0.0348);
  rollBandMesh.renderOrder = 1;
  monitorHead.add(rollBandMesh);

  const glassMat = trackMat(createCrtGlassMaterial());
  const glassMesh = new THREE.Mesh(
    trackGeo(buildTightCrtSurface(crtMeshW, crtMeshH, CRT_W * 0.94, CRT_H * 0.94, 0.0248)),
    glassMat,
  );
  glassMesh.name = 'IE15_CRT_Glass';
  glassMesh.position.set(CRT_CX, CRT_CY, bezelZ - 0.0334);
  glassMesh.renderOrder = 2;
  monitorHead.add(glassMesh);

  // Right vertical control strip: "Ф" Fryazino mark + "ФОКУС" / "ЯРКОСТЬ" knobs
  const stripX = 0.130;
  const stripBack = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.044, 0.244, 0.004)),
    matDeepCavity,
  );
  stripBack.position.set(stripX, 0.0, bezelZ + 0.0095);
  monitorHead.add(stripBack);

  const logoMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.024, 0.024)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: trackTex(createFryazinoLogoTexture()),
        roughness: 0.42,
        metalness: 0.05,
      }),
    ),
  );
  logoMesh.position.set(stripX, 0.095, bezelZ + 0.012);
  monitorHead.add(logoMesh);

  const focusKnob = createKnurledKnob(0.011, 0.013, 12, matKnobBlack, trackGeo);
  focusKnob.position.set(stripX, -0.028, bezelZ + 0.010);
  monitorHead.add(focusKnob);

  const focusLabel = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.036, 0.010)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: trackTex(createKnobLabelTexture('ФОКУС')),
        roughness: 0.5,
      }),
    ),
  );
  focusLabel.position.set(stripX, -0.048, bezelZ + 0.012);
  monitorHead.add(focusLabel);

  const brightnessKnob = createKnurledKnob(0.011, 0.013, 12, matKnobBlack, trackGeo);
  brightnessKnob.position.set(stripX, -0.075, bezelZ + 0.010);
  monitorHead.add(brightnessKnob);

  const brightnessLabel = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.036, 0.010)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: trackTex(createKnobLabelTexture('ЯРКОСТЬ')),
        roughness: 0.5,
      }),
    ),
  );
  brightnessLabel.position.set(stripX, -0.095, bezelZ + 0.012);
  monitorHead.add(brightnessLabel);

  // Rear video socket on the back face of the electronics unit: the cord must leave the
  // unit strictly from behind, never through the right side bulkhead.
  const videoSocket = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.030, 0.016, 0.010)),
    matBezelRubber,
  );
  videoSocket.name = 'Base_Unit_Rear_Video_Socket';
  videoSocket.position.set(0.105, BASE_FEET_H + BASE_H * 0.53, BASE_CENTER_Z - BASE_D / 2 - 0.005);
  baseGroup.add(videoSocket);

  // Rear-panel RP14 flat two-row socket: the keyboard cord plugs in here. The mated plug
  // is shrouded by a grey sheet-metal hood with rounded edges, and the cord leaves through
  // the hood's small end wall close to its rear (contact-free) edge.
  const rp14Socket = new THREE.Group();
  rp14Socket.name = 'Base_Unit_Rear_RP14_Connector';
  rp14Socket.position.set(RP14_CONNECTOR_X, RP14_CONNECTOR_Y, RP14_CONNECTOR_Z);
  baseGroup.add(rp14Socket);

  // Grey mounting flange pressed flat against the rear wall
  const rp14Flange = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.066, 0.021, 0.0026)),
    matShroudGrey,
  );
  rp14Flange.position.z = -0.0013;
  rp14Socket.add(rp14Flange);

  // Flat two-row insulator block with two brass contact strips
  const rp14Insulator = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.050, 0.013, 0.0050)),
    matBezelRubber,
  );
  rp14Insulator.position.z = -0.0045;
  rp14Socket.add(rp14Insulator);

  const rp14ContactRowGeo = trackGeo(new THREE.BoxGeometry(0.041, 0.0018, 0.0042));
  [-0.0032, 0.0032].forEach((rowY) => {
    const row = new THREE.Mesh(rp14ContactRowGeo, matBrass);
    row.position.set(0, rowY, -0.0050);
    rp14Socket.add(row);
  });

  // Grey sheet-metal hood shrouding the mated plug, rounded edges all round
  const rp14Shroud = new THREE.Mesh(
    trackGeo(buildRp14ShroudGeometry(RP14_SHROUD_HALF_W * 2, 0.016, RP14_SHROUD_DEPTH)),
    matShroudGrey,
  );
  rp14Shroud.name = 'RP14_Plug_Shroud';
  rp14Shroud.castShadow = true;
  rp14Socket.add(rp14Shroud);

  // White PVC strain-relief boot leaving the hood's small end wall, near its rear edge
  const rp14Boot = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0048, 0.0066, 0.0110, 16)),
    matCordPvc,
  );
  rp14Boot.name = 'RP14_Cord_Boot';
  rp14Boot.rotation.z = -Math.PI / 2; // +Y (r4.8, cord side) -> +X
  rp14Boot.position.set(
    RP14_SHROUD_HALF_W + 0.0040,
    0,
    (RP14_CORD_EXIT_Z - RP14_CONNECTOR_Z),
  );
  rp14Socket.add(rp14Boot);

  // Rear black video cable rising from the base rear socket up to the monitor rear D-sub connector
  const videoCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.105, BASE_FEET_H + BASE_H * 0.53, BASE_CENTER_Z - BASE_D / 2 - 0.002),
    new THREE.Vector3(0.105, BASE_FEET_H + BASE_H * 0.53, BASE_CENTER_Z - BASE_D / 2 - 0.024),
    new THREE.Vector3(0.128, BASE_FEET_H + BASE_H * 0.53 + 0.012, -0.288),
    new THREE.Vector3(0.150, 0.120, -0.296),
    new THREE.Vector3(0.050, 0.170, -0.300),
    new THREE.Vector3(-0.060, 0.202, -0.296),
    new THREE.Vector3(
      -rearFlatW * 0.29,
      MONITOR_PIVOT_Y + lowerY - 0.012,
      MONITOR_PIVOT_Z + MON_REAR_Z - 0.002,
    ),
  ]);
  const videoCable = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(videoCurve, 30, 0.0060, 10, false)),
    matRubber,
  );
  videoCable.name = 'IE15_Video_Cord';
  videoCable.castShadow = true;
  root.add(videoCable);

  // =========================================================================
  // 4. SEPARATE LOW-PROFILE KEYBOARD (15ВВВ-97-006 — EXACT ALIGNED SLOPE!)
  // =========================================================================
  const kbGroup = new THREE.Group();
  kbGroup.name = 'IE15_Keyboard';
  kbGroup.position.set(0, 0, KB_CENTER_Z);
  root.add(kbGroup);

  const kbBody = new THREE.Mesh(
    trackGeo(buildKeyboardTrayGeometry(KB_W, KB_D, KB_FRONT_H, KB_REAR_H)),
    matOliveMetal,
  );
  kbBody.name = 'Keyboard_Olive_Body';
  kbBody.castShadow = true;
  kbBody.receiveShadow = true;
  kbGroup.add(kbBody);

  // Sloped faceplate plane aligned EXACTLY with the top surface of kbBody:
  // rotation.x = +KB_SLOPE_ANGLE lowers +Z (front = KB_FRONT_H) and raises -Z (rear = KB_REAR_H)!
  const slopeLen = Math.hypot(KB_D, KB_REAR_H - KB_FRONT_H);
  const deckPlane = new THREE.Group();
  deckPlane.name = 'IE15_Keyboard_Faceplate';
  deckPlane.position.set(0, KB_FACE_MID_Y + 0.0018, 0);
  deckPlane.rotation.x = KB_SLOPE_ANGLE;
  kbGroup.add(deckPlane);

  const faceplateMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(KB_W - 0.014, 0.004, slopeLen - 0.010)),
    matDarkPanel,
  );
  faceplateMesh.receiveShadow = true;
  deckPlane.add(faceplateMesh);

  const legendMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(KB_W - 0.018, slopeLen - 0.014)),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: trackTex(createKeyboardLegendTexture()),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    ),
  );
  legendMesh.rotation.x = -Math.PI / 2;
  legendMesh.position.y = 0.0024;
  deckPlane.add(legendMesh);

  // Small power/ready LED beneath "ЭЛЕКТРОНИКА"
  const kbPowerLed = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0025, 0.0025, 0.002, 12)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff5a3d,
        emissive: 0xff3b20,
        emissiveIntensity: 0.9,
        roughness: 0.3,
      }),
    ),
  );
  kbPowerLed.position.set(-KB_W / 2 + 0.044, 0.0026, -slopeLen / 2 + 0.024);
  deckPlane.add(kbPowerLed);

  // 8 square indicator lenses
  const indicatorMats = new Map<IE15IndicatorId, THREE.MeshStandardMaterial>();
  const indGeo = trackGeo(new THREE.BoxGeometry(0.011, 0.0045, 0.011));
  const indBezelGeo = trackGeo(new THREE.BoxGeometry(0.015, 0.003, 0.015));
  for (const ind of IE15_INDICATORS) {
    const ix = -KB_W / 2 + 0.009 + ind.xFrac * (KB_W - 0.018);
    const iz = -slopeLen / 2 + 0.032;

    const bezel = new THREE.Mesh(indBezelGeo, matDeepCavity);
    bezel.position.set(ix, 0.0024, iz);
    deckPlane.add(bezel);

    const mat = trackMat(
      new THREE.MeshStandardMaterial({
        name: `IE15_Ind_${ind.id}`,
        color: ind.pdp11Active ? 0xdad6c8 : 0x565955,
        emissive: ind.pdp11Active ? 0xbef59e : 0x000000,
        emissiveIntensity: 0.0,
        roughness: 0.32,
        metalness: 0.05,
      }),
    );
    indicatorMats.set(ind.id, mat);

    const lens = new THREE.Mesh(indGeo, mat);
    lens.position.set(ix, 0.0038, iz);
    deckPlane.add(lens);
  }

  // Round PVC strain-relief boot on the keyboard rear wall — the long cord leaves here
  const kbCordBoot = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0074, 0.0056, 0.0115, 20)),
    matCordPvc,
  );
  kbCordBoot.name = 'Keyboard_Cord_Strain_Relief';
  kbCordBoot.rotation.x = Math.PI / 2; // +Y (r7.4) faces the panel, -Y (r5.6) faces the cord
  kbCordBoot.position.set(KEYBOARD_CORD_EXIT_X, 0.0295, -KB_D / 2 - 0.006);
  kbGroup.add(kbCordBoot);

  // Long white PVC keyboard cord: it leaves the keyboard rear, runs along the right flank
  // of the electronics unit (~1 cm off the wall) and plugs into the rear-panel RP14 hood
  // through the small end wall of the hood. The spine sags ~5 mm onto the desk, so no
  // tube segment can pierce either enclosure and nothing drops through the desktop.
  const kbCordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(KEYBOARD_CORD_EXIT_X, 0.0295, KB_CENTER_Z - KB_D / 2 - 0.010),
    new THREE.Vector3(KEYBOARD_CORD_EXIT_X + 0.017, 0.0200, KB_CENTER_Z - KB_D / 2 - 0.013),
    new THREE.Vector3(KEYBOARD_CORD_EXIT_X + 0.0425, 0.0125, KB_CENTER_Z - KB_D / 2 - 0.0145),
    new THREE.Vector3(BASE_W / 2 + 0.012, 0.0108, 0.1120),
    new THREE.Vector3(BASE_W / 2 + 0.0128, 0.0102, 0.0500),
    new THREE.Vector3(BASE_W / 2 + 0.0128, 0.0102, -0.0600),
    new THREE.Vector3(BASE_W / 2 + 0.0112, 0.0112, -0.1800),
    new THREE.Vector3(BASE_W / 2 - 0.0020, 0.0165, RP14_CONNECTOR_Z - 0.0100),
    new THREE.Vector3(0.2200, 0.0260, RP14_CONNECTOR_Z - 0.0490),
    new THREE.Vector3(0.2150, 0.0430, RP14_CONNECTOR_Z - 0.0390),
    new THREE.Vector3(RP14_CORD_EXIT_X + 0.0120, RP14_CORD_EXIT_Y, RP14_CORD_EXIT_Z - 0.0050),
    new THREE.Vector3(RP14_CORD_EXIT_X + 0.0040, RP14_CORD_EXIT_Y, RP14_CORD_EXIT_Z),
  ]);
  const kbCord = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(kbCordCurve, 96, KEYBOARD_CORD_RADIUS, 10, false)),
    matCordPvc,
  );
  kbCord.name = 'IE15_Keyboard_Cord';
  kbCord.castShadow = true;
  root.add(kbCord);

  // ---------- Keycap Builder across 4 named groups ----------
  const funcGroup = new THREE.Group();
  funcGroup.name = 'IE15_Keys_Func';
  const mainGroup = new THREE.Group();
  mainGroup.name = 'IE15_Keys_Main';
  const numpadGroup = new THREE.Group();
  numpadGroup.name = 'IE15_Keys_Numpad';
  const cursorGroup = new THREE.Group();
  cursorGroup.name = 'IE15_Keys_Cursor';
  deckPlane.add(funcGroup, mainGroup, numpadGroup, cursorGroup);

  const keys = new Map<string, IE15KeyHandle>();
  const keyHitMeshes: THREE.Object3D[] = [powerButtonMesh];

  const keyHeight = 0.0108;
  const keyLeftX = -KB_W / 2 + 0.022;
  const blockZ = {
    func: -slopeLen / 2 + 0.068,
    main: -slopeLen / 2 + 0.104,
    numpad: -slopeLen / 2 + 0.123,
    cursor: -slopeLen / 2 + 0.123,
  };
  const blockX = {
    func: keyLeftX,
    main: keyLeftX,
    numpad: keyLeftX + 16.5 * IE15_KEY_UNIT,
    cursor: keyLeftX + 20.15 * IE15_KEY_UNIT,
  };
  const blockParent: Record<IE15KeyDef['block'], THREE.Group> = {
    func: funcGroup,
    main: mainGroup,
    numpad: numpadGroup,
    cursor: cursorGroup,
  };

  for (const def of IE15_KEYS) {
    const keyW = def.w * IE15_KEY_UNIT - 0.0020;
    const keyD = def.h * IE15_KEY_UNIT - 0.0020;
    // Constant physical bevel inset (~1.8 mm per side) so wide keys (Spacebar, KP0) keep crisp vertical-ish ends!
    const sideInsetX = Math.min(keyW * 0.14, 0.0018);
    const sideInsetZ = Math.min(keyD * 0.14, 0.0018);
    const topW = Math.max(0.006, keyW - sideInsetX * 2);
    const topD = Math.max(0.006, keyD - sideInsetZ * 2);

    const kGroup = new THREE.Group();
    kGroup.name = `Key_${def.id}`;
    const localX = blockX[def.block] + def.x * IE15_KEY_UNIT;
    const localZ = blockZ[def.block] + def.row * IE15_KEY_UNIT;
    const restLocalY = 0.0032;
    kGroup.position.set(localX, restLocalY, localZ);
    blockParent[def.block].add(kGroup);

    const skirtMat =
      def.group === 'yellowed'
        ? matKeyYellowed
        : def.group === 'olive'
          ? matKeyGray
          : matKeyIvory;

    const skirt = new THREE.Mesh(
      trackGeo(buildTaperedKeyGeometry(topW, topD, keyW, keyD, keyHeight)),
      skirtMat,
    );
    skirt.castShadow = true;
    skirt.receiveShadow = true;
    skirt.userData.keyId = def.id;
    kGroup.add(skirt);

    const topTex = trackTex(createKeyTopTexture(def));
    const topCap = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(topW, topD)),
      trackMat(
        new THREE.MeshStandardMaterial({
          map: topTex,
          roughness: 0.34,
          metalness: 0.02,
        }),
      ),
    );
    topCap.rotation.x = -Math.PI / 2;
    topCap.position.y = keyHeight + 0.0002;
    topCap.userData.keyId = def.id;
    kGroup.add(topCap);

    keyHitMeshes.push(skirt, topCap);
    keys.set(def.id, {
      def,
      group: kGroup,
      restLocalY,
      travel: 0.0042,
      currentPress: 0,
      targetPress: 0,
    });
  }

  let powerOn = true;
  let brightness = 1.0;

  const applyScreenOutput = () => {
    screenMaterial.emissiveIntensity = powerOn ? 0.96 * brightness : 0.0;
    screenMaterial.color.setHex(powerOn ? 0x000000 : 0x101611);
    matPowerRed.emissiveIntensity = powerOn ? 0.45 : 0.04;
    brightnessKnob.rotation.z = THREE.MathUtils.lerp(-1.2, 1.2, brightness / 1.4);
  };

  const setIndicators = (state: IE15IndicatorState) => {
    for (const ind of IE15_INDICATORS) {
      const mat = indicatorMats.get(ind.id);
      if (!mat) continue;
      const lit = powerOn && ind.pdp11Active && state[ind.id];
      mat.emissiveIntensity = lit ? 1.05 : 0.0;
      mat.color.setHex(lit ? 0xeaffd6 : ind.pdp11Active ? 0xa6a596 : 0x4c4f4c);
    }
    kbPowerLed.visible = true;
    (kbPowerLed.material as THREE.MeshStandardMaterial).emissiveIntensity = powerOn ? 0.95 : 0.0;
  };

  applyScreenOutput();

  return {
    root,
    screenMaterial,
    crtRollBandMaterial,
    keys,
    keyHitMeshes,
    powerButton,
    setIndicators,
    setPowerOn: (on: boolean) => {
      powerOn = on;
      applyScreenOutput();
    },
    setBrightness: (value: number) => {
      brightness = THREE.MathUtils.clamp(value, 0.2, 1.4);
      applyScreenOutput();
    },
    dispose: () => {
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      disposableTexs.forEach((t) => t.dispose());
    },
  };
}
