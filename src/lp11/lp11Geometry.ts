import * as THREE from 'three';
import {
  createStackedPaperEdgeTexture,
  PAPER_WEB_LINES,
  PRINT_HEAD_LINE_OFFSET,
  PaperStockType,
} from './paperRenderer';
import { LP_LINES_PER_PAGE } from './printerBuffer';

export type LP11ControlId = 'LINE_FEED' | 'FORM_FEED' | 'ONLINE' | 'POWER';

export interface LP11ControlDef {
  id: LP11ControlId;
  label: string;
  hexCode: string;
  nodeName: string;
}

export const LP11_CONTROLS: Record<LP11ControlId, LP11ControlDef> = {
  LINE_FEED: {
    id: 'LINE_FEED',
    label: 'LINE FEED',
    hexCode: '0x0A (LF)',
    nodeName: 'Key_LINE_FEED',
  },
  FORM_FEED: {
    id: 'FORM_FEED',
    label: 'FORM FEED',
    hexCode: '0x0C (FF)',
    nodeName: 'Key_FORM_FEED',
  },
  ONLINE: {
    id: 'ONLINE',
    label: 'ON LINE',
    hexCode: 'LP_CSR[7]',
    nodeName: 'Key_ONLINE',
  },
  POWER: {
    id: 'POWER',
    label: 'POWER',
    hexCode: 'AC MAINS',
    nodeName: 'Switch_POWER',
  },
};

export interface LP11ControlHandle {
  def: LP11ControlDef;
  group: THREE.Group;
  restLocalPos: THREE.Vector3;
  travel: number;
  currentPress: number;
  targetPress: number;
}

export interface LP11Assembly {
  root: THREE.Group;
  paperMaterial: THREE.MeshStandardMaterial;
  paperTexture: THREE.CanvasTexture;
  /** Live paper canvas of the rear output drape sheet (same renderer, taller span). */
  outputPaperCanvas: HTMLCanvasElement;
  outputPaperTexture: THREE.CanvasTexture;
  /** Paper rows the drape canvas covers. */
  outputPaperSpan: number;
  /** Lines to add to the print display line when painting the drape canvas. */
  outputPaperScrollOffset: number;
  controls: Map<LP11ControlId, LP11ControlHandle>;
  hitMeshes: THREE.Object3D[];
  hoodPivot: THREE.Group;
  tractors: THREE.Object3D[];
  ribbonSpools: THREE.Object3D[];
  printDrum: THREE.Object3D;
  hammerBar: THREE.Object3D;
  powerRocker: THREE.Object3D;
  outputStackGroup: THREE.Group;
  onlineLampMat: THREE.MeshStandardMaterial;
  readyLampMat: THREE.MeshStandardMaterial;
  powerLampMat: THREE.MeshStandardMaterial;
  onlineBtnMat: THREE.MeshStandardMaterial;
  /** Scrolls the instanced stripe / tractor-hole markers of the auxiliary paper sheets. */
  setPaperScroll: (line: number) => void;
  setPaperStock: (stock: PaperStockType) => void;
  setOnlineState: (online: boolean) => void;
  setPowerState: (powered: boolean) => void;
  setOutputStackPages: (pages: number) => void;
  dispose: () => void;
}

// ============================================================================
// AUTHORITATIVE 1974 DEC LP11-BA DIMENSIONS (meters, resting flush at y = 0)
// ============================================================================

const CAB_W = 0.76; // x in [-0.38, +0.38]
const CAB_X_L = -CAB_W / 2;
const CAB_X_R = CAB_W / 2;
const CAB_D = 0.56; // z in [-0.28, +0.28]
const CAB_Z_B = -CAB_D / 2;
const CAB_Z_F = CAB_D / 2;

const FOOT_H = 0.022;
const BASE_BOT_Y = FOOT_H;
const PEDESTAL_TOP_Y = 0.625;

// Asymmetric DEC layout (echoes VT52): wide left print bay + right dark operator control fascia
const BAY_X_L = -0.295;
const BAY_X_R = 0.115; // 410 mm wide bay cradling 386 mm continuous wide-carriage fanfold!
const BAY_CX = (BAY_X_L + BAY_X_R) / 2; // -0.090
const PANEL_X_L = 0.145;
const PANEL_X_R = 0.345; // 200 mm right control panel
const PANEL_CX = (PANEL_X_L + PANEL_X_R) / 2; // +0.245

const PAPER_W = 0.386; // authentic 14-7/8" continuous green-bar width (+ slight margin)
const PAPER_CENTER_X = BAY_CX;

// Paper path crest: the web rises to this apex, the rear drape leaves it. Both curves
// follow the same 45 mm arc and share the horizontal tangent at the apex, so the sheet
// crosses the seam without a visible fold.
const PAPER_CREST_Y = 0.942;
const PAPER_CREST_Z = -0.108;

// Paper curve (bottom UV v=0 enters below print head -> print line -> up through clear window -> over rear exit rail)
const PAPER_CONTROL_POINTS: [number, number][] = [
  // [y, z]
  [0.638, 0.118], // entering from lower supply feed chute (v=0)
  [0.692, 0.104], // passing over platen & hammer bank (PRINT LINE!)
  [0.750, 0.072], // visible directly inside sloped clear acoustic hood window
  [0.818, 0.022], // exiting upper throat past toothed tractor sprockets
  [0.872, -0.023], // rounding up over the top chrome exit guide bar
  [0.9086, -0.0645], // crest arc, 75 deg (same circle the rear drape continues)
  [0.9315, -0.0791], // crest arc, 40 deg
  [0.9413, -0.1002], // crest arc, 10 deg
  [PAPER_CREST_Y, PAPER_CREST_Z], // apex: horizontal tangent shared with the rear drape (v=1)
];

// ============================================================================
// PROCEDURAL TEXTURES
// ============================================================================

function createPebbleBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  let seed = 197405;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 108 + Math.floor(rand() * 40);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

function createDarkEnamelTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#33302c';
  ctx.fillRect(0, 0, size, size);
  let seed = 741974;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const s = 1 + rand() * 2;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,246,232,0.025)' : 'rgba(0,0,0,0.07)';
    ctx.fillRect(x, y, s, s);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createLp11BadgeTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 210;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Classic DEC [d][i][g][i][t][a][l] blocks
  const letters = ['d', 'i', 'g', 'i', 't', 'a', 'l'];
  const bw = 48;
  const bh = 54;
  const gap = 8;
  const totalW = letters.length * bw + (letters.length - 1) * gap;
  const startX = (w - totalW) / 2;
  const startY = 18;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 40px "DM Sans", Arial, sans-serif';
  letters.forEach((ch, idx) => {
    const x = startX + idx * (bw + gap);
    ctx.fillStyle = '#ded8c9';
    ctx.fillRect(x, startY, bw, bh);
    ctx.fillStyle = '#23201c';
    ctx.fillText(ch, x + bw / 2, startY + bh / 2 + 1);
  });

  ctx.fillStyle = '#ece7db';
  ctx.font = '700 66px "DM Sans", Arial, sans-serif';
  ctx.fillText('LP11', w / 2, 126);

  ctx.fillStyle = '#b4b0a4';
  ctx.font = '600 22px "IBM Plex Mono", monospace';
  ctx.fillText('LINE PRINTER · 132 COL', w / 2, 178);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPanelLabelsTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1f2023';
  ctx.fillRect(0, 0, w, h);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 22px "IBM Plex Mono", monospace';
  ctx.fillStyle = '#d9d5c9';
  const labels = ['PWR', 'RDY', 'ONLN', 'PAPER'];
  labels.forEach((lbl, idx) => {
    const x = (idx + 0.5) * (w / labels.length);
    ctx.fillText(lbl, x, 64);
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createControlButtonTexture(
  line1: string,
  line2: string | null,
  bgTop: string,
  bgBot: string,
  fg: string,
  border: string,
): THREE.CanvasTexture {
  const w = 256;
  const h = 160;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, bgTop);
  grad.addColorStop(1, bgBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = border;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (line2) {
    ctx.font = '700 42px "DM Sans", Arial, sans-serif';
    ctx.fillText(line1, w / 2, h * 0.36);
    ctx.fillText(line2, w / 2, h * 0.69);
  } else {
    ctx.font = '700 46px "DM Sans", Arial, sans-serif';
    ctx.fillText(line1, w / 2, h * 0.52);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRearNameplateTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 180;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#d8d2c3';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#5f594e';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  const letters = ['d', 'i', 'g', 'i', 't', 'a', 'l'];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 20px "DM Sans", Arial, sans-serif';
  letters.forEach((ch, idx) => {
    const x = 22 + idx * 22;
    ctx.fillStyle = '#1b1815';
    ctx.fillRect(x, 20, 19, 25);
    ctx.fillStyle = '#efe9dc';
    ctx.fillText(ch, x + 9.5, 32.5);
  });

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1c1916';
  ctx.font = '700 26px "IBM Plex Mono", monospace';
  ctx.fillText('MODEL  LP11 - BA', 194, 34);

  ctx.font = '600 18px "IBM Plex Mono", monospace';
  ctx.fillText('HIGH-SPEED LINE PRINTER · 300 LPM', 24, 78);
  ctx.fillText('COLUMNS: 132   FORM: 11 IN / 66 LPP', 24, 108);
  ctx.fillText('115/230 VAC  50/60 Hz   SN: LP-11482', 24, 138);
  ctx.font = '500 15px "DM Sans", Arial, sans-serif';
  ctx.fillText('Digital Equipment Corp. · Maynard, Mass. USA', 24, 162);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================================
// GEOMETRY HELPERS
// ============================================================================

/**
 * Builds the continuous curved fanfold paper web geometry along the arc-length-sampled YZ spline.
 * U spans X left->right (0..1); V spans bottom->top (0..1).
 */
function buildPaperWebGeometry(width: number, ctrlYZ: [number, number][], segs = 48): THREE.BufferGeometry {
  const pts3 = ctrlYZ.map(([y, z]) => new THREE.Vector3(0, y, z));
  const curve = new THREE.CatmullRomCurve3(pts3, false, 'catmullrom', 0.35);
  const sampled = curve.getSpacedPoints(segs);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const hw = width / 2;
  for (let i = 0; i <= segs; i++) {
    const p = sampled[i];
    const v = i / segs; // 0 = bottom entering platen, 1 = top exiting over rear bar
    positions.push(-hw, p.y, p.z);
    uvs.push(0, v);
    positions.push(hw, p.y, p.z);
    uvs.push(1, v);
  }

  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    // Front face normal (+Z/+Y toward viewer)
    indices.push(a, b, d, a, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Extrudes a 2D (z, y) side profile along world X from x0 to x1 with optional bevel.
 */
function extrudeSideX(
  zyPts: [number, number][],
  x0: number,
  x1: number,
  bevel?: { thickness: number; size: number; segments?: number },
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  zyPts.forEach(([z, y], idx) => {
    if (idx === 0) shape.moveTo(-z, y);
    else shape.lineTo(-z, y);
  });
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: x1 - x0,
    bevelEnabled: Boolean(bevel),
    bevelThickness: bevel?.thickness ?? 0,
    bevelSize: bevel?.size ?? 0,
    bevelSegments: bevel?.segments ?? 2,
    curveSegments: 12,
  });
  geo.rotateY(Math.PI / 2);
  geo.translate(x0, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a toothed tractor feed sprocket wheel group (flanges + radial pin pegs).
 */
function buildTractorWheel(
  radius: number,
  width: number,
  pinCount: number,
  matDark: THREE.Material,
  matMetal: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Group {
  const g = new THREE.Group();
  const drum = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(radius, radius, width, 24)),
    matDark,
  );
  drum.rotation.z = Math.PI / 2;
  g.add(drum);

  const hub = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(radius * 0.45, radius * 0.45, width + 0.008, 16)),
    matMetal,
  );
  hub.rotation.z = Math.PI / 2;
  g.add(hub);

  const pinGeo = trackGeo(new THREE.CylinderGeometry(0.0018, 0.0022, 0.0055, 8));
  for (let i = 0; i < pinCount; i++) {
    const a = (i / pinCount) * Math.PI * 2;
    const pin = new THREE.Mesh(pinGeo, matMetal);
    pin.position.set(0, Math.cos(a) * (radius + 0.0022), Math.sin(a) * (radius + 0.0022));
    pin.rotation.x = a;
    g.add(pin);
  }
  return g;
}

/**
 * Builds a decorative zigzag fanfold paper sheet stack with authentic striped edge texture.
 */
function buildFanfoldStack(
  w: number,
  d: number,
  h: number,
  topMat: THREE.Material,
  edgeMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Mesh {
  const geo = trackGeo(new THREE.BoxGeometry(w, h, d));
  const mesh = new THREE.Mesh(geo, [edgeMat, edgeMat, topMat, topMat, edgeMat, edgeMat]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

// ============================================================================
// MAIN ASSEMBLY BUILDER — 1974 DEC LP11-BA LINE PRINTER
// ============================================================================

export function buildLP11Printer(
  paperCanvas: HTMLCanvasElement,
  initialStock: PaperStockType = 'green-bar',
  maxAnisotropy = 4,
): LP11Assembly {
  const root = new THREE.Group();
  root.name = 'DEC_LP11_Printer';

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
  const darkEnamelTex = trackTex(createDarkEnamelTexture());

  // Vintage DEC material palette harmonizing cleanly with the VT52 companion!
  const matCream = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'DEC_LP11_Cream_Shell',
      color: 0xd8c39a,
      roughness: 0.48,
      metalness: 0.03,
      bumpMap: pebbleBump,
      bumpScale: 0.00032,
    }),
  );

  const matPedestal = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'DEC_LP11_Slate_Cabinet',
      map: darkEnamelTex,
      color: 0xffffff,
      roughness: 0.56,
      metalness: 0.14,
      bumpMap: pebbleBump,
      bumpScale: 0.00028,
    }),
  );

  const matDarkTrim = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'DEC_LP11_Dark_Trim',
      color: 0x22201d,
      roughness: 0.62,
      metalness: 0.08,
    }),
  );

  const matBayInterior = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'DEC_LP11_Bay_Interior',
      color: 0x1b1d20,
      roughness: 0.78,
      metalness: 0.18,
    }),
  );

  const matBrushedSteel = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Brushed_Steel',
      color: 0xc9cdd3,
      roughness: 0.28,
      metalness: 0.88,
    }),
  );

  const matChrome = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Chrome_Hardware',
      color: 0xe6e8ec,
      roughness: 0.12,
      metalness: 0.96,
    }),
  );

  const matBrass = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Machined_Brass',
      color: 0xc49f55,
      roughness: 0.26,
      metalness: 0.86,
    }),
  );

  const matRubber = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Rubber_Feet_Cable',
      color: 0x171513,
      roughness: 0.9,
      metalness: 0.0,
    }),
  );

  const matRibbon = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Inked_Fabric_Ribbon',
      color: 0x17161a,
      roughness: 0.92,
      metalness: 0.02,
    }),
  );

  // Subtle clear tinted acrylic acoustic lid (keeps printed text crystal sharp!)
  const matAcrylic = trackMat(
    new THREE.MeshPhysicalMaterial({
      name: 'Acoustic_Hood_Acrylic',
      color: 0xdbe6ef,
      transparent: true,
      opacity: 0.16,
      roughness: 0.08,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  // Live continuous fanfold paper CanvasTexture
  const paperTexture = trackTex(new THREE.CanvasTexture(paperCanvas));
  paperTexture.colorSpace = THREE.SRGBColorSpace;
  paperTexture.minFilter = THREE.LinearMipmapLinearFilter;
  paperTexture.magFilter = THREE.LinearFilter;
  paperTexture.generateMipmaps = true;

  const paperMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'LP11_Fanfold_Paper_Web',
      map: paperTexture,
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );

  const edgeTexGreen = trackTex(createStackedPaperEdgeTexture('green-bar'));
  const edgeTexBlue = trackTex(createStackedPaperEdgeTexture('blue-bar'));
  const edgeTexIvory = trackTex(createStackedPaperEdgeTexture('plain-ivory'));

  const matPaperEdge = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'LP11_Paper_Stack_Edge',
      map: edgeTexGreen,
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.0,
    }),
  );

  const matPaperTop = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'LP11_Paper_Stack_Top',
      color: 0xf1efe3,
      roughness: 0.90,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );

  // Status jewel lamps
  const powerLampMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Lamp_Power_Amber',
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 1.15,
      roughness: 0.22,
      metalness: 0.08,
    }),
  );
  const readyLampMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Lamp_Ready_Green',
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 1.05,
      roughness: 0.22,
      metalness: 0.08,
    }),
  );
  const onlineLampMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Lamp_Online_Green',
      color: 0x4ade80,
      emissive: 0x16a34a,
      emissiveIntensity: 1.35,
      roughness: 0.22,
      metalness: 0.08,
    }),
  );
  const paperOutLampMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Lamp_Paper_Out_Red',
      color: 0x5c2220,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.3,
      metalness: 0.08,
    }),
  );

  // =========================================================================
  // 1. LEVELING RUBBER FEET + LOWER STEEL PEDESTAL CABINET
  // =========================================================================
  const cabinetGroup = new THREE.Group();
  cabinetGroup.name = 'LP11_Pedestal_Cabinet';
  root.add(cabinetGroup);

  const footStemGeo = trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.014, 14));
  const footPadGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.032, 0.010, 20));
  [
    [-0.31, 0.21],
    [0.31, 0.21],
    [-0.31, -0.21],
    [0.31, -0.21],
  ].forEach(([fx, fz], idx) => {
    const pad = new THREE.Mesh(footPadGeo, matRubber);
    pad.position.set(fx, 0.005, fz);
    pad.castShadow = true;
    pad.receiveShadow = true;
    pad.name = `Foot_Pad_${idx + 1}`;
    cabinetGroup.add(pad);

    const stem = new THREE.Mesh(footStemGeo, matBrushedSteel);
    stem.position.set(fx, 0.016, fz);
    cabinetGroup.add(stem);
  });

  // Main pedestal recessed dark plinth
  const plinth = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(CAB_W - 0.06, 0.048, CAB_D - 0.06)),
    matDarkTrim,
  );
  plinth.position.set(0, BASE_BOT_Y + 0.024, 0);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  cabinetGroup.add(plinth);

  // Side walls (left & right vertical steel panels)
  const pedH = PEDESTAL_TOP_Y - (BASE_BOT_Y + 0.048);
  const pedMidY = BASE_BOT_Y + 0.048 + pedH / 2;

  const sideWallGeo = trackGeo(new THREE.BoxGeometry(0.038, pedH, CAB_D - 0.012));
  const leftWall = new THREE.Mesh(sideWallGeo, matPedestal);
  leftWall.position.set(CAB_X_L + 0.019, pedMidY, 0);
  leftWall.castShadow = true;
  leftWall.receiveShadow = true;
  cabinetGroup.add(leftWall);

  const rightWall = new THREE.Mesh(sideWallGeo, matPedestal);
  rightWall.position.set(CAB_X_R - 0.019, pedMidY, 0);
  rightWall.castShadow = true;
  rightWall.receiveShadow = true;
  cabinetGroup.add(rightWall);

  // Rear pedestal enclosure wall
  const rearWall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(CAB_W - 0.04, pedH, 0.032)),
    matPedestal,
  );
  rearWall.position.set(0, pedMidY, CAB_Z_B + 0.016);
  rearWall.castShadow = true;
  rearWall.receiveShadow = true;
  cabinetGroup.add(rearWall);

  // Lower supply shelf floor inside open paper bin
  const supplyShelf = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(CAB_W - 0.072, 0.024, CAB_D - 0.06)),
    matDarkTrim,
  );
  supplyShelf.position.set(0, BASE_BOT_Y + 0.060, 0);
  supplyShelf.receiveShadow = true;
  cabinetGroup.add(supplyShelf);

  // Inner back divider behind paper supply bin so front lower opening looks authentically deep
  const supplyBackDivider = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(CAB_W - 0.072, pedH - 0.02, 0.016)),
    matBayInterior,
  );
  supplyBackDivider.position.set(0, pedMidY, -0.06);
  cabinetGroup.add(supplyBackDivider);

  // Front vertical trim column dividing left open paper bin from right access door
  const frontDivider = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.024, pedH, 0.028)),
    matDarkTrim,
  );
  frontDivider.position.set(BAY_X_R + 0.015, pedMidY, CAB_Z_F - 0.018);
  cabinetGroup.add(frontDivider);

  // Right-side front louvered electronics door
  const rightDoorW = CAB_X_R - 0.038 - (BAY_X_R + 0.027);
  const rightDoorCx = (BAY_X_R + 0.027 + CAB_X_R - 0.038) / 2;
  const rightDoor = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(rightDoorW - 0.008, pedH - 0.022, 0.018)),
    matPedestal,
  );
  rightDoor.position.set(rightDoorCx, pedMidY, CAB_Z_F - 0.018);
  rightDoor.castShadow = true;
  rightDoor.receiveShadow = true;
  cabinetGroup.add(rightDoor);

  // Classic DEC horizontal brushed aluminum door handle strip & lock
  const doorTrim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(rightDoorW - 0.018, 0.012, 0.006)),
    matBrushedSteel,
  );
  doorTrim.position.set(rightDoorCx, pedMidY + 0.12, CAB_Z_F - 0.007);
  cabinetGroup.add(doorTrim);

  const doorLock = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.010, 16)),
    matChrome,
  );
  doorLock.rotation.x = Math.PI / 2;
  doorLock.position.set(rightDoorCx - rightDoorW * 0.30, pedMidY + 0.16, CAB_Z_F - 0.007);
  cabinetGroup.add(doorLock);

  // Crisp front louvers on electronics door (instanced slats)
  const louverGeo = trackGeo(new THREE.BoxGeometry(rightDoorW - 0.044, 0.007, 0.008));
  const louverCount = 12;
  const louvers = new THREE.InstancedMesh(louverGeo, matDarkTrim, louverCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < louverCount; i++) {
    dummy.position.set(rightDoorCx, BASE_BOT_Y + 0.12 + i * 0.018, CAB_Z_F - 0.007);
    dummy.rotation.set(0.35, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    louvers.setMatrixAt(i, dummy.matrix);
  }
  louvers.instanceMatrix.needsUpdate = true;
  louvers.computeBoundingSphere();
  cabinetGroup.add(louvers);

  // Single extruded brushed-steel perimeter collar with paper-feed throat cutout
  // (replaces four overlapping boxes whose coplanar faces caused z-fighting).
  const collarPad = 0.005;
  const collarOutX0 = CAB_X_L - collarPad;
  const collarOutX1 = CAB_X_R + collarPad;
  const collarOutZ0 = CAB_Z_B - collarPad;
  const collarOutZ1 = CAB_Z_F + collarPad;
  const throatZ0 = 0.056;
  const throatZ1 = 0.2395;

  const collarShape = new THREE.Shape();
  collarShape.moveTo(collarOutX0, -collarOutZ1);
  collarShape.lineTo(collarOutX1, -collarOutZ1);
  collarShape.lineTo(collarOutX1, -collarOutZ0);
  collarShape.lineTo(collarOutX0, -collarOutZ0);
  collarShape.closePath();

  const throatHole = new THREE.Path();
  throatHole.moveTo(BAY_X_L, -throatZ1);
  throatHole.lineTo(BAY_X_L, -throatZ0);
  throatHole.lineTo(BAY_X_R, -throatZ0);
  throatHole.lineTo(BAY_X_R, -throatZ1);
  throatHole.closePath();
  collarShape.holes.push(throatHole);

  const collarGeo = trackGeo(
    new THREE.ExtrudeGeometry(collarShape, {
      depth: 0.020,
      bevelEnabled: false,
    }),
  );
  collarGeo.rotateX(-Math.PI / 2);
  collarGeo.translate(0, PEDESTAL_TOP_Y - 0.014, 0);
  const collar = new THREE.Mesh(collarGeo, matBrushedSteel);
  collar.name = 'Pedestal_Top_Collar';
  collar.castShadow = true;
  collar.receiveShadow = true;
  cabinetGroup.add(collar);

  // Thick lower supply fanfold stack resting neatly inside the front-left paper bay!
  const supplyStack = buildFanfoldStack(
    PAPER_W - 0.006,
    0.265,
    0.195,
    matPaperTop,
    matPaperEdge,
    trackGeo,
  );
  supplyStack.name = 'Paper_Supply_Stack';
  supplyStack.position.set(PAPER_CENTER_X, BASE_BOT_Y + 0.072 + 0.195 / 2, 0.095);
  cabinetGroup.add(supplyStack);

  // Subtle folded transition sheet climbing from supply stack into the lower printer feed slot
  const feedSheetCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, BASE_BOT_Y + 0.268, 0.215),
    new THREE.Vector3(0, 0.455, 0.220),
    new THREE.Vector3(0, 0.565, 0.175),
    new THREE.Vector3(0, 0.642, 0.118),
  ]);
  const feedSegs = 20;
  const feedPts = feedSheetCurve.getSpacedPoints(feedSegs);
  const fPos: number[] = [];
  const fUv: number[] = [];
  const fIdx: number[] = [];
  for (let i = 0; i <= feedSegs; i++) {
    const p = feedPts[i];
    fPos.push(PAPER_CENTER_X - PAPER_W / 2, p.y, p.z, PAPER_CENTER_X + PAPER_W / 2, p.y, p.z);
    fUv.push(0, i / feedSegs, 1, i / feedSegs);
  }
  for (let i = 0; i < feedSegs; i++) {
    const a = i * 2;
    fIdx.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }
  const feedGeo = trackGeo(new THREE.BufferGeometry());
  feedGeo.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
  feedGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fUv, 2));
  feedGeo.setIndex(fIdx);
  feedGeo.computeVertexNormals();
  const lowerFeedSheet = new THREE.Mesh(feedGeo, matPaperTop);
  lowerFeedSheet.name = 'Paper_Lower_Feed_Web';
  lowerFeedSheet.castShadow = true;
  lowerFeedSheet.receiveShadow = true;
  cabinetGroup.add(lowerFeedSheet);

  // Shared vertical rhythm: derive one printed text row length on the live paper web
  // curve so every paper surface (web canvas, curved strips, output stack top) uses
  // the same stripe height and tractor hole spacing.
  const paperWebCurve = new THREE.CatmullRomCurve3(
    PAPER_CONTROL_POINTS.map(([y, z]) => new THREE.Vector3(0, y, z)),
    false,
    'catmullrom',
    0.35,
  );
  const lineWorldPitch = paperWebCurve.getLength() / PAPER_WEB_LINES;
  const holeOffsetX = PAPER_W * 0.476;
  const holeLocalX = [PAPER_CENTER_X - holeOffsetX, PAPER_CENTER_X + holeOffsetX];

  // Subtle green-bar stripe bars lying flush along the lower feed sheet for continuity
  const feedStripeGeo = trackGeo(
    new THREE.BoxGeometry(PAPER_W - 0.036, lineWorldPitch * 0.92, 0.0006),
  );
  const matGreenBandHint = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Paper_Stripe_Hint',
      color: 0xc8e0cb,
      roughness: 0.9,
      metalness: 0.0,
    }),
  );

  // The auxiliary paper sheets (lower feed web, rear output drape) are solid-colored
  // meshes, so their stripe rows and tractor pin holes are instanced markers. They must
  // travel with the paper feed, otherwise the sheet reads as a frozen print.
  const paperMarkerUpdates: Array<(phaseLines: number) => void> = [];
  let lastPaperScroll = 0;

  const addCurvedStripeMarkers = (
    curve: THREE.CatmullRomCurve3,
    parent: THREE.Object3D,
  ) => {
    const lines = Math.max(1, Math.round(curve.getLength() / lineWorldPitch));
    const stripeCount = Math.max(1, Math.ceil(lines / 2));
    const span = stripeCount * 2; // one striped row, one blank row (through one per line)
    const inst = new THREE.InstancedMesh(feedStripeGeo, matGreenBandHint, stripeCount);
    inst.name = `${parent.name || 'Paper'}_Stripe_Bands`;

    const layout = (phaseLines: number): void => {
      for (let i = 0; i < stripeCount; i++) {
        const row = (((i * 2 + phaseLines) % span) + span) % span;
        // A row rolled past the open end of the sheet stays hidden instead of piling up.
        const visible = row + 0.5 <= lines ? 1 : 0;
        const u = Math.min(1, (row + 0.5) / lines);
        const p = curve.getPointAt(u);
        const tang = curve.getTangentAt(u);
        const tLen = Math.hypot(tang.y, tang.z) || 1;
        const ny = -tang.z / tLen;
        const nz = tang.y / tLen;
        dummy.position.set(PAPER_CENTER_X, p.y + ny * 0.0004, p.z + nz * 0.0004);
        dummy.rotation.set(Math.atan2(tang.z, tang.y), 0, 0);
        dummy.scale.set(visible, visible, visible);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
    };

    layout(0);
    inst.computeBoundingSphere();
    parent.add(inst);
    paperMarkerUpdates.push(layout);
  };

  // The printed paper web gets its tractor pin holes from the live canvas texture.
  // The auxiliary curved strips (lower feed web + rear output drape) are solid-colored
  // meshes, so replicate the same pin hole pattern as lightweight instanced discs.
  const holeFillMat = trackMat(
    new THREE.MeshBasicMaterial({
      name: 'Paper_Tractor_Hole_Void',
      color: 0x24272c,
      side: THREE.DoubleSide,
    }),
  );
  const holeRimMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Paper_Tractor_Hole_Rim',
      color: 0xc6c2b4,
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  const holeDiscGeo = trackGeo(new THREE.CircleGeometry(1, 16));
  // Pin hole diameter = 0.6 text row height, smaller than a character cell.
  const holeRadiusWorld = lineWorldPitch * 0.3;
  const holeRimRadiusWorld = holeRadiusWorld * 1.25;

  const addTractorHoleMarkers = (
    curve: THREE.CatmullRomCurve3,
    parent: THREE.Object3D,
  ) => {
    const lines = Math.max(1, Math.round(curve.getLength() / lineWorldPitch));
    const instanceCount = lines * holeLocalX.length;
    const rimInst = new THREE.InstancedMesh(holeDiscGeo, holeRimMat, instanceCount);
    const voidInst = new THREE.InstancedMesh(holeDiscGeo, holeFillMat, instanceCount);
    const tag = parent.name || 'Paper';
    rimInst.name = `${tag}_Tractor_Hole_Rims`;
    voidInst.name = `${tag}_Tractor_Hole_Voids`;

    const zAxis = new THREE.Vector3(0, 0, 1);
    const layout = (phaseLines: number): void => {
      let idx = 0;
      for (let i = 0; i < lines; i++) {
        // One pin hole per text row, rolled along the sheet with the paper feed.
        const row = (((i + phaseLines) % lines) + lines) % lines;
        const u = Math.min(1, (row + 0.5) / lines);
        const p = curve.getPointAt(u);
        const tang = curve.getTangentAt(u);
        const tLen = Math.hypot(tang.y, tang.z) || 1;
        const ny = -tang.z / tLen;
        const nz = tang.y / tLen;
        // Circle disc faces +Z locally; align it with the sheet front normal (same
        // side as the green-bar stripe hints).
        const quat = new THREE.Quaternion().setFromUnitVectors(
          zAxis,
          new THREE.Vector3(0, ny, nz),
        );
        for (const hx of holeLocalX) {
          dummy.position.set(hx, p.y + ny * 0.00045, p.z + nz * 0.00045);
          dummy.quaternion.copy(quat);
          dummy.scale.set(holeRimRadiusWorld, holeRimRadiusWorld, 1);
          dummy.updateMatrix();
          rimInst.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(hx, p.y + ny * 0.00065, p.z + nz * 0.00065);
          dummy.scale.set(holeRadiusWorld, holeRadiusWorld, 1);
          dummy.updateMatrix();
          voidInst.setMatrixAt(idx, dummy.matrix);
          idx++;
        }
      }
      rimInst.instanceMatrix.needsUpdate = true;
      voidInst.instanceMatrix.needsUpdate = true;
    };

    layout(0);
    rimInst.computeBoundingSphere();
    voidInst.computeBoundingSphere();
    parent.add(rimInst);
    parent.add(voidInst);
    paperMarkerUpdates.push(layout);
  };

  // The fanfold form separator (one 66-line perforation per sheet) has to run along
  // the auxiliary sheets too: it climbs the lower feed web out of the tray and slides
  // down the rear drape onto the output stack, never standing still.
  const perfBarMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Paper_Form_Perforation',
      color: 0x6f7d70,
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  const perfBarGeo = trackGeo(
    new THREE.BoxGeometry(PAPER_W - 0.036, lineWorldPitch * 0.1, 0.0008),
  );

  /**
   * `absLineAtRowZero(lines)` is the absolute paper line index lying on the sheet's
   * row 0. Rows count against the paper flow, so the absolute line index drops by one
   * per row and a form separator lands wherever that index is a page multiple.
   */
  const addFormPerforationMarkers = (
    curve: THREE.CatmullRomCurve3,
    parent: THREE.Object3D,
    absLineAtRowZero: (lines: number) => number,
  ) => {
    const lines = Math.max(1, Math.round(curve.getLength() / lineWorldPitch));
    const capacity = Math.max(1, Math.ceil(lines / LP_LINES_PER_PAGE) + 1);
    const absRowZero = absLineAtRowZero(lines);
    const inst = new THREE.InstancedMesh(perfBarGeo, perfBarMat, capacity);
    inst.name = `${parent.name || 'Paper'}_Form_Perforations`;

    const layout = (phaseLines: number): void => {
      const base =
        (((absRowZero + phaseLines) % LP_LINES_PER_PAGE) + LP_LINES_PER_PAGE) % LP_LINES_PER_PAGE;
      let idx = 0;
      for (let i = 0; i < capacity; i++) {
        const row = base + i * LP_LINES_PER_PAGE;
        if (row >= lines) break;
        const u = Math.min(1, (row + 0.5) / lines);
        const p = curve.getPointAt(u);
        const tang = curve.getTangentAt(u);
        const tLen = Math.hypot(tang.y, tang.z) || 1;
        const ny = -tang.z / tLen;
        const nz = tang.y / tLen;
        dummy.position.set(PAPER_CENTER_X, p.y + ny * 0.00055, p.z + nz * 0.00055);
        dummy.rotation.set(Math.atan2(tang.z, tang.y), 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
        idx++;
      }
      for (let i = idx; i < capacity; i++) {
        dummy.position.set(0, 0, 0);
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
    };

    layout(0);
    inst.computeBoundingSphere();
    parent.add(inst);
    paperMarkerUpdates.push(layout);
  };

  addCurvedStripeMarkers(feedSheetCurve, cabinetGroup);
  addTractorHoleMarkers(feedSheetCurve, cabinetGroup);
  // Row 0 of the feed web sits in the tray, a full web height behind the print head.
  addFormPerforationMarkers(feedSheetCurve, cabinetGroup, (lines) => PRINT_HEAD_LINE_OFFSET + lines);

  // =========================================================================
  // 2. UPPER CREAM-TAN DEC HOUSING (Cheeks, Rear Deck, Sloped Panel Bay)
  // =========================================================================
  const upperShell = new THREE.Group();
  upperShell.name = 'LP11_Upper_Cream_Housing';
  root.add(upperShell);

  // Classic sloped wedge profile matching VT52 industrial design DNA
  const cheekProfile: [number, number][] = [
    [CAB_Z_F, PEDESTAL_TOP_Y + 0.004],
    [CAB_Z_F, 0.695],
    [0.145, 0.785],
    [-0.015, 0.858],
    [CAB_Z_B, 0.858],
    [CAB_Z_B, PEDESTAL_TOP_Y + 0.004],
  ];

  // Left outer cheek flange
  const leftCheek = new THREE.Mesh(
    trackGeo(
      extrudeSideX(cheekProfile, CAB_X_L + 0.004, BAY_X_L - 0.004, {
        thickness: 0.004,
        size: 0.004,
        segments: 3,
      }),
    ),
    matCream,
  );
  leftCheek.name = 'Chassis_Left_Cheek';
  leftCheek.castShadow = true;
  leftCheek.receiveShadow = true;
  upperShell.add(leftCheek);

  // Center-right divider & right fascia housing block
  const rightUpperBody = new THREE.Mesh(
    trackGeo(
      extrudeSideX(cheekProfile, BAY_X_R + 0.004, CAB_X_R - 0.004, {
        thickness: 0.004,
        size: 0.004,
        segments: 3,
      }),
    ),
    matCream,
  );
  rightUpperBody.name = 'Chassis_Right_Housing';
  rightUpperBody.castShadow = true;
  rightUpperBody.receiveShadow = true;
  upperShell.add(rightUpperBody);

  // Rear solid upper deck bridge behind the paper path
  const rearBridgeProfile: [number, number][] = [
    [-0.032, PEDESTAL_TOP_Y + 0.004],
    [-0.032, 0.852],
    [CAB_Z_B, 0.852],
    [CAB_Z_B, PEDESTAL_TOP_Y + 0.004],
  ];
  const rearBridge = new THREE.Mesh(
    trackGeo(
      extrudeSideX(rearBridgeProfile, BAY_X_L - 0.004, BAY_X_R + 0.004, {
        thickness: 0.002,
        size: 0.003,
        segments: 2,
      }),
    ),
    matCream,
  );
  rearBridge.name = 'Chassis_Rear_Bridge';
  rearBridge.castShadow = true;
  rearBridge.receiveShadow = true;
  upperShell.add(rearBridge);

  // Front lip sill right below the paper feed slot
  const frontLipProfile: [number, number][] = [
    [CAB_Z_F, PEDESTAL_TOP_Y + 0.004],
    [CAB_Z_F, 0.678],
    [0.145, 0.678],
    [0.145, PEDESTAL_TOP_Y + 0.004],
  ];
  const frontLip = new THREE.Mesh(
    trackGeo(
      extrudeSideX(frontLipProfile, BAY_X_L - 0.004, BAY_X_R + 0.004, {
        thickness: 0.002,
        size: 0.003,
        segments: 2,
      }),
    ),
    matCream,
  );
  frontLip.name = 'Chassis_Front_Lip';
  frontLip.castShadow = true;
  frontLip.receiveShadow = true;
  upperShell.add(frontLip);

  // Dark matte recessed cavity plate directly behind paper path
  const bayBackWall = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(BAY_X_R - BAY_X_L + 0.008, 0.24, 0.022)),
    matBayInterior,
  );
  bayBackWall.position.set(BAY_CX, 0.745, -0.026);
  bayBackWall.receiveShadow = true;
  upperShell.add(bayBackWall);

  // =========================================================================
  // 3. INTERNAL PRECISION PRINT MECHANISM (Drum, Hammer Bank, Ribbon, Tractors)
  // =========================================================================
  const mechGroup = new THREE.Group();
  mechGroup.name = 'LP11_Print_Mechanism';
  root.add(mechGroup);

  const bayInnerW = BAY_X_R - BAY_X_L - 0.006;

  // Heavy machined steel print drum sitting directly behind the print line
  const printDrum = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.022, 0.022, bayInnerW - 0.02, 28)),
    matBrushedSteel,
  );
  printDrum.rotation.z = Math.PI / 2;
  printDrum.position.set(BAY_CX, 0.692, 0.072);
  printDrum.name = 'Print_Drum';
  mechGroup.add(printDrum);

  // Subtle engraved brass end-rings on the print drum
  [-bayInnerW * 0.46, bayInnerW * 0.46].forEach((dx) => {
    const collar = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.012, 20)),
      matBrass,
    );
    collar.rotation.z = Math.PI / 2;
    collar.position.set(BAY_CX + dx, 0.692, 0.072);
    mechGroup.add(collar);
  });

  // Hammer bank / ribbon guide bar sitting cleanly IN FRONT of the active print line (y = 0.692)
  const hammerBar = new THREE.Group();
  hammerBar.name = 'Hammer_Bank_Bar';
  hammerBar.position.set(BAY_CX, 0.688, 0.128);
  mechGroup.add(hammerBar);

  const barBody = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(PAPER_W + 0.012, 0.014, 0.014)),
    matBrushedSteel,
  );
  barBody.castShadow = true;
  hammerBar.add(barBody);

  // Tiny dark hammer slots across the bar face
  const slotGeo = trackGeo(new THREE.BoxGeometry(0.003, 0.008, 0.003));
  const slotInst = new THREE.InstancedMesh(slotGeo, matDarkTrim, 32);
  for (let i = 0; i < 32; i++) {
    const sx = -PAPER_W / 2 + 0.02 + (i / 31) * (PAPER_W - 0.04);
    dummy.position.set(sx, 0, 0.0072);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    slotInst.setMatrixAt(i, dummy.matrix);
  }
  slotInst.instanceMatrix.needsUpdate = true;
  slotInst.computeBoundingSphere();
  hammerBar.add(slotInst);

  // Inked black fabric ribbon tape running horizontally right along the hammer bar
  const ribbonTape = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(PAPER_W + 0.008, 0.011, 0.0018)),
    matRibbon,
  );
  ribbonTape.position.set(BAY_CX, 0.694, 0.112);
  mechGroup.add(ribbonTape);

  // Dual side ribbon spools (rotate smoothly during printing!)
  const ribbonSpools: THREE.Object3D[] = [];
  [-PAPER_W / 2 - 0.006, PAPER_W / 2 + 0.006].forEach((rx, idx) => {
    const spool = new THREE.Group();
    spool.name = `Ribbon_Spool_${idx === 0 ? 'Left' : 'Right'}`;
    spool.position.set(BAY_CX + rx, 0.696, 0.120);

    const core = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 0.016, 18)),
      matRibbon,
    );
    spool.add(core);
    const flangeTop = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.020, 0.020, 0.0025, 18)),
      matDarkTrim,
    );
    flangeTop.position.y = 0.009;
    spool.add(flangeTop);
    const knob = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.004, 0.005, 0.022)),
      matChrome,
    );
    knob.position.y = 0.011;
    spool.add(knob);

    mechGroup.add(spool);
    ribbonSpools.push(spool);
  });

  // Upper drive shaft + DUAL TOOTHED TRACTOR FEED SPROCKETS flanking the green-bar pin holes!
  const tractorShaftY = 0.785;
  const tractorShaftZ = 0.044;
  const tractorShaft = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.006, 0.006, bayInnerW + 0.012, 16)),
    matChrome,
  );
  tractorShaft.rotation.z = Math.PI / 2;
  tractorShaft.position.set(BAY_CX, tractorShaftY, tractorShaftZ);
  mechGroup.add(tractorShaft);

  const tractors: THREE.Object3D[] = [];
  const leftHoleWorldX = PAPER_CENTER_X - PAPER_W * 0.476;
  const rightHoleWorldX = PAPER_CENTER_X + PAPER_W * 0.476;

  [leftHoleWorldX, rightHoleWorldX].forEach((tx, idx) => {
    const wheel = buildTractorWheel(0.014, 0.013, 12, matDarkTrim, matChrome, trackGeo);
    wheel.name = `Tractor_${idx === 0 ? 'Left' : 'Right'}`;
    wheel.position.set(tx, tractorShaftY, tractorShaftZ);
    mechGroup.add(wheel);
    tractors.push(wheel);

    // Tractor clamp shoe bracket hugging paper margin
    const clamp = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.024, 0.036, 0.012)),
      matDarkTrim,
    );
    clamp.position.set(tx, tractorShaftY + 0.004, tractorShaftZ + 0.024);
    clamp.rotation.x = -0.58;
    mechGroup.add(clamp);

    const latch = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.008, 0.016, 0.004)),
      matBrushedSteel,
    );
    latch.position.set(tx, tractorShaftY + 0.012, tractorShaftZ + 0.031);
    latch.rotation.x = -0.58;
    mechGroup.add(latch);
  });

  // Sleek chrome upper paper tear/bail guide bar at the exit crest
  const bailBar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0055, 0.0055, bayInnerW + 0.016, 16)),
    matChrome,
  );
  bailBar.rotation.z = Math.PI / 2;
  bailBar.position.set(BAY_CX, 0.876, -0.028);
  bailBar.name = 'Paper_Bail_Bar';
  mechGroup.add(bailBar);

  // =========================================================================
  // 4. CONTINUOUS STRIPED FANFOLD PAPER WEB (Live 2048×1536 CanvasTexture!)
  // =========================================================================
  const paperWebGeo = trackGeo(buildPaperWebGeometry(PAPER_W, PAPER_CONTROL_POINTS, 56));
  const paperWebMesh = new THREE.Mesh(paperWebGeo, paperMaterial);
  paperWebMesh.name = 'Paper_Web';
  paperWebMesh.position.x = PAPER_CENTER_X;
  paperWebMesh.castShadow = false;
  paperWebMesh.receiveShadow = true;
  root.add(paperWebMesh);

  // =========================================================================
  // 5. HINGED TINTED ACRYLIC ACOUSTIC HOOD (Smoothly opens/closes!)
  // =========================================================================
  const hoodPivot = new THREE.Group();
  hoodPivot.name = 'Acoustic_Hood_Pivot';
  // Hinge mounted slightly forward of the paper exit slot so exiting fanfold never clips the cover
  hoodPivot.position.set(BAY_CX, 0.864, 0.042);
  root.add(hoodPivot);

  const hoodW = BAY_X_R - BAY_X_L + 0.006;
  const hoodLen = 0.258;
  const hoodAngle = Math.atan2(0.864 - 0.692, 0.268 - 0.042); // ~0.650 rad (37.2 deg)

  const hoodTiltGroup = new THREE.Group();
  hoodTiltGroup.rotation.x = hoodAngle;
  hoodPivot.add(hoodTiltGroup);

  // Outer frame bars around clear acrylic viewing pane
  const barThick = 0.016;
  const frameLeft = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(barThick, 0.010, hoodLen)),
    matDarkTrim,
  );
  frameLeft.position.set(-hoodW / 2 + barThick / 2, 0.006, hoodLen / 2);
  hoodTiltGroup.add(frameLeft);

  const frameRight = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(barThick, 0.010, hoodLen)),
    matDarkTrim,
  );
  frameRight.position.set(hoodW / 2 - barThick / 2, 0.006, hoodLen / 2);
  hoodTiltGroup.add(frameRight);

  const frameFront = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(hoodW, 0.012, 0.018)),
    matDarkTrim,
  );
  frameFront.position.set(0, 0.006, hoodLen - 0.009);
  hoodTiltGroup.add(frameFront);

  const frameRear = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(hoodW, 0.012, 0.014)),
    matDarkTrim,
  );
  frameRear.position.set(0, 0.006, 0.007);
  hoodTiltGroup.add(frameRear);

  // Brushed chrome lift handle across front lip of acoustic cover
  const handleBar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0055, 0.0055, hoodW * 0.42, 16)),
    matChrome,
  );
  handleBar.rotation.z = Math.PI / 2;
  handleBar.position.set(0, 0.018, hoodLen - 0.010);
  hoodTiltGroup.add(handleBar);

  [-hoodW * 0.19, hoodW * 0.19].forEach((hx) => {
    const post = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.004, 0.004, 0.014, 10)),
      matChrome,
    );
    post.position.set(hx, 0.012, hoodLen - 0.010);
    hoodTiltGroup.add(post);
  });

  // Crystal-clear subtle tinted acrylic window pane (renderOrder 5 so paper behind is sharp!)
  const acrylicPane = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(hoodW - barThick * 2 + 0.002, 0.004, hoodLen - 0.032)),
    matAcrylic,
  );
  acrylicPane.position.set(0, 0.007, hoodLen / 2 + 0.002);
  acrylicPane.renderOrder = 5;
  acrylicPane.name = 'Acoustic_Hood_Window';
  hoodTiltGroup.add(acrylicPane);

  // Small rubber bumper stops on chassis under the hood front lip
  [-hoodW / 2 + 0.02, hoodW / 2 - 0.02].forEach((bx) => {
    const bump = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.005, 0.006, 0.004, 12)),
      matRubber,
    );
    bump.position.set(BAY_CX + bx, 0.680, 0.258);
    upperShell.add(bump);
  });

  // =========================================================================
  // 6. RIGHT-HAND SLOPED OPERATOR CONTROL PANEL (DEC Badge, Lamps, Buttons!)
  // =========================================================================
  const panelSlopeAngle = -Math.atan2(0.858 - 0.695, 0.145 - (-0.015)) + Math.PI / 2;
  // Normal of sloped face between (y=0.695, z=0.28) and (y=0.858, z=-0.015)
  const pDz = 0.145 - (-0.015);
  const pDy = 0.858 - 0.785;
  const slopeAngle = Math.atan2(pDz, pDy); // angle tilting upward facing +Z/+Y
  void panelSlopeAngle;
  void slopeAngle;

  const panelGroup = new THREE.Group();
  panelGroup.name = 'LP11_Operator_Control_Panel';
  // Seated cleanly flush on the sloped front face of rightUpperBody:
  // mid of segment (z=0.28, y=0.695) -> (z=0.145, y=0.785)
  const segDz = CAB_Z_F - 0.145; // 0.135
  const segDy = 0.785 - 0.695; // 0.090
  const segLen = Math.hypot(segDz, segDy); // 0.162
  const panelTiltX = -Math.atan2(segDz, segDy); // negative X rotates +Z upward to face normal (+Y, +Z)!
  panelGroup.position.set(PANEL_CX, (0.695 + 0.785) / 2 + 0.003, (CAB_Z_F + 0.145) / 2 + 0.004);
  panelGroup.rotation.x = panelTiltX;
  root.add(panelGroup);

  const panelW = PANEL_X_R - PANEL_X_L; // 0.200
  const panelH = segLen + 0.002;

  // Dark anodized bezel plate
  const panelBack = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(panelW, panelH, 0.014)),
    matDarkTrim,
  );
  panelBack.castShadow = true;
  panelBack.receiveShadow = true;
  panelGroup.add(panelBack);

  // Subtle brushed aluminum inner border accent
  const panelTrim = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(panelW - 0.008, panelH - 0.008, 0.004)),
    matBrushedSteel,
  );
  panelTrim.position.set(0, 0, 0.006);
  panelGroup.add(panelTrim);

  const panelFace = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(panelW - 0.014, panelH - 0.014, 0.005)),
    trackMat(
      new THREE.MeshStandardMaterial({
        name: 'LP11_Control_Fascia',
        color: 0x1d1e21,
        roughness: 0.68,
        metalness: 0.10,
      }),
    ),
  );
  panelFace.position.set(0, 0, 0.007);
  panelGroup.add(panelFace);

  // Iconic [digital] LP11 badge sitting proudly across the top upper slope behind the control fascia!
  const badgeTex = trackTex(createLp11BadgeTexture());
  const badgeMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'DEC_LP11_Badge',
      map: badgeTex,
      transparent: true,
      roughness: 0.35,
      metalness: 0.15,
    }),
  );
  const badgeSlopeDz = 0.145 - (-0.015);
  const badgeSlopeDy = 0.858 - 0.785;
  const badgeGroup = new THREE.Group();
  badgeGroup.name = 'DEC_LP11_Logo_Plate';
  badgeGroup.position.set(PANEL_CX, (0.785 + 0.858) / 2 + 0.005, (0.145 - 0.015) / 2 + 0.004);
  badgeGroup.rotation.x = -Math.atan2(badgeSlopeDz, badgeSlopeDy);
  root.add(badgeGroup);

  const badgeBacking = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(panelW, 0.115, 0.010)),
    matDarkTrim,
  );
  badgeGroup.add(badgeBacking);

  const badgePlane = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(panelW - 0.022, 0.078)),
    badgeMat,
  );
  badgePlane.position.set(0, 0.004, 0.006);
  badgeGroup.add(badgePlane);

  // Status jewel lamps row on upper half of operator panel
  const labelsTex = trackTex(createPanelLabelsTexture());
  const labelsPlane = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(panelW - 0.028, 0.036)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: labelsTex,
        roughness: 0.65,
        metalness: 0.04,
      }),
    ),
  );
  labelsPlane.position.set(0, 0.052, 0.010);
  panelGroup.add(labelsPlane);

  const lampGeo = trackGeo(new THREE.CylinderGeometry(0.0075, 0.0085, 0.008, 16));
  const lampBezelGeo = trackGeo(new THREE.CylinderGeometry(0.010, 0.0105, 0.005, 16));
  [
    { x: -0.064, mat: powerLampMat, name: 'Lamp_Power' },
    { x: -0.021, mat: readyLampMat, name: 'Lamp_Ready' },
    { x: 0.021, mat: onlineLampMat, name: 'Lamp_Online' },
    { x: 0.064, mat: paperOutLampMat, name: 'Lamp_Paper_Out' },
  ].forEach((l) => {
    const bezel = new THREE.Mesh(lampBezelGeo, matChrome);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(l.x, 0.027, 0.010);
    panelGroup.add(bezel);

    const jewel = new THREE.Mesh(lampGeo, l.mat);
    jewel.rotation.x = Math.PI / 2;
    jewel.position.set(l.x, 0.027, 0.013);
    jewel.name = l.name;
    panelGroup.add(jewel);
  });

  // Helper to construct clickable tactile 3D LP11 operator pushbuttons
  const controls = new Map<LP11ControlId, LP11ControlHandle>();
  const hitMeshes: THREE.Object3D[] = [];

  const onlineBtnTex = trackTex(
    createControlButtonTexture('ON', 'LINE', '#339d62', '#1d693d', '#f2fff6', '#4cc57f'),
  );
  const onlineBtnMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Keycap_ONLINE',
      map: onlineBtnTex,
      emissive: 0x1e6f40,
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.04,
    }),
  );

  const lfBtnTex = trackTex(
    createControlButtonTexture('LINE', 'FEED', '#3c3935', '#24221f', '#f4eee0', '#5a554f'),
  );
  const lfBtnMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Keycap_LINE_FEED',
      map: lfBtnTex,
      roughness: 0.30,
      metalness: 0.06,
    }),
  );

  const ffBtnTex = trackTex(
    createControlButtonTexture('FORM', 'FEED', '#25708b', '#17485b', '#eef8fc', '#3b95b5'),
  );
  const ffBtnMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Keycap_FORM_FEED',
      map: ffBtnTex,
      roughness: 0.28,
      metalness: 0.06,
    }),
  );

  function addPanelButton(
    id: LP11ControlId,
    x: number,
    y: number,
    w: number,
    h: number,
    topMat: THREE.MeshStandardMaterial,
    skirtColor: number,
  ) {
    const def = LP11_CONTROLS[id];
    // Surrounding stationary bezel collar
    const collar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w + 0.008, h + 0.008, 0.009)),
      matDarkTrim,
    );
    collar.position.set(x, y, 0.011);
    panelGroup.add(collar);

    const group = new THREE.Group();
    group.name = def.nodeName;
    group.userData = {
      controlId: def.id,
      label: def.label,
      hexCode: def.hexCode,
    };
    const restPos = new THREE.Vector3(x, y, 0.019);
    group.position.copy(restPos);

    const skirtMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: skirtColor,
        roughness: 0.34,
        metalness: 0.05,
      }),
    );
    const body = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w, h, 0.018)),
      [skirtMat, skirtMat, skirtMat, skirtMat, topMat, skirtMat],
    );
    body.castShadow = true;
    body.receiveShadow = true;
    body.userData = { controlId: id };
    group.add(body);

    panelGroup.add(group);
    hitMeshes.push(body);
    controls.set(id, {
      def,
      group,
      restLocalPos: restPos.clone(),
      travel: 0.0058,
      currentPress: 0,
      targetPress: 0,
    });
  }

  // Three prominent operator pushbuttons (ON LINE · LINE FEED · FORM FEED)
  addPanelButton('ONLINE', -0.054, -0.022, 0.044, 0.036, onlineBtnMat, 0x1a5a35);
  addPanelButton('LINE_FEED', 0.000, -0.022, 0.044, 0.036, lfBtnMat, 0x262420);
  addPanelButton('FORM_FEED', 0.054, -0.022, 0.044, 0.036, ffBtnMat, 0x143e4f);

  // Classic POWER rocker switch in lower right corner of fascia
  const powerDef = LP11_CONTROLS.POWER;
  const powerGroup = new THREE.Group();
  powerGroup.name = powerDef.nodeName;
  powerGroup.userData = { controlId: 'POWER', label: 'POWER' };
  powerGroup.position.set(0.054, -0.058, 0.012);
  panelGroup.add(powerGroup);

  const pwrBezel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.042, 0.020, 0.008)),
    matDarkTrim,
  );
  powerGroup.add(pwrBezel);

  const pwrRockerPivot = new THREE.Group();
  pwrRockerPivot.position.set(0, 0, 0.005);
  pwrRockerPivot.rotation.y = -0.18; // ON tilted state
  powerGroup.add(pwrRockerPivot);

  const pwrRocker = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.032, 0.013, 0.010)),
    trackMat(
      new THREE.MeshStandardMaterial({
        name: 'Switch_Power_Red',
        color: 0xc2382b,
        roughness: 0.30,
        metalness: 0.06,
      }),
    ),
  );
  pwrRocker.userData = { controlId: 'POWER' };
  pwrRockerPivot.add(pwrRocker);
  hitMeshes.push(pwrRocker);

  controls.set('POWER', {
    def: powerDef,
    group: powerGroup,
    restLocalPos: powerGroup.position.clone(),
    travel: 0,
    currentPress: 0,
    targetPress: 0,
  });

  // Subtle engraved "POWER" caption on lower-left next to rocker
  const pwrLabelCanvas = document.createElement('canvas');
  pwrLabelCanvas.width = 256;
  pwrLabelCanvas.height = 48;
  const pCtx = pwrLabelCanvas.getContext('2d')!;
  pCtx.fillStyle = '#1d1e21';
  pCtx.fillRect(0, 0, 256, 48);
  pCtx.fillStyle = '#bcb8ab';
  pCtx.font = '700 22px "IBM Plex Mono", monospace';
  pCtx.textAlign = 'right';
  pCtx.textBaseline = 'middle';
  pCtx.fillText('AC POWER  I / O', 248, 25);
  const pwrLabelTex = trackTex(new THREE.CanvasTexture(pwrLabelCanvas));
  pwrLabelTex.colorSpace = THREE.SRGBColorSpace;
  const pwrLabelMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.095, 0.018)),
    trackMat(new THREE.MeshStandardMaterial({ map: pwrLabelTex, roughness: 0.65 })),
  );
  pwrLabelMesh.position.set(-0.025, -0.058, 0.0105);
  panelGroup.add(pwrLabelMesh);

  // =========================================================================
  // 7. REAR CHROME WIRE OUTPUT PAPER CATCH BASKET & DYNAMIC FANFOLD STACK
  // =========================================================================
  const basketGroup = new THREE.Group();
  basketGroup.name = 'LP11_Output_Paper_Basket';
  root.add(basketGroup);

  // Slanted rear wire catch tray cradling exiting accordion fanfold paper
  // Sized to hold a full matching 0.265 m deep fanfold stack (identical to input supplyStack!)
  const wireRadius = 0.0038;
  const trayWidth = PAPER_W + 0.04;
  // Keep the basket front behind the rear cabinet face (CAB_Z_B = -0.28) so the
  // guide rails never pierce the housing or the rear nameplate.
  const shelfZFront = CAB_Z_B - 0.02; // -0.30
  const shelfYFront = 0.728;
  const shelfZBack = -0.545;
  const shelfYBack = 0.671;
  const shelfSlopeAngle = Math.atan2(shelfYBack - shelfYFront, shelfZFront - shelfZBack); // ~-0.229 rad (slopes DOWN toward -Z)
  const shelfMidZ = (shelfZFront + shelfZBack) / 2; // -0.4225
  const shelfMidY = (shelfYFront + shelfYBack) / 2; // 0.6995

  [-trayWidth / 2, -trayWidth / 6, trayWidth / 6, trayWidth / 2].forEach((wx) => {
    const railCurve = new THREE.CatmullRomCurve3([
      // Hook over the top-rear cabinet edge, staying outside the housing
      new THREE.Vector3(BAY_CX + wx, 0.861, CAB_Z_B - 0.004),
      new THREE.Vector3(BAY_CX + wx, shelfYFront, shelfZFront),
      new THREE.Vector3(BAY_CX + wx, shelfYBack, shelfZBack),
      new THREE.Vector3(BAY_CX + wx, shelfYBack + 0.064, shelfZBack - 0.018),
    ]);
    const tube = new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(railCurve, 22, wireRadius, 8, false)),
      matChrome,
    );
    tube.castShadow = true;
    basketGroup.add(tube);
  });

  // Crossbar rails supporting rear basket
  [
    [shelfYFront, shelfZFront],
    [shelfMidY, shelfMidZ],
    [shelfYBack, shelfZBack],
    [shelfYBack + 0.064, shelfZBack - 0.018],
  ].forEach(([ry, rz]) => {
    const cross = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(wireRadius, wireRadius, trayWidth + 0.008, 10)),
      matChrome,
    );
    cross.rotation.z = Math.PI / 2;
    cross.position.set(BAY_CX, ry, rz);
    basketGroup.add(cross);
  });

  // Dynamic accordion-folded output stack resting flush on the sloped chrome basket rails
  const outputStackGroup = new THREE.Group();
  outputStackGroup.name = 'Paper_Output_Stack';
  outputStackGroup.position.set(BAY_CX, shelfMidY + wireRadius * Math.cos(shelfSlopeAngle), shelfMidZ);
  outputStackGroup.rotation.x = shelfSlopeAngle;
  basketGroup.add(outputStackGroup);

  const baseOutputStack = buildFanfoldStack(
    PAPER_W - 0.006,
    0.265,
    0.048,
    matPaperTop,
    matPaperEdge,
    trackGeo,
  );
  baseOutputStack.position.y = 0.024;
  outputStackGroup.add(baseOutputStack);

  // Top sheet of the output stack: same alternating stripe rows and tractor pin holes
  // as the printed paper web, laid flat across the stack surface.
  const stackTopY = 0.024;
  const stackLen = 0.265;
  const stackW = PAPER_W - 0.006;
  const stackLines = Math.max(1, Math.round(stackLen / lineWorldPitch));
  const stackStripeCount = Math.max(1, Math.ceil(stackLines / 2));
  const stackStripeGeo = trackGeo(
    new THREE.BoxGeometry(stackW * 0.9, 0.0004, lineWorldPitch * 0.9),
  );
  const stackStripeInst = new THREE.InstancedMesh(
    stackStripeGeo,
    matGreenBandHint,
    stackStripeCount,
  );
  stackStripeInst.name = 'Paper_Output_Stack_Stripes';
  for (let i = 0; i < stackStripeCount; i++) {
    const lineIdx = i * 2;
    const z = -stackLen / 2 + (lineIdx + 0.5) * lineWorldPitch;
    dummy.position.set(0, stackTopY + 0.0003, z);
    dummy.quaternion.identity();
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    stackStripeInst.setMatrixAt(i, dummy.matrix);
  }
  stackStripeInst.instanceMatrix.needsUpdate = true;
  stackStripeInst.computeBoundingSphere();
  baseOutputStack.add(stackStripeInst);

  const stackHoleRimInst = new THREE.InstancedMesh(
    holeDiscGeo,
    holeRimMat,
    stackLines * 2,
  );
  const stackHoleVoidInst = new THREE.InstancedMesh(
    holeDiscGeo,
    holeFillMat,
    stackLines * 2,
  );
  stackHoleRimInst.name = 'Paper_Output_Stack_Hole_Rims';
  stackHoleVoidInst.name = 'Paper_Output_Stack_Hole_Voids';
  const flatDiscQuat = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(1, 0, 0),
    -Math.PI / 2,
  );
  let stackHoleIdx = 0;
  for (let i = 0; i < stackLines; i++) {
    const z = -stackLen / 2 + (i + 0.5) * lineWorldPitch;
    for (const hx of [-holeOffsetX, holeOffsetX]) {
      dummy.position.set(hx, stackTopY + 0.0005, z);
      dummy.quaternion.copy(flatDiscQuat);
      dummy.scale.set(holeRimRadiusWorld, holeRimRadiusWorld, 1);
      dummy.updateMatrix();
      stackHoleRimInst.setMatrixAt(stackHoleIdx, dummy.matrix);

      dummy.position.set(hx, stackTopY + 0.0007, z);
      dummy.scale.set(holeRadiusWorld, holeRadiusWorld, 1);
      dummy.updateMatrix();
      stackHoleVoidInst.setMatrixAt(stackHoleIdx, dummy.matrix);
      stackHoleIdx++;
    }
  }
  stackHoleRimInst.instanceMatrix.needsUpdate = true;
  stackHoleRimInst.computeBoundingSphere();
  stackHoleVoidInst.instanceMatrix.needsUpdate = true;
  stackHoleVoidInst.computeBoundingSphere();
  baseOutputStack.add(stackHoleRimInst);
  baseOutputStack.add(stackHoleVoidInst);

  // Continuous descending fanfold sheet leaving the crest and dropping to the rear edge
  // of the output stack. Its first points continue the web's 45 mm crest arc (apex at
  // PAPER_CREST_Y/-Z with a horizontal tangent) so the sheet reads as one continuous
  // bend, and its last two control points ride on the stack height.
  const DRAPE_MID_Y = 0.818;
  const DRAPE_END_Y = 0.725;
  const DRAPE_END_Z = -0.542;
  const drapeCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0, PAPER_CREST_Y, PAPER_CREST_Z), // apex, horizontal tangent
      new THREE.Vector3(0, 0.9413, -0.1158), // crest arc, 10 deg
      new THREE.Vector3(0, 0.9315, -0.1369), // crest arc, 40 deg
      new THREE.Vector3(0, 0.9048, -0.1518), // crest arc, 80 deg
      new THREE.Vector3(0, DRAPE_MID_Y, -0.460),
      new THREE.Vector3(0, DRAPE_END_Y, DRAPE_END_Z),
    ],
    false,
    'catmullrom',
    0.35,
  );
  // Fine sweep: the first rows sit on the 45 mm crest arc, so short faces keep the
  // shading continuous with the web across the seam.
  const drapeSegs = 56;
  const drapePts = drapeCurve.getSpacedPoints(drapeSegs);
  const dPos: number[] = [];
  const dUv: number[] = [];
  const dIdx: number[] = [];
  for (let i = 0; i <= drapeSegs; i++) {
    const p = drapePts[i];
    dPos.push(PAPER_CENTER_X - PAPER_W / 2, p.y, p.z, PAPER_CENTER_X + PAPER_W / 2, p.y, p.z);
    dUv.push(0, i / drapeSegs, 1, i / drapeSegs);
  }
  for (let i = 0; i < drapeSegs; i++) {
    const a = i * 2;
    dIdx.push(a, a + 1, a + 3, a, a + 3, a + 2);
  }
  const drapeGeo = trackGeo(new THREE.BufferGeometry());
  drapeGeo.setAttribute('position', new THREE.Float32BufferAttribute(dPos, 3));
  drapeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(dUv, 2));
  drapeGeo.setIndex(dIdx);
  drapeGeo.computeVertexNormals();

  // The drape carries the printed sheet too, so it gets its own live paper canvas:
  // the same renderer paints it, just with a taller row span and a smaller texture.
  const drapeRows = Math.max(1, Math.round(drapeCurve.getLength() / lineWorldPitch));
  const drapeCanvas = document.createElement('canvas');
  drapeCanvas.width = 832;
  drapeCanvas.height = 768;
  const drapeTexture = trackTex(new THREE.CanvasTexture(drapeCanvas));
  drapeTexture.colorSpace = THREE.SRGBColorSpace;
  drapeTexture.minFilter = THREE.LinearMipmapLinearFilter;
  drapeTexture.magFilter = THREE.LinearFilter;
  drapeTexture.generateMipmaps = true;
  const drapeMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'LP11_Fanfold_Paper_Drape',
      map: drapeTexture,
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.0,
    }),
  );
  // The printed face is intentionally single-sided; a matching blank back face keeps
  // the sheet solid from every angle instead of vanishing when seen from behind.
  const drapeBackMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'LP11_Fanfold_Paper_Drape_Back',
      color: 0xf1efe3,
      roughness: 0.90,
      metalness: 0.0,
      side: THREE.BackSide,
    }),
  );

  const outputDrapeSheet = new THREE.Mesh(drapeGeo, drapeMaterial);
  outputDrapeSheet.name = 'Paper_Output_Drape_Web';
  outputDrapeSheet.castShadow = true;
  outputDrapeSheet.receiveShadow = true;
  basketGroup.add(outputDrapeSheet);

  const outputDrapeBack = new THREE.Mesh(drapeGeo, drapeBackMaterial);
  outputDrapeBack.name = 'Paper_Output_Drape_Back';
  outputDrapeBack.receiveShadow = true;
  basketGroup.add(outputDrapeBack);

  // Row 0 of the drape (its v = 0) is the crest, and the crest is exactly the row the
  // printed web paints on its own top edge, so the drape canvas runs one web span
  // behind the print display line.
  const outputPaperScrollOffset = -PAPER_WEB_LINES;

  /**
   * Rides the drape's landing point on the output stack: as the stack grows, the last
   * two control points rise to meet its top surface (measured where the sheet lands)
   * and the mesh is re-swept along the curve.
   */
  const updateDrapeEnd = (stackScale: number) => {
    const stackH = 0.048 * stackScale;
    const sin = Math.sin(shelfSlopeAngle);
    const cos = Math.cos(shelfSlopeAngle);
    // Height of the sloped stack top directly under the landing point.
    const localZ = (DRAPE_END_Z - shelfMidZ - stackH * sin) / cos;
    const targetY = outputStackGroup.position.y + stackH * cos - localZ * sin;
    const delta = targetY - DRAPE_END_Y;
    const last = drapeCurve.points.length - 1;
    drapeCurve.points[last - 1].y = DRAPE_MID_Y + delta * 0.4;
    drapeCurve.points[last].y = DRAPE_END_Y + delta;
    drapeCurve.updateArcLengths();

    const pts = drapeCurve.getSpacedPoints(drapeSegs);
    const pos = drapeGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i <= drapeSegs; i++) {
      const p = pts[i];
      pos.setY(i * 2, p.y);
      pos.setZ(i * 2, p.z);
      pos.setY(i * 2 + 1, p.y);
      pos.setZ(i * 2 + 1, p.z);
    }
    pos.needsUpdate = true;
    drapeGeo.computeVertexNormals();
    drapeGeo.computeBoundingSphere();
  };

  // =========================================================================
  // 8. REAR PANEL HARDWARE (Serial Plate, Exhaust Grille, Unibus Port, Cord)
  // =========================================================================
  const rearGroup = new THREE.Group();
  rearGroup.name = 'LP11_Rear_IO_Panel';
  root.add(rearGroup);

  // Engraved aluminum DEC nameplate
  const plateTex = trackTex(createRearNameplateTexture());
  const nameplate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.24, 0.086, 0.005)),
    trackMat(
      new THREE.MeshStandardMaterial({
        name: 'DEC_LP11_Nameplate',
        map: plateTex,
        roughness: 0.34,
        metalness: 0.42,
      }),
    ),
  );
  nameplate.position.set(0.14, 0.755, CAB_Z_B - 0.004);
  nameplate.rotation.y = Math.PI;
  rearGroup.add(nameplate);

  // Exhaust cooling louver grille on rear pedestal
  const fanHousing = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.20, 0.20, 0.012)),
    matDarkTrim,
  );
  fanHousing.position.set(-0.14, 0.34, CAB_Z_B - 0.004);
  rearGroup.add(fanHousing);

  const fanBlades = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.072, 0.072, 0.008, 24)),
    matBrushedSteel,
  );
  fanBlades.rotation.x = Math.PI / 2;
  fanBlades.position.set(-0.14, 0.34, CAB_Z_B - 0.011);
  rearGroup.add(fanBlades);

  // Unibus/Massbus 40-pin Berg ribbon connector bay
  const ioBay = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.16, 0.09, 0.016)),
    matBayInterior,
  );
  ioBay.position.set(0.18, 0.42, CAB_Z_B - 0.006);
  rearGroup.add(ioBay);

  const ioPlug = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.095, 0.024, 0.022)),
    matDarkTrim,
  );
  ioPlug.position.set(0.18, 0.42, CAB_Z_B - 0.018);
  rearGroup.add(ioPlug);

  // Thick coiled power cord descending from rear IEC socket to floor
  const cordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.22, 0.20, CAB_Z_B - 0.012),
    new THREE.Vector3(0.22, 0.14, CAB_Z_B - 0.065),
    new THREE.Vector3(0.20, 0.016, CAB_Z_B - 0.125),
    new THREE.Vector3(0.08, 0.012, CAB_Z_B - 0.175),
    new THREE.Vector3(-0.04, 0.012, CAB_Z_B - 0.145),
  ]);
  const cordMesh = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(cordCurve, 28, 0.008, 8, false)),
    matRubber,
  );
  cordMesh.castShadow = true;
  rearGroup.add(cordMesh);

  const setPaperScroll = (line: number) => {
    lastPaperScroll = line;
    for (const update of paperMarkerUpdates) update(line);
  };

  const setPaperStock = (stock: PaperStockType) => {
    if (stock === 'green-bar') {
      matPaperEdge.map = edgeTexGreen;
      matPaperTop.color.setHex(0xf1efe3);
      drapeBackMaterial.color.setHex(0xf1efe3);
      matGreenBandHint.color.setHex(0xc8e0cb);
      holeRimMat.color.setHex(0xc6c2b4);
      perfBarMat.color.setHex(0x6f7d70);
    } else if (stock === 'blue-bar') {
      matPaperEdge.map = edgeTexBlue;
      matPaperTop.color.setHex(0xf2f4f6);
      drapeBackMaterial.color.setHex(0xf2f4f6);
      matGreenBandHint.color.setHex(0xc8dceb);
      holeRimMat.color.setHex(0xc2c8ce);
      perfBarMat.color.setHex(0x66707a);
    } else {
      matPaperEdge.map = edgeTexIvory;
      matPaperTop.color.setHex(0xf2eee2);
      drapeBackMaterial.color.setHex(0xf2eee2);
      matGreenBandHint.color.setHex(0xf2eee2);
      holeRimMat.color.setHex(0xc7c1b2);
      perfBarMat.color.setHex(0x7b7364);
    }
    matPaperEdge.needsUpdate = true;
  };

  const setOnlineState = (online: boolean) => {
    onlineLampMat.emissiveIntensity = online ? 1.45 : 0.05;
    onlineLampMat.color.setHex(online ? 0x4ade80 : 0x264833);
    onlineBtnMat.emissiveIntensity = online ? 0.65 : 0.08;
  };

  const setPowerState = (powered: boolean) => {
    powerLampMat.emissiveIntensity = powered ? 1.2 : 0.0;
    powerLampMat.color.setHex(powered ? 0xf59e0b : 0x4a391c);
    readyLampMat.emissiveIntensity = powered ? 1.05 : 0.0;
    readyLampMat.color.setHex(powered ? 0x34d399 : 0x1e4033);
    pwrRockerPivot.rotation.y = powered ? -0.18 : 0.18;
  };

  const setOutputStackPages = (pages: number) => {
    const clamped = Math.max(1, Math.min(18, pages));
    const scale = 0.65 + clamped * 0.14;
    baseOutputStack.scale.y = scale;
    baseOutputStack.position.y = 0.024 * scale;
    // The exiting sheet lands on the stack, so its landing point rises with it.
    updateDrapeEnd(scale);
  };

  setPaperStock(initialStock);
  setOnlineState(true);
  setPowerState(true);
  setOutputStackPages(1);

  const dispose = () => {
    disposableGeos.forEach((g) => g.dispose());
    disposableMats.forEach((m) => m.dispose());
    disposableTexs.forEach((t) => t.dispose());
  };

  return {
    root,
    paperMaterial,
    paperTexture,
    outputPaperCanvas: drapeCanvas,
    outputPaperTexture: drapeTexture,
    outputPaperSpan: drapeRows,
    outputPaperScrollOffset,
    controls,
    hitMeshes,
    hoodPivot,
    tractors,
    ribbonSpools,
    printDrum,
    hammerBar,
    powerRocker: pwrRockerPivot,
    outputStackGroup,
    onlineLampMat,
    readyLampMat,
    powerLampMat,
    onlineBtnMat,
    setPaperScroll,
    setPaperStock,
    setOnlineState,
    setPowerState,
    setOutputStackPages,
    dispose,
  };
}
