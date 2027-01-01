import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { DESK_HEIGHT, LAYOUT, ROOM_PROPS } from './roomLayout';
import type { RoomPropsState } from './roomLayout';
import { batchStaticSubtree } from './staticBatching';
import type { LightingMode } from './views/types';

/**
 * Procedural "living details" of the computer room. The Night Shift room ships
 * no external assets (its shell is a binary vertex soup), so the venetian
 * blinds, operator chairs, electrical cabinets, fire extinguisher and magnetic
 * tape shelves are rebuilt from primitives on the shared ROOM_PROPS anchors.
 */
export interface RoomPropsApi {
  /** Root group with one named sub-group per detail family. */
  group: THREE.Group;
  /** Shows or hides each detail family from the room dock toggles. */
  setVisible: (state: RoomPropsState) => void;
  /** Retunes the self-lit glazing and the striped blind light for the mode. */
  applyLighting: (mode: LightingMode) => void;
  /** Advances animated exterior details such as night tower beacons. */
  step: (dt: number) => void;
  dispose: () => void;
}

/** Sub-group names, shared with the regression tests. */
export const ROOM_PROP_GROUP_NAMES: Record<keyof RoomPropsState, string> = {
  blinds: 'RoomPropsBlinds',
  chairs: 'RoomPropsChairs',
  cabinets: 'RoomPropsCabinets',
  extinguisher: 'RoomPropsExtinguisher',
  tapeShelves: 'RoomPropsTapeShelves',
  deskItems: 'RoomPropsDeskItems',
};

// Finishes from the Night Shift room-meta.json palette (linear base colours
// converted to sRGB hex, the same conversion deskGeometry.ts uses).
const VENETIAN_LINEN = 0xc9ccbe;
const GLAZING_NORTH = 0xcbefff;
const REEL_CASE_COBALT = 0x285d8f;
const RED_OXIDE_ENAMEL = 0x9b3226;
const EQUIPMENT_GRAY = 0x71767a;
const TASK_DESK_OLIVE_GRAY = 0x767c70;
const PETROL_ENAMEL = 0x21606a;
const MANILA = 0xd5b674;
// Operator chair finishes, measured on the Night Shift scan.
const BURNT_ORANGE_VINYL = 0xc54d21;
const BRUSHED_ALUMINIUM = 0xb9c0c1;
const BRIGHT_NICKEL = 0xdfe6e8;
const VULCANIZED_RUBBER = 0x252428;
const GUNMETAL = 0x666267;
// Cabinet and tape library finishes, also lifted from room-meta.json: the
// "Operations / Files & bulletin board" and "Tape library / Bay 1..3" batches
// dress their steel in these paints.
const GRAPHITE_POLYMER = 0x454447;
const SATIN_MUSHROOM = 0xa59e8e;
const CELADON = 0x86ae9e;
const AUBERGINE = 0x562342;
const CLARET = 0x8c1239;
const OCHRE_ENAMEL = 0xf2ac39;
const TANGERINE_ENAMEL = 0xee611f;
const CLASSIC_PUTTY = 0xdbd4bc;
const SCREEN_PRINT_LINEN = 0xfff4df;
const VENTILATION_SHADOW = 0x0a0a0d;

/** Pre-fragment backrest bend: panels curve ~5 cm toward the seated operator. */
const BACKREST_BEND = 0.05;

/** Shortener for the named MeshStandardMaterials the room props are made of. */
function finishMaterial(
  name: string,
  color: number,
  roughness: number,
  metalness = 0,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ name, color, roughness, metalness });
}

/** Emissive intensities of the self-lit parts in each lighting mode. */
const GLAZING_GLOW = { studio: 1.15, night: 0.2 } as const;
const BLINDS_GLOW = { studio: 0.55, night: 0.085 } as const;

interface TowerBeacon {
  coreMat: THREE.MeshBasicMaterial;
  haloMat: THREE.MeshBasicMaterial;
  haloMesh: THREE.Mesh;
  baseHaloScale: number;
  kind: 'strobe' | 'pulse' | 'deck';
  phase: number;
  peakOpacity: number;
}

interface BlindsWindowRig {
  group: THREE.Group;
  windowLights: THREE.SpotLight[];
  patchMat: THREE.MeshBasicMaterial;
  shaftMat: THREE.MeshBasicMaterial;
  towerGlazingMat: THREE.MeshStandardMaterial;
  nightOverlayMeshes: THREE.Mesh[];
  nightBeaconGroups: THREE.Group[];
  beacons: TowerBeacon[];
}

/**
 * Horizontal venetian slat texture carrying a subtle brushed paint gradient so
 * the 3D slats read smoothly from close range while keeping the emissive map
 * contract used by the lighting mode tests.
 */
function createBlindsSlatTexture(): THREE.CanvasTexture {
  const width = 64;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#d8dacd';
  ctx.fillRect(0, 0, width, height);

  // Subtle highlight along the front edge of each tilted slat.
  ctx.fillStyle = 'rgba(255,252,240,0.42)';
  ctx.fillRect(0, 0, width, height * 0.24);
  ctx.fillStyle = 'rgba(84,92,86,0.22)';
  ctx.fillRect(0, height * 0.78, width, height * 0.22);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

interface SkylineBuilding {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Optional rooftop penthouse/bulkhead: [relX, relW, height] */
  penthouse?: readonly [number, number, number];
  /** Optional thin rooftop antenna: [relX, height] */
  antenna?: readonly [number, number];
  /** Optional stepped upper setback: [relX, relW, height] */
  step?: readonly [number, number, number];
  /** Whether to draw a vertical lit stairwell column at night. */
  stairwell?: number;
}

interface SkylineChimney {
  /** Center X in 0..1 UV */
  x: number;
  /** Top Y in 0..1 UV */
  yTop: number;
  /** Bottom Y in 0..1 UV */
  yBot: number;
  /** Half-width at top and bottom in 0..1 UV */
  halfTop: number;
  halfBot: number;
  /** Draw red/white aviation stripes near the top */
  striped?: boolean;
  /** Subtle drifting smoke/steam plume */
  plume?: boolean;
}

interface SkylineMast {
  /** Center X in 0..1 UV */
  x: number;
  /** Apex Y in 0..1 UV */
  yTop: number;
  /** Base Y in 0..1 UV */
  yBot: number;
  /** Half-width at base in 0..1 UV */
  halfBase: number;
}

interface SkylineScene {
  far: ReadonlyArray<readonly [number, number, number, number]>;
  mid: ReadonlyArray<SkylineBuilding>;
  fore: ReadonlyArray<SkylineBuilding>;
  chimneys: ReadonlyArray<SkylineChimney>;
  masts: ReadonlyArray<SkylineMast>;
}

const STANDARD_SKYLINE: SkylineScene = {
  far: [
    [0.0, 0.80, 0.10, 0.20],
    [0.11, 0.74, 0.08, 0.26],
    [0.20, 0.79, 0.12, 0.21],
    [0.34, 0.71, 0.07, 0.29],
    [0.43, 0.78, 0.14, 0.22],
    [0.59, 0.73, 0.09, 0.27],
    [0.70, 0.77, 0.12, 0.23],
    [0.83, 0.72, 0.08, 0.28],
    [0.92, 0.79, 0.08, 0.21],
  ],
  mid: [
    { x: 0.0, y: 0.82, w: 0.11, h: 0.18, penthouse: [0.22, 0.34, 0.014], stairwell: 0.48 },
    { x: 0.12, y: 0.76, w: 0.085, h: 0.24, step: [0.16, 0.68, 0.024], antenna: [0.52, 0.045], stairwell: 0.5 },
    { x: 0.22, y: 0.84, w: 0.135, h: 0.16, penthouse: [0.6, 0.24, 0.012] },
    { x: 0.37, y: 0.79, w: 0.095, h: 0.21, penthouse: [0.3, 0.35, 0.016], stairwell: 0.46 },
    { x: 0.49, y: 0.83, w: 0.13, h: 0.17, step: [0.12, 0.42, 0.018] },
    { x: 0.64, y: 0.75, w: 0.08, h: 0.25, penthouse: [0.25, 0.48, 0.015], antenna: [0.68, 0.038], stairwell: 0.52 },
    { x: 0.74, y: 0.84, w: 0.105, h: 0.16, penthouse: [0.18, 0.3, 0.011] },
    { x: 0.86, y: 0.78, w: 0.095, h: 0.22, step: [0.18, 0.62, 0.02], stairwell: 0.48 },
  ],
  fore: [
    { x: 0.0, y: 0.90, w: 0.16, h: 0.10, penthouse: [0.16, 0.24, 0.012] },
    { x: 0.17, y: 0.88, w: 0.14, h: 0.12, penthouse: [0.54, 0.22, 0.011], stairwell: 0.32 },
    { x: 0.33, y: 0.915, w: 0.17, h: 0.085, penthouse: [0.34, 0.18, 0.010] },
    { x: 0.52, y: 0.89, w: 0.15, h: 0.11, penthouse: [0.62, 0.2, 0.012], stairwell: 0.65 },
    { x: 0.69, y: 0.91, w: 0.16, h: 0.09, penthouse: [0.2, 0.26, 0.011] },
    { x: 0.86, y: 0.885, w: 0.14, h: 0.115, penthouse: [0.46, 0.24, 0.012] },
  ],
  chimneys: [
    { x: 0.295, yTop: 0.655, yBot: 0.91, halfTop: 0.006, halfBot: 0.015, striped: true, plume: true },
    { x: 0.79, yTop: 0.715, yBot: 0.91, halfTop: 0.0045, halfBot: 0.011, striped: true },
  ],
  masts: [
    { x: 0.555, yTop: 0.68, yBot: 0.89, halfBase: 0.012 },
  ],
};

const TOWER_SKYLINE: SkylineScene = {
  far: [
    [0.0, 0.79, 0.11, 0.21],
    [0.12, 0.74, 0.08, 0.26],
    [0.21, 0.80, 0.13, 0.20],
    [0.36, 0.75, 0.09, 0.25],
    [0.46, 0.80, 0.11, 0.20],
    // Keep right horizon (0.65..0.80) slightly lower so the TV tower base stays crisp.
    [0.58, 0.78, 0.07, 0.22],
    [0.80, 0.76, 0.09, 0.24],
    [0.90, 0.79, 0.10, 0.21],
  ],
  mid: [
    { x: 0.0, y: 0.83, w: 0.11, h: 0.17, penthouse: [0.25, 0.34, 0.013], stairwell: 0.5 },
    { x: 0.12, y: 0.75, w: 0.085, h: 0.25, step: [0.18, 0.64, 0.022], antenna: [0.5, 0.04], stairwell: 0.48 },
    { x: 0.22, y: 0.85, w: 0.12, h: 0.15, penthouse: [0.58, 0.24, 0.011] },
    { x: 0.36, y: 0.78, w: 0.09, h: 0.22, penthouse: [0.28, 0.42, 0.015], stairwell: 0.5 },
    { x: 0.47, y: 0.84, w: 0.115, h: 0.16, penthouse: [0.18, 0.32, 0.012] },
    { x: 0.60, y: 0.86, w: 0.075, h: 0.14 },
    { x: 0.76, y: 0.85, w: 0.075, h: 0.15 },
    { x: 0.84, y: 0.77, w: 0.085, h: 0.23, step: [0.15, 0.66, 0.02], antenna: [0.52, 0.042], stairwell: 0.5 },
    { x: 0.93, y: 0.84, w: 0.07, h: 0.16 },
  ],
  fore: [
    { x: 0.0, y: 0.905, w: 0.15, h: 0.095, penthouse: [0.24, 0.22, 0.010] },
    { x: 0.16, y: 0.885, w: 0.15, h: 0.115, penthouse: [0.6, 0.2, 0.011], stairwell: 0.38 },
    { x: 0.33, y: 0.91, w: 0.16, h: 0.09 },
    { x: 0.50, y: 0.89, w: 0.14, h: 0.11, penthouse: [0.3, 0.28, 0.012] },
    { x: 0.65, y: 0.915, w: 0.16, h: 0.085 },
    { x: 0.82, y: 0.89, w: 0.18, h: 0.11, penthouse: [0.42, 0.22, 0.012], stairwell: 0.6 },
  ],
  chimneys: [
    { x: 0.31, yTop: 0.67, yBot: 0.91, halfTop: 0.0055, halfBot: 0.0135, striped: true, plume: true },
  ],
  masts: [
    { x: 0.535, yTop: 0.695, yBot: 0.89, halfBase: 0.011 },
  ],
};

/** Layered atmospheric colors: far hazy silhouettes -> mid slate -> dark foreground roofs. */
const SKYLINE_FAR_COLOR = '#93a7bb';
const SKYLINE_MID_COLOR = '#687d94';
const SKYLINE_FORE_COLOR = '#46586c';

function paintWindowSkyGradient(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  if (typeof ctx.createLinearGradient === 'function') {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, '#6a97c7');
    grad.addColorStop(0.55, '#a8d1ef');
    grad.addColorStop(0.84, '#e7f1fa');
    grad.addColorStop(1, '#c8d6e4');
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = '#b6dbf5';
  }
  ctx.fillRect(0, 0, width, height);
}

