import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FACE_KNOB_UV, uvToFaceXY } from './panelTextures';

/**
 * Historically inspired PDP-11/70 KB11-C / BA11-KE sliding CPU drawer.
 * Origin sits at the rear face of the front-panel flange (z = 0), extending
 * backward along -Z into H960 Bay 2. Designed for ultra-low GPU overhead:
 * - hidden (`visible = false`) whenever docked in Bay 2 (0 draw calls);
 * - batched/instanced when extended (~8 draw calls total, zero extra lights,
 *   zero transparent glass, inner details do not cast shadows).
 */

export const CPU_DRAWER_DEPTH = 0.44;

const TRAY_HALF_W = 0.214; // Fits cleanly inside Bay 2 rails (±0.219)
const TRAY_BOT_Y = -0.114;
const TRAY_FLOOR_TOP_Y = -0.106;
const TRAY_WALL_TOP_Y = 0.044; // Cutaway height so hex boards & handles stay clearly visible
const TRAY_WALL_T = 0.006;
const TRAY_BACK_Z = -0.436;
const BACKPLANE_Z = -0.344; // Cards plug straight back into wire-wrap backplane

/** Authentic DEC M-series magenta color (the "M" in M8xxx stood for Magenta). */
const DEC_M_SERIES_HANDLE_HEX = 0x82224c;

/** Historically accurate PDP-11/70 KB11-C hex-height M-series module codes. */
const HEX_MODULE_IDS: ReadonlyArray<string> = [
  'M8130', // DAP — Data Paths
  'M8131', // GRA — General Registers & ALU Control
  'M8132', // IRC — Instruction Register & Condition Codes
  'M8133', // RAC — ROM & ROM Control
  'M8134', // PDR — Processor Data & Unibus Registers
  'M8135', // TMC — Trap & Misc Control
  'M8136', // UBC — Unibus & Console Control
  'M8137', // SAP — System Address Paths
  'M8138', // SSR — System Status Registers
  'M8139', // TIM — Timing Generator
  'M8140', // SDC — System Descriptor / Console Control
  'M8141', // UBM — Unibus Map
  'M8142', // CCB — Cache Control
  'M8143', // CDD — Cache Address / Control
  'M8144', // CDM — Cache Data Memory
  'M8145', // CDP — Cache Data Paths
];

export interface CPUInternalDrawer {
  root: THREE.Group;
  dispose: () => void;
}

/** Deterministic pseudo-random helper so PCB layouts stay identical across runs. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Baked procedural PCB texture for a DEC hex-height module:
 * dark emerald FR-4 substrate, etched copper bus traces, ceramic/plastic DIP ICs,
 * axial capacitors, gold edge-connector fingers along the rear edge.
 */
function createHexModulePcbTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(117070);

  // Authentic DEC 1970s olive-emerald FR-4 solder mask
  ctx.fillStyle = '#1b4a33';
  ctx.fillRect(0, 0, w, h);

  // Subtle fiberglass weave & lighter copper ground-plane sheen
  ctx.fillStyle = 'rgba(72, 130, 88, 0.14)';
  for (let y = 0; y < h; y += 6) {
    ctx.fillRect(0, y, w, 2);
  }
  ctx.strokeStyle = 'rgba(130, 195, 138, 0.18)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 65; i++) {
    const x = 18 + rand() * (w - 60);
    const y = 14 + rand() * (h - 28);
    const len = 18 + rand() * 75;
    ctx.beginPath();
    ctx.moveTo(x, y);
    if (rand() > 0.5) {
      ctx.lineTo(x + len, y);
    } else {
      ctx.lineTo(x, y + Math.min(len, h - y - 8));
    }
    ctx.stroke();
  }

  // Gold edge-connector fingers along rear edge (u = 0 side plugs into backplane)
  ctx.fillStyle = '#d4aa4c';
  const fingerGroups = 6;
  const groupGap = 10;
  const usableH = h - 24 - groupGap * (fingerGroups - 1);
  const groupH = usableH / fingerGroups;
  for (let g = 0; g < fingerGroups; g++) {
    const gy = 12 + g * (groupH + groupGap);
    ctx.fillStyle = '#133324';
    ctx.fillRect(0, gy - 2, 22, groupH + 4);
    ctx.fillStyle = '#d9b154';
    for (let f = 0; f < 6; f++) {
      ctx.fillRect(2, gy + f * (groupH / 6) + 2, 18, groupH / 6 - 3);
    }
  }

  // Dense grid of 14/16/24-pin TTL/Schottky DIP ICs & decoupling capacitors
  const cols = 10;
  const rows = 7;
  const padL = 34;
  const padR = 16;
  const padT = 18;
  const padB = 18;
  const cellW = (w - padL - padR) / cols;
  const cellH = (h - padT - padB) / rows;

  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      if (rand() < 0.08) continue; // Occasional sparse bypass/test zone
      const cx = padL + c * cellW + 4;
      const cy = padT + r * cellH + 5;
      const iw = cellW * (rand() > 0.85 ? 0.92 : 0.72);
      const ih = cellH * (rand() > 0.7 ? 0.62 : 0.48);

      // Lead pin rows (silver tinned legs)
      ctx.fillStyle = '#b9c0c7';
      const pins = iw > cellW * 0.8 ? 9 : 7;
      for (let p = 0; p < pins; p++) {
        const px = cx + 2 + p * ((iw - 4) / pins);
        ctx.fillRect(px, cy - 3, 2, 3);
        ctx.fillRect(px, cy + ih, 2, 3);
      }

      // IC body (matte black plastic or occasional dark-purple/brown ceramic)
      const bodyRoll = rand();
      ctx.fillStyle = bodyRoll > 0.86 ? '#3a2d36' : bodyRoll > 0.74 ? '#2d2926' : '#181a1d';
      ctx.fillRect(cx, cy, iw, ih);

      // Highlight bevel & faint white part-code stripe
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(cx + 1, cy + 1, iw - 2, 2);
      ctx.fillStyle = 'rgba(225,222,212,0.45)';
      ctx.fillRect(cx + 4, cy + ih * 0.45, iw * 0.48, 2);

      // Small yellow/blue tantalum bypass capacitor beside every few chips
      if (rand() > 0.55) {
        ctx.fillStyle = rand() > 0.5 ? '#d49d35' : '#356fa8';
        ctx.fillRect(cx + iw + 2, cy + 4, 4, 8);
      }
    }
  }

  // Printed white DEC module edge legend along front margin
  ctx.fillStyle = 'rgba(235, 232, 220, 0.72)';
  ctx.font = '700 11px "IBM Plex Mono", monospace';
  ctx.fillText('DEC KB11-C HEX', w - 122, h - 7);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Baked wire-wrap backplane texture: dense golden/silver square pin matrix
 * laced with bundled Kynar jumper wires (DEC blue, yellow, red, white).
 */
function createBackplaneTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = mulberry32(991170);

  // Dark olive-tan phenolic backplane substrate
  ctx.fillStyle = '#2d2820';
  ctx.fillRect(0, 0, w, h);

  // Vertical slot connector channels matching the 16 hex modules
  for (let i = 0; i < HEX_MODULE_IDS.length; i++) {
    const sx = 18 + i * 24;
    ctx.fillStyle = '#1b1d1c';
    ctx.fillRect(sx, 14, 14, h - 28);

    // Dense matrix of wire-wrap pins inside each slot column
    ctx.fillStyle = '#d3b260';
    for (let y = 20; y < h - 22; y += 6) {
      ctx.fillRect(sx + 2, y, 2, 2);
      ctx.fillRect(sx + 6, y, 2, 2);
      ctx.fillRect(sx + 10, y, 2, 2);
    }
  }

  // Right-hand power distribution lug area
  ctx.fillStyle = '#3b3228';
  ctx.fillRect(410, 14, 88, h - 28);
  ctx.fillStyle = '#c88d3a';
  for (let y = 34; y < h - 30; y += 36) {
    ctx.fillRect(422, y, 64, 10);
  }

  // Bundled Kynar wire-wrap jumper lines routed horizontally/diagonally
  const wireColors = ['#2d6bc4', '#d8b43c', '#c83a3a', '#e4dfd2', '#3f9c62'];
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 80; i++) {
    ctx.strokeStyle = wireColors[i % wireColors.length];
    const x1 = 18 + rand() * 380;
    const y1 = 18 + rand() * (h - 36);
    const x2 = 18 + rand() * 380;
    const y2 = y1 + (rand() - 0.5) * 34;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo((x1 + x2) / 2, y1);
    ctx.lineTo(x2, THREE.MathUtils.clamp(y2, 16, h - 16));
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Single transparent atlas stamping only compact white DEC module codes (M8130..M8145)
 * onto the front-top magenta corner pull tabs (zero extra draw calls).
 */
function createHandleLabelsTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 96;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  const slotW = w / HEX_MODULE_IDS.length;
  HEX_MODULE_IDS.forEach((modId, idx) => {
    const cx = (idx + 0.5) * slotW;
    ctx.save();
    ctx.translate(cx, h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = '#f2ede4';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 20px "IBM Plex Mono", monospace';
    ctx.fillText(modId, 0, 0);
    ctx.restore();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Builds the flat baked KY11-LB console interface ribbon & chassis spec decal
 * seated on the interior mid-divider tray behind the front panel.
 */
function createRibbonTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#8b9096';
  ctx.fillRect(0, 0, w, h);
  // Subtle conductor ridges
  for (let x = 0; x < w; x += 4) {
    ctx.fillStyle = x === 0 || x === 4 ? '#c43232' : x % 8 === 0 ? '#74797f' : '#9da2a8';
    ctx.fillRect(x, 0, 2, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/** Helper to bake a positioned/rotated primitive into a non-indexed BufferGeometry for merging. */
function placeGeo(
  geo: THREE.BufferGeometry,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(1, 1, 1),
  );
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.applyMatrix4(m);
  geo.dispose();
  return g;
}

export function buildPDP11CPUInternalDrawer(maxAniso: number): CPUInternalDrawer {
  const root = new THREE.Group();
  root.name = 'CPU_Drawer_Internal';
  root.visible = false; // Zero GPU cost while docked inside H960 Bay 2

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  // --- Shared PBR Materials (minimum material count = minimum draw calls) ---
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x858b94,
      roughness: 0.48,
      metalness: 0.78,
    }),
  );
  const slideMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2c8d0,
      roughness: 0.28,
      metalness: 0.90,
    }),
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1c1e22,
      roughness: 0.62,
      metalness: 0.24,
    }),
  );
  const copperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc58246,
      roughness: 0.30,
      metalness: 0.88,
    }),
  );
  const capBlueMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x245a92,
      roughness: 0.36,
      metalness: 0.14,
    }),
  );

  const pcbTex = trackTex(createHexModulePcbTexture(maxAniso));
  const pcbMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: pcbTex,
      roughness: 0.64,
      metalness: 0.08,
    }),
  );

  const handleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: DEC_M_SERIES_HANDLE_HEX,
      roughness: 0.44,
      metalness: 0.04,
    }),
  );

  const labelTex = trackTex(createHandleLabelsTexture(maxAniso));
  const labelMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: labelTex,
      roughness: 0.48,
      metalness: 0.02,
      alphaTest: 0.5,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  const backplaneTex = trackTex(createBackplaneTexture(maxAniso));
  const backplaneMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: backplaneTex,
      roughness: 0.68,
      metalness: 0.18,
    }),
  );

  const ribbonTex = trackTex(createRibbonTexture(maxAniso));
  const ribbonMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: ribbonTex,
      roughness: 0.72,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
  );

  // --- 1. Galvanized Sheet-Metal Open-Top Tray + Rear Bulkhead + Fan Frames (1 draw call) ---
  const steelParts: THREE.BufferGeometry[] = [];
  const trayDepth = Math.abs(TRAY_BACK_Z) - 0.002; // stops at z = -0.002 behind flange
  const trayMidZ = (TRAY_BACK_Z - 0.002) / 2;
  const wallH = TRAY_WALL_TOP_Y - TRAY_FLOOR_TOP_Y;
  const wallMidY = (TRAY_WALL_TOP_Y + TRAY_FLOOR_TOP_Y) / 2;

  // Floor plate (y ∈ [-0.114, -0.106], z ∈ [-0.436, -0.002])
  steelParts.push(placeGeo(new THREE.BoxGeometry(TRAY_HALF_W * 2, 0.008, trayDepth), 0, -0.110, trayMidZ));

  // Cutaway side walls (strictly resting on floor plate, zero overlap!)
  [-TRAY_HALF_W + TRAY_WALL_T / 2, TRAY_HALF_W - TRAY_WALL_T / 2].forEach((sx) => {
    steelParts.push(placeGeo(new THREE.BoxGeometry(TRAY_WALL_T, wallH, trayDepth), sx, wallMidY, trayMidZ));
    // Crisp inward-folded sheet-metal top lip flange
    const lipX = sx < 0 ? sx + 0.006 : sx - 0.006;
    steelParts.push(
      placeGeo(new THREE.BoxGeometry(0.012, 0.004, trayDepth - 0.004), lipX, TRAY_WALL_TOP_Y + 0.002, trayMidZ),
    );
  });

  // Rear bulkhead plate (z ∈ [-0.442, -0.436], y ∈ [-0.114, +0.098])
  steelParts.push(
    placeGeo(new THREE.BoxGeometry(TRAY_HALF_W * 2, 0.212, 0.006), 0, -0.008, TRAY_BACK_Z - 0.003),
  );

  // Transverse card-cage stiffener bridge at front of hex modules (z = -0.098)
  steelParts.push(
    placeGeo(new THREE.BoxGeometry(TRAY_HALF_W * 2 - TRAY_WALL_T * 2, 0.014, 0.006), 0, TRAY_WALL_TOP_Y - 0.007, -0.098),
  );

  // Vertical divider isolating KB11-C card cage (left) from H765 power bus bay (right)
  steelParts.push(
    placeGeo(new THREE.BoxGeometry(0.004, 0.168, 0.236), 0.132, -0.022, -0.222),
  );

  // --- Full-height rear sub-frame & mounting flanges flush against panel rear (z = 0) ---
  // Top & bottom folded C-channel stiffening flanges spanning behind the entire bezel width
  steelParts.push(placeGeo(new THREE.BoxGeometry(0.472, 0.008, 0.022), 0, 0.126, -0.011));
  steelParts.push(placeGeo(new THREE.BoxGeometry(0.472, 0.008, 0.022), 0, -0.126, -0.011));
  // Bottom tie-skirt closing the vertical span between tray floor (-0.114) and lower flange (-0.122)
  steelParts.push(placeGeo(new THREE.BoxGeometry(0.428, 0.008, 0.020), 0, -0.118, -0.010));

  // Upper & lower horizontal cross-stiffener hat-channels clamping the rear console carrier board
  steelParts.push(placeGeo(new THREE.BoxGeometry(0.404, 0.012, 0.018), 0, 0.100, -0.009));
  steelParts.push(placeGeo(new THREE.BoxGeometry(0.404, 0.010, 0.016), 0, -0.067, -0.008));
  // Vertical hold-down stiffener straps behind the rear carrier PCB (clear of headers & knobs)
  [-0.156, 0.146].forEach((rx) => {
    steelParts.push(placeGeo(new THREE.BoxGeometry(0.008, 0.156, 0.004), rx, 0.016, -0.012));
  });
  // Central lower tie bracket linking the switch bank zone to the mid cross-rail
  steelParts.push(placeGeo(new THREE.BoxGeometry(0.012, 0.007, 0.014), 0, -0.0755, -0.008));

  // Outer rack-ear return lips (stop at z = -0.012, clear of telescoping slides & Bay 2 rails)
  ([-1, 1] as const).forEach((side) => {
    steelParts.push(placeGeo(new THREE.BoxGeometry(0.006, 0.244, 0.012), side * 0.233, 0, -0.006));
    // Lower side-wall inner gusset plate flush against tray floor (-0.106) and wall top (+0.044)
    steelParts.push(placeGeo(new THREE.BoxGeometry(0.006, 0.150, 0.070), side * 0.205, -0.031, -0.037));
    // Close the 2 mm front gap between tray side wall (z = -0.002) and panel rear (z = 0)
    steelParts.push(placeGeo(new THREE.BoxGeometry(0.012, 0.162, 0.002), side * 0.208, -0.033, -0.001));
    // Upper corner upright column resting on the folded wall top lip (+0.048) up to top flange (+0.122)
    steelParts.push(placeGeo(new THREE.BoxGeometry(0.012, 0.074, 0.016), side * 0.208, 0.085, -0.008));

    // Stamped steel triangular upper gusset bracing the upper panel back to the drawer sidewall lip
    const gussetShape = new THREE.Shape();
    gussetShape.moveTo(0.016, 0.048);
    gussetShape.lineTo(0.016, 0.118);
    gussetShape.lineTo(0.028, 0.118);
    gussetShape.lineTo(0.092, 0.056);
    gussetShape.lineTo(0.092, 0.048);
    gussetShape.closePath();
    const gussetGeo = new THREE.ExtrudeGeometry(gussetShape, {
      depth: 0.005,
      bevelEnabled: false,
    });
    // Map local shape +X to drawer -Z so the gusset extends rearward from z = -0.016 to -0.092
    gussetGeo.rotateY(Math.PI / 2);
    gussetGeo.translate(side * 0.2075 - 0.0025, 0, 0);
    const nonIdx = gussetGeo.index ? gussetGeo.toNonIndexed() : gussetGeo.clone();
    gussetGeo.dispose();
    steelParts.push(nonIdx);
  });

  // Three rear aluminum Muffin fan housings (z ∈ [-0.434, -0.408])
  [-0.132, -0.012, 0.108].forEach((fx) => {
    steelParts.push(placeGeo(new THREE.BoxGeometry(0.092, 0.092, 0.026), fx, -0.016, -0.421));
  });

  const steelMerged = mergeGeometries(steelParts, false);
  steelParts.forEach((g) => g.dispose());
  if (steelMerged) {
    steelMerged.computeBoundingSphere();
    trackGeo(steelMerged);
    const steelMesh = new THREE.Mesh(steelMerged, steelMat);
    steelMesh.name = 'CPU_Drawer_Tray';
    steelMesh.castShadow = true;
    steelMesh.receiveShadow = true;
    root.add(steelMesh);
  }

  // --- 2. Telescoping Chassis-Trak Steel Slide Rails (1 draw call, zero coplanarity) ---
  const slideParts: THREE.BufferGeometry[] = [];
  ([-1, 1] as const).forEach((side) => {
    // Inner rail mounted to drawer sidewall (2 mm outside TRAY_HALF_W = 0.214)
    slideParts.push(placeGeo(new THREE.BoxGeometry(0.003, 0.032, 0.420), side * 0.2175, -0.032, -0.222));
    // Intermediate telescoping C-channel rail (2 mm outside inner rail)
    slideParts.push(placeGeo(new THREE.BoxGeometry(0.003, 0.040, 0.350), side * 0.2225, -0.032, -0.295));
    // Outer fixed rail anchored solidly back into Bay 2 cavity (z = -0.495..-0.245)
    slideParts.push(placeGeo(new THREE.BoxGeometry(0.004, 0.048, 0.250), side * 0.228, -0.032, -0.370));
    // Tiny upper/lower lip returns on intermediate rail for authentic slide profile
    slideParts.push(placeGeo(new THREE.BoxGeometry(0.006, 0.003, 0.350), side * 0.221, -0.011, -0.295));
    slideParts.push(placeGeo(new THREE.BoxGeometry(0.006, 0.003, 0.350), side * 0.221, -0.053, -0.295));
    // Spring-latch stop button on inner rail
    slideParts.push(placeGeo(new THREE.BoxGeometry(0.004, 0.012, 0.022), side * 0.220, -0.032, -0.062));
    // Bright hex bolt heads anchoring each upper triangular gusset to the panel & sidewall lip
    slideParts.push(placeGeo(new THREE.CylinderGeometry(0.0035, 0.0035, 0.0085, 6), side * 0.2075, 0.102, -0.024, 0, 0, Math.PI / 2));
    slideParts.push(placeGeo(new THREE.CylinderGeometry(0.0035, 0.0035, 0.0085, 6), side * 0.2075, 0.066, -0.048, 0, 0, Math.PI / 2));
  });

  // Fastener/standoff heads along upper & lower cross-rails and vertical straps (catch light from below)
  [-0.175, -0.088, 0, 0.088, 0.175].forEach((fx) => {
    slideParts.push(placeGeo(new THREE.CylinderGeometry(0.0028, 0.0028, 0.003, 6), fx, 0.100, -0.0195, Math.PI / 2));
    slideParts.push(placeGeo(new THREE.CylinderGeometry(0.0028, 0.0028, 0.003, 6), fx, -0.067, -0.0175, Math.PI / 2));
  });
  [-0.156, 0.146].forEach((rx) => {
    [-0.042, 0.016, 0.074].forEach((ry) => {
      slideParts.push(placeGeo(new THREE.CylinderGeometry(0.0024, 0.0024, 0.003, 6), rx, ry, -0.0155, Math.PI / 2));
    });
  });

  // Also add bright aluminum screw-terminal tops & retention clamp caps on the grounded capacitors
  [-0.178, -0.255].forEach((cz) => {
    slideParts.push(placeGeo(new THREE.CylinderGeometry(0.020, 0.020, 0.005, 16), 0.172, -0.0135, cz));
  });

  const slideMerged = mergeGeometries(slideParts, false);
  slideParts.forEach((g) => g.dispose());
  if (slideMerged) {
    slideMerged.computeBoundingSphere();
    trackGeo(slideMerged);
    const slideMesh = new THREE.Mesh(slideMerged, slideMat);
    slideMesh.name = 'CPU_Drawer_Slides';
    root.add(slideMesh);
  }

  // --- 3. Vertical DEC KB11-C Hex-Height PCB Modules (exposed green edges + compact corner tabs) ---
  const cardCount = HEX_MODULE_IDS.length;
  const cardStartX = -0.194;
  const cardPitchX = 0.0206;
  const cardH = 0.178; // y ∈ [-0.102, +0.076]
  const cardD = 0.236; // z ∈ [-0.340, -0.104] (plugs straight into BACKPLANE_Z = -0.344!)
  const cardGeo = trackGeo(new THREE.BoxGeometry(0.0024, cardH, cardD));
  const cardInst = new THREE.InstancedMesh(cardGeo, pcbMat, cardCount);
  cardInst.name = 'CPU_Hex_Modules';

  // Compact molded DEC M-series magenta flip-chip ejector pull tabs at front & rear corners only,
  // leaving the real olive-green FR-4 PCB top edge exposed along the center of every module.
  const tabLen = 0.036;
  const tabH = 0.012;
  const tabFrontZ = -0.126; // z ∈ [-0.144, -0.108]
  const tabRearZ = -0.318; // z ∈ [-0.336, -0.300]
  const tabY = -0.013 + cardH / 2 + 0.004; // y ∈ [+0.074, +0.086] seating cleanly over PCB edge
  const handleGeo = trackGeo(new THREE.BoxGeometry(0.0085, tabH, tabLen));
  const handleInst = new THREE.InstancedMesh(handleGeo, handleMat, cardCount * 2);
  handleInst.name = 'CPU_Module_Handles';

  const dummy = new THREE.Object3D();

  for (let i = 0; i < cardCount; i++) {
    const cx = cardStartX + i * cardPitchX;
    // PCB card sitting cleanly on card-cage floor (-0.102) and plugging into backplane (-0.340)
    dummy.position.set(cx, -0.013, -0.222);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    cardInst.setMatrixAt(i, dummy.matrix);

    // Front corner ejector tab
    dummy.position.set(cx, tabY, tabFrontZ);
    dummy.updateMatrix();
    handleInst.setMatrixAt(i * 2, dummy.matrix);

    // Rear corner ejector tab
    dummy.position.set(cx, tabY, tabRearZ);
    dummy.updateMatrix();
    handleInst.setMatrixAt(i * 2 + 1, dummy.matrix);
  }
  cardInst.instanceMatrix.needsUpdate = true;
  cardInst.computeBoundingSphere();
  handleInst.instanceMatrix.needsUpdate = true;
  handleInst.computeBoundingSphere();
  root.add(cardInst, handleInst);

  // Single atlas strip stamping M8130..M8145 cleanly onto the front magenta pull tabs (1 draw call)
  const labelGeo = trackGeo(
    new THREE.PlaneGeometry(cardCount * cardPitchX, tabLen - 0.004),
  );
  labelGeo.rotateX(-Math.PI / 2);
  const labelStrip = new THREE.Mesh(labelGeo, labelMat);
  labelStrip.name = 'CPU_Module_Labels';
  labelStrip.position.set(
    cardStartX + ((cardCount - 1) * cardPitchX) / 2,
    tabY + tabH / 2 + 0.0006,
    tabFrontZ,
  );
  root.add(labelStrip);

  // --- 4. Wire-Wrap Backplane Plate (1 draw call) ---
  const backplaneGeo = trackGeo(new THREE.BoxGeometry(TRAY_HALF_W * 2 - 0.014, 0.184, 0.006));
  const backplaneMesh = new THREE.Mesh(backplaneGeo, backplaneMat);
  backplaneMesh.name = 'CPU_Backplane';
  backplaneMesh.position.set(0, -0.012, BACKPLANE_Z);
  root.add(backplaneMesh);

  // --- 5. Copper +5V / -15V Power Distribution Bus Bars (grounded to caps & backplane) ---
  const copperParts: THREE.BufferGeometry[] = [];
  // Vertical laminated copper bus strips strapped across the screw-terminal tops of the two grounded capacitors
  copperParts.push(placeGeo(new THREE.BoxGeometry(0.012, 0.004, 0.165), 0.160, -0.009, -0.242));
  copperParts.push(placeGeo(new THREE.BoxGeometry(0.012, 0.004, 0.165), 0.184, -0.009, -0.242));
  // Vertical copper riser bars dropping cleanly into the rear power bus cross-bar on the floor
  copperParts.push(placeGeo(new THREE.BoxGeometry(0.012, 0.082, 0.004), 0.160, -0.048, -0.324));
  copperParts.push(placeGeo(new THREE.BoxGeometry(0.012, 0.082, 0.004), 0.184, -0.048, -0.324));
  copperParts.push(placeGeo(new THREE.BoxGeometry(0.048, 0.006, 0.018), 0.172, -0.088, -0.324));
  // Heavy copper feed bars tapping across rear backplane power lugs (wire-wrap side)
  copperParts.push(placeGeo(new THREE.BoxGeometry(0.320, 0.010, 0.006), -0.020, -0.088, BACKPLANE_Z - 0.007));
  copperParts.push(placeGeo(new THREE.BoxGeometry(0.320, 0.010, 0.006), -0.020, -0.066, BACKPLANE_Z - 0.007));

  const copperMerged = mergeGeometries(copperParts, false);
  copperParts.forEach((g) => g.dispose());
  if (copperMerged) {
    copperMerged.computeBoundingSphere();
    trackGeo(copperMerged);
    root.add(new THREE.Mesh(copperMerged, copperMat));
  }

  // --- 6. Electrolytic Filter Capacitors (seated flush on tray floor y = -0.106) ---
  const capParts: THREE.BufferGeometry[] = [];
  [-0.178, -0.255].forEach((cz) => {
    // Tall computer-grade Sprague electrolytic can: y ∈ [-0.106, -0.016] (zero gap above floor!)
    capParts.push(placeGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.090, 16), 0.172, -0.061, cz));
  });
  const capMerged = mergeGeometries(capParts, false);
  capParts.forEach((g) => g.dispose());
  if (capMerged) {
    capMerged.computeBoundingSphere();
    trackGeo(capMerged);
    root.add(new THREE.Mesh(capMerged, capBlueMat));
  }

  // --- 7. Dark Hardware: Fan Rotors, Grounded Mounts, IDC Plugs, Choke, Console PCB ---
  const darkParts: THREE.BufferGeometry[] = [];
  // Rear cooling fan hubs inside the 3 fan housings
  [-0.132, -0.012, 0.108].forEach((fx) => {
    darkParts.push(placeGeo(new THREE.CylinderGeometry(0.041, 0.041, 0.028, 20), fx, -0.016, -0.421, Math.PI / 2));
  });
  // Rear console switch/lamp carrier PCB & light-shield plate framed inside the steel cross-rails
  darkParts.push(placeGeo(new THREE.BoxGeometry(0.396, 0.146, 0.008), 0, 0.015, -0.005));
  // Rear housing strip behind the 22 register + 7 control toggle switches (switchRowY = -0.087)
  darkParts.push(placeGeo(new THREE.BoxGeometry(0.396, 0.016, 0.014), 0, -0.087, -0.008));
  // Rear cylindrical bodies of keylock & rotary selector switches (aligned to Faceplate_Assembly y=+0.011)
  const FACEPLATE_OFFSET_Y = 0.011;
  const [keyX, keyY] = uvToFaceXY(FACE_KNOB_UV.keylock.u, FACE_KNOB_UV.keylock.v);
  darkParts.push(
    placeGeo(new THREE.CylinderGeometry(0.0065, 0.0065, 0.013, 14), keyX, keyY + FACEPLATE_OFFSET_Y, -0.0155, Math.PI / 2),
  );
  ([FACE_KNOB_UV.addrSelect, FACE_KNOB_UV.dataSelect] as const).forEach(({ u, v }) => {
    const [kx, ky] = uvToFaceXY(u, v);
    darkParts.push(
      placeGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.016, 16), kx, ky + FACEPLATE_OFFSET_Y, -0.017, Math.PI / 2),
    );
  });
  // Twin 40-pin horizontal Berg/IDC headers seated squarely on the rear carrier plate
  [-0.105, 0.095].forEach((hx) => {
    darkParts.push(placeGeo(new THREE.BoxGeometry(0.048, 0.012, 0.010), hx, -0.036, -0.014));
  });
  // Vertical 40-pin IDC sockets seated on front edges of M8136 (slot 6) and M8140 (slot 10)
  const ribbonTargetSlots = [
    { fromX: -0.105, slotIdx: 6, targetY: -0.032 }, // M8136 UBC
    { fromX: 0.095, slotIdx: 10, targetY: -0.026 }, // M8140 SDC
  ];
  ribbonTargetSlots.forEach(({ slotIdx, targetY }) => {
    const sx = cardStartX + slotIdx * cardPitchX;
    darkParts.push(placeGeo(new THREE.BoxGeometry(0.010, 0.048, 0.014), sx, targetY, -0.101));
  });
  // Base clamp rings securing the two filter capacitors directly to the tray floor
  [-0.178, -0.255].forEach((cz) => {
    darkParts.push(placeGeo(new THREE.CylinderGeometry(0.025, 0.026, 0.014, 16), 0.172, -0.099, cz));
  });
  // Insulator block supporting rear copper cross-bar flush on the floor (y ∈ [-0.106, -0.091])
  darkParts.push(placeGeo(new THREE.BoxGeometry(0.052, 0.015, 0.024), 0.172, -0.0985, -0.324));
  // Compact dark ferrite choke/regulator block resting flush on tray floor (y ∈ [-0.106, -0.042])
  darkParts.push(placeGeo(new THREE.BoxGeometry(0.056, 0.064, 0.050), 0.172, -0.074, -0.124));
  // KY11-LB console interface PCB resting cleanly on tray floor (y ∈ [-0.106, -0.098])
  darkParts.push(placeGeo(new THREE.BoxGeometry(0.365, 0.008, 0.072), -0.008, -0.102, -0.044));

  const darkMerged = mergeGeometries(darkParts, false);
  darkParts.forEach((g) => g.dispose());
  if (darkMerged) {
    darkMerged.computeBoundingSphere();
    trackGeo(darkMerged);
    root.add(new THREE.Mesh(darkMerged, darkMetalMat));
  }

  // --- 8. Twin Flat Gray Console Ribbon Cables with Smooth 90-Degree Twist into M8136/M8140 ---
  const ribbonParts: THREE.BufferGeometry[] = [];
  const smoothstep = (edge0: number, edge1: number, x: number): number => {
    const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const worldUp = new THREE.Vector3(0, 1, 0);
  const worldRight = new THREE.Vector3(1, 0, 0);

  ribbonTargetSlots.forEach(({ fromX, slotIdx, targetY }) => {
    const targetX = cardStartX + slotIdx * cardPitchX;
    // Curve stays cleanly in the open front wiring bay (z ∈ [-0.016, -0.096]), never piercing other PCBs
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(fromX, -0.036, -0.016),
      new THREE.Vector3(fromX, -0.036, -0.038),
      new THREE.Vector3(THREE.MathUtils.lerp(fromX, targetX, 0.45), THREE.MathUtils.lerp(-0.036, targetY, 0.45), -0.068),
      new THREE.Vector3(targetX, targetY, -0.082),
      new THREE.Vector3(targetX, targetY, -0.097),
    ]);
    const segs = 20;
    const ribHalfW = 0.022; // 44 mm authentic 40-pin ribbon width
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const side = new THREE.Vector3();
    const tangent = new THREE.Vector3();
    const p = new THREE.Vector3();

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      curve.getPointAt(t, p);
      curve.getTangentAt(t, tangent);
      // Smooth 90-degree twist from horizontal (width along +X) to vertical (width along +Y)
      const twist = smoothstep(0.12, 0.86, t) * (Math.PI / 2);
      side
        .copy(worldRight)
        .multiplyScalar(Math.cos(twist))
        .addScaledVector(worldUp, Math.sin(twist));
      // Keep ribbon width strictly perpendicular to local cable tangent so it never pinches
      side.addScaledVector(tangent, -side.dot(tangent)).normalize();

      positions.push(
        p.x - side.x * ribHalfW,
        p.y - side.y * ribHalfW,
        p.z - side.z * ribHalfW,
      );
      positions.push(
        p.x + side.x * ribHalfW,
        p.y + side.y * ribHalfW,
        p.z + side.z * ribHalfW,
      );
      uvs.push(0, t, 1, t);
      if (i < segs) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    ribbonParts.push(g.toNonIndexed());
    g.dispose();
  });

  const ribbonMerged = mergeGeometries(ribbonParts, false);
  ribbonParts.forEach((g) => g.dispose());
  if (ribbonMerged) {
    ribbonMerged.computeBoundingSphere();
    trackGeo(ribbonMerged);
    root.add(new THREE.Mesh(ribbonMerged, ribbonMat));
  }

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  };

  return { root, dispose };
}
