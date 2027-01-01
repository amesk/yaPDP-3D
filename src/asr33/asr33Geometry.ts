import * as THREE from 'three';
import {
  ASR33_KEY_PITCH,
  ASR33_KEYS,
  ASR33KeyDef,
} from './keyLayout';
import {
  ASR33_COLS,
  ASR33Duplex,
  ASR33LineMode,
  ASR33ReaderMode,
} from './asr33Buffer';
import {
  TAPE_FRAME_PITCH_M,
  TAPE_UV_SPAN_M,
  TAPE_WIDTH_M,
} from './asr33Paper';
import { batchStaticSubtree } from '../scene/staticBatching';

export type ASR33ControlKind = 'key' | 'rotary' | 'duplex' | 'punch' | 'reader';

export interface ASR33ControlTarget {
  kind: ASR33ControlKind;
  id: string;
  label: string;
  keyDef?: ASR33KeyDef;
}

export interface ASR33KeyHandle {
  def: ASR33KeyDef;
  group: THREE.Group;
  restLocalPos: THREE.Vector3;
  travel: number;
  currentPress: number;
  targetPress: number;
}

export interface ASR33PunchButtonHandle {
  id: string;
  group: THREE.Group;
  restLocalY: number;
  travel: number;
  latching: boolean;
  currentPress: number;
  targetPress: number;
}

export interface ASR33Assembly {
  root: THREE.Group;
  paperTexture: THREE.CanvasTexture;
  punchTapeTexture: THREE.CanvasTexture;
  readerTapeTexture: THREE.CanvasTexture;
  hoodPivot: THREE.Group;
  readerGatePivot: THREE.Group;
  carriageGroup: THREE.Group;
  typeboxDrum: THREE.Mesh;
  platenRoller: THREE.Group;
  paperSupplyRoll: THREE.Group;
  ribbonSpools: THREE.Group[];
  tapeSupplyRoll: THREE.Group;
  bellCup: THREE.Mesh;
  bellStriker: THREE.Group;
  rotaryKnobPivot: THREE.Group;
  duplexTogglePivot: THREE.Group;
  readerLeverPivot: THREE.Group;
  punchButtons: Map<string, THREE.Group>;
  punchButtonHandles: Map<string, ASR33PunchButtonHandle>;
  keys: Map<string, ASR33KeyHandle>;
  hitMeshes: THREE.Object3D[];
  setLineModeVisual: (mode: ASR33LineMode) => void;
  setDuplexVisual: (duplex: ASR33Duplex) => void;
  setPunchVisual: (on: boolean) => void;
  setReaderModeVisual: (mode: ASR33ReaderMode) => void;
  setChadLevel: (punchCount: number) => void;
  setPunchTapeLength: (byteCount: number) => void;
  setReaderTapeRemaining: (remaining: number, total: number) => void;
  triggerChadFall: (burstCount?: number) => void;
  stepFallingChads: (dt: number) => boolean;
  setCarriageColumn: (col: number, hammerStrikeOffset: number) => void;
  setPaperStockColor: (hex: string) => void;
  paperWebLength: number;
  dispose: () => void;
}

// ============================================================================
// AUTHORITATIVE PROPORTIONS MEASURED FROM ALL 9 TELETYPE MODEL 33 ASR PHOTOS
// Ground Y = 0, Front facing +Z, Left ASR tape pod cantilevered past -X edge
// ============================================================================

const PEDESTAL_TOP_Y = 0.658;
const PED_Z_REAR = -0.250;
const PED_Z_FRONT = 0.042;
const PED_X_LEFT = -0.174;
const PED_X_RIGHT = 0.274;
const PED_CX = (PED_X_LEFT + PED_X_RIGHT) / 2; // +0.050
const PED_W = PED_X_RIGHT - PED_X_LEFT; // 0.448 m
const PED_D = PED_Z_FRONT - PED_Z_REAR; // 0.292 m

// Main upper olive-tan cabinet X bounds
const MAIN_X_LEFT = -0.184;
const MAIN_X_RIGHT = 0.284;
const MAIN_W = MAIN_X_RIGHT - MAIN_X_LEFT; // 0.468 m
const PLATE_X_LEFT = 0.166; // Right sloped blank cover plate seam

// Upper typing cover bounds: one moulded shell whose flat top carries the window
const CREAM_X_LEFT = -0.170;
const CREAM_X_RIGHT = 0.156;
const CREAM_CX = (CREAM_X_LEFT + CREAM_X_RIGHT) / 2; // -0.007
const CREAM_W = CREAM_X_RIGHT - CREAM_X_LEFT; // 0.326 m
const COVER_TOP_Y = 0.888; // flat top plane, shared with the flush window pane
const COVER_BASE_Y = 0.780; // 5 mm under the deck top so the shell edge buries itself
const COVER_Z_REAR = -0.220;
const COVER_Z_FRONT = 0.094;
const COVER_REAR_ROLL_Z = -0.195; // flat top starts rolling down going rearward
const COVER_FRONT_ROLL_Z = 0.030; // flat top starts rolling down going forward
const COVER_RIM_DROP = 0.004; // painted edge thickness around the open paper chute
const COVER_ARC_R = 0.048; // top shoulder fillet radius of the cover section
const COVER_BASE_X_LEFT = -0.180; // cover foot, meets the left tape wing shroud
const COVER_BASE_X_RIGHT = 0.166; // cover foot, meets the right blank cover plate seam
const WINDOW_W = CREAM_W - 0.088;
const WINDOW_X_LEFT = CREAM_CX - WINDOW_W / 2; // -0.126
const WINDOW_X_RIGHT = CREAM_CX + WINDOW_W / 2; // +0.112
const WINDOW_Z_REAR = -0.095;
const WINDOW_Z_FRONT = -0.013;

/**
 * Front cross-section of the cover is a prism with rounded top edges: the flank
 * rises as a straight, nearly vertical wall and only then bends over the fillet
 * into the flat top. Returns the wall lean per unit height and the wall/fillet
 * handover X. The steeper wall keeps the left flank next to the platen knob, so
 * the knob shaft still enters the cover instead of hanging in the air.
 */
function coverShoulder(xBase: number, xTop: number): { k: number; xP: number } {
  const dx = xTop - xBase;
  const dy = COVER_TOP_Y - COVER_ARC_R - COVER_BASE_Y;
  const d = Math.hypot(dx, dy);
  const theta = Math.atan2(dx, dy) - Math.sign(dx) * Math.asin(COVER_ARC_R / d);
  const tangent = Math.sqrt(d * d - COVER_ARC_R * COVER_ARC_R);
  return { k: Math.tan(theta), xP: xBase + tangent * Math.sin(theta) };
}

const LEFT_SHOULDER = coverShoulder(COVER_BASE_X_LEFT, WINDOW_X_LEFT);
const RIGHT_SHOULDER = coverShoulder(COVER_BASE_X_RIGHT, WINDOW_X_RIGHT);

// Left cantilevered 3-tier ASR paper tape wing
const ASR_X_LEFT = -0.302;
const ASR_X_RIGHT = -0.186;
const ASR_CX = (ASR_X_LEFT + ASR_X_RIGHT) / 2; // -0.244
const ASR_W = ASR_X_RIGHT - ASR_X_LEFT; // 0.116 m

// Continuous 8.5-inch roll paper & platen geometry
const PAPER_WIDTH = 0.214;
const PLATEN_CX = CREAM_CX;
const PLATEN_Y = 0.822;
const PLATEN_Z = -0.098;
const CARRIAGE_X_MIN = PLATEN_CX - PAPER_WIDTH * 0.42;
const CARRIAGE_X_MAX = PLATEN_CX + PAPER_WIDTH * 0.42;

// Upper sloped keyboard apron rake (~15.3°) — flush with upper housing front
const DECK_Z_FRONT = 0.260;
const DECK_Y_FRONT = 0.722;
const DECK_Z_MID = 0.056;
const DECK_Y_MID = 0.778;
const KEYBOARD_ANGLE = Math.atan2(DECK_Y_MID - DECK_Y_FRONT, DECK_Z_FRONT - DECK_Z_MID);

// ---------- Procedural PBR Textures ----------

function createEnamelBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  let seed = 196333;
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
  tex.repeat.set(7, 7);
  return tex;
}

/** Authentic slightly scratched smoked-acrylic platen window texture (seen in close-up photo!). */
function createSmokedWindowTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#181a1d';
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical sheen gradient simulating molded acrylic edge reflection
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,255,255,0.12)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.02)');
  g.addColorStop(0.82, 'rgba(255,255,255,0.02)');
  g.addColorStop(1, 'rgba(255,255,255,0.10)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Very faint realistic vintage micro-scratches seen on real Model 33 covers
  let seed = 33091;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  ctx.strokeStyle = 'rgba(235,240,245,0.10)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 36; i++) {
    const x1 = rand() * w;
    const y1 = rand() * h;
    const len = 18 + rand() * 84;
    const ang = (rand() - 0.5) * 1.4;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + Math.cos(ang) * len, y1 + Math.sin(ang) * len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Authentic Teletype Corporation emblem matching close-up & museum photos (flared brackets + central eye/cog). */
function createTeletypeLogoTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);

  // Small crisp wide-spaced wordmark above emblem
  ctx.fillStyle = '#1d1b18';
  ctx.font = '600 44px "DM Sans", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const word = 'TELETYPE';
  const wordSpacing = 44;
  const wordStartX = 256 - ((word.length - 1) * wordSpacing) / 2;
  for (let i = 0; i < word.length; i++) {
    ctx.fillText(word[i], wordStartX + i * wordSpacing, 54);
  }

  // Stylized interlocking curved brackets & twin pillars with central circular core
  ctx.strokeStyle = '#181614';
  ctx.fillStyle = '#181614';
  ctx.lineWidth = 14;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';

  // Left outward-curved C-arc / tape-reel horn
  ctx.beginPath();
  ctx.arc(106, 152, 54, -Math.PI * 0.45, Math.PI * 0.45);
  ctx.stroke();

  // Right outward-curved C-arc / tape-reel horn
  ctx.beginPath();
  ctx.arc(406, 152, 54, Math.PI * 0.55, Math.PI * 1.45);
  ctx.stroke();

  // Left vertical T stem + top serif crossbar
  ctx.fillRect(184, 96, 22, 114);
  ctx.fillRect(128, 96, 102, 18);

  // Right vertical T stem + top serif crossbar
  ctx.fillRect(306, 96, 22, 114);
  ctx.fillRect(282, 96, 102, 18);

  // Central small square frame + inner open diamond/circle (exact classic Teletype mark!)
  ctx.lineWidth = 10;
  ctx.strokeRect(216, 116, 80, 74);
  ctx.beginPath();
  ctx.arc(256, 153, 21, 0, Math.PI * 2);
  ctx.stroke();

  // Tiny connecting bottom bar tips
  ctx.fillRect(122, 196, 104, 14);
  ctx.fillRect(286, 196, 104, 14);

  // Tiny registered mark ® at lower right
  ctx.font = '700 26px Arial, sans-serif';
  ctx.fillText('®', 432, 202);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Silk-screened top plate for the 2×2 punch button deck (REL / OFF / B.SP / ON matching close-up!). */
function createPunchDeckLabelsTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#a49a77';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(70,64,48,0.28)';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 248);

  ctx.fillStyle = '#f2f0e6';
  ctx.font = '700 22px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Exact layout verified on the real close-up: Rear (REL / OFF), Front (B.SP / ON)!
  ctx.fillText('REL', 68, 36);
  ctx.fillText('OFF', 184, 36);
  ctx.fillText('B.SP', 68, 224);
  ctx.fillText('ON', 184, 224);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Silk-screened START / STOP / FREE reader switch legends beside the recessed left slot. */
function createReaderDeckLabelsTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#a49a77';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#f2f0e6';
  ctx.font = '700 24px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('START', 22, 62);
  ctx.fillText('STOP', 102, 134);
  ctx.fillText('FREE', 28, 206);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Brushed light-gray front rail with wide-spaced embossed TELETYPE lettering & compact rotary switch labels. */
function createFrontStripTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 96;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#a0a098';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = '#5c5b55';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, c.width - 4, c.height - 4);

  // Subtle horizontal metallic sheen
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(0, 4, c.width, 14);
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.fillRect(0, c.height - 14, c.width, 12);

  // Authentic wide-spaced "T E L E T Y P E" embossed lettering across the front rail
  const letters = 'TELETYPE';
  const startX = 92;
  const stepX = 82;
  ctx.font = '700 26px "DM Sans", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < letters.length; i++) {
    const lx = startX + i * stepX;
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillText(letters[i], lx + 1, 51);
    ctx.fillStyle = '#2d2d29';
    ctx.fillText(letters[i], lx, 50);
  }

  // Compact LINE / OFF / LOCAL labels centered tightly around knob UV (x = 908 px)!
  ctx.fillStyle = '#24221e';
  ctx.font = '700 10px "DM Sans", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('OFF', 908, 17);
  ctx.textAlign = 'right';
  ctx.fillText('LINE', 868, 52);
  ctx.textAlign = 'left';
  ctx.fillText('LOCAL', 948, 52);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRearNameplateTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 220;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#c8cac6';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = '#2c2d2e';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, c.width - 20, c.height - 20);
  ctx.fillStyle = '#1e1f20';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 32px "DM Sans", Arial, sans-serif';
  ctx.fillText('TELETYPE CORPORATION', 256, 56);
  ctx.font = '600 20px "IBM Plex Mono", monospace';
  ctx.fillText('SKOKIE, ILLINOIS · U.S.A.', 256, 94);
  ctx.fillStyle = '#2a2b2d';
  ctx.fillRect(36, 120, 440, 2);
  ctx.textAlign = 'left';
  ctx.font = '700 21px "IBM Plex Mono", monospace';
  ctx.fillText('MODEL:   33 ASR (TZ)', 44, 152);
  ctx.fillText('SERIAL:  33-418792', 44, 184);
  ctx.textAlign = 'right';
  ctx.fillText('115V 60HZ 2.5A', 468, 152);
  ctx.fillText('110 BAUD / 20MA', 468, 184);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Authentic slate-gray cylindrical Model 33 keycap legends matching the close-up photo! */
function createKeyCapLegendTexture(def: ASR33KeyDef): THREE.CanvasTexture {
  const size = 192;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  // Authentic close-up tone: medium-dark slate gray with subtle lighter concave dish center
  let bg = '#7d8389';
  let edge = '#5c6268';
  let fg = '#f8f8f5';
  let subFg = '#eceee9';

  if (def.group === 'special') {
    bg = '#72787e';
    edge = '#52575d';
    fg = '#f8f8f5';
  } else if (def.group === 'break') {
    bg = '#8c5a4f';
    edge = '#643d35';
    fg = '#fff5f0';
  } else if (def.group === 'space') {
    bg = '#787e84';
    edge = '#595e63';
    fg = '#f0f0f0';
  }

  const grad = ctx.createRadialGradient(size / 2, size * 0.45, 10, size / 2, size / 2, size * 0.56);
  grad.addColorStop(0, bg);
  grad.addColorStop(1, edge);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle rim highlight ring seen on round molded Teletype keycaps in the close-up!
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.45, 0, Math.PI * 2);
  ctx.stroke();

  if (def.label) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lines = def.label.split('\n');
    if (def.shiftLabel) {
      ctx.fillStyle = subFg;
      ctx.font = '700 44px "DM Sans", Arial, sans-serif';
      ctx.fillText(def.shiftLabel, size / 2, size * 0.31);
      ctx.fillStyle = fg;
      ctx.font = '700 58px "DM Sans", Arial, sans-serif';
      ctx.fillText(lines[0], size / 2, size * 0.67);
    } else if (lines.length === 2) {
      ctx.fillStyle = fg;
      ctx.font = '700 32px "DM Sans", Arial, sans-serif';
      ctx.fillText(lines[0], size / 2, size * 0.38);
      ctx.fillText(lines[1], size / 2, size * 0.64);
    } else if (def.label.length === 1) {
      if (def.ctrlLabel) {
        // Real close-up prints X-ON / X-OFF / BELL / WRU ABOVE the main letter!
        ctx.fillStyle = '#e7e9e4';
        ctx.font = '700 22px "IBM Plex Mono", monospace';
        ctx.fillText(def.ctrlLabel, size / 2, size * 0.27);
        ctx.fillStyle = fg;
        ctx.font = '700 72px "DM Sans", Arial, sans-serif';
        ctx.fillText(def.label, size / 2, size * 0.62);
      } else {
        ctx.fillStyle = fg;
        ctx.font = '700 76px "DM Sans", Arial, sans-serif';
        ctx.fillText(def.label, size / 2, size * 0.54);
      }
    } else {
      ctx.fillStyle = fg;
      const fs = Math.min(34, Math.floor((size * 0.68) / Math.max(2.6, def.label.length * 0.56)));
      ctx.font = `700 ${fs}px "DM Sans", Arial, sans-serif`;
      ctx.fillText(def.label, size / 2, size * 0.52);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Sculpted tall cylindrical Teletype Model 33 keycap barrel with rounded top shoulder. */
function buildCylindricalKeyBodyGeometry(radiusBottom: number, radiusTop: number, height: number): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(radiusBottom, 0.0),
    new THREE.Vector2(radiusBottom * 0.96, height * 0.20),
    new THREE.Vector2(radiusTop * 1.03, height * 0.86),
    new THREE.Vector2(radiusTop * 0.99, height * 0.96),
    new THREE.Vector2(radiusTop * 0.90, height),
    new THREE.Vector2(0.0, height * 0.95),
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  geo.computeVertexNormals();
  return geo;
}