function paintWindowHorizonHaze(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  if (typeof ctx.createLinearGradient !== 'function') return;
  const haze = ctx.createLinearGradient(0, height * 0.60, 0, height);
  haze.addColorStop(0, 'rgba(218, 232, 246, 0.0)');
  haze.addColorStop(1, 'rgba(208, 224, 240, 0.30)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, height * 0.60, width, height * 0.40);
}

function paintSkylineLayers(
  ctx: CanvasRenderingContext2D,
  scene: SkylineScene,
  width: number,
  height: number,
): void {
  // 1) Far hazy silhouettes (aerial perspective).
  ctx.fillStyle = SKYLINE_FAR_COLOR;
  for (const [x, y, w, h] of scene.far) {
    ctx.fillRect(x * width, y * height, w * width, h * height);
  }

  // Subtle mist separator between far and mid planes.
  if (typeof ctx.createLinearGradient === 'function') {
    const mist = ctx.createLinearGradient(0, height * 0.72, 0, height * 0.94);
    mist.addColorStop(0, 'rgba(206, 222, 238, 0.0)');
    mist.addColorStop(1, 'rgba(206, 222, 238, 0.24)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, height * 0.72, width, height * 0.22);
  }

  // 2) Tapered industrial boiler-house chimneys behind foreground roofs.
  for (const ch of scene.chimneys) {
    const cx = ch.x * width;
    const yt = ch.yTop * height;
    const yb = ch.yBot * height;
    const ht = ch.halfTop * width;
    const hb = ch.halfBot * width;

    // Gentle drifting steam/smoke plume before the flue rim.
    if (ch.plume && typeof ctx.createRadialGradient === 'function') {
      for (let i = 0; i < 6; i += 1) {
        const px = cx + i * width * 0.015 + width * 0.004;
        const py = yt - i * height * 0.008 - height * 0.004;
        const r = width * (0.011 + i * 0.0085);
        const pg = ctx.createRadialGradient(px, py, 0, px, py, r);
        pg.addColorStop(0, `rgba(222, 230, 238, ${(0.34 * (1 - i * 0.14)).toFixed(3)})`);
        pg.addColorStop(1, 'rgba(222, 230, 238, 0)');
        ctx.fillStyle = pg;
        ctx.fillRect(px - r, py - r, r * 2, r * 2);
      }
    }

    ctx.fillStyle = '#5c6f82';
    ctx.beginPath();
    ctx.moveTo(cx - ht, yt);
    ctx.lineTo(cx + ht, yt);
    ctx.lineTo(cx + hb, yb);
    ctx.lineTo(cx - hb, yb);
    ctx.closePath?.();
    ctx.fill();

    // Red-and-white aviation warning bands near the crown.
    if (ch.striped) {
      const chH = yb - yt;
      const bands = 4;
      for (let b = 0; b < bands; b += 1) {
        const t0 = b * 0.085;
        const t1 = t0 + 0.06;
        const y0 = yt + chH * t0;
        const y1 = yt + chH * t1;
        const w0 = ht + (hb - ht) * t0;
        const w1 = ht + (hb - ht) * t1;
        ctx.fillStyle = b % 2 === 0 ? 'rgba(176, 62, 54, 0.78)' : 'rgba(226, 228, 224, 0.72)';
        ctx.beginPath();
        ctx.moveTo(cx - w0, y0);
        ctx.lineTo(cx + w0, y0);
        ctx.lineTo(cx + w1, y1);
        ctx.lineTo(cx - w1, y1);
        ctx.closePath?.();
        ctx.fill();
      }
    }
    // Sunlit left edge highlight on concrete stack.
    ctx.fillStyle = 'rgba(218, 232, 246, 0.16)';
    ctx.fillRect(cx - ht, yt, Math.max(1, ht * 0.45), yb - yt);
  }

  // 3) Thin lattice radio/relay masts.
  for (const m of scene.masts) {
    const cx = m.x * width;
    const yt = m.yTop * height;
    const yb = m.yBot * height;
    const hb = m.halfBase * width;
    const ht = Math.max(1, hb * 0.14);

    ctx.strokeStyle = 'rgba(68, 86, 106, 0.85)';
    ctx.lineWidth = Math.max(1, width * 0.0016);
    ctx.beginPath();
    ctx.moveTo(cx - ht, yt);
    ctx.lineTo(cx - hb, yb);
    ctx.moveTo(cx + ht, yt);
    ctx.lineTo(cx + hb, yb);
    ctx.stroke();

    // Horizontal rings & X-bracing.
    const tiers = 7;
    ctx.lineWidth = Math.max(0.8, width * 0.001);
    ctx.beginPath();
    for (let i = 0; i < tiers; i += 1) {
      const f0 = i / tiers;
      const f1 = (i + 1) / tiers;
      const y0 = yt + (yb - yt) * f0;
      const y1 = yt + (yb - yt) * f1;
      const w0 = ht + (hb - ht) * f0;
      const w1 = ht + (hb - ht) * f1;
      ctx.moveTo(cx - w0, y0);
      ctx.lineTo(cx + w0, y0);
      ctx.moveTo(cx - w0, y0);
      ctx.lineTo(cx + w1, y1);
      ctx.moveTo(cx + w0, y0);
      ctx.lineTo(cx - w1, y1);
    }
    ctx.stroke();

    // Top dipole spire.
    ctx.fillStyle = 'rgba(68, 86, 106, 0.9)';
    ctx.fillRect(cx - 1, yt - height * 0.028, 2, height * 0.028);
  }

  // Helper to paint buildings with roof details and optional subtle rim highlight.
  const drawBuildingSet = (list: ReadonlyArray<SkylineBuilding>, fill: string, edgeAlpha: number) => {
    for (const b of list) {
      const bx = b.x * width;
      const by = b.y * height;
      const bw = b.w * width;
      const bh = b.h * height;
      ctx.fillStyle = fill;
      ctx.fillRect(bx, by, bw, bh);

      if (b.step) {
        const [rx, rw, rh] = b.step;
        ctx.fillRect(bx + rx * bw, by - rh * height, rw * bw, rh * height + 1);
      }
      if (b.penthouse) {
        const [rx, rw, rh] = b.penthouse;
        const baseY = b.step ? by - b.step[2] * height : by;
        ctx.fillRect(bx + rx * bw, baseY - rh * height, rw * bw, rh * height + 1);
      }
      if (b.antenna) {
        const [rx, ah] = b.antenna;
        const ax = bx + rx * bw;
        const baseY = b.step ? by - b.step[2] * height : by;
        ctx.fillRect(ax - 1, baseY - ah * height, 2, ah * height);
      }
      // Subtle parapet roof-line catch light.
      ctx.fillStyle = `rgba(218, 232, 246, ${edgeAlpha.toFixed(3)})`;
      ctx.fillRect(bx, by, bw, Math.max(1.5, height * 0.0022));
    }
  };

  drawBuildingSet(scene.mid, SKYLINE_MID_COLOR, 0.14);
  drawBuildingSet(scene.fore, SKYLINE_FORE_COLOR, 0.09);
}

/** Procedural exterior sky & layered horizon visible behind the blinds. */
function createWindowSkyTexture(): THREE.CanvasTexture {
  const width = 1024;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  paintWindowSkyGradient(ctx, width, height);
  paintWindowHorizonHaze(ctx, width, height);
  paintSkylineLayers(ctx, STANDARD_SKYLINE, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Transparent additive overlay texture painting lit apartment/office window grids,
 * stairwell strips, subtle warm street haze, and static red obstruction lights on
 * distant chimneys and masts for night mode.
 */
function createSkylineWindowsOverlayTexture(
  scene: SkylineScene,
  seedInit: number,
): THREE.CanvasTexture {
  const width = 1024;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect?.(0, 0, width, height);
  if (typeof ctx.clearRect !== 'function') {
    ctx.fillStyle = 'rgba(0,0,0,0)';
    ctx.fillRect(0, 0, width, height);
  }

  let seed = seedInit >>> 0;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const palette = [
    'rgba(255, 224, 152, 0.94)',
    'rgba(255, 240, 198, 0.88)',
    'rgba(255, 196, 114, 0.80)',
    'rgba(188, 222, 255, 0.72)',
  ];

  // Subtle sodium-amber city glow along the lower street horizon.
  if (typeof ctx.createLinearGradient === 'function') {
    const glow = ctx.createLinearGradient(0, height * 0.84, 0, height);
    glow.addColorStop(0, 'rgba(255, 168, 86, 0.0)');
    glow.addColorStop(1, 'rgba(255, 156, 72, 0.22)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, height * 0.84, width, height * 0.16);
  }

  const paintLitBuilding = (
    list: ReadonlyArray<SkylineBuilding>,
    stepX: number,
    stepY: number,
    winW: number,
    winH: number,
    alphaMul: number,
  ) => {
    for (const b of list) {
      const x0 = b.x * width + 8;
      const x1 = (b.x + b.w) * width - 8;
      const y0 = b.y * height + 10;
      const y1 = (b.y + b.h) * height - 6;

      // Vertical lit stairwell strip.
      if (b.stairwell !== undefined) {
        const sx = (b.x + b.w * b.stairwell) * width;
        ctx.fillStyle = `rgba(255, 228, 174, ${(0.52 * alphaMul).toFixed(3)})`;
        for (let y = y0; y + winH + 2 < y1; y += stepY * 1.15) {
          ctx.fillRect(sx - winW * 0.35, y, winW * 0.7, winH * 1.15);
        }
      }

      for (let y = y0; y + winH < y1; y += stepY) {
        const floorChance = (0.20 + rand() * 0.28) * alphaMul;
        for (let x = x0; x + winW < x1; x += stepX) {
          if (rand() > floorChance) continue;
          ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
          ctx.fillRect(x, y, winW * (0.85 + rand() * 0.35), winH);
        }
      }
    }
  };

  // Faint sparse distant specks on the far layer for depth.
  for (const [fx, fy, fw, fh] of scene.far) {
    const x0 = fx * width + 10;
    const x1 = (fx + fw) * width - 10;
    const y0 = fy * height + 12;
    const y1 = (fy + fh) * height - 10;
    for (let y = y0; y < y1; y += 18) {
      for (let x = x0; x < x1; x += 20) {
        if (rand() > 0.16) continue;
        ctx.fillStyle = 'rgba(255, 224, 168, 0.34)';
        ctx.fillRect(x, y, 4, 4);
      }
    }
  }

  paintLitBuilding(scene.mid, 14, 14, 5.5, 5.5, 0.92);
  paintLitBuilding(scene.fore, 18, 16, 7.5, 6.5, 1.0);

  // Static red obstruction lights painted directly onto chimneys and lattice masts
  // (zero extra meshes or per-frame animation overhead).
  const paintStaticRedLight = (cx: number, cy: number, radius: number) => {
    if (typeof ctx.createRadialGradient === 'function') {
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      grad.addColorStop(0.0, 'rgba(255, 220, 210, 0.95)');
      grad.addColorStop(0.22, 'rgba(255, 56, 40, 0.85)');
      grad.addColorStop(0.55, 'rgba(255, 26, 18, 0.24)');
      grad.addColorStop(1.0, 'rgba(255, 16, 12, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    } else {
      ctx.fillStyle = 'rgba(255, 56, 40, 0.9)';
      ctx.fillRect(cx - 2, cy - 2, 4, 4);
    }
  };

  for (const ch of scene.chimneys) {
    const cx = ch.x * width;
    const yt = ch.yTop * height;
    const ht = ch.halfTop * width;
    paintStaticRedLight(cx - ht, yt + 2, 12);
    paintStaticRedLight(cx + ht, yt + 2, 12);
  }
  for (const m of scene.masts) {
    const cx = m.x * width;
    paintStaticRedLight(cx, (m.yTop - 0.028) * height, 14);
    paintStaticRedLight(cx, (m.yTop + (m.yBot - m.yTop) * 0.35) * height, 10);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Exterior sky backdrop for the right north window featuring a distant
 * Ostankino-style broadcast TV tower positioned inside the right glass pane
 * (x = 0.72) so the center vertical mullion never splits its silhouette.
 */
const TOWER_UV_X = 0.72;

function createWindowTowerSkyTexture(): THREE.CanvasTexture {
  const width = 1024;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  paintWindowSkyGradient(ctx, width, height);

  // Distant TV tower drawn BEFORE the horizon haze and foreground skyline so
  // aerial perspective softens it behind the buildings on the far horizon.
  const cx = TOWER_UV_X * width;
  const towerColor = 'rgba(74, 96, 122, 0.44)';
  const latticeColor = 'rgba(74, 96, 122, 0.36)';
  ctx.fillStyle = towerColor;
  ctx.strokeStyle = latticeColor;

  const drawTrapezoid = (yTop: number, halfTop: number, yBot: number, halfBot: number) => {
    ctx.beginPath();
    ctx.moveTo(cx - halfTop, yTop * height);
    ctx.lineTo(cx + halfTop, yTop * height);
    ctx.lineTo(cx + halfBot, yBot * height);
    ctx.lineTo(cx - halfBot, yBot * height);
    ctx.fill();
  };

  // Flared skirt legs and tapered shaft reaching down behind the horizon line.
  drawTrapezoid(0.73, 0.016 * width, 0.96, 0.052 * width);
  drawTrapezoid(0.54, 0.0115 * width, 0.73, 0.017 * width);
  drawTrapezoid(0.36, 0.008 * width, 0.54, 0.0115 * width);

  // Subtle vertical highlight on the sunlit edge of the concrete shaft.
  ctx.fillStyle = 'rgba(218, 232, 246, 0.22)';
  ctx.fillRect(cx - 0.0065 * width, 0.36 * height, 0.0028 * width, 0.37 * height);

  ctx.fillStyle = towerColor;
  // Main cantilevered observation deck & lower equipment collar.
  drawTrapezoid(0.495, 0.042 * width, 0.514, 0.046 * width);
  drawTrapezoid(0.514, 0.046 * width, 0.532, 0.02 * width);
  ctx.fillRect(cx - 0.034 * width, 0.483 * height, 0.068 * width, 0.012 * height);
  // Secondary upper broadcast pod.
  drawTrapezoid(0.415, 0.024 * width, 0.431, 0.026 * width);
  drawTrapezoid(0.431, 0.026 * width, 0.443, 0.012 * width);

  // Fine upper lattice section (y = 0.265..0.36) with horizontal rings.
  drawTrapezoid(0.265, 0.003 * width, 0.36, 0.008 * width);
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 4; i += 1) {
    const ry = 0.28 + i * 0.022;
    const rw = (0.0038 + i * 0.0019) * width;
    ctx.beginPath();
    ctx.moveTo(cx - rw * 1.4, ry * height);
    ctx.lineTo(cx + rw * 1.4, ry * height);
    ctx.stroke();
  }

  // Slender antenna spire rising from 0.265 up to 0.14 with tiny dipole arms.
  drawTrapezoid(0.14, 0.0012 * width, 0.265, 0.0032 * width);
  ctx.fillRect(cx - 0.01 * width, 0.242 * height, 0.02 * width, 0.004 * height);
  ctx.fillRect(cx - 0.0085 * width, 0.195 * height, 0.017 * width, 0.003 * height);

  paintWindowHorizonHaze(ctx, width, height);
  paintSkylineLayers(ctx, TOWER_SKYLINE, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** Tiny soft radial glow sprite texture for the red aviation obstruction beacons. */
function createBeaconGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx && typeof ctx.createRadialGradient === 'function') {
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(255, 220, 210, 1.0)');
    grad.addColorStop(0.18, 'rgba(255, 68, 52, 0.92)');
    grad.addColorStop(0.5, 'rgba(255, 28, 20, 0.28)');
    grad.addColorStop(0.92, 'rgba(255, 16, 12, 0.0)');
    grad.addColorStop(1.0, 'rgba(255, 16, 12, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  } else if (ctx) {
    ctx.fillStyle = '#ff3828';
    ctx.fillRect(half - 8, half - 8, 16, 16);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Soft perspective-feathered slatted light patch cast onto the raised floor in
 * front of each window, broken down the center by the window mullion.
 */
function createWindowFloorProjectionTexture(): THREE.CanvasTexture {
  const width = 256;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect?.(0, 0, width, height);
  if (typeof ctx.clearRect !== 'function') {
    ctx.fillStyle = 'rgba(0,0,0,0)';
    ctx.fillRect(0, 0, width, height);
  }

  const slats = 14;
  const band = (height * 0.82) / slats;
  for (let i = 0; i < slats; i += 1) {
    const t = i / slats;
    const y = 18 + i * band;
    // Fade smoothly as the light travels further into the room.
    const alpha = Math.max(0, 0.55 * (1 - t * 0.78));
    ctx.fillStyle = `rgba(218, 236, 255, ${alpha.toFixed(3)})`;
    // Left pane stripe
    ctx.fillRect(28, y, width / 2 - 36, band * 0.54);
    // Right pane stripe
    ctx.fillRect(width / 2 + 8, y, width / 2 - 36, band * 0.54);
  }

  // Open bottom strip under the blinds casts a wider soft pool closest to the window.
  if (typeof ctx.createLinearGradient === 'function') {
    const pool = ctx.createLinearGradient(0, 0, 0, height * 0.42);
    pool.addColorStop(0, 'rgba(225, 240, 255, 0.42)');
    pool.addColorStop(1, 'rgba(225, 240, 255, 0)');
    ctx.fillStyle = pool;
    ctx.fillRect(22, 6, width - 44, height * 0.4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** Soft translucent haze sheet showing daylight/moonlight entering through the blinds. */
function createWindowShaftTexture(): THREE.CanvasTexture {
  const width = 128;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  if (typeof ctx.createLinearGradient === 'function') {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, 'rgba(220, 238, 255, 0.45)');
    grad.addColorStop(0.55, 'rgba(195, 224, 255, 0.16)');
    grad.addColorStop(1, 'rgba(180, 215, 255, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.fillStyle = 'rgba(210, 232, 255, 0.25)';
    ctx.fillRect(0, 0, width, height);
  }

  // Subtle vertical streaks matching the blind louver gaps.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  for (let i = 0; i < 6; i += 1) {
    ctx.fillRect(10 + i * 20, 0, 4, height * 0.72);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Architectural computer-room windows with deep recessed aluminum casings,
 * protruding sills, structural mullions, sky/night gradient glazing, 3D tilted
 * venetian blind slats, lift cords and real inward-angled window SpotLights
 * plus soft slatted light projections onto the raised floor.
 */
function buildBlindsWindowsRig(isSoftwareGl: boolean): BlindsWindowRig {
  const group = new THREE.Group();
  group.name = ROOM_PROP_GROUP_NAMES.blinds;

  const slatTex = createBlindsSlatTexture();
  const skyTex = createWindowSkyTexture();
  const towerSkyTex = createWindowTowerSkyTexture();
  const standardWindowsTex = createSkylineWindowsOverlayTexture(STANDARD_SKYLINE, 104729);
  const towerWindowsTex = createSkylineWindowsOverlayTexture(TOWER_SKYLINE, 224737);
  const beaconGlowTex = createBeaconGlowTexture();
  const floorPatchTex = createWindowFloorProjectionTexture();
  const shaftTex = createWindowShaftTexture();

  const standardWindowsMat = new THREE.MeshBasicMaterial({
    name: 'Prop_Skyline_Windows_Night',
    map: standardWindowsTex,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const towerWindowsMat = new THREE.MeshBasicMaterial({
    name: 'Prop_Skyline_Windows_Tower_Night',
    map: towerWindowsTex,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const frameMat = finishMaterial('Prop_Window_Frame', 0x5c636b, 0.42, 0.55);
  const sillMat = finishMaterial('Prop_Window_Sill', 0x7c848c, 0.36, 0.52);
  const headrailMat = finishMaterial('Prop_Window_Headrail', 0xa6aaa0, 0.42, 0.38);
  const cordMat = finishMaterial('Prop_Window_Cord', 0xd8d8cc, 0.75, 0);
  const glazingMat = new THREE.MeshStandardMaterial({
    name: 'Prop_Glazing_North',
    map: skyTex,
    emissiveMap: skyTex,
    color: GLAZING_NORTH,
    emissive: new THREE.Color(GLAZING_NORTH),
    emissiveIntensity: GLAZING_GLOW.studio,
    roughness: 0.28,
    metalness: 0.04,
  });
  const towerGlazingMat = new THREE.MeshStandardMaterial({
    name: 'Prop_Glazing_Tower',
    map: towerSkyTex,
    emissiveMap: towerSkyTex,
    color: GLAZING_NORTH,
    emissive: new THREE.Color(GLAZING_NORTH),
    emissiveIntensity: GLAZING_GLOW.studio,
    roughness: 0.28,
    metalness: 0.04,
  });
  const slatMat = new THREE.MeshStandardMaterial({
    name: 'Prop_Venetian_Linen',
    map: slatTex,
    emissiveMap: slatTex,
    color: VENETIAN_LINEN,
    emissive: new THREE.Color(0xfff2d0),
    emissiveIntensity: BLINDS_GLOW.studio,
    roughness: 0.42,
    metalness: 0.25,
  });
  const patchMat = new THREE.MeshBasicMaterial({
    name: 'Prop_Window_FloorPatch',
    map: floorPatchTex,
    color: new THREE.Color(0xcce6ff),
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const shaftMat = new THREE.MeshBasicMaterial({
    name: 'Prop_Window_LightShaft',
    map: shaftTex,
    color: new THREE.Color(0xc2e2ff),
    transparent: true,
    opacity: 0.09,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });

  const windowLights: THREE.SpotLight[] = [];
  const nightOverlayMeshes: THREE.Mesh[] = [];
  const nightBeaconGroups: THREE.Group[] = [];
  const beacons: TowerBeacon[] = [];
  const noopRaycast = () => {};
  const sharedCoreGeo = new THREE.CircleGeometry(0.0085, 10);
  const sharedRoofCoreGeo = new THREE.CircleGeometry(0.006, 8);
  const sharedHaloGeo = new THREE.PlaneGeometry(0.11, 0.11);

  type BeaconSpec = {
    u: number;
    v: number;
    color: number;
    haloScale: number;
    kind: TowerBeacon['kind'];
    phase: number;
    peakOpacity: number;
    small?: boolean;
  };
  const appendBeacons = (target: THREE.Group, w: number, h: number, specs: ReadonlyArray<BeaconSpec>) => {
    for (const spec of specs) {
      const bx = (spec.u - 0.5) * w;
      const by = (0.5 - spec.v) * h;
      const coreMat = new THREE.MeshBasicMaterial({
        name: spec.small ? 'Prop_RoofBeacon_Core' : 'Prop_TowerBeacon_Core',
        color: spec.color,
        transparent: true,
        opacity: spec.peakOpacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const haloMat = new THREE.MeshBasicMaterial({
        name: spec.small ? 'Prop_RoofBeacon_Halo' : 'Prop_TowerBeacon_Halo',
        map: beaconGlowTex,
        color: spec.color,
        transparent: true,
        opacity: spec.peakOpacity * 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const coreMesh = new THREE.Mesh(spec.small ? sharedRoofCoreGeo : sharedCoreGeo, coreMat);
      coreMesh.name = spec.small ? 'RoofBeaconCore' : 'TowerBeaconCore';
      coreMesh.position.set(bx, by, 0.013);
      coreMesh.raycast = noopRaycast;
      const haloMesh = new THREE.Mesh(sharedHaloGeo, haloMat);
      haloMesh.name = spec.small ? 'RoofBeaconHalo' : 'TowerBeaconHalo';
      haloMesh.position.set(bx, by, 0.014);
      haloMesh.scale.setScalar(spec.haloScale);
      haloMesh.renderOrder = 3;
      haloMesh.raycast = noopRaycast;
      target.add(coreMesh, haloMesh);
      beacons.push({
        coreMat,
        haloMat,
        haloMesh,
        baseHaloScale: spec.haloScale,
        kind: spec.kind,
        phase: spec.phase,
        peakOpacity: spec.peakOpacity,
      });
    }
  };

  for (let winIndex = 0; winIndex < ROOM_PROPS.blinds.windows.length; winIndex += 1) {
    const win = ROOM_PROPS.blinds.windows[winIndex];
    const isTowerWindow = winIndex === 1;
    const unit = new THREE.Group();
    unit.name = 'BlindsWindow';
    unit.position.set(win.center[0], win.center[1], win.center[2]);
    unit.rotation.y = win.yaw;

    const w = win.width;
    const h = win.height;
    const frameThick = 0.068;
    const frameDepth = 0.1;

    // 4-bar recessed perimeter aluminum casing around the glazed opening.
    const topBar = new THREE.Mesh(
      new THREE.BoxGeometry(w + frameThick * 2, frameThick, frameDepth),
      frameMat,
    );
    topBar.name = 'WindowFrameTop';
    topBar.position.set(0, h / 2 + frameThick / 2, frameDepth / 2 - 0.02);
    const botBar = new THREE.Mesh(
      new THREE.BoxGeometry(w + frameThick * 2, frameThick, frameDepth),
      frameMat,
    );
    botBar.name = 'WindowFrameBottom';
    botBar.position.set(0, -h / 2 - frameThick / 2, frameDepth / 2 - 0.02);
    const leftBar = new THREE.Mesh(new THREE.BoxGeometry(frameThick, h, frameDepth), frameMat);
    leftBar.name = 'WindowFrameLeft';
    leftBar.position.set(-w / 2 - frameThick / 2, 0, frameDepth / 2 - 0.02);
    const rightBar = new THREE.Mesh(new THREE.BoxGeometry(frameThick, h, frameDepth), frameMat);
    rightBar.name = 'WindowFrameRight';
    rightBar.position.set(w / 2 + frameThick / 2, 0, frameDepth / 2 - 0.02);
    unit.add(topBar, botBar, leftBar, rightBar);

    // Protruding beveled bottom sill ledge.
    const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.22, 0.032, 0.15), sillMat);
    sill.name = 'WindowSill';
    sill.position.set(0, -h / 2 - frameThick - 0.012, 0.062);
    unit.add(sill);

    // Recessed exterior sky/night glazing pane (right north window shows the TV tower).
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      isTowerWindow ? towerGlazingMat : glazingMat,
    );
    glass.name = 'WindowGlazing';
    glass.position.z = 0.008;
    unit.add(glass);

    // Night-only glowing building window rectangles laid over the skyline silhouettes.
    const nightWindows = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      isTowerWindow ? towerWindowsMat : standardWindowsMat,
    );
    nightWindows.name = 'NightSkylineWindows';
    nightWindows.position.z = 0.01;
    nightWindows.renderOrder = 2;
    nightWindows.raycast = noopRaycast;
    unit.add(nightWindows);
    nightOverlayMeshes.push(nightWindows);

    // Subtle red rooftop aviation warning beacons on the tallest buildings in every window.
    const rooftopGroup = new THREE.Group();
    rooftopGroup.name = 'RooftopBeacons';
    const phaseBase = winIndex * 1.45;
    const roofSpecs: ReadonlyArray<BeaconSpec> = isTowerWindow
      ? [
          { u: 0.162, v: 0.688, color: 0xff2f20, haloScale: 0.44, kind: 'pulse', phase: phaseBase + 0.3, peakOpacity: 0.62, small: true },
          { u: 0.31, v: 0.67, color: 0xff3424, haloScale: 0.40, kind: 'deck', phase: phaseBase + 1.1, peakOpacity: 0.56, small: true },
          { u: 0.884, v: 0.708, color: 0xff2f20, haloScale: 0.42, kind: 'pulse', phase: phaseBase + 2.2, peakOpacity: 0.58, small: true },
        ]
      : [
          { u: 0.164, v: 0.691, color: 0xff3222, haloScale: 0.44, kind: 'pulse', phase: phaseBase + 0.2, peakOpacity: 0.58, small: true },
          { u: 0.295, v: 0.655, color: 0xff3626, haloScale: 0.42, kind: 'deck', phase: phaseBase + 1.5, peakOpacity: 0.54, small: true },
          { u: 0.694, v: 0.712, color: 0xff3222, haloScale: 0.40, kind: 'pulse', phase: phaseBase + 2.7, peakOpacity: 0.54, small: true },
        ];
    appendBeacons(rooftopGroup, w, h, roofSpecs);
    unit.add(rooftopGroup);
    nightBeaconGroups.push(rooftopGroup);

    // Night-time blinking aviation obstruction beacons mounted over the tower silhouette.
    if (isTowerWindow) {
      const towerBeaconGroup = new THREE.Group();
      towerBeaconGroup.name = 'TowerBeacons';
      const towerSpecs: ReadonlyArray<BeaconSpec> = [
        // Apex bright aviation red strobe.
        { u: TOWER_UV_X, v: 0.14, color: 0xff281c, haloScale: 1.25, kind: 'strobe', phase: 0.0, peakOpacity: 0.98 },
        // Upper mast warning beacon, offset phase.
        { u: TOWER_UV_X, v: 0.25, color: 0xff3022, haloScale: 0.85, kind: 'pulse', phase: 1.35, peakOpacity: 0.82 },
        // Upper pod side obstruction pair.
        { u: TOWER_UV_X - 0.026, v: 0.422, color: 0xff3624, haloScale: 0.56, kind: 'pulse', phase: 2.6, peakOpacity: 0.68 },
        { u: TOWER_UV_X + 0.026, v: 0.422, color: 0xff3624, haloScale: 0.56, kind: 'pulse', phase: 2.6, peakOpacity: 0.68 },
        // Main observation deck perimeter lights (subtle steady-warm breathing glow).
        { u: TOWER_UV_X - 0.044, v: 0.506, color: 0xff4c28, haloScale: 0.52, kind: 'deck', phase: 0.4, peakOpacity: 0.62 },
        { u: TOWER_UV_X, v: 0.506, color: 0xff9a52, haloScale: 0.66, kind: 'deck', phase: 0.9, peakOpacity: 0.58 },
        { u: TOWER_UV_X + 0.044, v: 0.506, color: 0xff4c28, haloScale: 0.52, kind: 'deck', phase: 1.4, peakOpacity: 0.62 },
      ];
      appendBeacons(towerBeaconGroup, w, h, towerSpecs);
      unit.add(towerBeaconGroup);
      nightBeaconGroups.push(towerBeaconGroup);
    }

    // Structural center vertical mullion and upper horizontal transom bar.
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.038, h, 0.044), frameMat);
    mullion.name = 'WindowMullion';
    mullion.position.set(0, 0, 0.026);
    const transom = new THREE.Mesh(new THREE.BoxGeometry(w, 0.03, 0.036), frameMat);
    transom.name = 'WindowTransom';
    transom.position.set(0, h * 0.18, 0.024);
    unit.add(mullion, transom);

    // Top venetian blind headrail box seated inside the upper reveal.
    const headrail = new THREE.Mesh(new THREE.BoxGeometry(w - 0.01, 0.052, 0.068), headrailMat);
    headrail.name = 'BlindsHeadrail';
    headrail.position.set(0, h / 2 - 0.026, 0.058);
    unit.add(headrail);

    // Real 3D tilted horizontal venetian blind slats. The tower window blinds
    // are partially raised and tilted flatter so the mast and beacons stay readable.
    const slatCount = isTowerWindow ? 13 : 24;
    const slatSpan = isTowerWindow ? h * 0.4 : h * 0.78;
    const slatTilt = isTowerWindow ? 0.14 : 0.38;
    const slatGeo = new THREE.BoxGeometry(w - 0.02, 0.005, 0.048);
    const slats = new THREE.InstancedMesh(slatGeo, slatMat, slatCount);
    slats.name = 'BlindsSlats';
    const dummy = new THREE.Object3D();
    for (let i = 0; i < slatCount; i += 1) {
      const t = i / Math.max(1, slatCount - 1);
      dummy.position.set(0, h / 2 - 0.072 - t * slatSpan, 0.06);
      dummy.rotation.set(slatTilt, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      slats.setMatrixAt(i, dummy.matrix);
    }
    slats.instanceMatrix.needsUpdate = true;
    slats.computeBoundingBox();
    slats.computeBoundingSphere();
    unit.add(slats);

    // Weighted bottom blind rail and three vertical braided lift cords.
    const bottomRailY = h / 2 - 0.072 - slatSpan - 0.022;
    const bottomRail = new THREE.Mesh(new THREE.BoxGeometry(w - 0.015, 0.022, 0.05), headrailMat);
    bottomRail.name = 'BlindsBottomRail';
    bottomRail.position.set(0, bottomRailY, 0.06);
    unit.add(bottomRail);

    const cordGeo = new THREE.CylinderGeometry(0.0025, 0.0025, h / 2 - 0.04 - bottomRailY, 6);
    for (const cx of [-w * 0.36, 0, w * 0.36]) {
      const cord = new THREE.Mesh(cordGeo, cordMat);
      cord.name = 'BlindsCord';
      cord.position.set(cx, (h / 2 - 0.04 + bottomRailY) / 2, 0.078);
      unit.add(cord);
    }

    // Soft slatted daylight / moonlight patch projected onto the raised floor.
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.15, 2.55), patchMat);
    patch.name = 'WindowFloorProjection';
    patch.rotation.x = -Math.PI / 2;
    patch.position.set(0, -win.center[1] + 0.003, 1.55);
    patch.renderOrder = 1;
    patch.raycast = noopRaycast;
    unit.add(patch);

    // Subtle angled atmospheric light shaft fading from the window pane downward.
    const shaft = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.96, 1.95), shaftMat);
    shaft.name = 'WindowLightShaft';
    shaft.rotation.x = -0.68;
    shaft.position.set(0, -0.42, 0.85);
    shaft.renderOrder = 2;
    shaft.raycast = noopRaycast;
    unit.add(shaft);

    // Real directional SpotLight shining inward across the floor and equipment.
    if (!isSoftwareGl) {
      const spot = new THREE.SpotLight(0xd4ebff, 3.2, 8.8, Math.PI / 3.9, 0.78, 1.35);
      spot.name = 'WindowDaylightSpot';
      spot.position.set(0, 0.08, 0.16);
      spot.target.position.set(0, -win.center[1] + 0.05, 3.15);
      unit.add(spot, spot.target);
      windowLights.push(spot);
    }

    group.add(unit);
  }

  return {
    group,
    windowLights,
    patchMat,
    shaftMat,
    towerGlazingMat,
    nightOverlayMeshes,
    nightBeaconGroups,
    beacons,
  };
}

/**
 * Framed windows with venetian blinds on the north and west walls. Preserved
 * exported builder used directly by standalone callers.
 */
export function createBlindsWindows(): THREE.Group {
  return buildBlindsWindowsRig(true).group;
}

/**
 * Bends a backrest panel along its height: the middle stays proud toward the
 * seated operator (-Z) while the top and bottom edges recede, forming the
 * shallow concave profile of a chair back that follows a seated spine.
 */
function bendPanelAlongHeight(
  geo: THREE.BufferGeometry,
  halfHeight: number,
  bulge: number,
): void {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const t = pos.getY(i) / halfHeight;
    pos.setZ(i, pos.getZ(i) - bulge * (1 - t * t));
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

/**
 * Operator chairs pulled up to the VT52 and VT100 task desks. Proportions and
 * finishes were measured on the Night Shift scan: a 0.60 m brushed-aluminium
 * five-star base on vulcanised-rubber casters, a bright-nickel gas lift,
 * chrome armrest loops with rubber pads, and burnt-orange vinyl cushions over
 * red-oxide enamel seat and back shells. The seat top sits 0.24 m under the
 * 0.72 m desk top; the chair looks toward -Z, the desk side.
 */
export function createChairs(): THREE.Group {
  const group = new THREE.Group();
  group.name = ROOM_PROP_GROUP_NAMES.chairs;

  const aluminiumMat = new THREE.MeshStandardMaterial({
    name: 'Prop_Chair_Aluminium',
    color: BRUSHED_ALUMINIUM,
    roughness: 0.28,
    metalness: 0.78,
  });
  const nickelMat = new THREE.MeshStandardMaterial({
    name: 'Prop_Chair_Nickel',
    color: BRIGHT_NICKEL,
    roughness: 0.17,
    metalness: 0.93,
  });
  const vinylMat = new THREE.MeshStandardMaterial({
    name: 'Prop_Chair_Vinyl',
    color: BURNT_ORANGE_VINYL,
    roughness: 0.46,
    metalness: 0,
  });
  const shellMat = new THREE.MeshStandardMaterial({
    name: 'Prop_Chair_Shell',
    color: RED_OXIDE_ENAMEL,
    roughness: 0.38,
    metalness: 0,
  });
  const rubberMat = new THREE.MeshStandardMaterial({
    name: 'Prop_Chair_Rubber',
    color: VULCANIZED_RUBBER,
    roughness: 0.58,
    metalness: 0,
  });
  const mechanismMat = new THREE.MeshStandardMaterial({
    name: 'Prop_Chair_Mechanism',
    color: GUNMETAL,
    roughness: 0.29,
    metalness: 0.79,
  });
  // Stitched seam of the quilted seat, a darkened burnt-orange vinyl.
  const seamMat = new THREE.MeshStandardMaterial({
    name: 'Prop_Chair_Seam',
    color: 0x7a2a12,
    roughness: 0.6,
    metalness: 0,
  });

  const SEAT_TOP = DESK_HEIGHT - 0.24;
  const SEAT_CUSHION_THICKNESS = 0.075;
  const SEAT_SHELL_THICKNESS = 0.045;
  const seatCushionY = SEAT_TOP - SEAT_CUSHION_THICKNESS / 2;
  const seatShellY = seatCushionY - SEAT_CUSHION_THICKNESS / 2 - SEAT_SHELL_THICKNESS / 2;
  const mechanismY = seatShellY - SEAT_SHELL_THICKNESS / 2 - 0.025;
  const LIFT_BOTTOM = 0.15;
  const liftTop = mechanismY - 0.025;
  const BASE_RADIUS = 0.3;
  const ARM_Y = 0.105;
  const CUSHION_RADIUS = 0.034;
  const SHELL_RADIUS = 0.019;

  // Shared buffers: both chairs and all five star arms reuse the same geometry.
  // Tapered cast legs instead of boxes keep the base from reading as a plank.
  const spokeGeo = new THREE.CylinderGeometry(0.02, 0.032, 0.27, 10).rotateZ(-Math.PI / 2);
  const casterStemGeo = new THREE.CylinderGeometry(0.011, 0.014, 0.04, 8);
  const casterWheelGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.024, 14).rotateX(
    Math.PI / 2,
  );
  const hubGeo = new THREE.CylinderGeometry(0.062, 0.07, 0.06, 14);
  const liftGeo = new THREE.CylinderGeometry(0.028, 0.03, liftTop - LIFT_BOTTOM, 12);
  // Rounded shells and cushions: beveled edges keep the upholstery from reading
  // as bare boxes, matching the padded vinyl of the Night Shift chairs.
  const seatShellGeo = new RoundedBoxGeometry(0.52, SEAT_SHELL_THICKNESS, 0.5, 2, SHELL_RADIUS);
  const seatCushionGeo = new RoundedBoxGeometry(
    0.48,
    SEAT_CUSHION_THICKNESS,
    0.46,
    3,
    CUSHION_RADIUS,
  );
  const mechanismGeo = new RoundedBoxGeometry(0.26, 0.05, 0.3, 2, 0.022);
  // Bent chrome backrest bar: it leaves the rear of the gunmetal seat mechanism
  // underneath the seat shell, turns up behind the seat (clear of the vinyl
  // cushion) and then hugs the *outside* of the bent back shell all the way to
  // its top. The control points above the seat trace the concave rear face of
  // the backrest at a constant ~6 mm gap, so the shell never floats away from
  // its support.
  const SPINE_SEGMENTS = 36;
  const SPINE_RADIUS = 0.017;
  const SPINE_RADIAL = 8;
  const spineCurve = new THREE.CatmullRomCurve3([
    // Leaves the gunmetal mechanism, runs back under the seat shell, then
    // rises behind it and follows the concave shell rear face.
    new THREE.Vector3(0, 0.315, 0.1),
    new THREE.Vector3(0, 0.31, 0.18),
    new THREE.Vector3(0, 0.318, 0.248),
    new THREE.Vector3(0, 0.36, 0.29),
    new THREE.Vector3(0, 0.48, 0.297),
    new THREE.Vector3(0, 0.55, 0.293),
    new THREE.Vector3(0, 0.62, 0.274),
    new THREE.Vector3(0, 0.67, 0.2545),
    new THREE.Vector3(0, 0.72, 0.2428),
    new THREE.Vector3(0, 0.78, 0.2414),
    new THREE.Vector3(0, 0.84, 0.2542),
    new THREE.Vector3(0, 0.88, 0.2745),
    new THREE.Vector3(0, 0.91, 0.2945),
    new THREE.Vector3(0, 0.94, 0.3175),
  ]);
  const backSpineGeo = new THREE.TubeGeometry(
    spineCurve,
    SPINE_SEGMENTS,
    SPINE_RADIUS,
    SPINE_RADIAL,
    false,
  );
  // TubeGeometry leaves both ends open, so the chrome backrest beam ended in a
  // hole instead of a cut face. Cap each end with a disc built from the very
  // Frenet frame the tube used: its vertices then land on the tube's last ring
  // and the disc faces outward along the tube tangent.
  const spineFrame = spineCurve.computeFrenetFrames(SPINE_SEGMENTS, false);
  const spineCapGeos = [0, 1].map((end) => {
    const ring = end === 1 ? SPINE_SEGMENTS : 0;
    const sign = end === 1 ? 1 : -1;
    const point = spineCurve.getPointAt(end);
    const normal = spineFrame.normals[ring].clone().multiplyScalar(sign);
    const binormal = spineFrame.binormals[ring].clone();
    const tangent = spineFrame.tangents[ring].clone().multiplyScalar(sign);
    const basis = new THREE.Matrix4().makeBasis(normal, binormal, tangent);
    const geo = new THREE.CircleGeometry(SPINE_RADIUS, SPINE_RADIAL);
    geo.applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(basis));
    geo.translate(point.x, point.y, point.z);
    return geo;
  });
  // Back panels are segmented along their height and then bent into a concave
  // profile so the backrest curls away from the chrome spine instead of
  // standing as a flat slab. Plain box geometry keeps a vertex row every 2 cm
  // of height — RoundedBoxGeometry collapses the flat face into a single quad,
  // which would leave the middle of the panel flat and in the spine's way.
  const backShellGeo = new THREE.BoxGeometry(0.44, 0.32, 0.035, 6, 16, 2);
  const backCushionGeo = new THREE.BoxGeometry(0.4, 0.28, 0.05, 6, 14, 2);
  bendPanelAlongHeight(backShellGeo, 0.16, BACKREST_BEND);
  bendPanelAlongHeight(backCushionGeo, 0.14, BACKREST_BEND);
  // Quilted seat seams: thin rounded ridges across the vinyl top.
  const seamGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.4, 8).rotateZ(Math.PI / 2);
  // Rubber arm pads are capsules so their ends read as round cushions.
  const armPadGeo = new THREE.CapsuleGeometry(0.021, 0.17, 4, 10).rotateX(Math.PI / 2);

  // Chrome armrests: one bent tube per side, rising behind the seat and arcing
  // forward instead of a rectangular bar-and-post bracket.
  const createArmTubeGeometry = (x: number) =>
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(x, 0.36, 0.17),
        new THREE.Vector3(x, 0.5, 0.175),
        new THREE.Vector3(x, 0.6, 0.16),
        new THREE.Vector3(x, 0.642, 0.09),
        new THREE.Vector3(x, 0.65, 0),
        new THREE.Vector3(x, 0.642, -0.09),
        new THREE.Vector3(x, 0.6, -0.155),
      ]),
      24,
      0.013,
      8,
      false,
    );
  const ARM_X = 0.268;
  const armTubeGeos = [-1, 1].map((side) => createArmTubeGeometry(side * ARM_X));

  for (const chair of ROOM_PROPS.chairs) {
    const unit = new THREE.Group();
    unit.name = 'Chair';
    unit.position.set(chair.position[0], chair.position[1], chair.position[2]);
    unit.rotation.y = chair.yaw;

    // Five-star brushed-aluminium base with vulcanised-rubber casters.
    const hub = new THREE.Mesh(hubGeo, aluminiumMat);
    hub.name = 'ChairBaseHub';
    hub.position.y = 0.12;
    unit.add(hub);

    for (let i = 0; i < 5; i += 1) {
      const arm = new THREE.Group();
      arm.name = 'ChairBaseArm';
      // One arm points straight back (+Z); the rest fan out on a 72 degree pitch.
      arm.rotation.y = -Math.PI / 2 + (i * Math.PI * 2) / 5;

      const spoke = new THREE.Mesh(spokeGeo, aluminiumMat);
      spoke.name = 'ChairBaseSpoke';
      spoke.position.set(BASE_RADIUS / 2 + 0.015, ARM_Y, 0);
      arm.add(spoke);

      const stem = new THREE.Mesh(casterStemGeo, aluminiumMat);
      stem.name = 'ChairCasterStem';
      stem.position.set(BASE_RADIUS, 0.075, 0);
      arm.add(stem);

      const wheel = new THREE.Mesh(casterWheelGeo, rubberMat);
      wheel.name = 'ChairCasterWheel';
      wheel.position.set(BASE_RADIUS, 0.032, 0);
      arm.add(wheel);

      unit.add(arm);
    }

    const lift = new THREE.Mesh(liftGeo, nickelMat);
    lift.name = 'ChairGasLift';
    lift.position.y = (LIFT_BOTTOM + liftTop) / 2;
    unit.add(lift);

    const mechanism = new THREE.Mesh(mechanismGeo, mechanismMat);
    mechanism.name = 'ChairMechanism';
    mechanism.position.y = mechanismY;
    unit.add(mechanism);

    // Red-oxide seat shell carries the burnt-orange vinyl cushion.
    const seatShell = new THREE.Mesh(seatShellGeo, shellMat);
    seatShell.name = 'ChairSeatShell';
    seatShell.position.y = seatShellY;
    unit.add(seatShell);

    const seatCushion = new THREE.Mesh(seatCushionGeo, vinylMat);
    seatCushion.name = 'ChairSeatCushion';
    seatCushion.position.y = seatCushionY;
    unit.add(seatCushion);

    // Quilted top: three stitched seams run across the vinyl seat.
    for (const seamZ of [-0.1, 0, 0.1]) {
      const seam = new THREE.Mesh(seamGeo, seamMat);
      seam.name = 'ChairSeatSeam';
      seam.position.set(0, SEAT_TOP - 0.004, seamZ);
      unit.add(seam);
    }

    // Backrest leans 6 degrees away from the desk: shell behind, cushion in front.
    const backrest = new THREE.Group();
    backrest.name = 'ChairBackrest';
    backrest.position.set(0, 0.78, 0.235);
    backrest.rotation.x = 0.1;

    const backShell = new THREE.Mesh(backShellGeo, shellMat);
    backShell.name = 'ChairBackShell';
    backShell.position.z = 0.012;
    backrest.add(backShell);

    const backCushion = new THREE.Mesh(backCushionGeo, vinylMat);
    backCushion.name = 'ChairBackCushion';
    backCushion.position.z = -0.025;
    backrest.add(backCushion);
    unit.add(backrest);

    const spine = new THREE.Mesh(backSpineGeo, nickelMat);
    spine.name = 'ChairBackSpine';
    unit.add(spine);

    spineCapGeos.forEach((capGeo, index) => {
      const cap = new THREE.Mesh(capGeo, nickelMat);
      cap.name = index === 0 ? 'ChairBackSpineCapBottom' : 'ChairBackSpineCapTop';
      unit.add(cap);
    });

    // Chrome armrest tubes with their rubber pads, one per side.
    [-1, 1].forEach((side, index) => {
      const armTube = new THREE.Mesh(armTubeGeos[index], nickelMat);
      armTube.name = 'ChairArmTube';
      unit.add(armTube);

      const armPad = new THREE.Mesh(armPadGeo, rubberMat);
      armPad.name = 'ChairArmPad';
      armPad.position.set(side * ARM_X, 0.682, 0);
      unit.add(armPad);
    });

    group.add(unit);
  }

  return group;
}

/**
 * Filing / equipment cabinet columns along the east wall, rebuilt from the
 * Night Shift "Operations / Files & bulletin board" batch. That batch is a run
 * of steel columns with 0.936 x 0.30 m drawer fronts over a recessed 0.15 m
 * plinth, each front carrying an aluminium label rail, a paper card and a
 * bright-nickel pull, with a dark shadow plate showing in the 12 mm gaps. Our
 * anchors are narrower, so the measured 0.30 m drawer pitch is kept and the
 * column is five drawers tall; the two anchors take the satin-mushroom and
 * celadon fronts that stand side by side in the Night Shift room.
 */
export function createCabinets(): THREE.Group {
  const group = new THREE.Group();
  group.name = ROOM_PROP_GROUP_NAMES.cabinets;

  const carcassMat = finishMaterial('Prop_Cabinet_Carcass', TASK_DESK_OLIVE_GRAY, 0.42, 0.2);
  const plinthMat = finishMaterial('Prop_Cabinet_Plinth', GRAPHITE_POLYMER, 0.5, 0.05);
  const capMat = finishMaterial('Prop_Cabinet_Cap', EQUIPMENT_GRAY, 0.38, 0.45);
  const railMat = finishMaterial('Prop_Cabinet_LabelRail', BRUSHED_ALUMINIUM, 0.3, 0.7);
  const pullMat = finishMaterial('Prop_Cabinet_Pull', BRIGHT_NICKEL, 0.18, 0.9);
  const cardMat = finishMaterial('Prop_Cabinet_Card', SCREEN_PRINT_LINEN, 0.62, 0);
  const gapMat = finishMaterial('Prop_Cabinet_Gap', VENTILATION_SHADOW, 0.7, 0);
  const lockMat = finishMaterial('Prop_Cabinet_Lock', GUNMETAL, 0.3, 0.8);
  const frontMats = [
    finishMaterial('Prop_Cabinet_Front_Mushroom', SATIN_MUSHROOM, 0.36, 0.1),
    finishMaterial('Prop_Cabinet_Front_Celadon', CELADON, 0.34, 0.1),
  ];

  // Recessed plinth and vented cap heights, read off the Night Shift column.
  const PLINTH_HEIGHT = 0.1;
  const CAP_HEIGHT = 0.05;
  const DRAWER_ROWS = 5;
  const DRAWER_GAP = 0.012;

  ROOM_PROPS.cabinets.forEach((cabinet, cabinetIndex) => {
    const W = cabinet.width;
    const D = cabinet.depth;
    const H = cabinet.height;
    const front = D / 2;

    const unit = new THREE.Group();
    unit.name = 'Cabinet';
    unit.position.set(cabinet.position[0], cabinet.position[1], cabinet.position[2]);
    unit.rotation.y = cabinet.yaw;

    // Graphite plinth, set 4.5 cm back from the front and 1.5 cm off the wall.
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(W - 0.08, PLINTH_HEIGHT, D - 0.06),
      plinthMat,
    );
    plinth.name = 'CabinetPlinth';
    plinth.position.set(0, PLINTH_HEIGHT / 2, -0.015);
    unit.add(plinth);

    // Olive-gray carcass that carries the drawer stack.
    const carcassHeight = H - PLINTH_HEIGHT - CAP_HEIGHT;
    const carcass = new THREE.Mesh(
      new THREE.BoxGeometry(W - 0.04, carcassHeight, D - 0.05),
      carcassMat,
    );
    carcass.name = 'CabinetCarcass';
    carcass.position.set(0, PLINTH_HEIGHT + carcassHeight / 2, -0.025);
    unit.add(carcass);

    // Dark face seen through the drawer gaps. The carcass reaches z = front -
    // 0.05 with its side walls at +-(W - 0.04) / 2, and flush-on-flush made the
    // plate fight the carcass in both directions: its front face lay in the
    // carcass front plane and its sides in the carcass side planes. The plate
    // now stands 1 mm proud of the carcass front and 1.5 mm inside its flanks,
    // so the gaps read as shadow instead of flickering olive steel.
    const drawerArea = carcassHeight - 0.1;
    const drawerHeight = (drawerArea - DRAWER_GAP * (DRAWER_ROWS - 1)) / DRAWER_ROWS;
    const gapPlate = new THREE.Mesh(new THREE.BoxGeometry(W - 0.043, drawerArea, 0.004), gapMat);
    gapPlate.name = 'CabinetGapPlate';
    gapPlate.position.set(0, PLINTH_HEIGHT + 0.05 + drawerArea / 2, front - 0.049);
    unit.add(gapPlate);

    // Equipment-gray top cap with a dark recess and four ventilation louvres.
    const cap = new THREE.Mesh(new THREE.BoxGeometry(W, CAP_HEIGHT, D - 0.02), capMat);
    cap.name = 'CabinetTopCap';
    cap.position.set(0, H - CAP_HEIGHT / 2, -0.01);
    unit.add(cap);

    const ventRecess = new THREE.Mesh(
      new THREE.BoxGeometry(W - 0.2, 0.024, 0.004),
      gapMat,
    );
    ventRecess.name = 'CabinetVentRecess';
    ventRecess.position.set(0, H - CAP_HEIGHT / 2, front - 0.018);
    unit.add(ventRecess);

    for (let i = 0; i < 4; i += 1) {
      const louvre = new THREE.Mesh(
        new THREE.BoxGeometry(W - 0.24, 0.004, 0.004),
        capMat,
      );
      louvre.name = 'CabinetVentLouvre';
      louvre.position.set(0, H - CAP_HEIGHT / 2 - 0.009 + i * 0.006, front - 0.014);
      unit.add(louvre);
    }

    // Stacked drawer fronts, each with its label rail, card, pull and lock.
    const drawerWidth = W - 0.06;
    const drawerFrontGeo = new RoundedBoxGeometry(drawerWidth, drawerHeight, 0.03, 2, 0.012);
    const railGeo = new THREE.BoxGeometry(0.3, 0.034, 0.012);
    const cardGeo = new THREE.BoxGeometry(0.26, 0.022, 0.002);
    const pullGeo = new RoundedBoxGeometry(0.02, 0.13, 0.018, 2, 0.006);
    const lockGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.008, 10).rotateX(Math.PI / 2);
    const frontMat = frontMats[cabinetIndex % frontMats.length];

    for (let row = 0; row < DRAWER_ROWS; row += 1) {
      const centreY =
        PLINTH_HEIGHT + 0.05 + drawerHeight / 2 + row * (drawerHeight + DRAWER_GAP);
      const topY = centreY + drawerHeight / 2;

      const drawer = new THREE.Mesh(drawerFrontGeo, frontMat);
      drawer.name = 'CabinetDrawerFront';
      drawer.position.set(0, centreY, front - 0.035);
      unit.add(drawer);

      const rail = new THREE.Mesh(railGeo, railMat);
      rail.name = 'CabinetLabelRail';
      rail.position.set(0, topY - 0.06, front - 0.014);
      unit.add(rail);

      const card = new THREE.Mesh(cardGeo, cardMat);
      card.name = 'CabinetLabelCard';
      card.position.set(0, topY - 0.06, front - 0.007);
      unit.add(card);

      const pull = new THREE.Mesh(pullGeo, pullMat);
      pull.name = 'CabinetPull';
      pull.position.set(drawerWidth / 2 - 0.07, centreY - 0.02, front - 0.011);
      unit.add(pull);

      const lock = new THREE.Mesh(lockGeo, lockMat);
      lock.name = 'CabinetLock';
      lock.position.set(-drawerWidth / 2 + 0.07, topY - 0.06, front - 0.016);
      unit.add(lock);
    }

    group.add(unit);
  });

  return group;
}

/** Manila index card clipped to the shelf lip. */
function createManilaLabelTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#d5b674';
  ctx.fillRect(0, 0, size, size);

  // Hand-written reel index lines.
  ctx.strokeStyle = 'rgba(48, 38, 20, 0.55)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i += 1) {
    const y = 24 + i * 22;
    ctx.beginPath();
    ctx.moveTo(14, y);
    ctx.lineTo(size - 14, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** Printed front instruction & inspection label wrapped around the fire extinguisher. */
function createExtinguisherLabelTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // White vinyl placard with black industrial header & safety borders.
  ctx.fillStyle = '#f2f0e8';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#181a1d';
  ctx.fillRect(0, 0, width, 54);
  ctx.fillStyle = '#c83424';
  ctx.fillRect(0, 54, width, 16);

  // Bold header lettering.
  ctx.fillStyle = '#f5f2e6';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('DRY CHEMICAL  •  ABC', width / 2, 37);

  // Three class pictogram squares (A, B, C).
  const labels = ['A', 'B', 'C'];
  const colors = ['#2b7a3d', '#c63128', '#2258a2'];
  for (let i = 0; i < 3; i += 1) {
    const bx = 92 + i * 124;
    ctx.fillStyle = colors[i];
    ctx.fillRect(bx, 86, 80, 64);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(labels[i], bx + 40, 130);
  }

  // Simulated operating instruction bars (PASS sequence).
  ctx.fillStyle = '#25292e';
  for (let i = 0; i < 4; i += 1) {
    ctx.fillRect(58, 174 + i * 16, i === 3 ? 250 : 396, 7);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/** Circular pressure-gauge dial texture showing green charged arc and indicator needle. */
function createPressureGaugeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#f0ede2';
  ctx.fillRect(0, 0, size, size);

  if (typeof ctx.arc === 'function') {
    // Red empty/overcharge outer sectors and green charged center sector.
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#c83424';
    ctx.beginPath();
    ctx.arc(cx, cy, 42, Math.PI * 0.78, Math.PI * 1.32);
    ctx.stroke();

    ctx.strokeStyle = '#248f44';
    ctx.beginPath();
    ctx.arc(cx, cy, 42, Math.PI * 1.32, Math.PI * 1.68);
    ctx.stroke();

    ctx.strokeStyle = '#c83424';
    ctx.beginPath();
    ctx.arc(cx, cy, 42, Math.PI * 1.68, Math.PI * 2.22);
    ctx.stroke();
  }

  // Needle pointing straight up into the charged zone.
  ctx.strokeStyle = '#18181a';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx, cy + 8);
  ctx.lineTo(cx + 2, cy - 36);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Detailed ABC dry-chemical fire extinguisher on a twin-strap steel wall
 * bracket against the north wall: LatheGeometry domed tank with rolled base
 * skirt, printed instruction label, brass valve assembly with pressure gauge,
 * forged carry & squeeze levers, pull pin, curved rubber hose with retaining
 * strap and flared conical discharge horn.
 */
export function createExtinguisher(): THREE.Group {
  const group = new THREE.Group();
  group.name = ROOM_PROP_GROUP_NAMES.extinguisher;

  const enamelMat = new THREE.MeshStandardMaterial({
    name: 'Prop_Extinguisher_RedOxide',
    color: RED_OXIDE_ENAMEL,
    roughness: 0.28,
    metalness: 0.14,
  });
  const labelMat = new THREE.MeshStandardMaterial({
    name: 'Prop_Extinguisher_Label',
    map: createExtinguisherLabelTexture(),
    color: 0xffffff,
    roughness: 0.48,
    metalness: 0,
  });
  const brassMat = finishMaterial('Prop_Extinguisher_Brass', 0xc8a44e, 0.28, 0.85);
  const chromeMat = finishMaterial('Prop_Extinguisher_Chrome', BRIGHT_NICKEL, 0.2, 0.9);
  const rubberMat = finishMaterial('Prop_Extinguisher_Rubber', VULCANIZED_RUBBER, 0.72, 0.04);
  const bracketMat = finishMaterial('Prop_Extinguisher_Bracket', GRAPHITE_POLYMER, 0.44, 0.55);
  const pinMat = finishMaterial('Prop_Extinguisher_Pin', OCHRE_ENAMEL, 0.36, 0.35);
  const gaugeFaceMat = new THREE.MeshStandardMaterial({
    name: 'Prop_Extinguisher_Gauge',
    map: createPressureGaugeTexture(),
    color: 0xffffff,
    roughness: 0.25,
    metalness: 0.05,
  });

  const anchor = ROOM_PROPS.extinguisher;
  const unit = new THREE.Group();
  unit.name = 'ExtinguisherUnit';
  unit.position.set(anchor.position[0], anchor.position[1], anchor.position[2]);
  unit.rotation.y = anchor.yaw;

  // Seamless domed steel cylinder with rolled bottom skirt via LatheGeometry.
  const r = 0.082;
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.53),
    new THREE.Vector2(0.068, 0.53),
    new THREE.Vector2(0.078, 0.505),
    new THREE.Vector2(r, 0.505),
    new THREE.Vector2(r, 0.905),
    new THREE.Vector2(r * 0.97, 0.938),
    new THREE.Vector2(r * 0.86, 0.968),
    new THREE.Vector2(r * 0.65, 0.992),
    new THREE.Vector2(0.036, 1.006),
    new THREE.Vector2(0.028, 1.015),
    new THREE.Vector2(0.0, 1.015),
  ];
  const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 28), enamelMat);
  body.name = 'ExtinguisherBody';
  unit.add(body);

  // Curved safety instruction label wrapped over the front 190° of the cylinder.
  const labelGeo = new THREE.CylinderGeometry(
    r + 0.0012,
    r + 0.0012,
    0.22,
    24,
    1,
    true,
    -Math.PI * 0.52,
    Math.PI * 1.04,
  );
  const label = new THREE.Mesh(labelGeo, labelMat);
  label.name = 'ExtinguisherLabel';
  label.position.set(0, 0.74, 0);
  unit.add(label);

  // Brass collar hex nut and vertical valve stem block.
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.034, 0.028, 6), brassMat);
  collar.name = 'ExtinguisherCollar';
  collar.position.set(0, 1.028, 0);
  unit.add(collar);

  const valveBody = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.024, 0.075, 12), brassMat);
  valveBody.name = 'ExtinguisherValve';
  valveBody.position.set(0, 1.072, 0);
  unit.add(valveBody);

  // Brass hose outlet boss pointing left (-X).
  const outlet = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.042, 10), brassMat);
  outlet.name = 'ExtinguisherOutlet';
  outlet.rotation.z = Math.PI / 2;
  outlet.position.set(-0.032, 1.068, 0);
  unit.add(outlet);

  // Front circular pressure gauge bezel + dial face (+Z).
  const gaugeBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.018, 16), brassMat);
  gaugeBezel.name = 'ExtinguisherGaugeBezel';
  gaugeBezel.rotation.x = Math.PI / 2;
  gaugeBezel.position.set(0, 1.072, 0.028);
  unit.add(gaugeBezel);

  const gaugeFace = new THREE.Mesh(new THREE.CircleGeometry(0.018, 16), gaugeFaceMat);
  gaugeFace.name = 'ExtinguisherGaugeFace';
  gaugeFace.position.set(0, 1.072, 0.038);
  unit.add(gaugeFace);

  // Lower fixed carry handle and upper hinged squeeze trigger lever.
  const lowerHandle = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.016, 0.024), bracketMat);
  lowerHandle.name = 'ExtinguisherCarryHandle';
  lowerHandle.position.set(0.068, 1.1, 0);
  lowerHandle.rotation.z = -0.14;
  unit.add(lowerHandle);

  const upperLever = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.014, 0.026), enamelMat);
  upperLever.name = 'ExtinguisherLever';
  upperLever.position.set(0.064, 1.152, 0);
  upperLever.rotation.z = 0.24;
  unit.add(upperLever);

  // Steel pivot & yellow pull safety ring.
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.056, 8), chromeMat);
  pin.name = 'ExtinguisherSafetyPin';
  pin.rotation.x = Math.PI / 2;
  pin.position.set(0.018, 1.124, 0.004);
  unit.add(pin);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0035, 8, 18), pinMat);
  ring.name = 'ExtinguisherPullRing';
  ring.position.set(0.018, 1.124, 0.044);
  ring.rotation.y = Math.PI / 6;
  unit.add(ring);

  // Curved black rubber discharge hose looping down the -X side to a flared nozzle horn.
  const hoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.048, 1.068, 0.0),
    new THREE.Vector3(-0.105, 1.015, 0.018),
    new THREE.Vector3(-0.118, 0.87, 0.026),
    new THREE.Vector3(-0.112, 0.71, 0.02),
    new THREE.Vector3(-0.106, 0.59, 0.026),
  ]);
  const hose = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 22, 0.0115, 10, false), rubberMat);
  hose.name = 'ExtinguisherHose';
  unit.add(hose);

  // Flared conical nozzle horn tucked inside the lower hose clip.
  const hornProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.013, 0.0),
    new THREE.Vector2(0.015, 0.03),
    new THREE.Vector2(0.024, 0.075),
    new THREE.Vector2(0.029, 0.115),
    new THREE.Vector2(0.025, 0.115),
    new THREE.Vector2(0.011, 0.005),
  ];
  const nozzle = new THREE.Mesh(new THREE.LatheGeometry(hornProfile, 16), rubberMat);
  nozzle.name = 'ExtinguisherNozzle';
  nozzle.position.set(-0.106, 0.595, 0.026);
  nozzle.rotation.z = Math.PI;
  unit.add(nozzle);

  // Lower black retaining clip band holding the nozzle snug against the cylinder.
  const clipBand = new THREE.Mesh(
    new THREE.CylinderGeometry(r + 0.003, r + 0.003, 0.022, 24, 1, true),
    rubberMat,
  );
  clipBand.name = 'ExtinguisherHoseBand';
  clipBand.position.set(0, 0.56, 0);
  unit.add(clipBand);

  const hoseClip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.024, 0.032), rubberMat);
  hoseClip.name = 'ExtinguisherHoseClip';
  hoseClip.position.set(-0.098, 0.56, 0.022);
  unit.add(hoseClip);

  // Twin-strap heavy steel wall mounting bracket flush with the north wall (z = -0.14).
  const backplate = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.44, 0.014), bracketMat);
  backplate.name = 'ExtinguisherBracket';
  backplate.position.set(0, 0.72, -0.133);
  unit.add(backplate);

  // Bottom cradle shelf supporting the rolled skirt.
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.014, 0.155), bracketMat);
  shelf.name = 'ExtinguisherBracketShelf';
  shelf.position.set(0, 0.498, -0.058);
  unit.add(shelf);

  // Upper & lower wrap-around retaining clamp straps + side standoff arms.
  for (const sy of [0.64, 0.86]) {
    const strap = new THREE.Mesh(new THREE.TorusGeometry(r + 0.004, 0.006, 8, 28), bracketMat);
    strap.name = 'ExtinguisherBracketStrap';
    strap.rotation.x = Math.PI / 2;
    strap.position.set(0, sy, 0);
    unit.add(strap);

    const standoff = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.028, 0.068), bracketMat);
    standoff.name = 'ExtinguisherBracketArm';
    standoff.position.set(0, sy, -0.1);
    unit.add(standoff);
  }

  group.add(unit);
  return group;
}

/**
 * Three-bay magnetic tape library along the east wall, rebuilt from the Night
 * Shift "Tape library / Bay 1..3" batches. Bays 0 and 2 hold closed 0.30 m reel
 * cases (cobalt dominant with accent colours); the middle bay (bay 1) is an
 * open hanging 10.5-inch magnetic tape reel rack with chrome wire dividers,
 * flanged oxide reels, coloured write-protect hub rings and front spine labels.
 */
export function createTapeShelves(): THREE.Group {
  const group = new THREE.Group();
  group.name = ROOM_PROP_GROUP_NAMES.tapeShelves;

  const carcassMat = finishMaterial('Prop_Shelf_Carcass', TASK_DESK_OLIVE_GRAY, 0.42, 0.2);
  const plinthMat = finishMaterial('Prop_Shelf_Plinth', GRAPHITE_POLYMER, 0.5, 0.05);
  const cavityMat = finishMaterial('Prop_Shelf_Cavity', VENTILATION_SHADOW, 0.75, 0);
  const openCavityMat = finishMaterial('Prop_Shelf_OpenCavity', 0x262d34, 0.65, 0.15);
  const lipMat = finishMaterial('Prop_Shelf_Lip', SATIN_MUSHROOM, 0.36, 0.12);
  const headerMat = finishMaterial('Prop_Shelf_Header', PETROL_ENAMEL, 0.34, 0.12);
  const plateMat = finishMaterial('Prop_Shelf_NamePlate', SCREEN_PRINT_LINEN, 0.55, 0);
  const stripMat = finishMaterial('Prop_Reel_Label', VENTILATION_SHADOW, 0.6, 0);
  const pullMat = finishMaterial('Prop_Reel_Pull', BRIGHT_NICKEL, 0.18, 0.9);
  const cardMat = new THREE.MeshStandardMaterial({
    name: 'Prop_Shelf_IndexCard',
    map: createManilaLabelTexture(),
    color: 0xffffff,
    roughness: 0.6,
    metalness: 0,
  });
  // Open 10.5" magnetic tape reel materials.
  const reelFlangeMat = finishMaterial('Prop_OpenReel_Flange', 0xc8d0d6, 0.26, 0.68);
  const reelOxideMat = finishMaterial('Prop_OpenReel_Oxide', 0x1b1514, 0.52, 0.12);
  const reelHubMat = finishMaterial('Prop_OpenReel_Hub', 0x2f353c, 0.42, 0.25);
  const reelWireMat = finishMaterial('Prop_OpenReel_Wire', BRIGHT_NICKEL, 0.22, 0.88);
  const reelSpineMat = finishMaterial('Prop_OpenReel_SpineLabel', SCREEN_PRINT_LINEN, 0.6, 0);
  const reelRingMat = finishMaterial('Prop_OpenReel_Ring', 0xffffff, 0.42, 0.08);
  const ringColors = [
    new THREE.Color(REEL_CASE_COBALT),
    new THREE.Color(TANGERINE_ENAMEL),
    new THREE.Color(CLARET),
    new THREE.Color(OCHRE_ENAMEL),
    new THREE.Color(CELADON),
    new THREE.Color(SCREEN_PRINT_LINEN),
  ];

  // Reel case finishes measured in the tape library: cobalt dominates the rows.
  const cobaltMat = finishMaterial('Prop_Reel_Case', REEL_CASE_COBALT, 0.36, 0.05);
  const claretMat = finishMaterial('Prop_Reel_Case_Claret', CLARET, 0.38, 0.05);
  const aubergineMat = finishMaterial('Prop_Reel_Case_Aubergine', AUBERGINE, 0.38, 0.05);
  const celadonMat = finishMaterial('Prop_Reel_Case_Celadon', CELADON, 0.38, 0.05);
  const puttyMat = finishMaterial('Prop_Reel_Case_Putty', CLASSIC_PUTTY, 0.45, 0.02);
  const ochreMat = finishMaterial('Prop_Reel_Case_Ochre', OCHRE_ENAMEL, 0.38, 0.05);
  const tangerineMat = finishMaterial('Prop_Reel_Case_Tangerine', TANGERINE_ENAMEL, 0.36, 0.05);
  const caseMats = [
    cobaltMat,
    cobaltMat,
    ochreMat,
    cobaltMat,
    cobaltMat,
    claretMat,
    cobaltMat,
    cobaltMat,
    celadonMat,
    cobaltMat,
    puttyMat,
    claretMat,
    cobaltMat,
    tangerineMat,
    cobaltMat,
    aubergineMat,
  ];

  // Proportions measured on the Night Shift tape library bays.
  const BAY_COUNT = 3;
  const OPEN_REEL_BAY = 1;
  const PLINTH_HEIGHT = 0.146;
  const HEADER_HEIGHT = 0.14;
  const SHELF_BOARD = 0.022;
  const SHELF_LEVELS = [0.5, 0.9, 1.25, 1.6] as const;
  const LIP_LEVELS = [PLINTH_HEIGHT, ...SHELF_LEVELS];
  const CASE_HEIGHT = 0.3;
  const CASE_COLUMNS = 4;
  // Row bottoms: above the plinth, then on top of each shelf board.
  const ROW_BOTTOMS = [PLINTH_HEIGHT + 0.004, ...SHELF_LEVELS.map((l) => l + SHELF_BOARD / 2)];

  for (const shelf of ROOM_PROPS.tapeShelves) {
    const anchorGroup = new THREE.Group();
    anchorGroup.name = 'TapeShelf';
    anchorGroup.position.set(shelf.position[0], shelf.position[1], shelf.position[2]);
    anchorGroup.rotation.y = shelf.yaw;

    const D = shelf.depth;
    const H = shelf.height;
    const bayWidth = shelf.length / BAY_COUNT;
    const front = D / 2;

    // Geometry shared by the three bays of the run.
    const plinthGeo = new THREE.BoxGeometry(bayWidth - 0.022, PLINTH_HEIGHT, D - 0.059);
    const backGeo = new THREE.BoxGeometry(bayWidth - 0.02, H - PLINTH_HEIGHT, 0.016);
    const sideGeo = new THREE.BoxGeometry(0.016, H - PLINTH_HEIGHT, D - 0.02);
    const cavityHeight = H - PLINTH_HEIGHT - HEADER_HEIGHT;
    const cavityGeo = new THREE.BoxGeometry(bayWidth - 0.05, cavityHeight, 0.003);
    const boardGeo = new THREE.BoxGeometry(bayWidth - 0.04, SHELF_BOARD, D - 0.04);
    const lipGeo = new THREE.BoxGeometry(bayWidth - 0.04, 0.05, 0.014);
    const cardGeo = new THREE.PlaneGeometry(0.3, 0.04);
    const headerGeo = new THREE.BoxGeometry(bayWidth - 0.02, HEADER_HEIGHT, D - 0.03);
    const plateGeo = new THREE.BoxGeometry(0.38, 0.041, 0.003);

    // Reel cases: four columns per closed bay, fitted between the side panels.
    const innerWidth = bayWidth - 0.05;
    const columnPitch = innerWidth / CASE_COLUMNS;
    const caseWidth = columnPitch - 0.016;
    const caseDepth = 0.27;
    const caseGeo = new THREE.BoxGeometry(caseWidth, CASE_HEIGHT, caseDepth);
    const stripGeo = new THREE.BoxGeometry(caseWidth * 0.6, 0.05, 0.003);
    const pullGeo = new THREE.BoxGeometry(0.09, 0.016, 0.012);

    // Open 10.5" magnetic tape reel geometry (cylinders oriented with flat faces on ±X).
    const reelRadius = 0.133;
    const flangeGeo = new THREE.CylinderGeometry(reelRadius, reelRadius, 0.004, 24).rotateZ(Math.PI / 2);
    const oxideGeo = new THREE.CylinderGeometry(reelRadius * 0.9, reelRadius * 0.9, 0.018, 22).rotateZ(
      Math.PI / 2,
    );
    const hubGeo = new THREE.CylinderGeometry(0.044, 0.044, 0.028, 16).rotateZ(Math.PI / 2);
    const ringGeo = new THREE.CylinderGeometry(0.064, 0.064, 0.0295, 16).rotateZ(Math.PI / 2);
    const spineGeo = new THREE.BoxGeometry(0.014, 0.068, 0.004);
    const wireGeo = new THREE.CylinderGeometry(0.0028, 0.0028, 0.26, 6);
    const railGeo = new THREE.BoxGeometry(innerWidth - 0.01, 0.01, 0.01);

    for (let bay = 0; bay < BAY_COUNT; bay += 1) {
      const bayGroup = new THREE.Group();
      bayGroup.name = 'TapeShelfBay';
      bayGroup.position.x = -shelf.length / 2 + bayWidth * (bay + 0.5);

      // Recessed graphite plinth, 4.3 cm behind the bay front.
      const plinth = new THREE.Mesh(plinthGeo, plinthMat);
      plinth.name = 'TapeShelfPlinth';
      plinth.position.set(0, PLINTH_HEIGHT / 2, -0.0135);
      bayGroup.add(plinth);

      // Olive-gray carcass: back panel, two side panels and a cavity panel.
      const bodyHeight = H - PLINTH_HEIGHT;
      const back = new THREE.Mesh(backGeo, carcassMat);
      back.name = 'TapeShelfBack';
      back.position.set(0, PLINTH_HEIGHT + bodyHeight / 2, -front + 0.008);
      bayGroup.add(back);

      for (const side of [-1, 1]) {
        const panel = new THREE.Mesh(sideGeo, carcassMat);
        panel.name = 'TapeShelfSide';
        panel.position.set(side * (bayWidth / 2 - 0.008), PLINTH_HEIGHT + bodyHeight / 2, -0.01);
        bayGroup.add(panel);
      }

      const cavity = new THREE.Mesh(cavityGeo, bay === OPEN_REEL_BAY ? openCavityMat : cavityMat);
      cavity.name = 'TapeShelfCavity';
      cavity.position.set(0, PLINTH_HEIGHT + cavityHeight / 2, -front + 0.018);
      bayGroup.add(cavity);

      // Four shelf boards on the measured levels.
      for (const level of SHELF_LEVELS) {
        const board = new THREE.Mesh(boardGeo, carcassMat);
        board.name = 'TapeShelfBoard';
        board.position.set(0, level, -0.002);
        bayGroup.add(board);
      }

      // Satin-mushroom shelf lips with a manila index card clipped to each.
      for (const level of LIP_LEVELS) {
        const lip = new THREE.Mesh(lipGeo, lipMat);
        lip.name = 'TapeShelfLip';
        lip.position.set(0, level - 0.012, front - 0.015);
        bayGroup.add(lip);

        const card = new THREE.Mesh(cardGeo, cardMat);
        card.name = 'TapeShelfIndexCard';
        card.position.set(-bayWidth / 2 + 0.28, level - 0.012, front - 0.007);
        bayGroup.add(card);
      }

      if (bay === OPEN_REEL_BAY) {
        // Open magnetic tape reel rack: 5 rows x 14 vertical 10.5" flanged reels
        // hanging between chrome wire dividers with coloured hub seals.
        const REELS_PER_ROW = 14;
        const reelPitch = (innerWidth - 0.05) / REELS_PER_ROW;
        const reelCount = ROW_BOTTOMS.length * REELS_PER_ROW;
        const dividerCount = ROW_BOTTOMS.length * (REELS_PER_ROW + 1);

        const flanges = new THREE.InstancedMesh(flangeGeo, reelFlangeMat, reelCount * 2);
        flanges.name = 'OpenTapeReelFlange';
        const oxides = new THREE.InstancedMesh(oxideGeo, reelOxideMat, reelCount);
        oxides.name = 'OpenTapeReelOxide';
        const hubs = new THREE.InstancedMesh(hubGeo, reelHubMat, reelCount);
        hubs.name = 'OpenTapeReelHub';
        const rings = new THREE.InstancedMesh(ringGeo, reelRingMat, reelCount);
        rings.name = 'OpenTapeReelRing';
        const spines = new THREE.InstancedMesh(spineGeo, reelSpineMat, reelCount);
        spines.name = 'OpenTapeReelLabel';
        const dividers = new THREE.InstancedMesh(wireGeo, reelWireMat, dividerCount);
        dividers.name = 'OpenTapeReelDivider';

        const dummy = new THREE.Object3D();
        let reelIdx = 0;
        let divIdx = 0;
        const reelZ = front - 0.165;

        ROW_BOTTOMS.forEach((rowBottom, row) => {
          const reelCenterY = rowBottom + reelRadius + 0.022;

          // Brushed steel horizontal wire-rack support rails for each tier.
          const railFront = new THREE.Mesh(railGeo, reelWireMat);
          railFront.name = 'OpenTapeReelRail';
          railFront.position.set(0, rowBottom + 0.016, reelZ + 0.115);
          const railRear = new THREE.Mesh(railGeo, reelWireMat);
          railRear.name = 'OpenTapeReelRail';
          railRear.position.set(0, rowBottom + 0.25, reelZ - 0.125);
          bayGroup.add(railFront, railRear);

          for (let col = 0; col <= REELS_PER_ROW; col += 1) {
            const dx = -((REELS_PER_ROW * reelPitch) / 2) + col * reelPitch;
            dummy.position.set(dx, rowBottom + 0.146, front - 0.068);
            dummy.rotation.set(0.18, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            dividers.setMatrixAt(divIdx, dummy.matrix);
            divIdx += 1;
          }

          for (let col = 0; col < REELS_PER_ROW; col += 1) {
            const seed = row * 17 + col * 7 + 3;
            const x = -((REELS_PER_ROW * reelPitch) / 2) + (col + 0.5) * reelPitch;
            // Subtle pull-forward offset so the rack feels actively used.
            const z = reelZ + ((seed % 5) - 2) * 0.008;
            const oxideScale = 0.72 + ((seed * 13) % 10) * 0.028;

            // Left and right metallic side flanges enclosing the wound oxide tape.
            for (const side of [-1, 1]) {
              dummy.position.set(x + side * 0.011, reelCenterY, z);
              dummy.rotation.set(0, 0, 0);
              dummy.scale.set(1, 1, 1);
              dummy.updateMatrix();
              flanges.setMatrixAt(reelIdx * 2 + (side > 0 ? 1 : 0), dummy.matrix);
            }

            // Dark brown-black magnetic oxide pack between the flanges.
            dummy.position.set(x, reelCenterY, z);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, oxideScale, oxideScale);
            dummy.updateMatrix();
            oxides.setMatrixAt(reelIdx, dummy.matrix);

            // Central hub spindle & coloured write-protect seal ring.
            dummy.position.set(x, reelCenterY, z);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            hubs.setMatrixAt(reelIdx, dummy.matrix);
            rings.setMatrixAt(reelIdx, dummy.matrix);
            rings.setColorAt(reelIdx, ringColors[seed % ringColors.length]);

            // Cream index label tab facing into the room along the front rim.
            dummy.position.set(x, reelCenterY + 0.01, z + reelRadius + 0.001);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            spines.setMatrixAt(reelIdx, dummy.matrix);

            reelIdx += 1;
          }
        });

        for (const inst of [flanges, oxides, hubs, rings, spines, dividers]) {
          inst.instanceMatrix.needsUpdate = true;
          inst.computeBoundingBox();
          inst.computeBoundingSphere();
          bayGroup.add(inst);
        }
        if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
      } else {
        // Five rows of four reel cases, each with a printed label strip.
        ROW_BOTTOMS.forEach((caseBottom, row) => {
          const caseTop = caseBottom + CASE_HEIGHT;
          for (let column = 0; column < CASE_COLUMNS; column += 1) {
            const seed = bay * 5 + row * 3 + column;
            const x = -innerWidth / 2 + columnPitch * (column + 0.5);

            const box = new THREE.Mesh(caseGeo, caseMats[seed % caseMats.length]);
            box.name = 'TapeReelCase';
            box.position.set(x, caseBottom + CASE_HEIGHT / 2, front - 0.03 - caseDepth / 2);
            bayGroup.add(box);

            const strip = new THREE.Mesh(stripGeo, stripMat);
            strip.name = 'TapeReelLabel';
            strip.position.set(x, caseTop - 0.06, front - 0.03 + 0.0015);
            bayGroup.add(strip);

            // Bright-nickel pull on every second case.
            if ((row + column) % 2 === 0) {
              const pull = new THREE.Mesh(pullGeo, pullMat);
              pull.name = 'TapeReelPull';
              pull.position.set(x, caseTop - 0.115, front - 0.03 + 0.006);
              bayGroup.add(pull);
            }
          }
        });
      }

      // Petrol-enamel header fascia with the linen bay name plate.
      const header = new THREE.Mesh(headerGeo, headerMat);
      header.name = 'TapeShelfHeader';
      header.position.set(0, H - HEADER_HEIGHT / 2, front - 0.015 - (D - 0.03) / 2);
      bayGroup.add(header);

      const plate = new THREE.Mesh(plateGeo, plateMat);
      plate.name = 'TapeShelfNamePlate';
      plate.position.set(0, H - HEADER_HEIGHT / 2, front - 0.0135);
      bayGroup.add(plate);

      anchorGroup.add(bayGroup);
    }

    group.add(anchorGroup);
  }

  return group;
}