/** Rounded capsule/pill shape for the iconic compact Model 33 space bar. */
function buildSpacebarGeometry(width: number, height: number, depth: number): THREE.BufferGeometry {
  const r = depth * 0.48;
  const hw = width * 0.5 - r;
  const shape = new THREE.Shape();
  shape.absarc(-hw, 0, r, Math.PI * 0.5, Math.PI * 1.5, false);
  shape.absarc(hw, 0, r, -Math.PI * 0.5, Math.PI * 0.5, false);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height - 0.002,
    bevelEnabled: true,
    bevelThickness: 0.0022,
    bevelSize: 0.0018,
    bevelSegments: 3,
    curveSegments: 12,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Extrudes a 2D (Z, Y) side silhouette along world X from x0 to x1 (+Z forward!). */
function extrudeProfileX(
  zyPts: [number, number][],
  x0: number,
  x1: number,
  bevelSize = 0.004,
  bevelSegments = 3,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  zyPts.forEach(([z, y], idx) => {
    if (idx === 0) shape.moveTo(-z, y);
    else shape.lineTo(-z, y);
  });
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: x1 - x0,
    bevelEnabled: bevelSize > 0,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments,
    curveSegments: 16,
  });
  geo.rotateY(Math.PI / 2);
  geo.translate(x0, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

/** Authentic continuous roll paper path with strictly uniform arc-length UVs (zero text scaling!). */
function buildDisplayedPaperWebGeometry(): { geo: THREE.BufferGeometry; length: number } {
  const pts = [
    new THREE.Vector3(0, PLATEN_Y - 0.018, PLATEN_Z - 0.022), // emerging under rubber platen
    new THREE.Vector3(0, PLATEN_Y + 0.014, PLATEN_Z + 0.018), // wrapped over front-top of platen (strike line!)
    new THREE.Vector3(0, PLATEN_Y + 0.056, PLATEN_Z - 0.002), // tilted cleanly up facing operator
    new THREE.Vector3(0, 0.916, -0.118),                      // arcing gently forward/up toward rear rack
    new THREE.Vector3(0, 0.985, -0.168),                      // rising smoothly across open gap in front of roll
    new THREE.Vector3(0, 1.072, -0.200),                      // lining up onto vertical display shield
    new THREE.Vector3(0, 1.242, -0.208),                      // flat under chrome horizontal guide bar
    new THREE.Vector3(0, 1.292, -0.232),                      // gently curled over top edge
  ];
  const curve = new THREE.CatmullRomCurve3(pts);
  const length = curve.getLength();
  const segsU = 18;
  const segsV = 64;
  const halfW = PAPER_WIDTH / 2;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segsV; iv++) {
    const v = iv / segsV;
    // Uniform arc-length sampling (getPointAt!) + linear uvV = v so printed glyphs stay identical size!
    const p = curve.getPointAt(v);
    for (let iu = 0; iu <= segsU; iu++) {
      const u = iu / segsU;
      const x = -halfW + u * PAPER_WIDTH;
      const curl = Math.pow((u - 0.5) * 2, 2) * 0.0028 * (v > 0.36 ? 1 : 0.25);
      positions.push(x, p.y, p.z - curl);
      uvs.push(u, v);
    }
  }
  for (let iv = 0; iv < segsV; iv++) {
    for (let iu = 0; iu < segsU; iu++) {
      const a = iv * (segsU + 1) + iu;
      const b = a + 1;
      const c = a + (segsU + 1);
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return { geo, length };
}

/** Sleek tapered metallic sled-runner foot rail matching museum photos! */
function buildSledLegGeometry(width: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const pts: [number, number][] = [
    [-0.252, 0.0],
    [0.246, 0.0],
    [0.248, 0.013],
    [0.042, 0.038],
    [-0.252, 0.038],
  ];
  pts.forEach(([z, y], idx) => {
    if (idx === 0) shape.moveTo(-z, y);
    else shape.lineTo(-z, y);
  });
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.0018,
    bevelSegments: 2,
  });
  geo.rotateY(Math.PI / 2);
  geo.translate(-width / 2, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

/** Translucent tapered amber chad bin (wider at top than bottom, matching photo image_5f95c39c!). */
function buildTaperedChadBoxGeometry(
  topW: number,
  topD: number,
  botW: number,
  botD: number,
  height: number,
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(1, 1, height, 4, 1);
  // Rotate 45° so flat faces align with X/Z axes
  g.rotateY(Math.PI / 4);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const isTop = y > 0;
    const sx = (isTop ? topW : botW) / Math.SQRT2;
    const sz = (isTop ? topD : botD) / Math.SQRT2;
    pos.setX(i, pos.getX(i) * sx);
    pos.setZ(i, pos.getZ(i) * sz);
  }
  g.computeVertexNormals();
  return g;
}

/** Allocates a reusable ribbon BufferGeometry along a 3D spline with variable visible length (no clipping!). */
const TAPE_SEGS = 44;
function createDynamicTapeGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array((TAPE_SEGS + 1) * 2 * 3);
  const uvs = new Float32Array((TAPE_SEGS + 1) * 2 * 2);
  const indices: number[] = [];
  for (let iv = 0; iv < TAPE_SEGS; iv++) {
    const a = iv * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, d, a, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/** Updates a ribbon geometry from `t = 0` (exit slot) up to `visibleLen` meters with constant physical hole pitch. */
function updateDynamicTapeGeometry(
  geo: THREE.BufferGeometry,
  curve: THREE.CatmullRomCurve3,
  totalLen: number,
  visibleLen: number,
  uvSpanMeters: number,
  width: number,
): void {
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
  const clampedFrac = THREE.MathUtils.clamp(visibleLen / Math.max(0.001, totalLen), 0, 1);
  const halfW = width * 0.5;

  for (let iv = 0; iv <= TAPE_SEGS; iv++) {
    const segFrac = iv / TAPE_SEGS;
    const uCurve = segFrac * clampedFrac;
    const p = curve.getPointAt(uCurve);
    const arcDist = uCurve * totalLen;
    // Constant physical hole pitch: 0 = slot (newest/active byte), increasing toward tip!
    const uvU = Math.min(1, arcDist / uvSpanMeters);
    const base = iv * 2;
    posAttr.setXYZ(base, p.x - halfW, p.y, p.z);
    posAttr.setXYZ(base + 1, p.x + halfW, p.y, p.z);
    uvAttr.setXY(base, uvU, 0);
    uvAttr.setXY(base + 1, uvU, 1);
  }
  posAttr.needsUpdate = true;
  uvAttr.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
}

/** Quarter-ellipse roll: 0 on the flat top, 1 at the base (horizontal -> vertical). */
function coverRoll(s: number): number {
  return 1 - Math.sqrt(Math.max(0, 1 - s * s));
}

/**
 * Height of the moulded typing cover at a point of its footprint. Each flank is
 * a straight slanted wall handing over to a top fillet, the front brow rolls
 * down with a quarter-ellipse, and the two drops multiply so the corners blend
 * without a crease.
 */
function typingCoverHeightAt(x: number, z: number): number {
  let sideDrop = 0;
  if (x < WINDOW_X_LEFT || x > WINDOW_X_RIGHT) {
    const left = x < WINDOW_X_LEFT;
    const shoulder = left ? LEFT_SHOULDER : RIGHT_SHOULDER;
    const xBase = left ? COVER_BASE_X_LEFT : COVER_BASE_X_RIGHT;
    const xTop = left ? WINDOW_X_LEFT : WINDOW_X_RIGHT;
    const onWall = left ? x <= shoulder.xP : x >= shoulder.xP;
    const ySide = onWall
      ? COVER_BASE_Y + (x - xBase) / shoulder.k
      : COVER_TOP_Y - COVER_ARC_R + Math.sqrt(Math.max(0, COVER_ARC_R ** 2 - (x - xTop) ** 2));
    sideDrop = Math.min(1, Math.max(0, (COVER_TOP_Y - ySide) / (COVER_TOP_Y - COVER_BASE_Y)));
  }
  const zS =
    z > COVER_FRONT_ROLL_Z
      ? (z - COVER_FRONT_ROLL_Z) / (COVER_Z_FRONT - COVER_FRONT_ROLL_Z)
      : z < COVER_REAR_ROLL_Z
        ? (COVER_REAR_ROLL_Z - z) / (COVER_REAR_ROLL_Z - COVER_Z_REAR)
        : 0;
  const drop = 1 - (1 - sideDrop) * (1 - coverRoll(zS));
  return COVER_TOP_Y - (COVER_TOP_Y - COVER_BASE_Y) * drop;
}

/**
 * Moulded Model 33 typing cover shell: the front brow and both flanks roll
 * smoothly into the flat top, which is cut open for the smoked window plus the
 * paper chute behind it. The shell is one surface, so the cover reads as a
 * pressed metal hood instead of a stack of stepped slabs.
 */
function buildTypingCoverShellGeometry(): THREE.BufferGeometry {
  const appendSpan = (from: number, to: number, steps: number, out: number[]) => {
    for (let i = 1; i <= steps; i++) out.push(from + ((to - from) * i) / steps);
  };

  const xs: number[] = [COVER_BASE_X_LEFT];
  appendSpan(COVER_BASE_X_LEFT, LEFT_SHOULDER.xP, 3, xs); // straight flank wall
  appendSpan(LEFT_SHOULDER.xP, WINDOW_X_LEFT, 12, xs); // rounded top shoulder
  appendSpan(WINDOW_X_LEFT, WINDOW_X_RIGHT, 1, xs);
  appendSpan(WINDOW_X_RIGHT, RIGHT_SHOULDER.xP, 12, xs); // rounded top shoulder
  appendSpan(RIGHT_SHOULDER.xP, COVER_BASE_X_RIGHT, 3, xs); // straight flank wall

  const zs: number[] = [COVER_Z_REAR];
  appendSpan(COVER_Z_REAR, COVER_REAR_ROLL_Z, 8, zs);
  appendSpan(COVER_REAR_ROLL_Z, WINDOW_Z_REAR, 2, zs);
  appendSpan(WINDOW_Z_REAR, WINDOW_Z_FRONT, 1, zs);
  appendSpan(WINDOW_Z_FRONT, COVER_FRONT_ROLL_Z, 2, zs);
  appendSpan(COVER_FRONT_ROLL_Z, COVER_Z_FRONT, 14, zs);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const nx = xs.length;

  for (let j = 0; j < zs.length; j++) {
    for (let i = 0; i < nx; i++) {
      const x = xs[i];
      const z = zs[j];
      positions.push(x, typingCoverHeightAt(x, z), z);
      // Planar metre UVs keep the shared enamel bump map at the same grain scale.
      uvs.push(x, z);
    }
  }

  for (let j = 0; j < zs.length - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const x0 = xs[i];
      const x1 = xs[i + 1];
      const z0 = zs[j];
      const z1 = zs[j + 1];
      // Opening for the smoked window and for the paper chute behind it.
      const inOpening =
        x0 >= WINDOW_X_LEFT - 1e-9 &&
        x1 <= WINDOW_X_RIGHT + 1e-9 &&
        z0 >= COVER_REAR_ROLL_Z - 1e-9 &&
        z1 <= WINDOW_Z_FRONT + 1e-9;
      if (inOpening) continue;
      const a = j * nx + i;
      const b = a + 1;
      const c = a + nx;
      const d = c + 1;
      indices.push(a, c, d, a, d, b);
    }
  }

  // Thin painted rim along the open chute, so the shell never reads as a
  // paper-thin sheet when the opening is seen at a grazing angle.
  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
  ) => {
    const base = positions.length / 3;
    for (const p of [p0, p1, p2, p3]) {
      positions.push(p[0], p[1], p[2]);
      uvs.push(p[0], p[2]);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const rimTop = COVER_TOP_Y;
  const rimBottom = COVER_TOP_Y - COVER_RIM_DROP;
  // Chute side edges, facing into the opening.
  pushQuad(
    [WINDOW_X_LEFT, rimTop, COVER_REAR_ROLL_Z],
    [WINDOW_X_LEFT, rimTop, WINDOW_Z_REAR],
    [WINDOW_X_LEFT, rimBottom, WINDOW_Z_REAR],
    [WINDOW_X_LEFT, rimBottom, COVER_REAR_ROLL_Z],
  );
  pushQuad(
    [WINDOW_X_RIGHT, rimTop, WINDOW_Z_REAR],
    [WINDOW_X_RIGHT, rimTop, COVER_REAR_ROLL_Z],
    [WINDOW_X_RIGHT, rimBottom, COVER_REAR_ROLL_Z],
    [WINDOW_X_RIGHT, rimBottom, WINDOW_Z_REAR],
  );
  // Chute rear edge, facing forward into the opening.
  pushQuad(
    [WINDOW_X_LEFT, rimTop, COVER_REAR_ROLL_Z],
    [WINDOW_X_LEFT, rimBottom, COVER_REAR_ROLL_Z],
    [WINDOW_X_RIGHT, rimBottom, COVER_REAR_ROLL_Z],
    [WINDOW_X_RIGHT, rimTop, COVER_REAR_ROLL_Z],
  );

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Small curved decal patch that hugs the moulded cover surface. A flat plane
 * floats off the rounded brow, so the badge follows the cover height field on a
 * coarse grid; the UVs keep the artwork upright for the operator in front.
 */
function buildCoverBadgeGeometry(
  cx: number,
  cz: number,
  width: number,
  depth: number,
  lift = 0.002,
): THREE.BufferGeometry {
  const cols = 3;
  const rows = 7;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let j = 0; j < rows; j++) {
    const t = j / (rows - 1);
    const z = cz - depth / 2 + depth * t; // row 0 sits on the upper edge of the brow
    for (let i = 0; i < cols; i++) {
      const s = i / (cols - 1);
      const x = cx - width / 2 + width * s;
      positions.push(x, typingCoverHeightAt(x, z) + lift, z);
      uvs.push(s, 1 - t);
    }
  }
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, c, d, a, d, b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

// ============================================================================
// MAIN ASSEMBLY BUILDER — ROUND 2 PRECISION MODEL 33 ASR
// ============================================================================

export function buildASR33Teletype(
  paperCanvas: HTMLCanvasElement,
  punchTapeCanvas: HTMLCanvasElement,
  readerTapeCanvas: HTMLCanvasElement,
  maxAnisotropy = 4,
): ASR33Assembly {
  const root = new THREE.Group();
  root.name = 'Teletype_Model_33_ASR';

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const hitMeshes: THREE.Object3D[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    t.anisotropy = maxAnisotropy;
    texs.push(t);
    return t;
  };

  // ---------- Authentic Color Calibration From Museum & Close-Up Photos ----------
  const enamelBump = trackTex(createEnamelBumpTexture());

  // Main upper housing: rich warm olive-khaki/putty gloss enamel (matching close-up photo!)
  const matOliveBeige = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Teletype_Olive_Beige_Body',
      color: 0xa49a77,
      roughness: 0.34,
      metalness: 0.06,
      bumpMap: enamelBump,
      bumpScale: 0.00022,
    }),
  );

  // Pedestal steel cabinet: cooler muted olive-taupe gray
  const matPedestal = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Teletype_Pedestal_Steel',
      color: 0x918e80,
      roughness: 0.52,
      metalness: 0.14,
      bumpMap: enamelBump,
      bumpScale: 0.00030,
    }),
  );

  // Right sloped blank cover plate & rear paper rack shield
  const matBlankPlate = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Right_Blank_Cover_Plate',
      color: 0xa2a298,
      roughness: 0.44,
      metalness: 0.22,
      bumpMap: enamelBump,
      bumpScale: 0.00020,
    }),
  );

  // Brushed aluminum/steel sled runners & punch plungers
  const matLegMetal = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Pedestal_Sled_Runner_Metal',
      color: 0xb2b5ae,
      roughness: 0.32,
      metalness: 0.78,
    }),
  );

  const matKbWell = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Keyboard_Well_Beige',
      color: 0x9f9982,
      roughness: 0.50,
      metalness: 0.04,
      bumpMap: enamelBump,
      bumpScale: 0.00022,
    }),
  );

  const matCastIron = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Internal_Mechanism_Dark',
      color: 0x222426,
      roughness: 0.62,
      metalness: 0.32,
    }),
  );

  const matRubber = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Platen_Black_Rubber',
      color: 0x171819,
      roughness: 0.88,
      metalness: 0.0,
    }),
  );

  const matChrome = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Chrome_Bar_Hardware',
      color: 0xd9dde0,
      roughness: 0.16,
      metalness: 0.94,
    }),
  );

  const matBrass = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Brass_Bell_Cup',
      color: 0xc9a043,
      roughness: 0.24,
      metalness: 0.92,
    }),
  );

  // Authentic dark-tinted slightly scratched acrylic typing window!
  const windowTex = trackTex(createSmokedWindowTexture());
  const matSmokedWindow = trackMat(
    new THREE.MeshPhysicalMaterial({
      name: 'Typing_Cover_Smoked_Window',
      map: windowTex,
      color: 0x25282c,
      transparent: true,
      opacity: 0.62,
      roughness: 0.14,
      metalness: 0.08,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  // Clear acrylic tape reader hold-down gate
  const matReaderGlass = trackMat(
    new THREE.MeshPhysicalMaterial({
      name: 'Reader_HoldDown_Glass',
      color: 0xe6edf0,
      transparent: true,
      opacity: 0.34,
      roughness: 0.10,
      metalness: 0.05,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  // Translucent aged amber-yellow chad box hanging under outer left wing
  const matChadPlastic = trackMat(
    new THREE.MeshPhysicalMaterial({
      name: 'Chad_Box_Translucent_Aged',
      color: 0xd8c98e,
      transparent: true,
      opacity: 0.54,
      roughness: 0.28,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );

  // Medium-dark cool slate-gray keycap barrels matching the close-up photo
  const matKeyGray = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'ASR33_Key_Gray',
      color: 0x6f757b,
      roughness: 0.34,
      metalness: 0.04,
    }),
  );

  const matKeyBreak = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'ASR33_Key_Break',
      color: 0x8a584d,
      roughness: 0.36,
      metalness: 0.04,
    }),
  );

  const matKeySpace = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'ASR33_Spacebar_SlateGray',
      color: 0x767c82,
      roughness: 0.38,
      metalness: 0.04,
    }),
  );

  const matPunchIndicator = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Punch_Active_Lamp',
      color: 0xd84634,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.26,
      metalness: 0.05,
    }),
  );

  const matRibbonBlack = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Ink_Ribbon_Black',
      color: 0x131416,
      roughness: 0.85,
      metalness: 0.05,
    }),
  );

  const matTapeBuff = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Oiled_Paper_Tape_Yellow',
      color: 0xe6d67a,
      roughness: 0.72,
      metalness: 0.0,
    }),
  );

  const matPlatenKnob = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Platen_Advance_Knob_Cream',
      color: 0xeee8d9,
      roughness: 0.34,
      metalness: 0.03,
    }),
  );

  // Live canvas textures
  const paperTexture = trackTex(new THREE.CanvasTexture(paperCanvas));
  paperTexture.colorSpace = THREE.SRGBColorSpace;
  paperTexture.minFilter = THREE.LinearFilter;
  paperTexture.magFilter = THREE.LinearFilter;

  const matPaper = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Teletype_Roll_Paper',
      map: paperTexture,
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );

  const punchTapeTexture = trackTex(new THREE.CanvasTexture(punchTapeCanvas));
  punchTapeTexture.colorSpace = THREE.SRGBColorSpace;
  punchTapeTexture.minFilter = THREE.LinearFilter;

  const matPunchTape = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Punch_Tape_Strip_Live',
      map: punchTapeTexture,
      color: 0xffffff,
      roughness: 0.75,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );

  const readerTapeTexture = trackTex(new THREE.CanvasTexture(readerTapeCanvas));
  readerTapeTexture.colorSpace = THREE.SRGBColorSpace;
  readerTapeTexture.minFilter = THREE.LinearFilter;

  const matReaderTape = trackMat(
    new THREE.MeshStandardMaterial({
      name: 'Reader_Tape_Strip_Live',
      map: readerTapeTexture,
      color: 0xffffff,
      roughness: 0.75,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );

  const registerHit = (obj: THREE.Object3D, target: ASR33ControlTarget) => {
    obj.userData.controlTarget = target;
    hitMeshes.push(obj);
  };

  // =========================================================================
  // 1. PEDESTAL STAND WITH LOW WIDE FRONT ARCH & SLIM METALLIC SLED FEET
  // =========================================================================
  const pedestal = new THREE.Group();
  pedestal.name = 'ASR33_Pedestal_Stand';
  root.add(pedestal);

  const sledGeo = trackGeo(buildSledLegGeometry(0.030));
  const leftLeg = new THREE.Mesh(sledGeo, matLegMetal);
  leftLeg.name = 'Pedestal_Sled_Leg_L';
  leftLeg.position.set(PED_X_LEFT + 0.017, 0, 0);
  leftLeg.castShadow = true;
  leftLeg.receiveShadow = true;
  pedestal.add(leftLeg);

  const rightLeg = new THREE.Mesh(sledGeo, matLegMetal);
  rightLeg.name = 'Pedestal_Sled_Leg_R';
  rightLeg.position.set(PED_X_RIGHT - 0.017, 0, 0);
  rightLeg.castShadow = true;
  rightLeg.receiveShadow = true;
  pedestal.add(rightLeg);

  // Sleek tall pedestal body with low wide curved bottom arch (6.8 cm rise!)
  const archShape = new THREE.Shape();
  archShape.moveTo(PED_X_LEFT, 0.034);
  archShape.lineTo(PED_X_LEFT + 0.034, 0.034);
  archShape.quadraticCurveTo(PED_X_LEFT + 0.044, 0.072, PED_X_LEFT + 0.074, 0.074);
  archShape.lineTo(PED_X_RIGHT - 0.074, 0.074);
  archShape.quadraticCurveTo(PED_X_RIGHT - 0.044, 0.072, PED_X_RIGHT - 0.034, 0.034);
  archShape.lineTo(PED_X_RIGHT, 0.034);
  archShape.lineTo(PED_X_RIGHT, PEDESTAL_TOP_Y - 0.010);
  archShape.lineTo(PED_X_LEFT, PEDESTAL_TOP_Y - 0.010);
  archShape.closePath();

  const pedGeo = trackGeo(
    new THREE.ExtrudeGeometry(archShape, {
      depth: PED_D,
      bevelEnabled: true,
      bevelThickness: 0.0035,
      bevelSize: 0.0035,
      bevelSegments: 2,
    }),
  );
  pedGeo.translate(0, 0, PED_Z_REAR);
  const pedCabinet = new THREE.Mesh(pedGeo, matPedestal);
  pedCabinet.name = 'Pedestal_Cabinet_Body';
  pedCabinet.castShadow = true;
  pedCabinet.receiveShadow = true;
  pedestal.add(pedCabinet);

  // Recessed shadow-gap collar directly under the cantilevered terminal head
  const shadowLip = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(PED_W - 0.018, 0.018, PED_D - 0.016)),
    matCastIron,
  );
  shadowLip.position.set(PED_CX, PEDESTAL_TOP_Y - 0.001, (PED_Z_REAR + PED_Z_FRONT) / 2);
  pedestal.add(shadowLip);

  // Rear Skokie nameplate & AC power cord
  const rearPlateTex = trackTex(createRearNameplateTexture());
  const rearPlate = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.18, 0.078)),
    trackMat(new THREE.MeshStandardMaterial({ map: rearPlateTex, roughness: 0.36, metalness: 0.55 })),
  );
  rearPlate.position.set(PED_CX, 0.48, PED_Z_REAR - 0.005);
  rearPlate.rotation.y = Math.PI;
  pedestal.add(rearPlate);

  const powerCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(PED_CX - 0.12, 0.18, PED_Z_REAR),
    new THREE.Vector3(PED_CX - 0.14, 0.09, PED_Z_REAR - 0.09),
    new THREE.Vector3(PED_CX - 0.19, 0.012, PED_Z_REAR - 0.19),
    new THREE.Vector3(PED_CX - 0.34, 0.010, PED_Z_REAR - 0.28),
  ]);
  const powerCord = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(powerCurve, 22, 0.006, 8, false)),
    matRubber,
  );
  powerCord.name = 'AC_Power_Cord';
  powerCord.castShadow = true;
  pedestal.add(powerCord);

  // =========================================================================
  // 2. UNIFIED SLIGHTLY CONVEX UPPER HOUSING + BLANK PLATE + TRIM
  //    Matched directly to the top-front close-up photo: ONE continuous convex
  //    olive-tan upper surface spanning full width (ZERO trench/wall beside keys!),
  //    with keyboard block and cream typing cover mounted directly ON TOP of it.
  // =========================================================================
  const upperBody = new THREE.Group();
  upperBody.name = 'ASR33_Upper_Housing';
  root.add(upperBody);

  // Strictly convex continuous arch across the full upper cabinet (slopes: 0.50 → 0.44 → 0.19)
  const wingCurve = new THREE.CubicBezierCurve(
    new THREE.Vector2(0.258, DECK_Y_FRONT), // cleanly behind front rail face (no poke-through!)
    new THREE.Vector2(0.145, 0.778),        // gentle convex rise under keyboard deck
    new THREE.Vector2(-0.015, 0.848),       // smooth convex crown beside cream hood
    new THREE.Vector2(-0.150, 0.874),       // tangent into rear rounded top
  );
  const wingTopPts: [number, number][] = wingCurve
    .getPoints(24)
    .map((p) => [p.x, p.y] as [number, number]);

  const frontDeckPts: [number, number][] = [];
  for (let i = 0; i <= 12; i++) {
    const p = wingCurve.getPoint((i / 12) * 0.50); // Z = 0.258 .. 0.062 (under keyboard!)
    frontDeckPts.push([p.x, p.y]);
  }

  // Right full-depth convex wedge wing (carries the curved gray blank cover plate)
  const mainSideProf: [number, number][] = [
    [-0.254, PEDESTAL_TOP_Y + 0.008],
    [0.256, PEDESTAL_TOP_Y + 0.008],   // max Z with 0.004 bevel = 0.260 (clear of frontStrip!)
    [0.258, DECK_Y_FRONT - 0.006],
    ...wingTopPts,
    [-0.195, 0.874],
    [-0.244, 0.858],
    [-0.270, 0.796],
    [-0.266, PEDESTAL_TOP_Y + 0.04],
  ];
  const rightSideBlock = new THREE.Mesh(
    trackGeo(extrudeProfileX(mainSideProf, PLATE_X_LEFT - 0.012, MAIN_X_RIGHT - 0.004, 0.004, 3)),
    matOliveBeige,
  );
  rightSideBlock.name = 'Housing_Right_Wedge_Wing';
  rightSideBlock.castShadow = true;
  rightSideBlock.receiveShadow = true;
  upperBody.add(rightSideBlock);

  // Seamless full-width front convex shell matching rightSideBlock vertex-for-vertex!
  // Zero step, zero recessed pit beside the keyboard; dips only behind Z = 0.062 inside the
  // hidden typing cavity & beneath the exposed left-side manual platen knob.
  const unifiedFrontProf: [number, number][] = [
    [-0.254, PEDESTAL_TOP_Y + 0.008],
    [0.256, PEDESTAL_TOP_Y + 0.008],
    [0.258, DECK_Y_FRONT - 0.006],
    ...frontDeckPts,
    [0.056, 0.785],
    [-0.254, 0.785],
  ];
  const unifiedFrontShell = new THREE.Mesh(
    trackGeo(extrudeProfileX(unifiedFrontProf, MAIN_X_LEFT + 0.002, PLATE_X_LEFT - 0.004, 0.004, 3)),
    matOliveBeige,
  );
  unifiedFrontShell.name = 'Housing_Unified_Convex_Deck';
  unifiedFrontShell.castShadow = true;
  unifiedFrontShell.receiveShadow = true;
  upperBody.add(unifiedFrontShell);

  // Rear solid back wall closing behind the paper roll bay
  const rearBridgeProf: [number, number][] = [
    [-0.254, PEDESTAL_TOP_Y + 0.02],
    [-0.200, PEDESTAL_TOP_Y + 0.02],
    [-0.200, 0.870],
    [-0.244, 0.858],
    [-0.270, 0.796],
    [-0.266, PEDESTAL_TOP_Y + 0.04],
  ];
  const rearBridge = new THREE.Mesh(
    trackGeo(extrudeProfileX(rearBridgeProf, CREAM_X_LEFT, PLATE_X_LEFT, 0.003)),
    matOliveBeige,
  );
  rearBridge.castShadow = true;
  rearBridge.receiveShadow = true;
  upperBody.add(rearBridge);

  // Wide cool gray-olive CONVEX blank call-control cover plate molded to the wing arch!
  const sampleWingNormal = (t: number): { z: number; y: number; nz: number; ny: number } => {
    const p = wingCurve.getPoint(t);
    const d = wingCurve.getTangent(t); // (dz, dy) pointing backward/upward
    // Outward normal pointing upward & slightly forward (+Z, +Y)
    const len = Math.hypot(d.x, d.y) || 1;
    return { z: p.x, y: p.y, nz: d.y / len, ny: -d.x / len };
  };

  const plateT0 = 0.04;
  const plateT1 = 0.945;
  const plateSegs = 16;
  const plateInnerOffset = 0.0035;
  const plateOuterOffset = 0.0095;
  const blankProf: [number, number][] = [];
  for (let i = 0; i <= plateSegs; i++) {
    const s = sampleWingNormal(plateT0 + (plateT1 - plateT0) * (i / plateSegs));
    blankProf.push([s.z + s.nz * plateInnerOffset, s.y + s.ny * plateInnerOffset]);
  }
  for (let i = plateSegs; i >= 0; i--) {
    const s = sampleWingNormal(plateT0 + (plateT1 - plateT0) * (i / plateSegs));
    blankProf.push([s.z + s.nz * plateOuterOffset, s.y + s.ny * plateOuterOffset]);
  }

  const plateXMin = 0.168;
  const plateXMax = 0.278;
  const blankPlate = new THREE.Mesh(
    trackGeo(extrudeProfileX(blankProf, plateXMin, plateXMax, 0.0018, 2)),
    matBlankPlate,
  );
  blankPlate.name = 'Right_Sloped_Blank_Plate';
  blankPlate.castShadow = true;
  blankPlate.receiveShadow = true;
  upperBody.add(blankPlate);

  // Corner mounting screws aligned strictly along the convex surface normal!
  const screwGeo = trackGeo(new THREE.CylinderGeometry(0.0028, 0.0028, 0.0035, 10));
  const screwOffset = plateOuterOffset + 0.0016;
  const upVec = new THREE.Vector3(0, 1, 0);
  [plateT0 + 0.04, plateT1 - 0.04].forEach((st) => {
    const s = sampleWingNormal(st);
    const nVec = new THREE.Vector3(0, s.ny, s.nz).normalize();
    [plateXMin + 0.012, plateXMax - 0.012].forEach((sx) => {
      const sc = new THREE.Mesh(screwGeo, matChrome);
      sc.position.set(sx, s.y + s.ny * screwOffset, s.z + s.nz * screwOffset);
      sc.quaternion.setFromUnitVectors(upVec, nVec);
      upperBody.add(sc);
    });
  });

  // Continuous brushed metal lower skirt lip trim under the head overhang
  const bottomRail = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(MAIN_W + 0.004, 0.008, 0.016)),
    matLegMetal,
  );
  bottomRail.position.set((MAIN_X_LEFT + MAIN_X_RIGHT) / 2, PEDESTAL_TOP_Y + 0.004, 0.264);
  upperBody.add(bottomRail);

  // =========================================================================
  // 3. FRONT VERTICAL CONTROL RAIL (STOPS CLEANLY AT LEFT READER SEAM!)
  // =========================================================================
  // Solid brushed backing rail anchoring the front strip cleanly proud of the housing bevel
  const frontStripBack = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(MAIN_W - 0.004, 0.048, 0.012)),
    matLegMetal,
  );
  frontStripBack.position.set((MAIN_X_LEFT + MAIN_X_RIGHT) / 2, PEDESTAL_TOP_Y + 0.034, 0.2645);
  upperBody.add(frontStripBack);

  const frontStripTex = trackTex(createFrontStripTexture());
  const frontStrip = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(MAIN_W - 0.006, 0.046)),
    trackMat(new THREE.MeshStandardMaterial({ map: frontStripTex, roughness: 0.42, metalness: 0.24 })),
  );
  frontStrip.name = 'Front_Control_Rail';
  frontStrip.position.set((MAIN_X_LEFT + MAIN_X_RIGHT) / 2, PEDESTAL_TOP_Y + 0.034, 0.2712);
  upperBody.add(frontStrip);

  // Prominent knurled gray rotary knob (LINE / OFF / LOCAL) on far right corner
  // (Historically no power pilot lamp and no front-panel FDX/HDX toggle on standard PDP-11 ASR 33!)
  const rotaryKnobPivot = new THREE.Group();
  rotaryKnobPivot.name = 'Switch_LINE_OFF_LOCAL';
  rotaryKnobPivot.position.set(0.228, PEDESTAL_TOP_Y + 0.033, 0.272);
  upperBody.add(rotaryKnobPivot);

  const knobSkirt = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.012, 0.0145, 0.016, 20)),
    matPlatenKnob,
  );
  knobSkirt.rotation.x = Math.PI / 2;
  knobSkirt.position.z = 0.008;
  knobSkirt.castShadow = true;
  registerHit(knobSkirt, { kind: 'rotary', id: 'CYCLE', label: 'LINE / OFF / LOCAL' });
  rotaryKnobPivot.add(knobSkirt);

  const knobPointer = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.004, 0.022, 0.008)),
    matCastIron,
  );
  knobPointer.position.set(0, 0.002, 0.015);
  registerHit(knobPointer, { kind: 'rotary', id: 'CYCLE', label: 'LINE / OFF / LOCAL' });
  rotaryKnobPivot.add(knobPointer);

  // Inert placeholder group (FDX/HDX on PDP-11 Model 33 ASR was strapped internally, not on the front rail)
  const duplexTogglePivot = new THREE.Group();
  duplexTogglePivot.name = 'Internal_FDX_HDX_Strap';
  upperBody.add(duplexTogglePivot);

  // =========================================================================
  // 4. SCULPTED UPPER TYPING COVER + SMOKED WINDOW + RIBBON SPOOLS!
  //    (Matched directly to close-up & museum photos!)
  // =========================================================================
  const typingCoverGroup = new THREE.Group();
  typingCoverGroup.name = 'ASR33_Cream_Typing_Cover';
  upperBody.add(typingCoverGroup);

  // Deep dark recessed cast-iron typing cavity visible inside the window
  const cavityFloor = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(CREAM_W - 0.040, 0.056, 0.195)),
    matCastIron,
  );
  cavityFloor.position.set(CREAM_CX, 0.786, -0.095);
  upperBody.add(cavityFloor);

  // Upper typing cover mounted directly behind the keyboard on the convex shell.
  // Original Model 33 was a single-finish product: the cover is painted with the
  // same putty enamel as the cabinet, so it shares the body material, and it is
  // ONE moulded shell: the front brow and both flanks roll smoothly into the flat
  // top that carries the flush smoked window.
  const coverShell = new THREE.Mesh(
    trackGeo(buildTypingCoverShellGeometry()),
    matOliveBeige,
  );
  coverShell.name = 'ASR33_Typing_Cover_Shell';
  coverShell.castShadow = true;
  coverShell.receiveShadow = true;
  typingCoverGroup.add(coverShell);

  // Authentic curved Teletype emblem decal laid low on the front brow so it
  // faces the operator standing in front of the machine. The patch follows the
  // rounded brow instead of a flat chamfer; its depth is the projection of a
  // 26 mm tall emblem onto the ~56 deg brow slope.
  const LOGO_X = -0.085;
  const LOGO_Z = 0.072;
  const ttLogoTex = trackTex(createTeletypeLogoTexture());
  const ttLogo = new THREE.Mesh(
    trackGeo(buildCoverBadgeGeometry(LOGO_X, LOGO_Z, 0.052, 0.0146)),
    trackMat(new THREE.MeshBasicMaterial({ map: ttLogoTex, transparent: true })),
  );
  ttLogo.name = 'Teletype_TT_Logo';
  typingCoverGroup.add(ttLogo);

  // Hinged smoked-acrylic typing window set FLUSH into the cover top (opens via Hood_Pivot!).
  // No black bezel lip and no recessed trough: the acrylic lies level with the painted metal.
  const hoodPivot = new THREE.Group();
  hoodPivot.name = 'Hood_Pivot';
  hoodPivot.position.set(CREAM_CX, 0.888, -0.094);
  typingCoverGroup.add(hoodPivot);

  const windowPane = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(WINDOW_W, 0.004, 0.082)),
    matSmokedWindow,
  );
  windowPane.position.set(0, -0.002, 0.040);
  windowPane.renderOrder = 4;
  hoodPivot.add(windowPane);

  // Thin dark gasket line along the window's front edge, kept 1 mm below the top
  // surface so it reads as a flush seam instead of a raised lip.
  const windowFrameBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(WINDOW_W - 0.004, 0.006, 0.008)),
    matCastIron,
  );
  windowFrameBar.position.set(0, -0.004, 0.080);
  hoodPivot.add(windowFrameBar);

  // Dark circular cutout recess + chunky ribbed white/cream MANUAL PLATEN KNOB on left cheek
  // (Matched directly to close-up photo image_758aa5c2.png — thick cream shaft, proud fluted head!)
  const KNOB_Y = PLATEN_Y + 0.016; // 0.838
  const KNOB_Z = PLATEN_Z + 0.010; // -0.088
  // The knob emerges from the cover flank, so its X follows the flank wall.
  const knobFlankX = COVER_BASE_X_LEFT + LEFT_SHOULDER.k * (KNOB_Y - COVER_BASE_Y);

  const knobCutout = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0175, 0.0175, 0.010, 24)),
    matCastIron,
  );
  knobCutout.rotation.z = Math.PI / 2;
  knobCutout.position.set(knobFlankX, KNOB_Y, KNOB_Z);
  upperBody.add(knobCutout);

  const platenKnobGroup = new THREE.Group();
  platenKnobGroup.name = 'Manual_Platen_Knob';
  platenKnobGroup.position.set(knobFlankX - 0.031, KNOB_Y, KNOB_Z);
  upperBody.add(platenKnobGroup);

  // Thick cream plastic shaft emerging out of the dark circular hole
  const pShaft = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0096, 0.0096, 0.034, 20)),
    matPlatenKnob,
  );
  pShaft.rotation.z = Math.PI / 2;
  pShaft.position.x = 0.017;
  pShaft.castShadow = true;
  platenKnobGroup.add(pShaft);

  // Softly crowned white/cream drum head proud in the open side pocket
  const pKnob = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0205, 0.0215, 0.018, 28)),
    matPlatenKnob,
  );
  pKnob.rotation.z = Math.PI / 2;
  pKnob.castShadow = true;
  pKnob.receiveShadow = true;
  platenKnobGroup.add(pKnob);

  const pKnobCap = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0170, 0.0204, 0.0032, 28)),
    matPlatenKnob,
  );
  pKnobCap.rotation.z = Math.PI / 2;
  pKnobCap.position.x = -0.0104;
  pKnobCap.castShadow = true;
  platenKnobGroup.add(pKnobCap);

  // 18 subtle rounded vertical grip flutes around the platen knob drum (matching close-up photo!)
  const ribGeo = trackGeo(new THREE.BoxGeometry(0.0155, 0.0032, 0.0028));
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const rib = new THREE.Mesh(ribGeo, matPlatenKnob);
    rib.position.set(0.0004, Math.cos(a) * 0.0206, Math.sin(a) * 0.0206);
    rib.rotation.x = -a;
    platenKnobGroup.add(rib);
  }

  // =========================================================================
  // 5. REAR VERTICAL PAPER DISPLAY RACK + NESTLED ROLL + PLATEN MECHANISM!
  // =========================================================================
  const paperRack = new THREE.Group();
  paperRack.name = 'ASR33_Vertical_Paper_Rack';
  root.add(paperRack);

  // Narrow tapered uprights leaving a clear see-through gap below the shield!
  const uprightGeo = trackGeo(new THREE.BoxGeometry(0.013, 0.435, 0.036));
  [-0.120, 0.120].forEach((ox) => {
    const up = new THREE.Mesh(uprightGeo, matPedestal);
    up.position.set(PLATEN_CX + ox, 1.080, -0.214);
    up.rotation.x = -0.04;
    up.castShadow = true;
    up.receiveShadow = true;
    paperRack.add(up);
  });

  // Upper flat gray-olive rectangular backplate shield
  const backplate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.242, 0.238, 0.008)),
    matPedestal,
  );
  backplate.name = 'Paper_Display_Backplate';
  backplate.position.set(PLATEN_CX, 1.168, -0.220);
  backplate.rotation.x = -0.04;
  backplate.castShadow = true;
  backplate.receiveShadow = true;
  paperRack.add(backplate);

  // Chrome horizontal guide bail rod + right-side chunky clamp (~70% up shield)
  const guideRod = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.004, 0.004, 0.264, 12)),
    matChrome,
  );
  guideRod.rotation.z = Math.PI / 2;
  guideRod.position.set(PLATEN_CX, 1.192, -0.194);
  paperRack.add(guideRod);

  const rightClamp = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.018, 0.034, 0.030)),
    matLegMetal,
  );
  rightClamp.position.set(PLATEN_CX + 0.124, 1.192, -0.205);
  paperRack.add(rightClamp);

  // Rear 8.5-inch paper roll nestled cleanly into the back trough behind the platen
  const paperSupplyRoll = new THREE.Group();
  paperSupplyRoll.name = 'Paper_Supply_Roll';
  paperSupplyRoll.position.set(PLATEN_CX, 0.872, -0.168);
  upperBody.add(paperSupplyRoll);

  const pRollMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xf0e6cc, roughness: 0.88, metalness: 0.0 }),
  );
  const pRollMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.040, 0.040, PAPER_WIDTH + 0.004, 28)),
    pRollMat,
  );
  pRollMesh.rotation.z = Math.PI / 2;
  pRollMesh.castShadow = true;
  paperSupplyRoll.add(pRollMesh);

  // Pinkish-red cardboard core ring visible on ends of supply roll (seen in close-up!)
  const matRollCore = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x9b4d52, roughness: 0.85, metalness: 0.0 }),
  );
  const coreGeo = trackGeo(new THREE.CylinderGeometry(0.017, 0.017, PAPER_WIDTH + 0.006, 16));
  const coreMesh = new THREE.Mesh(coreGeo, matRollCore);
  coreMesh.rotation.z = Math.PI / 2;
  paperSupplyRoll.add(coreMesh);
  const coreHoleGeo = trackGeo(new THREE.CylinderGeometry(0.012, 0.012, PAPER_WIDTH + 0.008, 14));
  const coreHole = new THREE.Mesh(coreHoleGeo, matCastIron);
  coreHole.rotation.z = Math.PI / 2;
  paperSupplyRoll.add(coreHole);

  // Rubber platen cylinder inside the typing recess
  const platenRoller = new THREE.Group();
  platenRoller.name = 'Platen_Roller';
  platenRoller.position.set(PLATEN_CX, PLATEN_Y, PLATEN_Z);
  upperBody.add(platenRoller);

  const platenCyl = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.022, 0.022, PAPER_WIDTH + 0.014, 24)),
    matRubber,
  );
  platenCyl.rotation.z = Math.PI / 2;
  platenRoller.add(platenCyl);

  // Live continuous roll paper flowing tightly over platen & up across the display shield
  const paperWebBuilt = buildDisplayedPaperWebGeometry();
  const paperWebLength = paperWebBuilt.length;
  const paperWeb = new THREE.Mesh(trackGeo(paperWebBuilt.geo), matPaper);
  paperWeb.name = 'Continuous_Roll_Paper_Web';
  paperWeb.castShadow = true;
  paperWeb.receiveShadow = true;
  root.add(paperWeb);

  // Moving cylindrical typebox carriage visible under the smoked window!
  const carriageGroup = new THREE.Group();
  carriageGroup.name = 'Carriage_Pivot';
  carriageGroup.position.set(CARRIAGE_X_MIN, PLATEN_Y + 0.012, PLATEN_Z + 0.032);
  upperBody.add(carriageGroup);

  const carriageBase = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.028, 0.036, 0.026)),
    matCastIron,
  );
  carriageGroup.add(carriageBase);

  const typeboxDrum = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.010, 0.010, 0.028, 18)),
    matChrome,
  );
  typeboxDrum.position.set(0, 0.008, -0.006);
  carriageGroup.add(typeboxDrum);

  // Prominent Black Ink Ribbon Spools visible directly beneath the smoked window!
  const ribbonSpools: THREE.Group[] = [];
  const spoolRimGeo = trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.016, 22));
  const spoolHubGeo = trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.020, 12));
  [CREAM_X_LEFT + 0.068, CREAM_X_RIGHT - 0.068].forEach((rx) => {
    const sg = new THREE.Group();
    sg.position.set(rx, PLATEN_Y + 0.016, PLATEN_Z + 0.042);
    sg.rotation.x = 0.16;
    const sp = new THREE.Mesh(spoolRimGeo, matRibbonBlack);
    sg.add(sp);
    const hub = new THREE.Mesh(spoolHubGeo, matCastIron);
    sg.add(hub);
    upperBody.add(sg);
    ribbonSpools.push(sg);
  });

  // Brass Bell cup tucked inside left bay
  const bellCup = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.018, 0.022, 0.018, 20)),
    matBrass,
  );
  bellCup.position.set(CREAM_X_LEFT + 0.036, PLATEN_Y + 0.018, PLATEN_Z - 0.028);
  upperBody.add(bellCup);

  const bellStriker = new THREE.Group();
  bellStriker.position.set(CREAM_X_LEFT + 0.056, PLATEN_Y + 0.010, PLATEN_Z - 0.028);
  const sHead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.004, 10, 8)), matBrass);
  sHead.position.y = 0.018;
  bellStriker.add(sHead);
  upperBody.add(bellStriker);

  // =========================================================================
  // 6. SCULPTED 3-TIER LEFT ASR PAPER TAPE WING + DIAMOND CHUTE + CHAD BOX!
  //    (Matched directly to close-up, B&W detail, and museum photos!)
  // =========================================================================
  const asrWing = new THREE.Group();
  asrWing.name = 'ASR33_Left_Tape_Wing';
  root.add(asrWing);

  // --- Tier 1: Rounded Twin-Cheek Tape Roll Shroud with OPEN Center Slot! ---
  const shroudProf: [number, number][] = [
    [-0.252, PEDESTAL_TOP_Y + 0.008],
    [-0.038, PEDESTAL_TOP_Y + 0.008],
    [-0.038, 0.858],
    [-0.068, 0.884],
    [-0.145, 0.896],
    [-0.228, 0.888],
    [-0.264, 0.822],
    [-0.264, PEDESTAL_TOP_Y + 0.04],
  ];
  // Outer left fin cheek
  const outerRollFin = new THREE.Mesh(
    trackGeo(extrudeProfileX(shroudProf, ASR_X_LEFT, ASR_X_LEFT + 0.040, 0.005, 4)),
    matOliveBeige,
  );
  outerRollFin.name = 'ASR_Tape_Roll_Housing_Outer';
  outerRollFin.castShadow = true;
  outerRollFin.receiveShadow = true;
  asrWing.add(outerRollFin);

  // Inner right cheek notched open in front (Z = -0.132..-0.038, shelf Y = 0.800) so the white
  // ribbed manual platen knob sits completely exposed in its authentic recessed side pocket!
  const innerShroudProf: [number, number][] = [
    [-0.252, PEDESTAL_TOP_Y + 0.008],
    [-0.038, PEDESTAL_TOP_Y + 0.008],
    [-0.038, 0.800],
    [-0.132, 0.800],
    [-0.132, 0.892],
    [-0.145, 0.896],
    [-0.228, 0.888],
    [-0.264, 0.822],
    [-0.264, PEDESTAL_TOP_Y + 0.04],
  ];
  const innerRollFin = new THREE.Mesh(
    trackGeo(extrudeProfileX(innerShroudProf, ASR_X_RIGHT - 0.038, ASR_X_RIGHT, 0.005, 4)),
    matOliveBeige,
  );
  innerRollFin.name = 'ASR_Tape_Roll_Housing_Inner';
  innerRollFin.castShadow = true;
  innerRollFin.receiveShadow = true;
  asrWing.add(innerRollFin);

  // Dark back bay cavity inside the open slot between fins (kept behind knob pocket!)
  const slotCavity = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.038, 0.16, 0.11)),
    matCastIron,
  );
  slotCavity.position.set(ASR_CX + 0.001, 0.780, -0.180);
  asrWing.add(slotCavity);

  // Visible yellow/buff 1-inch paper tape supply roll protruding neatly in the slot!
  const tapeSupplyRoll = new THREE.Group();
  tapeSupplyRoll.name = 'Tape_Supply_Roll';
  tapeSupplyRoll.position.set(ASR_CX + 0.001, 0.820, -0.145);
  asrWing.add(tapeSupplyRoll);

  const tRollMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.072, 0.072, 0.0254, 30)),
    matTapeBuff,
  );
  tRollMesh.rotation.z = Math.PI / 2;
  tRollMesh.castShadow = true;
  tapeSupplyRoll.add(tRollMesh);

  // Continuous feed ribbon emerging off the 1" tape roll & entering the rear punch slot!
  const feedCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(ASR_CX + 0.001, 0.884, -0.175),
    new THREE.Vector3(ASR_CX + 0.001, 0.888, -0.105),
    new THREE.Vector3(ASR_CX + 0.001, 0.858, -0.056),
    new THREE.Vector3(ASR_CX + 0.001, 0.822, -0.036),
  ]);
  const feedPts = feedCurve.getPoints(18);
  const feedPos: number[] = [];
  const feedUv: number[] = [];
  const feedIdx: number[] = [];
  for (let i = 0; i < feedPts.length; i++) {
    const p = feedPts[i];
    feedPos.push(p.x - 0.0127, p.y, p.z, p.x + 0.0127, p.y, p.z);
    feedUv.push(i / (feedPts.length - 1), 0, i / (feedPts.length - 1), 1);
    if (i < feedPts.length - 1) {
      const a = i * 2;
      feedIdx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  const feedGeo = new THREE.BufferGeometry();
  feedGeo.setAttribute('position', new THREE.Float32BufferAttribute(feedPos, 3));
  feedGeo.setAttribute('uv', new THREE.Float32BufferAttribute(feedUv, 2));
  feedGeo.setIndex(feedIdx);
  feedGeo.computeVertexNormals();
  const feedStrip = new THREE.Mesh(
    trackGeo(feedGeo),
    matTapeBuff,
  );
  feedStrip.name = 'Tape_Roll_Feed_Ribbon';
  asrWing.add(feedStrip);

  // --- Tier 2: Sloped Middle Punch Block with 2×2 Slender Chrome Plungers ---
  const punchSideProf: [number, number][] = [
    [-0.044, PEDESTAL_TOP_Y + 0.012],
    [0.122, PEDESTAL_TOP_Y + 0.012],
    [0.126, 0.786],
    [0.098, 0.808],
    [-0.042, 0.838],
  ];
  const punchBlock = new THREE.Mesh(
    trackGeo(extrudeProfileX(punchSideProf, ASR_X_LEFT + 0.004, ASR_X_RIGHT - 0.002, 0.004, 3)),
    matOliveBeige,
  );
  punchBlock.name = 'ASR_Punch_Block';
  punchBlock.castShadow = true;
  punchBlock.receiveShadow = true;
  asrWing.add(punchBlock);

  // Silk-screened top plate (REL / OFF rear, B.SP / ON front — exact match to close-up!)
  const punchTopTex = trackTex(createPunchDeckLabelsTexture());
  const punchSlopeAngle = Math.atan2(0.838 - 0.808, 0.098 - -0.042);
  const punchTopGroup = new THREE.Group();
  punchTopGroup.position.set(ASR_CX + 0.001, 0.825, 0.028);
  punchTopGroup.rotation.x = punchSlopeAngle;
  asrWing.add(punchTopGroup);

  const punchFacePlate = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(ASR_W - 0.018, 0.132)),
    trackMat(new THREE.MeshStandardMaterial({ map: punchTopTex, roughness: 0.36, metalness: 0.06 })),
  );
  punchFacePlate.rotation.x = -Math.PI / 2;
  punchFacePlate.position.y = 0.0015;
  punchTopGroup.add(punchFacePlate);

  const punchLamp = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.0038, 10, 8)),
    matPunchIndicator,
  );
  punchLamp.position.set(-0.036, 0.003, -0.048);
  punchTopGroup.add(punchLamp);

  // 2×2 slender tall chrome steel plunger pins rising from wide flanged washers!
  // ON/OFF are mechanically interlocked latching buttons; REL/B.SP are momentary.
  const punchButtons = new Map<string, THREE.Group>();
  const punchButtonHandles = new Map<string, ASR33PunchButtonHandle>();
  const pBtns: { id: string; label: string; x: number; z: number; latching: boolean }[] = [
    { id: 'REL', label: 'PUNCH REL', x: -0.022, z: -0.022, latching: false },
    { id: 'OFF', label: 'PUNCH OFF', x: 0.022, z: -0.022, latching: true },
    { id: 'BSP', label: 'PUNCH B.SP', x: -0.022, z: 0.024, latching: false },
    { id: 'ON', label: 'PUNCH ON', x: 0.022, z: 0.024, latching: true },
  ];
  const plungerGeo = trackGeo(new THREE.CylinderGeometry(0.0042, 0.0046, 0.024, 18));
  const plungerCapGeo = trackGeo(new THREE.CylinderGeometry(0.0045, 0.0045, 0.0025, 18));
  const washerGeo = trackGeo(new THREE.CylinderGeometry(0.0108, 0.0114, 0.0026, 20));
  const innerCollarGeo = trackGeo(new THREE.CylinderGeometry(0.0068, 0.0074, 0.005, 18));

  for (const pb of pBtns) {
    const g = new THREE.Group();
    g.name = `Punch_${pb.id}`;
    g.position.set(pb.x, 0.001, pb.z);
    // Stationary bezel washer & dark collar stay mounted flush on deck
    const washer = new THREE.Mesh(washerGeo, matLegMetal);
    washer.position.y = 0.0015;
    g.add(washer);
    const collar = new THREE.Mesh(innerCollarGeo, matCastIron);
    collar.position.y = 0.003;
    g.add(collar);
    // Moving chrome plunger shaft + top cap travel cleanly down into collar
    const plungerGroup = new THREE.Group();
    plungerGroup.name = `Punch_${pb.id}_Plunger`;
    const plunger = new THREE.Mesh(plungerGeo, matChrome);
    plunger.position.y = 0.011;
    plunger.castShadow = true;
    registerHit(plunger, { kind: 'punch', id: pb.id, label: pb.label });
    plungerGroup.add(plunger);
    const capDot = new THREE.Mesh(plungerCapGeo, matCastIron);
    capDot.position.y = 0.0232;
    registerHit(capDot, { kind: 'punch', id: pb.id, label: pb.label });
    plungerGroup.add(capDot);
    g.add(plungerGroup);
    punchTopGroup.add(g);
    punchButtons.set(pb.id, g);
    punchButtonHandles.set(pb.id, {
      id: pb.id,
      group: plungerGroup,
      restLocalY: 0,
      travel: 0.0085,
      latching: pb.latching,
      currentPress: 0,
      targetPress: 0,
    });
  }

  // Front-left small rectangular sheet-metal latch tab next to the punch exit hood
  const leftLatchTab = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.009, 0.020, 0.012)),
    matLegMetal,
  );
  leftLatchTab.position.set(ASR_X_LEFT + 0.020, 0.774, 0.130);
  asrWing.add(leftLatchTab);

  // Authentic triangular metallic/folded tear-off edge (отрывная линейка) directly above punch exit!
  // Tape exits forward & downward beneath this V-edge straight over the closed clear reader lid.
  const diamondChute = new THREE.Group();
  diamondChute.name = 'ASR_Diamond_Tape_Chute';
  diamondChute.position.set(ASR_CX + 0.002, 0.781, 0.136);
  diamondChute.rotation.x = 0.20;
  asrWing.add(diamondChute);

  const chuteBack = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.038, 0.022, 0.010)),
    matCastIron,
  );
  chuteBack.position.set(0, -0.005, -0.006);
  diamondChute.add(chuteBack);

  // Crisp metallic triangular tear-off hood blade pointing forward over the exiting tape
  const tearBladeShape = new THREE.Shape();
  tearBladeShape.moveTo(-0.020, 0.006);
  tearBladeShape.lineTo(0.020, 0.006);
  tearBladeShape.lineTo(0.0, -0.006);
  tearBladeShape.closePath();
  const tearBladeGeo = trackGeo(
    new THREE.ExtrudeGeometry(tearBladeShape, {
      depth: 0.0022,
      bevelEnabled: true,
      bevelThickness: 0.0005,
      bevelSize: 0.0005,
      bevelSegments: 1,
    }),
  );
  const tearBlade = new THREE.Mesh(tearBladeGeo, matLegMetal);
  tearBlade.position.set(0, 0.007, 0.001);
  tearBlade.rotation.x = -0.92;
  tearBlade.castShadow = true;
  diamondChute.add(tearBlade);

  const leftWingBlade = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.020, 0.013, 0.003)),
    matOliveBeige,
  );
  leftWingBlade.position.set(-0.011, 0.005, 0.003);
  leftWingBlade.rotation.z = 0.42;
  leftWingBlade.rotation.x = -0.35;
  leftWingBlade.castShadow = true;
  diamondChute.add(leftWingBlade);

  const rightWingBlade = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.020, 0.013, 0.003)),
    matOliveBeige,
  );
  rightWingBlade.position.set(0.011, 0.005, 0.003);
  rightWingBlade.rotation.z = -0.42;
  rightWingBlade.rotation.x = -0.35;
  rightWingBlade.castShadow = true;
  diamondChute.add(rightWingBlade);

  // --- Tier 3: Narrower/Lower Beveled Front Tape Reader Block ---
  // Tight authentic fit directly in front of the punch unit (only punched chads drop internally
  // between the units into the translucent chad box underneath!).
  const readerSideProf: [number, number][] = [
    [0.146, PEDESTAL_TOP_Y + 0.012],
    [0.258, PEDESTAL_TOP_Y + 0.012],
    [0.278, 0.692],
    [0.278, 0.738],
    [0.236, 0.766],
    [0.146, 0.774],
  ];
  const readerDeck = new THREE.Mesh(
    trackGeo(extrudeProfileX(readerSideProf, ASR_X_LEFT + 0.010, ASR_X_RIGHT - 0.006, 0.005, 4)),
    matOliveBeige,
  );
  readerDeck.name = 'ASR_Reader_Deck';
  readerDeck.castShadow = true;
  readerDeck.receiveShadow = true;
  asrWing.add(readerDeck);

  // Reader top deck face with silk-screened START / STOP / FREE legends
  const readerTopTex = trackTex(createReaderDeckLabelsTexture());
  const readerTopGroup = new THREE.Group();
  readerTopGroup.position.set(ASR_CX + 0.002, 0.770, 0.194);
  readerTopGroup.rotation.x = 0.088;
  asrWing.add(readerTopGroup);

  const readerLabelPlate = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.088, 0.084)),
    trackMat(new THREE.MeshStandardMaterial({ map: readerTopTex, roughness: 0.36, metalness: 0.06 })),
  );
  readerLabelPlate.rotation.x = -Math.PI / 2;
  readerLabelPlate.position.set(-0.004, 0.002, 0.010);
  readerTopGroup.add(readerLabelPlate);

  // Brushed stainless-steel starwheel sensing baseplate (rear half of reader!)
  const slotPlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.062, 0.005, 0.044)),
    matLegMetal,
  );
  slotPlate.position.set(0.004, 0.003, -0.022);
  readerTopGroup.add(slotPlate);

  // Dark sensing channel beneath hold-down gate
  const sensingHole = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.032, 0.006, 0.036)),
    matCastIron,
  );
  sensingHole.position.set(0.004, 0.0035, -0.022);
  readerTopGroup.add(sensingHole);

  // Iconic clear molded ribbed acrylic hold-down gate + right gray locking lever!
  const readerGatePivot = new THREE.Group();
  readerGatePivot.name = 'Tape_Reader_Gate';
  readerGatePivot.position.set(-0.024, 0.007, -0.022);
  readerTopGroup.add(readerGatePivot);

  const gateGlass = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.056, 0.005, 0.036)),
    matReaderGlass,
  );
  gateGlass.position.set(0.028, 0.0025, 0);
  gateGlass.renderOrder = 5;
  readerGatePivot.add(gateGlass);

  // Low-profile molded clear guide prism atop clear reader cover
  const gatePrism = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.011, 0.005, 4)),
    matReaderGlass,
  );
  gatePrism.position.set(0.028, 0.0068, 0.004);
  gatePrism.rotation.y = Math.PI / 4;
  readerGatePivot.add(gatePrism);

  // Gray plastic locking latch lever extending out to the right-rear of the reader gate
  const gateClip = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.018, 0.0055, 0.008)),
    matBlankPlate,
  );
  gateClip.position.set(0.060, 0.004, -0.010);
  gateClip.rotation.y = -0.35;
  readerGatePivot.add(gateClip);

  // Recessed narrow black slide-switch slot (`START / STOP / FREE`) with slender delicate lever tab!
  const switchSlotWell = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.010, 0.0045, 0.044)),
    matCastIron,
  );
  switchSlotWell.position.set(-0.030, 0.002, 0.026);
  readerTopGroup.add(switchSlotWell);

  const readerLeverPivot = new THREE.Group();
  readerLeverPivot.name = 'Reader_Control_Switch';
  readerLeverPivot.position.set(-0.030, 0.004, 0.026);
  readerTopGroup.add(readerLeverPivot);

  const rStem = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.0046, 0.0068, 0.0072)),
    matCastIron,
  );
  rStem.position.y = 0.0034;
  rStem.castShadow = true;
  registerHit(rStem, { kind: 'reader', id: 'CYCLE', label: 'READER START/AUTO/STOP/FREE' });
  readerLeverPivot.add(rStem);

  const rCap = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.0066, 0.0024, 0.0092)),
    matKeyGray,
  );
  rCap.position.y = 0.0074;
  rCap.castShadow = true;
  registerHit(rCap, { kind: 'reader', id: 'CYCLE', label: 'READER START/AUTO/STOP/FREE' });
  readerLeverPivot.add(rCap);

  // Authentic dual-tape path matching Teletype Model 33 ASR mechanics & photos:
  // • Reader tape runs under the closed clear cover and over the reader front bevel.
  // • Punch tape exits under the metallic triangular tear-off edge directly FORWARD & DOWNWARD
  //   over the closed clear reader lid on the same centerline — with clean clearance everywhere!
  const READER_TAPE_X = ASR_CX + 0.002;
  const readerTapeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(READER_TAPE_X, 0.778, 0.194),         // directly inside starwheel sensing gate
    new THREE.Vector3(READER_TAPE_X, 0.773, 0.244),         // glides flat above reader top slope
    new THREE.Vector3(READER_TAPE_X, 0.748, 0.290),         // clears front nose bevel by +7 mm
    new THREE.Vector3(READER_TAPE_X, 0.610, 0.296),         // hangs straight down behind punch tape
    new THREE.Vector3(READER_TAPE_X, 0.380, 0.300),
    new THREE.Vector3(READER_TAPE_X, 0.180, 0.310),
    new THREE.Vector3(READER_TAPE_X, 0.082, 0.340),
  ]);
  const READER_TOTAL_LEN = readerTapeCurve.getLength();
  const readerTapeGeo = trackGeo(createDynamicTapeGeometry());
  const readerTapeDraped = new THREE.Mesh(readerTapeGeo, matReaderTape);
  readerTapeDraped.name = 'Live_Reader_Tape_Draped';
  readerTapeDraped.castShadow = true;
  asrWing.add(readerTapeDraped);

  const PUNCH_TAPE_X = ASR_CX + 0.002;
  const punchTapeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(PUNCH_TAPE_X, 0.779, 0.136),          // emerges under triangular tear-off blade
    new THREE.Vector3(PUNCH_TAPE_X, 0.793, 0.174),          // clears closed clear reader lid/prism (+7 mm)
    new THREE.Vector3(PUNCH_TAPE_X, 0.789, 0.218),          // flows forward directly over reader lid
    new THREE.Vector3(PUNCH_TAPE_X, 0.774, 0.268),          // slopes forward/down over reader nose
    new THREE.Vector3(PUNCH_TAPE_X, 0.742, 0.308),          // clears reader tape by +18 mm
    new THREE.Vector3(PUNCH_TAPE_X, 0.600, 0.316),          // drapes straight downward toward floor
    new THREE.Vector3(PUNCH_TAPE_X, 0.380, 0.322),
    new THREE.Vector3(PUNCH_TAPE_X, 0.180, 0.336),
  ]);
  const PUNCH_TOTAL_LEN = punchTapeCurve.getLength();
  const punchTapeGeo = trackGeo(createDynamicTapeGeometry());
  const punchTapeDraped = new THREE.Mesh(punchTapeGeo, matPunchTape);
  punchTapeDraped.name = 'Live_Punch_Tape_Draped';
  punchTapeDraped.castShadow = true;
  punchTapeDraped.visible = false; // starts completely empty!
  asrWing.add(punchTapeDraped);

  // Translucent tapered amber CHAD BOX tucked snugly under the OUTER LEFT side of the wing!
  const chadBoxGroup = new THREE.Group();
  chadBoxGroup.name = 'ASR33_Hanging_Chad_Box';
  chadBoxGroup.position.set(ASR_X_LEFT + 0.042, PEDESTAL_TOP_Y - 0.104, -0.022);
  asrWing.add(chadBoxGroup);

  const chadBin = new THREE.Mesh(
    trackGeo(buildTaperedChadBoxGeometry(0.088, 0.172, 0.068, 0.142, 0.205)),
    matChadPlastic,
  );
  chadBin.castShadow = true;
  chadBoxGroup.add(chadBin);

  // Settled flat layer of paper chads resting strictly on the BOTTOM floor of the bin!
  const MAX_CHADS = 180;
  const chadDotGeo = trackGeo(new THREE.CylinderGeometry(0.0026, 0.0026, 0.001, 6));
  const chadDotMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xebd988, roughness: 0.88 }));
  const chadInst = new THREE.InstancedMesh(chadDotGeo, chadDotMat, MAX_CHADS);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < MAX_CHADS; i++) {
    const layer = i / MAX_CHADS;
    const fx = ((Math.sin(i * 19.3) + 1) * 0.5 - 0.5) * 0.056;
    const fz = ((Math.cos(i * 31.7) + 1) * 0.5 - 0.5) * 0.118;
    const fy = -0.099 + layer * 0.026; // tightly settled 2.6 cm pile right on floor (-0.1025)!
    dummy.position.set(fx, fy, fz);
    dummy.rotation.set(Math.sin(i * 5) * 0.22, i * 1.1, Math.cos(i * 7) * 0.22);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    chadInst.setMatrixAt(i, dummy.matrix);
  }
  chadInst.instanceMatrix.needsUpdate = true;
  chadInst.count = 140;
  chadInst.frustumCulled = false;
  chadBoxGroup.add(chadInst);

  // Animated falling chad confetti particles inside the translucent bin when punching!
  const FALLING_CHAD_COUNT = 36;
  const fallingChadInst = new THREE.InstancedMesh(chadDotGeo, chadDotMat, FALLING_CHAD_COUNT);
  fallingChadInst.frustumCulled = false;
  interface FallingChad {
    active: boolean;
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    rx: number;
    ry: number;
    rz: number;
    vrx: number;
    vrz: number;
    swayPhase: number;
  }
  const fallingChads: FallingChad[] = Array.from({ length: FALLING_CHAD_COUNT }, (_, idx) => ({
    active: false,
    x: 0,
    y: 0.095,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: idx * 0.7,
    rz: 0,
    vrx: 0,
    vrz: 0,
    swayPhase: idx * 1.3,
  }));
  let fallingCursor = 0;
  const fallDummy = new THREE.Object3D();
  for (let i = 0; i < FALLING_CHAD_COUNT; i++) {
    fallDummy.scale.set(0, 0, 0);
    fallDummy.updateMatrix();
    fallingChadInst.setMatrixAt(i, fallDummy.matrix);
  }
  fallingChadInst.instanceMatrix.needsUpdate = true;
  chadBoxGroup.add(fallingChadInst);

  // =========================================================================
  // 7. SURFACE-MOUNTED KEYBOARD BLOCK (NOT RECESSED!) + CYLINDRICAL KEYCAPS!
  //    Seated directly proud ON TOP of the unified convex upper housing shell.
  // =========================================================================
  const kbAnchor = wingCurve.getPoint(0.24);
  const kbTan = wingCurve.getTangent(0.24);
  const kbTanLen = Math.hypot(kbTan.x, kbTan.y) || 1;
  const kbNz = kbTan.y / kbTanLen;
  const kbNy = -kbTan.x / kbTanLen;
  const kbMountAngle = Math.atan2(kbTan.y, -kbTan.x);

  const kbGroup = new THREE.Group();
  kbGroup.name = 'ASR33_Keyboard';
  // Account for unifiedFrontShell's 4 mm extrusion bevel so plate sits only ~1.5-2 mm proud!
  kbGroup.position.set(CREAM_CX, kbAnchor.y + kbNy * 0.0055, kbAnchor.x + kbNz * 0.0055);
  kbGroup.rotation.x = kbMountAngle;
  upperBody.add(kbGroup);

  const kbPlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.304, 0.014, 0.124)),
    matKbWell,
  );
  kbPlate.position.set(0, -0.0065, 0);
  kbPlate.castShadow = true;
  kbPlate.receiveShadow = true;
  kbGroup.add(kbPlate);

  // Subtle matching olive-taupe perimeter seam around the low-profile keyboard plate
  const kbGroove = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.308, 0.013, 0.128)),
    matPedestal,
  );
  kbGroove.position.set(0, -0.0068, 0);
  kbGroup.add(kbGroove);

  const keys = new Map<string, ASR33KeyHandle>();
  // Taller, crisper cylindrical keycaps catching studio highlights like the close-up photo!
  const stdCylGeo = trackGeo(buildCylindricalKeyBodyGeometry(0.0084, 0.0074, 0.0172));
  const capTopGeo = trackGeo(new THREE.CircleGeometry(0.0071, 24));
  capTopGeo.rotateX(-Math.PI / 2);

  const totalKbUnits = 14.1;
  const startX = -(totalKbUnits * ASR33_KEY_PITCH) / 2;
  const rowZ0 = -0.043;
  const rowPitchZ = 0.0204;

  for (const def of ASR33_KEYS) {
    const keyG = new THREE.Group();
    keyG.name = `Key_${def.id}`;
    const cx = startX + (def.x + def.w * 0.5) * ASR33_KEY_PITCH;
    const cz = rowZ0 + def.row * rowPitchZ;
    const cy = 0.001 + (3 - Math.min(3, def.row)) * 0.0022;
    keyG.position.set(cx, cy, cz);

    const legendTex = trackTex(createKeyCapLegendTexture(def));
    const legendMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: legendTex,
        roughness: 0.30,
        metalness: 0.04,
      }),
    );

    if (def.group === 'space') {
      // Iconic compact rounded-capsule slate-gray Model 33 space bar!
      const bar = new THREE.Mesh(
        trackGeo(buildSpacebarGeometry(0.072, 0.0135, 0.0168)),
        matKeySpace,
      );
      bar.position.y = 0.001;
      bar.castShadow = true;
      bar.receiveShadow = true;
      registerHit(bar, { kind: 'key', id: def.id, label: 'SPACE', keyDef: def });
      keyG.add(bar);
    } else {
      // Authentic Teletype Model 33: ALL character & modifier keys are ROUND cylinders!
      const body = new THREE.Mesh(
        stdCylGeo,
        def.group === 'break' ? matKeyBreak : matKeyGray,
      );
      body.castShadow = true;
      body.receiveShadow = true;
      registerHit(body, { kind: 'key', id: def.id, label: def.label.replace('\n', ' '), keyDef: def });
      keyG.add(body);

      const top = new THREE.Mesh(capTopGeo, legendMat);
      top.position.y = 0.0173;
      registerHit(top, { kind: 'key', id: def.id, label: def.label.replace('\n', ' '), keyDef: def });
      keyG.add(top);
    }

    kbGroup.add(keyG);
    keys.set(def.id, {
      def,
      group: keyG,
      restLocalPos: keyG.position.clone(),
      travel: 0.0046,
      currentPress: 0,
      targetPress: 0,
    });
  }

  // ---------- Visual State Updaters ----------
  const setLineModeVisual = (mode: ASR33LineMode) => {
    rotaryKnobPivot.rotation.z = mode === 'LINE' ? 0.78 : mode === 'LOCAL' ? -0.78 : 0;
  };

  const setDuplexVisual = (_duplex: ASR33Duplex) => {
    // Standard PDP-11 Model 33 ASR configured FDX/HDX via internal strap (no front toggle switch)
  };

  const setPunchVisual = (on: boolean) => {
    matPunchIndicator.emissive.setHex(on ? 0xff3b28 : 0x000000);
    matPunchIndicator.emissiveIntensity = on ? 1.9 : 0;
    const onBtn = punchButtonHandles.get('ON');
    const offBtn = punchButtonHandles.get('OFF');
    if (onBtn) onBtn.targetPress = on ? 1 : 0;
    if (offBtn) offBtn.targetPress = on ? 0 : 1;
  };

  const setReaderModeVisual = (mode: ASR33ReaderMode) => {
    const zMap: Record<ASR33ReaderMode, number> = {
      START: 0.010,
      AUTO: 0.019,
      STOP: 0.028,
      FREE: 0.040,
    };
    readerLeverPivot.position.z = zMap[mode];
  };

  const setChadLevel = (_punchCount: number) => {
    // Keep realistic settled pile on bottom floor (falling particles provide live punch feedback!)
    chadInst.count = 140;
  };

  const setPunchTapeLength = (byteCount: number) => {
    if (byteCount <= 0) {
      punchTapeDraped.visible = false;
      return;
    }
    punchTapeDraped.visible = true;
    const visibleLen = Math.min(PUNCH_TOTAL_LEN, TAPE_UV_SPAN_M, Math.max(0.014, byteCount * TAPE_FRAME_PITCH_M));
    updateDynamicTapeGeometry(punchTapeGeo, punchTapeCurve, PUNCH_TOTAL_LEN, visibleLen, TAPE_UV_SPAN_M, TAPE_WIDTH_M);
  };

  const setReaderTapeRemaining = (remaining: number, _total: number) => {
    if (remaining <= 0) {
      readerTapeDraped.visible = false;
      return;
    }
    readerTapeDraped.visible = true;
    const visibleLen = Math.min(READER_TOTAL_LEN, TAPE_UV_SPAN_M, Math.max(0.014, remaining * TAPE_FRAME_PITCH_M));
    updateDynamicTapeGeometry(readerTapeGeo, readerTapeCurve, READER_TOTAL_LEN, visibleLen, TAPE_UV_SPAN_M, TAPE_WIDTH_M);
  };

  const triggerChadFall = (burstCount = 5) => {
    for (let k = 0; k < burstCount; k++) {
      const c = fallingChads[fallingCursor];
      fallingCursor = (fallingCursor + 1) % FALLING_CHAD_COUNT;
      c.active = true;
      c.x = (Math.random() - 0.5) * 0.030;
      c.y = 0.092 + Math.random() * 0.008;
      c.z = 0.028 + (Math.random() - 0.5) * 0.042;
      c.vx = (Math.random() - 0.5) * 0.045;
      c.vy = -0.02 - Math.random() * 0.05;
      c.vz = (Math.random() - 0.5) * 0.045;
      c.rx = Math.random() * Math.PI;
      c.ry = Math.random() * Math.PI;
      c.rz = Math.random() * Math.PI;
      c.vrx = (Math.random() - 0.5) * 10;
      c.vrz = (Math.random() - 0.5) * 10;
      c.swayPhase = Math.random() * Math.PI * 2;
    }
  };

  const stepFallingChads = (dt: number): boolean => {
    let anyActive = false;
    for (let i = 0; i < FALLING_CHAD_COUNT; i++) {
      const c = fallingChads[i];
      if (!c.active) {
        fallDummy.scale.set(0, 0, 0);
        fallDummy.updateMatrix();
        fallingChadInst.setMatrixAt(i, fallDummy.matrix);
        continue;
      }
      anyActive = true;
      c.swayPhase += dt * 7.5;
      c.vy -= 0.42 * dt; // gentle gravity with light paper drag
      c.vy = Math.max(c.vy, -0.32);
      c.x += (c.vx + Math.sin(c.swayPhase) * 0.04) * dt;
      c.z += (c.vz + Math.cos(c.swayPhase * 0.8) * 0.035) * dt;
      c.y += c.vy * dt;
      // Confine strictly within tapered translucent walls
      c.x = THREE.MathUtils.clamp(c.x, -0.026, 0.026);
      c.z = THREE.MathUtils.clamp(c.z, -0.058, 0.058);
      c.rx += c.vrx * dt;
      c.rz += c.vrz * dt;

      if (c.y <= -0.082) {
        c.active = false;
        fallDummy.scale.set(0, 0, 0);
      } else {
        fallDummy.position.set(c.x, c.y, c.z);
        fallDummy.rotation.set(c.rx, c.ry, c.rz);
        fallDummy.scale.set(1, 1, 1);
      }
      fallDummy.updateMatrix();
      fallingChadInst.setMatrixAt(i, fallDummy.matrix);
    }
    fallingChadInst.instanceMatrix.needsUpdate = true;
    return anyActive;
  };

  // Initialize reader tape to full sample length and punch tape empty
  setReaderTapeRemaining(64, 64);
  setPunchTapeLength(0);

  const setCarriageColumn = (col: number, hammerStrikeOffset: number) => {
    const frac = THREE.MathUtils.clamp(col / (ASR33_COLS - 1), 0, 1);
    carriageGroup.position.x = THREE.MathUtils.lerp(CARRIAGE_X_MIN, CARRIAGE_X_MAX, frac);
    carriageGroup.position.z = PLATEN_Z + 0.032 - hammerStrikeOffset * 0.012;
  };

  const setPaperStockColor = (hex: string) => {
    pRollMat.color.set(hex);
  };

  // Batch static chassis/frame parts without touching moving mechanisms,
  // keys, tapes, chads, raycast targets, or named nodes.
  const dynamicRoots: THREE.Object3D[] = [
    hoodPivot,
    readerGatePivot,
    carriageGroup,
    typeboxDrum,
    platenRoller,
    paperSupplyRoll,
    ...ribbonSpools,
    tapeSupplyRoll,
    bellCup,
    bellStriker,
    rotaryKnobPivot,
    duplexTogglePivot,
    readerLeverPivot,
    punchTapeDraped,
    readerTapeDraped,
    chadInst,
    fallingChadInst,
    ...punchButtons.values(),
  ];
  punchButtonHandles.forEach((h) => dynamicRoots.push(h.group));
  keys.forEach((k) => dynamicRoots.push(k.group));

  const batchResult = batchStaticSubtree(root, {
    dynamicRoots,
    dynamicMaterials: [matPunchIndicator, pRollMat],
    skipMeshes: hitMeshes,
    freezeMatrices: true,
  });
  geos.push(...batchResult.mergedGeometries);

  const dispose = () => {
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    texs.forEach((t) => t.dispose());
  };

  return {
    root,
    paperTexture,
    punchTapeTexture,
    readerTapeTexture,
    hoodPivot,
    readerGatePivot,
    carriageGroup,
    typeboxDrum,
    platenRoller,
    paperSupplyRoll,
    ribbonSpools,
    tapeSupplyRoll,
    bellCup,
    bellStriker,
    rotaryKnobPivot,
    duplexTogglePivot,
    readerLeverPivot,
    punchButtons,
    punchButtonHandles,
    keys,
    hitMeshes,
    setLineModeVisual,
    setDuplexVisual,
    setPunchVisual,
    setReaderModeVisual,
    setChadLevel,
    setPunchTapeLength,
    setReaderTapeRemaining,
    triggerChadFall,
    stepFallingChads,
    setCarriageColumn,
    setPaperStockColor,
    paperWebLength,
    dispose,
  };
}