/** Printed shift-log page: heading plus the ruled lines the operator writes on. */
function createShiftLogTexture(): THREE.CanvasTexture {
  const width = 256;
  const height = 320;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#eef1e8';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#2b3340';
  ctx.font = 'bold 32px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SHIFT LOG', width / 2, 52);

  ctx.strokeStyle = 'rgba(52, 62, 78, 0.5)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 8; i += 1) {
    const y = 96 + i * 28;
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(width - 24, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Operator desk dressing on the two terminal desks: a ceramic mug, the SHIFT LOG
 * clipboard and a pencil. Perfectly empty desktops are what makes a rendered
 * room read as a furniture catalogue, so the items are deliberately askew and
 * mirrored between the two desks instead of sitting in a neat row.
 */
export function createDeskItems(): THREE.Group {
  const group = new THREE.Group();
  group.name = ROOM_PROP_GROUP_NAMES.deskItems;

  const logTex = createShiftLogTexture();
  const ceramicMat = new THREE.MeshStandardMaterial({
    name: 'Prop_DeskMug_Ceramic',
    color: CLASSIC_PUTTY,
    roughness: 0.34,
    metalness: 0,
  });
  const coffeeMat = new THREE.MeshStandardMaterial({
    name: 'Prop_DeskMug_Coffee',
    color: 0x24150c,
    roughness: 0.22,
    metalness: 0,
  });
  const boardMat = new THREE.MeshStandardMaterial({
    name: 'Prop_DeskClipboard_Board',
    color: GRAPHITE_POLYMER,
    roughness: 0.62,
    metalness: 0.05,
  });
  const clipMat = new THREE.MeshStandardMaterial({
    name: 'Prop_DeskClipboard_Clip',
    color: BRIGHT_NICKEL,
    roughness: 0.3,
    metalness: 0.9,
  });
  const paperMat = new THREE.MeshStandardMaterial({
    name: 'Prop_ShiftLog_Paper',
    map: logTex,
    roughness: 0.78,
    metalness: 0,
  });
  const pencilMat = new THREE.MeshStandardMaterial({
    name: 'Prop_DeskPencil_Lacquer',
    color: OCHRE_ENAMEL,
    roughness: 0.42,
    metalness: 0,
  });
  const graphiteMat = new THREE.MeshStandardMaterial({
    name: 'Prop_DeskPencil_Graphite',
    color: 0x2c2c30,
    roughness: 0.55,
    metalness: 0.15,
  });

  const terminals: Array<{ id: 'vt52' | 'vt100' | 'ie15'; mirror: number }> = [
    { id: 'vt52', mirror: 1 },
    { id: 'vt100', mirror: -1 },
    { id: 'ie15', mirror: -1 },
  ];

  for (const { id, mirror } of terminals) {
    const placement = LAYOUT[id];
    // Desk-local frame: items sit straight on the tabletop at DESK_HEIGHT.
    const anchor = new THREE.Group();
    anchor.name = `DeskItems_${id}`;
    anchor.position.set(placement.position[0], DESK_HEIGHT, placement.position[2]);
    anchor.rotation.y = placement.yaw;

    // --- Ceramic mug on the side the operator keeps free ---
    const mugBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.032, 0.095, 18),
      ceramicMat,
    );
    mugBody.name = `DeskMug_Body_${id}`;
    mugBody.position.set(-0.6 * mirror, 0.0475, 0.03);

    const mugCoffee = new THREE.Mesh(new THREE.CircleGeometry(0.03, 16), coffeeMat);
    mugCoffee.name = `DeskMug_Coffee_${id}`;
    mugCoffee.rotation.x = -Math.PI / 2;
    mugCoffee.position.set(-0.6 * mirror, 0.089, 0.03);

    // TorusGeometry lays its loop in the XY plane with the hole along Z, so the
    // ring already spans the radial and vertical axes with a sideways opening —
    // the natural grip. Yawing it by 90 degrees would face the hole into the
    // ceramic wall instead.
    const mugHandle = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.006, 8, 16), ceramicMat);
    mugHandle.name = `DeskMug_Handle_${id}`;
    mugHandle.position.set(-0.636 * mirror, 0.05, 0.03);
    anchor.add(mugBody, mugCoffee, mugHandle);

    // --- SHIFT LOG clipboard, turned a few degrees off the desk edge ---
    const board = new THREE.Mesh(
      new RoundedBoxGeometry(0.235, 0.012, 0.315, 2, 0.004),
      boardMat,
    );
    board.name = `DeskClipboard_${id}`;
    board.position.set(0.56 * mirror, 0.006, -0.06);
    board.rotation.y = 0.21 * mirror;

    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.27), paperMat);
    sheet.name = `DeskShiftLog_${id}`;
    sheet.rotation.x = -Math.PI / 2;
    sheet.position.set(0, 0.0068, -0.004);

    const clip = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.008, 0.022), clipMat);
    clip.name = `DeskClipboardClip_${id}`;
    clip.position.set(0, 0.005, -0.145);

    board.add(sheet, clip);
    anchor.add(board);

    // --- Pencil left across the log ---
    const pencil = new THREE.Group();
    pencil.name = `DeskPencil_${id}`;
    pencil.position.set(0.55 * mirror, 0.019, -0.02);
    pencil.rotation.y = 0.31 * mirror;

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.15, 8), pencilMat);
    shaft.name = 'DeskPencil_Shaft';
    shaft.rotation.z = Math.PI / 2;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.0038, 0.018, 8), graphiteMat);
    tip.name = 'DeskPencil_Tip';
    tip.rotation.z = -Math.PI / 2;
    tip.position.set(0.084, 0, 0);

    pencil.add(shaft, tip);
    anchor.add(pencil);

    group.add(anchor);
  }

  return group;
}

/**
 * Builds every procedural room detail and returns the shared visibility /
 * lighting contract used by the room environment. Group structure:
 * RoomProps -> one named sub-group per detail family.
 */
export function createRoomProps(isSoftwareGl = false): RoomPropsApi {
  const group = new THREE.Group();
  group.name = 'RoomProps';

  const blindsRig = buildBlindsWindowsRig(isSoftwareGl);
  const blinds = blindsRig.group;
  const chairs = createChairs();
  const cabinets = createCabinets();
  const extinguisher = createExtinguisher();
  const tapeShelves = createTapeShelves();
  const deskItems = createDeskItems();
  group.add(blinds, chairs, cabinets, extinguisher, tapeShelves, deskItems);

  const groups: Record<keyof RoomPropsState, THREE.Group> = {
    blinds,
    chairs,
    cabinets,
    extinguisher,
    tapeShelves,
    deskItems,
  };

  // Collect resources once so dispose() releases geometry, materials and the
  // canvas textures even though the sub-builders only return THREE.Group.
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const materialByName = new Map<string, THREE.MeshStandardMaterial>();
  group.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (obj.geometry) geometries.add(obj.geometry);
    const list = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of list) {
      materials.add(mat);
      if (mat instanceof THREE.MeshStandardMaterial && mat.name) {
        materialByName.set(mat.name, mat);
      }
      if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshBasicMaterial) {
        if (mat.map) textures.add(mat.map);
      }
      if (mat instanceof THREE.MeshStandardMaterial && mat.emissiveMap && mat.emissiveMap !== mat.map) {
        textures.add(mat.emissiveMap);
      }
    }
  });

  const setVisible = (state: RoomPropsState) => {
    for (const key of Object.keys(groups) as Array<keyof RoomPropsState>) {
      groups[key].visible = state[key];
    }
  };

  let isNight = true;
  let elapsed = 0;

  const updateBeacons = () => {
    for (const mesh of blindsRig.nightOverlayMeshes) mesh.visible = isNight;
    for (const beaconGroup of blindsRig.nightBeaconGroups) beaconGroup.visible = isNight;
    if (!isNight) return;
    for (const beacon of blindsRig.beacons) {
      let pulse = 0;
      if (beacon.kind === 'strobe') {
        // Sharp aviation obstruction flash every ~2.2 s with soft residual ember glow.
        const cycle = Math.sin((elapsed + beacon.phase) * 2.85);
        pulse = 0.08 + 0.92 * Math.pow(Math.max(0, cycle), 7);
      } else if (beacon.kind === 'pulse') {
        const wave = Math.sin((elapsed + beacon.phase) * 1.9);
        pulse = 0.14 + 0.86 * Math.pow(Math.max(0, wave), 3);
      } else {
        // Gentle steady-breathing marker lamps.
        pulse = 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(elapsed * 0.9 + beacon.phase));
      }
      beacon.coreMat.opacity = beacon.peakOpacity * pulse;
      beacon.haloMat.opacity = beacon.peakOpacity * 0.78 * pulse;
      beacon.haloMesh.scale.setScalar(beacon.baseHaloScale * (0.72 + 0.36 * pulse));
    }
  };

  const applyLighting = (mode: LightingMode) => {
    const studio = mode === 'studio';
    isNight = !studio;
    const glazing = materialByName.get('Prop_Glazing_North');
    if (glazing) {
      glazing.emissiveIntensity = studio ? GLAZING_GLOW.studio : GLAZING_GLOW.night;
      glazing.emissive.setHex(studio ? GLAZING_NORTH : 0x5c89c4);
    }
    blindsRig.towerGlazingMat.emissiveIntensity = studio ? GLAZING_GLOW.studio : GLAZING_GLOW.night;
    blindsRig.towerGlazingMat.emissive.setHex(studio ? GLAZING_NORTH : 0x5c89c4);
    const slats = materialByName.get('Prop_Venetian_Linen');
    if (slats) {
      slats.emissiveIntensity = studio ? BLINDS_GLOW.studio : BLINDS_GLOW.night;
      slats.emissive.setHex(studio ? 0xfff2d0 : 0x7ba6dc);
    }

    blindsRig.patchMat.color.setHex(studio ? 0xd0e7ff : 0x5589cc);
    blindsRig.patchMat.opacity = studio ? 0.22 : 0.075;
    blindsRig.shaftMat.color.setHex(studio ? 0xc8e2ff : 0x5486c6);
    blindsRig.shaftMat.opacity = studio ? 0.055 : 0.018;

    for (const spot of blindsRig.windowLights) {
      spot.color.setHex(studio ? 0xd2e9ff : 0x5d90d6);
      spot.intensity = studio ? 2.6 : 0.52;
      spot.visible = spot.intensity > 0;
    }
    updateBeacons();
  };

  // All room props are static except pulsing beacon halos that animate scale at night
  // and night overlay/beacon groups whose visibility toggles by lighting mode.
  const animatedPropNodes = new Set<THREE.Object3D>([
    ...blindsRig.beacons.map((b) => b.haloMesh),
    ...blindsRig.nightOverlayMeshes,
    ...blindsRig.nightBeaconGroups,
  ]);
  const dynamicPropMats = new Set<THREE.Material>([
    blindsRig.towerGlazingMat,
    blindsRig.patchMat,
    blindsRig.shaftMat,
  ]);
  const northGlazing = materialByName.get('Prop_Glazing_North');
  const venetianLinen = materialByName.get('Prop_Venetian_Linen');
  if (northGlazing) dynamicPropMats.add(northGlazing);
  if (venetianLinen) dynamicPropMats.add(venetianLinen);
  for (const beacon of blindsRig.beacons) {
    dynamicPropMats.add(beacon.coreMat);
    dynamicPropMats.add(beacon.haloMat);
  }
  const PRESERVED_PROP_NAMES = new Set([
    'CabinetDrawerFront',
    'CabinetPull',
    'CabinetLabelRail',
    'CabinetLabelCard',
    'CabinetPlinth',
    'CabinetCarcass',
    'CabinetGapPlate',
    'CabinetVentLouvre',
    'TapeReelCase',
    'OpenTapeReelOxide',
    'OpenTapeReelFlange',
    'OpenTapeReelDivider',
    'TapeReelLabel',
    'TapeReelPull',
    'TapeShelfHeader',
    'TapeShelfNamePlate',
    'TapeShelfBoard',
    'TapeShelfLip',
    'TapeShelfPlinth',
    'BlindsSlats',
    'WindowGlazing',
    'TowerBeaconCore',
    'TowerBeaconHalo',
    'RoofBeaconCore',
    'RoofBeaconHalo',
    'ChairBackSpine',
    'ChairBackShell',
    'ChairBackCushion',
    'ChairSeatShell',
    'ChairSeatCushion',
  ]);
  const batchResult = batchStaticSubtree(group, {
    dynamicRoots: animatedPropNodes,
    dynamicMaterials: dynamicPropMats,
    canBatchMesh: (m) =>
      !PRESERVED_PROP_NAMES.has(m.name) && !m.name.startsWith('DeskMug_'),
    freezeMatrices: true,
    batchNamePrefix: 'RoomPropBatch',
  });
  for (const geo of batchResult.mergedGeometries) {
    geometries.add(geo);
  }

  const step = (dt: number) => {
    if (!isNight) return;
    elapsed += dt;
    updateBeacons();
  };

  const dispose = () => {
    for (const geo of geometries) geo.dispose();
    for (const mat of materials) mat.dispose();
    for (const tex of textures) tex.dispose();
  };

  return { group, setVisible, applyLighting, step, dispose };
}
