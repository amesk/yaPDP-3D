import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  ADDR_SELECT_ORDER,
  ControlSwitchId,
  DATA_SELECT_ORDER,
  PDP11State,
  computeStatusLeds,
  getDisplayedAddress,
  getDisplayedData,
} from './pdp11Machine';
import {
  ADDR_MATRIX_SPECS,
  CONTROL_SWITCH_SPECS,
  DATA_MATRIX_SPECS,
  FACE_KNOB_UV,
  FACE_LED_V,
  PANEL_FACE_H,
  PANEL_FACE_W,
  SPACER_SWITCH_U,
  STATUS_LED_SPECS,
  createBezelDigitalBadgeTexture,
  createMatteGrainBumpTexture,
  createPDP11FaceplateTexture,
  getDataBitU,
  getSrBitColor,
  getSrBitU,
  uvToFaceXY,
} from './panelTextures';

export type PDP11ControlTarget =
  | { kind: 'sr'; bit: number }
  | { kind: 'ctrl'; id: ControlSwitchId }
  | { kind: 'lampTest' }
  | { kind: 'addrKnob' }
  | { kind: 'dataKnob' }
  | { kind: 'keylock' };

export interface PDP11SwitchHandle {
  pivot: THREE.Group;
  targetAngle: number;
  currentAngle: number;
  momentary: boolean;
}

export interface PDP11FrontPanelAssembly {
  /** Standalone detachable THREE.Group named 'PDP11_70_FrontPanel' (rear flange flush at z=0) */
  root: THREE.Group;
  hitMeshes: THREE.Object3D[];
  addrLeds: THREE.MeshStandardMaterial[];
  dataLeds: THREE.MeshStandardMaterial[];
  statusLeds: Map<string, THREE.MeshStandardMaterial>;
  addrMatrixLeds: Map<string, THREE.MeshStandardMaterial>;
  dataMatrixLeds: Map<string, THREE.MeshStandardMaterial>;
  srSwitches: PDP11SwitchHandle[];
  ctrlSwitches: Map<ControlSwitchId, PDP11SwitchHandle>;
  addrKnobPivot: THREE.Group;
  dataKnobPivot: THREE.Group;
  keylockPivot: THREE.Group;
  panelGlowLight: THREE.PointLight;
  syncState: (state: PDP11State, immediate?: boolean) => void;
  pulseControlSwitch: (id: ControlSwitchId, direction: 'up' | 'down') => void;
  stepAnimations: (dt: number, instant?: boolean) => boolean;
  dispose: () => void;
}

/** Authentic DEC shallow vertical-front outer bezel width & height (standard 19-inch rack mount) */
export const PANEL_OUTER_W = 0.483;
export const PANEL_OUTER_H = 0.264;
export const PANEL_DEPTH_BASE = 0.040;
const FACE_TILT_RAD = 0.0; // Strictly vertical faceplate matching the real H960 PDP-11/70 photo

/**
 * Deep ruby-glass lens colors rendered without ACES roll-off so the hero panel
 * LEDs stay jewel-bright pure crimson alongside the illuminated peripheral
 * pushbuttons without skewing into orange under warm room spotlights.
 */
const LAMP_OFF_HEX = 0x22070c;
const LAMP_RED_LIT_HEX = 0xb80018;
const LAMP_RED_EMISSIVE_HEX = 0xff0e26;

function makeIncandescentLampMat(colorHex: number, offHex: number): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: offHex,
    emissive: colorHex,
    emissiveIntensity: 0.0,
    roughness: 0.14,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 0.85,
    toneMapped: false,
  });
}

/**
 * Pure crimson-red radial optical bloom radiating around a lit 3D glass dome.
 * Rendered with toneMapped: false and depth-tested behind the opaque dome peak
 * so it casts a pure red glow onto the dark slot without washing the lens orange.
 */
function createLampHaloTexture(): THREE.CanvasTexture {
  const size = 96;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const gradient = ctx.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );
  const stops: ReadonlyArray<readonly [number, string]> = [
    [0, 'rgba(255, 22, 42, 0.92)'],
    [0.26, 'rgba(235, 0, 26, 0.62)'],
    [0.54, 'rgba(180, 0, 18, 0.24)'],
    [0.8, 'rgba(115, 0, 12, 0.06)'],
    [1, 'rgba(80, 0, 8, 0.0)'],
  ];
  for (const [radius, tint] of stops) gradient.addColorStop(radius, tint);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Molded rim of the DEC paddle: tight edge bevel preserves the thin curved rear ears. */
const PADDLE_BEVEL = 0.0010;

/**
 * Symmetric DEC PDP-11/70 sculpted paddle toggle switch matching the CAD cross-section:
 * straight triangular/trowel flanks tapering to a rounded nose, flared shoulders, and
 * mirror-symmetric curved rear hooded ears wrapping back around the central pivot boss.
 * Profile is mirrored around y=0; geo.rotateY(-Math.PI / 2) maps +X -> +Z toward the operator.
 */
function createDecSculptedPaddleGeometry(width: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  // Pivot axle center sits at (0, 0); nose extends outward toward +X.
  s.moveTo(-0.0010, -0.0046); // Lower back of central pivot recess
  s.lineTo(0.0038, -0.0046); // Step out to inner ear shelf
  s.lineTo(0.0038, -0.0106); // Lower inner shoulder wall behind ear
  s.quadraticCurveTo(-0.0008, -0.0114, -0.0058, -0.0102); // Concave inner ear wall
  s.quadraticCurveTo(-0.0072, -0.0107, -0.0062, -0.0117); // Thin rounded rear ear tip
  s.quadraticCurveTo(-0.0015, -0.0148, 0.0022, -0.0144); // Convex outer rear hood flare
  s.quadraticCurveTo(0.0045, -0.0142, 0.0068, -0.0133); // Smooth transition into lower flank
  s.lineTo(0.0308, -0.0032); // Straight sloped lower flank
  s.quadraticCurveTo(0.0338, -0.0020, 0.0338, 0.0); // Rounded nose (lower half)
  // Exact top-to-bottom mirror around y = 0
  s.quadraticCurveTo(0.0338, 0.0020, 0.0308, 0.0032); // Rounded nose (upper half)
  s.lineTo(0.0068, 0.0133); // Straight sloped upper flank
  s.quadraticCurveTo(0.0045, 0.0142, 0.0022, 0.0144); // Smooth transition to upper shoulder
  s.quadraticCurveTo(-0.0015, 0.0148, -0.0062, 0.0117); // Convex outer rear hood flare
  s.quadraticCurveTo(-0.0072, 0.0107, -0.0058, 0.0102); // Thin rounded rear ear tip
  s.quadraticCurveTo(-0.0008, 0.0114, 0.0038, 0.0106); // Concave inner ear wall
  s.lineTo(0.0038, 0.0046); // Upper inner shoulder wall behind ear
  s.lineTo(-0.0010, 0.0046); // Step back to central pivot recess
  s.closePath();

  const depth = width - 2 * PADDLE_BEVEL;
  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: PADDLE_BEVEL,
    bevelSize: 0.0008,
    bevelSegments: 4,
    curveSegments: 14,
  });
  // Center width along Z then rotate so blade protrudes cleanly along +Z, centered on X=0
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(-Math.PI / 2);

  // Weld the extrude seams and re-derive normals so the bevel blends smoothly across faces.
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  const welded = mergeVertices(geo, 1e-5);
  welded.computeVertexNormals();

  // Simple planar UVs keep the molded grain bump map working on the welded mesh.
  const pos = welded.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 1) {
    uv[i * 2] = pos.getZ(i) / 0.045;
    uv[i * 2 + 1] = pos.getY(i) / 0.032;
  }
  welded.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.dispose();
  return welded;
}

/**
 * Authentic rounded-corner matte faceplate panel shape (emulating recessed dark mask of PDP-11/70)
 */
function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const x = -w / 2;
  const y = -h / 2;
  const s = new THREE.Shape();
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/**
 * Builds the complete, standalone, detachable PDP-11/70 KB11-C / KY11-LB front panel console.
 * Origin is centered horizontally & vertically at the rear rack-mounting flange (z = 0).
 */
export function buildPDP11FrontPanel(maxAniso: number): PDP11FrontPanelAssembly {
  const root = new THREE.Group();
  root.name = 'PDP11_70_FrontPanel';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const hitMeshes: THREE.Object3D[] = [];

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

  // --- Fine Matte Grain Bump Maps (authentic rough/matte DEC surfaces!) ---
  const bezelGrainTex = trackTex(createMatteGrainBumpTexture(70011, 5));
  const faceGrainTex = trackTex(createMatteGrainBumpTexture(117022, 6));
  const switchGrainTex = trackTex(createMatteGrainBumpTexture(44019, 3));

  // --- Authentic Satin-Reflective DEC Molded Materials ---
  const puttyBezelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8d4ca, // Light putty grey from reference photo
      bumpMap: bezelGrainTex,
      bumpScale: 0.00045,
      roughness: 0.52,
      metalness: 0.02,
      envMapIntensity: 0.55,
    }),
  );

  const bezelShadowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x221b1e,
      roughness: 0.48,
      metalness: 0.04,
      envMapIntensity: 0.45,
    }),
  );

  const aluminumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xbac0c7,
      roughness: 0.40,
      metalness: 0.82,
    }),
  );

  const chassisSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7c828a,
      roughness: 0.50,
      metalness: 0.76,
    }),
  );

  const pcbGreenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d4d3a,
      roughness: 0.62,
      metalness: 0.08,
    }),
  );

  // Satin phenolic fluted knob material
  const blackKnobMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x171618,
      bumpMap: switchGrainTex,
      bumpScale: 0.0002,
      roughness: 0.32,
      metalness: 0.04,
      envMapIntensity: 0.75,
    }),
  );

  // Signature DEC Satin-Gloss Molded ABS Switch Colors (catch crisp room reflections!)
  const redPaddleMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xc22038, // Authentic DEC crimson-red paddle
      bumpMap: switchGrainTex,
      bumpScale: 0.00018,
      roughness: 0.26,
      metalness: 0.02,
      clearcoat: 0.45,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.90,
    }),
  );

  const plumPaddleMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x7a1e3c, // Deep DEC plum-magenta paddle
      bumpMap: switchGrainTex,
      bumpScale: 0.00018,
      roughness: 0.28,
      metalness: 0.02,
      clearcoat: 0.45,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.90,
    }),
  );

  const creamSpacerMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe0d9cc, // Single iconic cream-ivory divider spacer key
      bumpMap: switchGrainTex,
      bumpScale: 0.00018,
      roughness: 0.30,
      metalness: 0.02,
      clearcoat: 0.40,
      clearcoatRoughness: 0.24,
      envMapIntensity: 0.85,
    }),
  );

  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd5dbe2,
      roughness: 0.22,
      metalness: 0.94,
    }),
  );

  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc4a259,
      roughness: 0.30,
      metalness: 0.88,
    }),
  );

  const hitProxyMat = trackMat(
    new THREE.MeshBasicMaterial({
      visible: false,
    }),
  );

  // --- 1. Outer Molded Putty-Grey Bezel ---
  const bezelGroup = new THREE.Group();
  bezelGroup.name = 'Bezel_Shell';
  root.add(bezelGroup);

  const flange = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(PANEL_OUTER_W, PANEL_OUTER_H, 0.012)),
    aluminumMat,
  );
  flange.position.set(0, 0, 0.006);
  flange.castShadow = true;
  flange.receiveShadow = true;
  bezelGroup.add(flange);

  // Unified molded putty bezel frame (left/right cheeks, top brow, and bottom lip share
  // one continuous straight-sloped front face: wider at base, narrower at top, no recessed chin).
  const bezelBevel = 0.0018;
  const botShelfH = 0.022;
  const topBrowH = 0.036;
  const cheekW = 0.017;
  const bezelBackZ = 0.006;
  const bezelFrontBotZ = 0.0518;
  const bezelFrontTopZ = 0.0418;

  const bezelOuterShape = createRoundedRectShape(
    PANEL_OUTER_W - 2 * bezelBevel,
    PANEL_OUTER_H - 2 * bezelBevel,
    0.003,
  );
  const holeLeft = -PANEL_OUTER_W / 2 + cheekW - bezelBevel;
  const holeRight = PANEL_OUTER_W / 2 - cheekW + bezelBevel;
  const holeBot = -PANEL_OUTER_H / 2 + botShelfH - bezelBevel;
  const holeTop = PANEL_OUTER_H / 2 - topBrowH + bezelBevel;
  const holeR = 0.002;
  const bezelHole = new THREE.Path();
  bezelHole.moveTo(holeLeft + holeR, holeBot);
  bezelHole.lineTo(holeRight - holeR, holeBot);
  bezelHole.quadraticCurveTo(holeRight, holeBot, holeRight, holeBot + holeR);
  bezelHole.lineTo(holeRight, holeTop - holeR);
  bezelHole.quadraticCurveTo(holeRight, holeTop, holeRight - holeR, holeTop);
  bezelHole.lineTo(holeLeft + holeR, holeTop);
  bezelHole.quadraticCurveTo(holeLeft, holeTop, holeLeft, holeTop - holeR);
  bezelHole.lineTo(holeLeft, holeBot + holeR);
  bezelHole.quadraticCurveTo(holeLeft, holeBot, holeLeft + holeR, holeBot);
  bezelOuterShape.holes.push(bezelHole);

  const bezelExtrudeDepth = 0.036;
  const bezelFrameGeo = trackGeo(
    new THREE.ExtrudeGeometry(bezelOuterShape, {
      depth: bezelExtrudeDepth,
      bevelEnabled: true,
      bevelThickness: bezelBevel,
      bevelSize: bezelBevel,
      bevelSegments: 2,
      curveSegments: 8,
    }),
  );
  const bezelTotalZ = bezelExtrudeDepth + 2 * bezelBevel;
  const bPos = bezelFrameGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const py = bPos.getY(i);
    const pz = bPos.getZ(i);
    const u = THREE.MathUtils.clamp((pz + bezelBevel) / bezelTotalZ, 0, 1);
    const t = THREE.MathUtils.clamp((py + PANEL_OUTER_H / 2) / PANEL_OUTER_H, 0, 1);
    const zFront = bezelFrontBotZ + t * (bezelFrontTopZ - bezelFrontBotZ);
    bPos.setZ(i, bezelBackZ + u * (zFront - bezelBackZ));
  }
  bPos.needsUpdate = true;
  bezelFrameGeo.computeVertexNormals();

  const bezelFrame = new THREE.Mesh(bezelFrameGeo, puttyBezelMat);
  bezelFrame.name = 'Bezel_Frame';
  bezelFrame.castShadow = true;
  bezelFrame.receiveShadow = true;
  bezelGroup.add(bezelFrame);

  // Authentic embossed `digital` logo badge molded flush onto the sloped upper-left brow
  const digitalBadgeTex = trackTex(createBezelDigitalBadgeTexture(maxAniso));
  const digitalBadgeMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: digitalBadgeTex,
      bumpMap: bezelGrainTex,
      bumpScale: 0.0005,
      roughness: 0.85,
      metalness: 0.02,
    }),
  );
  const badgeY = PANEL_OUTER_H / 2 - topBrowH / 2;
  const badgeT = (badgeY + PANEL_OUTER_H / 2) / PANEL_OUTER_H;
  const badgeZ = bezelFrontBotZ + badgeT * (bezelFrontTopZ - bezelFrontBotZ) + 0.0008;
  const bezelSlopeRad = Math.atan2(bezelFrontTopZ - bezelFrontBotZ, PANEL_OUTER_H);
  const digitalBadge = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.066, 0.0165, 0.002)),
    digitalBadgeMat,
  );
  digitalBadge.position.set(-PANEL_OUTER_W / 2 + 0.052, badgeY, badgeZ);
  digitalBadge.rotation.x = bezelSlopeRad;
  bezelGroup.add(digitalBadge);

  // Recessed dark slot throat tucked strictly behind the faceplate plane and between the side cheeks
  const switchThroat = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(PANEL_OUTER_W - 0.038, 0.038, 0.014)),
    bezelShadowMat,
  );
  switchThroat.position.set(0, -PANEL_OUTER_H / 2 + 0.040, 0.017);
  bezelGroup.add(switchThroat);

  // Rear chassis screws
  const screwGeo = trackGeo(new THREE.CylinderGeometry(0.0036, 0.0036, 0.004, 10));
  screwGeo.rotateX(Math.PI / 2);
  const screwMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b3f47, roughness: 0.42, metalness: 0.85 }),
  );
  const screwInst = new THREE.InstancedMesh(screwGeo, screwMat, 4);
  const dummy = new THREE.Object3D();
  [
    [-0.195, 0.095, -0.092],
    [0.195, 0.095, -0.092],
    [-0.195, -0.095, -0.092],
    [0.195, -0.095, -0.092],
  ].forEach((pos, i) => {
    dummy.position.set(pos[0], pos[1], pos[2]);
    dummy.updateMatrix();
    screwInst.setMatrixAt(i, dummy.matrix);
  });
  screwInst.instanceMatrix.needsUpdate = true;
  screwInst.computeBoundingSphere();
  bezelGroup.add(screwInst);

  // --- 2. Vertical Matte Rounded-Corner Dark Charcoal-Plum Faceplate ---
  const faceGroup = new THREE.Group();
  faceGroup.name = 'Faceplate_Assembly';
  faceGroup.position.set(0, 0.011, 0.020);
  faceGroup.rotation.x = FACE_TILT_RAD;
  root.add(faceGroup);

  const faceTex = trackTex(createPDP11FaceplateTexture(maxAniso));
  const faceMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: faceTex,
      bumpMap: faceGrainTex,
      bumpScale: 0.00018,
      roughness: 0.62,
      metalness: 0.02,
      envMapIntensity: 0.35,
    }),
  );

  // Rounded-corner dark mask backing + flat UV-mapped faceplate plane flush on front
  const maskGeo = trackGeo(
    new THREE.ExtrudeGeometry(createRoundedRectShape(PANEL_FACE_W, PANEL_FACE_H, 0.011), {
      depth: 0.006,
      bevelEnabled: false,
      curveSegments: 8,
    }),
  );
  const maskMesh = new THREE.Mesh(maskGeo, bezelShadowMat);
  maskMesh.position.z = -0.0045;
  faceGroup.add(maskMesh);

  // UV-mapped rounded-corner front sheet sitting cleanly at z = +0.0042
  const facePlaneGeo = trackGeo(new THREE.ShapeGeometry(createRoundedRectShape(PANEL_FACE_W, PANEL_FACE_H, 0.011), 8));
  // Normalize UVs strictly 0..1 across (PANEL_FACE_W, PANEL_FACE_H)
  const posAttr = facePlaneGeo.attributes.position;
  const uvArr = new Float32Array(posAttr.count * 2);
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    uvArr[i * 2] = (px + PANEL_FACE_W / 2) / PANEL_FACE_W;
    uvArr[i * 2 + 1] = (py + PANEL_FACE_H / 2) / PANEL_FACE_H;
  }
  facePlaneGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));

  const faceSheet = new THREE.Mesh(facePlaneGeo, faceMat);
  faceSheet.position.z = 0.0043;
  faceSheet.receiveShadow = true;
  faceGroup.add(faceSheet);

  // Disabled legacy floating PointLight: on the satin-gloss clearcoat faceplate it produced
  // a single blinking red specular ghost spot in the center. Each LED now renders its own
  // volumetric ruby dome and additive halo directly around its slot.
  const panelGlowLight = new THREE.PointLight(0xff0020, 0.0, 0.22, 2);
  panelGlowLight.position.set(-0.04, 0.018, 0.042);
  root.add(panelGlowLight);

  // --- 3. Recessed Volumetric Red Glass Dome Lamps INSIDE the flat smoked acrylic sheet ---
  // Smaller authentic ruby lenses (2.9 mm register / 2.4 mm matrix), flattened to stay strictly
  // behind Acrylic_Cover (z = 0.0064) and centered vertically in each smoked slot.
  const roundLampGeo = trackGeo(
    new THREE.SphereGeometry(0.0029, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
  );
  roundLampGeo.rotateX(Math.PI / 2);
  roundLampGeo.scale(1, 1, 0.55);
  const statusLampGeo = roundLampGeo;
  const lampBezelGeo = trackGeo(new THREE.TorusGeometry(0.0030, 0.00032, 8, 20));
  const lampBezelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x160b0e,
      roughness: 0.52,
      metalness: 0.08,
      envMapIntensity: 0.35,
    }),
  );
  const matrixDotGeo = trackGeo(
    new THREE.SphereGeometry(0.0024, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2),
  );
  matrixDotGeo.rotateX(Math.PI / 2);
  matrixDotGeo.scale(1, 1, 0.55);
  const matrixBezelGeo = trackGeo(new THREE.TorusGeometry(0.0025, 0.00028, 8, 18));
  const matrixHaloGeo = trackGeo(new THREE.PlaneGeometry(0.0132, 0.0132));

  const lampHaloGeo = trackGeo(new THREE.PlaneGeometry(0.0168, 0.0168));
  const lampHaloTex = trackTex(createLampHaloTexture());
  const lampHaloMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: lampHaloTex,
      transparent: true,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const lampHalos = new Map<THREE.MeshStandardMaterial, THREE.Mesh>();
  const lampBezelPositions: Array<[number, number]> = [];
  const matrixBezelPositions: Array<[number, number]> = [];
  const addLampHalo = (mat: THREE.MeshStandardMaterial, lx: number, ly: number) => {
    const halo = new THREE.Mesh(lampHaloGeo, lampHaloMat);
    halo.name = 'LED_Halo';
    halo.position.set(lx, ly, 0.0046);
    halo.renderOrder = 1;
    halo.visible = false;
    faceGroup.add(halo);
    lampHalos.set(mat, halo);
    lampBezelPositions.push([lx, ly]);
  };
  const addMatrixLampHalo = (mat: THREE.MeshStandardMaterial, lx: number, ly: number) => {
    const halo = new THREE.Mesh(matrixHaloGeo, lampHaloMat);
    halo.name = 'LED_Matrix_Halo';
    halo.position.set(lx, ly, 0.0046);
    halo.renderOrder = 1;
    halo.visible = false;
    faceGroup.add(halo);
    lampHalos.set(mat, halo);
    matrixBezelPositions.push([lx, ly]);
  };

  // ADDRESS 22-bit lamps (centered vertically inside each smoked slot, clear of colored header bar)
  const addrLeds: THREE.MeshStandardMaterial[] = [];
  for (let bit = 0; bit < 22; bit++) {
    const [lx, ly] = uvToFaceXY(getSrBitU(bit), FACE_LED_V.addrRow + 0.025);
    const mat = trackMat(makeIncandescentLampMat(LAMP_RED_EMISSIVE_HEX, LAMP_OFF_HEX));
    addrLeds[bit] = mat;
    const lamp = new THREE.Mesh(roundLampGeo, mat);
    lamp.name = `LED_ADDR_${bit}`;
    lamp.position.set(lx, ly, 0.0044);
    faceGroup.add(lamp);
    addLampHalo(mat, lx, ly);
  }

  // DATA 16-bit lamps (centered vertically inside each smoked slot)
  const dataLeds: THREE.MeshStandardMaterial[] = [];
  for (let bit = 0; bit < 16; bit++) {
    const [lx, ly] = uvToFaceXY(getDataBitU(bit), FACE_LED_V.dataRow + 0.025);
    const mat = trackMat(makeIncandescentLampMat(LAMP_RED_EMISSIVE_HEX, LAMP_OFF_HEX));
    dataLeds[bit] = mat;
    const lamp = new THREE.Mesh(roundLampGeo, mat);
    lamp.name = `LED_DATA_${bit}`;
    lamp.position.set(lx, ly, 0.0044);
    faceGroup.add(lamp);
    addLampHalo(mat, lx, ly);
  }

  // Top Status Strip + PARITY HIGH/LOW lamps (all authentic ruby red)
  const statusLeds = new Map<string, THREE.MeshStandardMaterial>();
  STATUS_LED_SPECS.forEach((spec) => {
    const isParity = spec.id === 'parHigh' || spec.id === 'parLow';
    const isAddrNum = spec.id === 'addr16' || spec.id === 'addr18' || spec.id === 'addr22';
    const vOffset = isParity ? 0.022 : isAddrNum ? 0.024 : 0.025;
    const [lx, ly] = uvToFaceXY(spec.u, spec.v + vOffset);
    const mat = trackMat(makeIncandescentLampMat(LAMP_RED_EMISSIVE_HEX, LAMP_OFF_HEX));
    statusLeds.set(spec.id, mat);
    const lamp = new THREE.Mesh(statusLampGeo, mat);
    lamp.name = `LED_STATUS_${spec.id}`;
    lamp.position.set(lx, ly, 0.0044);
    faceGroup.add(lamp);
    addLampHalo(mat, lx, ly);
  });

  // Single instanced mesh for the thin dark recessed socket rings behind the acrylic cover
  const lampBezels = new THREE.InstancedMesh(lampBezelGeo, lampBezelMat, lampBezelPositions.length);
  lampBezels.name = 'LED_Bezels';
  lampBezelPositions.forEach(([lx, ly], i) => {
    dummy.position.set(lx, ly, 0.0044);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 0.45);
    dummy.updateMatrix();
    lampBezels.setMatrixAt(i, dummy.matrix);
  });
  dummy.scale.set(1, 1, 1);
  lampBezels.instanceMatrix.needsUpdate = true;
  lampBezels.computeBoundingSphere();
  faceGroup.add(lampBezels);

  // Round volumetric ruby dome indicators next to ADDR SELECT & DATA SELECT matrix words
  const addrMatrixLeds = new Map<string, THREE.MeshStandardMaterial>();
  ADDR_MATRIX_SPECS.forEach((spec) => {
    const [lx, ly] = uvToFaceXY(spec.u - 0.028, spec.v);
    const mat = trackMat(makeIncandescentLampMat(LAMP_RED_EMISSIVE_HEX, LAMP_OFF_HEX));
    addrMatrixLeds.set(spec.key, mat);
    const lamp = new THREE.Mesh(matrixDotGeo, mat);
    lamp.name = `LED_ADDR_MATRIX_${spec.key}`;
    lamp.position.set(lx, ly, 0.0044);
    faceGroup.add(lamp);
    addMatrixLampHalo(mat, lx, ly);
  });

  const dataMatrixLeds = new Map<string, THREE.MeshStandardMaterial>();
  DATA_MATRIX_SPECS.forEach((spec) => {
    const [lx, ly] = uvToFaceXY(spec.u - 0.029, spec.v);
    const mat = trackMat(makeIncandescentLampMat(LAMP_RED_EMISSIVE_HEX, LAMP_OFF_HEX));
    dataMatrixLeds.set(spec.key, mat);
    const lamp = new THREE.Mesh(matrixDotGeo, mat);
    lamp.name = `LED_DATA_MATRIX_${spec.key}`;
    lamp.position.set(lx, ly, 0.0044);
    faceGroup.add(lamp);
    addMatrixLampHalo(mat, lx, ly);
  });

  const matrixBezels = new THREE.InstancedMesh(
    matrixBezelGeo,
    lampBezelMat,
    matrixBezelPositions.length,
  );
  matrixBezels.name = 'LED_Matrix_Bezels';
  matrixBezelPositions.forEach(([lx, ly], i) => {
    dummy.position.set(lx, ly, 0.0044);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 0.45);
    dummy.updateMatrix();
    matrixBezels.setMatrixAt(i, dummy.matrix);
  });
  dummy.scale.set(1, 1, 1);
  matrixBezels.instanceMatrix.needsUpdate = true;
  matrixBezels.computeBoundingSphere();
  faceGroup.add(matrixBezels);

  // Continuous flat glossy smoked acrylic front sheet sealing all lamps inside the panel
  const acrylicMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0a0508,
      transparent: true,
      opacity: 0.12,
      roughness: 0.07,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.15,
      depthWrite: false,
    }),
  );
  const acrylicCover = new THREE.Mesh(facePlaneGeo, acrylicMat);
  acrylicCover.name = 'Acrylic_Cover';
  acrylicCover.position.z = 0.0064;
  acrylicCover.renderOrder = 2;
  faceGroup.add(acrylicCover);

  // --- 4. Keylock Switch (POWER / LOCK / OFF) + Authentic Hanging Beaded Chain! ---
  const [kx, ky] = uvToFaceXY(FACE_KNOB_UV.keylock.u, FACE_KNOB_UV.keylock.v);
  const lockOuterCollar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0112, 0.0124, 0.005, 18)),
    blackKnobMat,
  );
  lockOuterCollar.rotation.x = Math.PI / 2;
  lockOuterCollar.position.set(kx, ky, 0.0086);
  faceGroup.add(lockOuterCollar);

  const lockNut = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0088, 0.0088, 0.004, 6)),
    chromeMat,
  );
  lockNut.rotation.x = Math.PI / 2;
  lockNut.position.set(kx, ky, 0.0114);
  faceGroup.add(lockNut);

  const keylockPivot = new THREE.Group();
  keylockPivot.name = 'Switch_Keylock';
  keylockPivot.position.set(kx, ky, 0.0133);
  faceGroup.add(keylockPivot);

  const lockCore = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0062, 0.0062, 0.005, 14)),
    brassMat,
  );
  lockCore.rotation.x = Math.PI / 2;
  keylockPivot.add(lockCore);

  // Flat nickel key protruding from cylinder
  const keyBlade = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.0022, 0.012, 0.018)),
    chromeMat,
  );
  keyBlade.position.set(0, 0, 0.010);
  keylockPivot.add(keyBlade);

  const keyBow = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.0055, 0.0014, 8, 16)),
    chromeMat,
  );
  keyBow.rotation.y = Math.PI / 2;
  keyBow.position.set(0, 0, 0.022);
  keylockPivot.add(keyBow);

  // Delicate hanging chrome beaded ball-chain loop (iconic detail from the reference photo!)
  const chainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(kx - 0.002, ky - 0.002, 0.031),
    new THREE.Vector3(kx - 0.011, ky - 0.026, 0.046),
    new THREE.Vector3(kx - 0.008, ky - 0.068, 0.058),
    new THREE.Vector3(kx + 0.001, ky - 0.072, 0.060),
    new THREE.Vector3(kx + 0.006, ky - 0.036, 0.050),
    new THREE.Vector3(kx + 0.001, ky - 0.004, 0.033),
  ]);
  const beadCount = 34;
  const beadGeo = trackGeo(new THREE.SphereGeometry(0.0014, 6, 6));
  const beadInst = new THREE.InstancedMesh(beadGeo, chromeMat, beadCount);
  const pt = new THREE.Vector3();
  for (let i = 0; i < beadCount; i++) {
    chainCurve.getPointAt(i / (beadCount - 1), pt);
    dummy.position.copy(pt);
    dummy.updateMatrix();
    beadInst.setMatrixAt(i, dummy.matrix);
  }
  beadInst.instanceMatrix.needsUpdate = true;
  beadInst.computeBoundingSphere();
  faceGroup.add(beadInst);

  const keyHit = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.030, 0.030, 0.038)),
    hitProxyMat,
  );
  keyHit.position.set(0, 0, 0.012);
  keyHit.userData.controlTarget = { kind: 'keylock' } satisfies PDP11ControlTarget;
  keylockPivot.add(keyHit);
  hitMeshes.push(keyHit);

  // --- 5. Two Authentic DEC Tapered-Skirt Phenolic Pointer Knobs (Right of Word Matrices) ---
  // Matches the real PDP-11/70 reference photo: round flared skirt, sculpted tapered pointer
  // ridge extending toward -X, and a crisp thin white engraved line running along the sloped nose.
  const knobPointerShape = new THREE.Shape();
  knobPointerShape.moveTo(0.0085, -0.0044);
  knobPointerShape.lineTo(0.0085, 0.0044);
  knobPointerShape.lineTo(-0.0095, 0.0022);
  knobPointerShape.quadraticCurveTo(-0.0128, 0.0012, -0.0128, 0.0);
  knobPointerShape.quadraticCurveTo(-0.0128, -0.0012, -0.0095, -0.0022);
  knobPointerShape.closePath();

  const knobPointerGeo = trackGeo(
    new THREE.ExtrudeGeometry(knobPointerShape, {
      depth: 0.0092,
      bevelEnabled: true,
      bevelThickness: 0.0010,
      bevelSize: 0.0009,
      bevelSegments: 3,
    }),
  );
  const knobIndicatorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf2ede6,
      roughness: 0.42,
      metalness: 0.0,
    }),
  );

  const createFlutedPointerKnob = (
    name: string,
    u: number,
    v: number,
    target: PDP11ControlTarget,
  ): THREE.Group => {
    const [nx, ny] = uvToFaceXY(u, v);
    const pivot = new THREE.Group();
    pivot.name = name;
    pivot.position.set(nx, ny, 0.0064);
    faceGroup.add(pivot);

    // Flared circular skirt base
    const skirt = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0112, 0.0138, 0.0062, 28)),
      blackKnobMat,
    );
    skirt.rotation.x = Math.PI / 2;
    skirt.position.z = 0.0031;
    pivot.add(skirt);

    // Slightly tapered round body
    const barrel = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0092, 0.0112, 0.0095, 24)),
      blackKnobMat,
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = 0.0086;
    pivot.add(barrel);

    // Molded tapered pointer wing pointing toward -X
    const wing = new THREE.Mesh(knobPointerGeo, blackKnobMat);
    wing.position.z = 0.0072;
    pivot.add(wing);

    // Crisp thin white radial indicator line engraved flush on the front face + nose edge
    const stripeTop = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.0124, 0.0010, 0.0006)),
      knobIndicatorMat,
    );
    stripeTop.position.set(-0.0060, 0, 0.0175);
    pivot.add(stripeTop);

    const stripeNose = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.0007, 0.0010, 0.0082)),
      knobIndicatorMat,
    );
    stripeNose.position.set(-0.0136, 0, 0.0126);
    pivot.add(stripeNose);

    const hit = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.032, 12)),
      hitProxyMat,
    );
    hit.rotation.x = Math.PI / 2;
    hit.position.z = 0.01;
    hit.userData.controlTarget = target;
    pivot.add(hit);
    hitMeshes.push(hit);

    return pivot;
  };

  const addrKnobPivot = createFlutedPointerKnob(
    'Knob_ADDR_SELECT',
    FACE_KNOB_UV.addrSelect.u,
    FACE_KNOB_UV.addrSelect.v,
    { kind: 'addrKnob' },
  );
  const dataKnobPivot = createFlutedPointerKnob(
    'Knob_DATA_SELECT',
    FACE_KNOB_UV.dataSelect.u,
    FACE_KNOB_UV.dataSelect.v,
    { kind: 'dataKnob' },
  );

  // --- 6. Authentic Symmetric Sculpted DEC Paddle Switches (CAD Cross-Section) ---
  // Tightly spaced like piano keys; pivot clears Acrylic_Cover (z=0.0264), legend tiles, and lower shelf.
  const PADDLE_UP_RAD = -0.34;
  const PADDLE_DOWN_RAD = 0.34;
  const paddleGeo = trackGeo(createDecSculptedPaddleGeometry(0.0123));
  const spacerGeo = trackGeo(createDecSculptedPaddleGeometry(0.0121));
  const switchRowY = -PANEL_OUTER_H / 2 + 0.045;
  const switchRowZ = 0.030;

  const srSwitches: PDP11SwitchHandle[] = [];
  for (let bit = 0; bit < 22; bit++) {
    const [sx] = uvToFaceXY(getSrBitU(bit), 0);
    const pivot = new THREE.Group();
    pivot.name = `Switch_SR_${bit}`;
    pivot.position.set(sx, switchRowY, switchRowZ);
    root.add(pivot);

    const mat = getSrBitColor(bit) === 'red' ? redPaddleMat : plumPaddleMat;
    const paddle = new THREE.Mesh(paddleGeo, mat);
    paddle.castShadow = true;
    paddle.receiveShadow = true;
    pivot.add(paddle);

    const hit = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.013, 0.044, 0.056)),
      hitProxyMat,
    );
    hit.position.set(0, 0, 0.022);
    hit.userData.controlTarget = { kind: 'sr', bit } satisfies PDP11ControlTarget;
    pivot.add(hit);
    hitMeshes.push(hit);

    srSwitches[bit] = {
      pivot,
      targetAngle: PADDLE_DOWN_RAD, // Down = 0
      currentAngle: PADDLE_DOWN_RAD,
      momentary: false,
    };
    pivot.rotation.x = PADDLE_DOWN_RAD;
  }

  // Iconic single cream-ivory LAMP TEST paddle right between SR[0] and LOAD ADRS!
  const [spacerX] = uvToFaceXY(SPACER_SWITCH_U, 0);
  const lampTestPivot = new THREE.Group();
  lampTestPivot.name = 'Switch_LAMP_TEST';
  lampTestPivot.position.set(spacerX, switchRowY, switchRowZ);
  root.add(lampTestPivot);

  const spacerKey = new THREE.Mesh(spacerGeo, creamSpacerMat);
  spacerKey.name = 'Spacer_White_Key';
  spacerKey.castShadow = true;
  spacerKey.receiveShadow = true;
  lampTestPivot.add(spacerKey);

  const lampTestHit = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.0135, 0.044, 0.056)),
    hitProxyMat,
  );
  lampTestHit.position.set(0, 0, 0.022);
  lampTestHit.userData.controlTarget = { kind: 'lampTest' } satisfies PDP11ControlTarget;
  lampTestPivot.add(lampTestHit);
  hitMeshes.push(lampTestHit);

  const lampTestHandle: PDP11SwitchHandle = {
    pivot: lampTestPivot,
    targetAngle: PADDLE_UP_RAD, // Up = off (matching reference photo)
    currentAngle: PADDLE_UP_RAD,
    momentary: true,
  };
  lampTestPivot.rotation.x = PADDLE_UP_RAD;

  // Right-side 7 Control Paddles (LOAD ADRS, EXAM, DEP, CONT, ENABLE/HALT, S INST, START)
  const ctrlSwitches = new Map<ControlSwitchId, PDP11SwitchHandle>();
  CONTROL_SWITCH_SPECS.forEach((spec) => {
    const [sx] = uvToFaceXY(spec.u, 0);
    const pivot = new THREE.Group();
    pivot.name = `Switch_CTRL_${spec.id}`;
    pivot.position.set(sx, switchRowY, switchRowZ);
    root.add(pivot);

    const mat = spec.color === 'red' ? redPaddleMat : plumPaddleMat;
    const paddle = new THREE.Mesh(paddleGeo, mat);
    paddle.castShadow = true;
    paddle.receiveShadow = true;
    pivot.add(paddle);

    const hit = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.0135, 0.044, 0.056)),
      hitProxyMat,
    );
    hit.position.set(0, 0, 0.022);
    hit.userData.controlTarget = { kind: 'ctrl', id: spec.id } satisfies PDP11ControlTarget;
    pivot.add(hit);
    hitMeshes.push(hit);

    const isLatched = spec.id === 'ENABLE_HALT';
    const restAng = spec.id === 'DEP' ? PADDLE_DOWN_RAD : PADDLE_UP_RAD;
    const handle: PDP11SwitchHandle = {
      pivot,
      targetAngle: restAng,
      currentAngle: restAng,
      momentary: !isLatched,
    };
    pivot.rotation.x = restAng;
    ctrlSwitches.set(spec.id, handle);
  });

  // --- 7. Authentic Rear Chassis (visible when detached & rotated) ---
  const rearGroup = new THREE.Group();
  rearGroup.name = 'Rear_Chassis';
  root.add(rearGroup);

  const rearBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.428, 0.224, 0.092)),
    chassisSteelMat,
  );
  rearBox.position.set(0, 0, -0.046);
  rearBox.castShadow = true;
  rearBox.receiveShadow = true;
  rearGroup.add(rearBox);

  const rearPcb = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.365, 0.168, 0.008)),
    pcbGreenMat,
  );
  rearPcb.position.set(0, 0.004, -0.093);
  rearGroup.add(rearPcb);

  [-0.105, 0.095].forEach((hx, idx) => {
    const header = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.068, 0.018, 0.016)),
      blackKnobMat,
    );
    header.name = `IDC_Header_${idx}`;
    header.position.set(hx, -0.038, -0.102);
    rearGroup.add(header);
  });

  const chipGeo = trackGeo(new THREE.BoxGeometry(0.024, 0.011, 0.006));
  const chipInst = new THREE.InstancedMesh(chipGeo, blackKnobMat, 24);
  for (let i = 0; i < 24; i++) {
    const col = i % 8;
    const row = Math.floor(i / 8);
    dummy.position.set(-0.132 + col * 0.038, 0.052 - row * 0.032, -0.098);
    dummy.updateMatrix();
    chipInst.setMatrixAt(i, dummy.matrix);
  }
  chipInst.instanceMatrix.needsUpdate = true;
  chipInst.computeBoundingSphere();
  rearGroup.add(chipInst);

  [-0.214, 0.214].forEach((bx) => {
    const bracket = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.012, 0.20, 0.065)),
      aluminumMat,
    );
    bracket.position.set(bx, 0, -0.036);
    rearGroup.add(bracket);
  });

  // --- Animation & State Synchronization ---
  let targetAddrKnobZ = 0;
  let targetDataKnobZ = 0;
  let targetKeylockZ = 0;
  let activeKeylock = true;

  /** Drives one lamp: lens emission, lens tint and the bloom plane in front of it. */
  const setLamp = (
    mat: THREE.MeshStandardMaterial,
    on: boolean,
    intensity: number,
    litHex: number,
    offHex: number,
  ) => {
    mat.emissiveIntensity = on ? intensity : 0.0;
    mat.color.setHex(on ? litHex : offHex);
    const halo = lampHalos.get(mat);
    if (halo) halo.visible = on;
  };

  const syncState = (state: PDP11State, immediate = false) => {
    const powered = state.keylock !== 'OFF';
    activeKeylock = powered;

    const dispAddr = getDisplayedAddress(state);
    const dispData = getDisplayedData(state);
    const stLeds = computeStatusLeds(state);

    const lampTestOn = powered && state.lampTest;
    let litCount = 0;
    for (let bit = 0; bit < 22; bit++) {
      const on = lampTestOn || (powered && ((dispAddr >>> bit) & 1) === 1);
      if (on) litCount += 1;
      setLamp(addrLeds[bit], on, 1.22, LAMP_RED_LIT_HEX, LAMP_OFF_HEX);
    }

    for (let bit = 0; bit < 16; bit++) {
      const on = lampTestOn || (powered && ((dispData >>> bit) & 1) === 1);
      if (on) litCount += 1;
      setLamp(dataLeds[bit], on, 1.22, LAMP_RED_LIT_HEX, LAMP_OFF_HEX);
    }

    statusLeds.forEach((mat, id) => {
      const on = lampTestOn || Boolean(stLeds[id as keyof typeof stLeds]);
      if (on) litCount += 1;
      setLamp(mat, on, 1.18, LAMP_RED_LIT_HEX, LAMP_OFF_HEX);
    });

    // Sync round matrix indicators beside the two black pointer knobs
    addrMatrixLeds.forEach((mat, key) => {
      setLamp(mat, lampTestOn || (powered && state.addrSelect === key), 1.25, LAMP_RED_LIT_HEX, LAMP_OFF_HEX);
    });

    dataMatrixLeds.forEach((mat, key) => {
      setLamp(mat, lampTestOn || (powered && state.dataSelect === key), 1.25, LAMP_RED_LIT_HEX, LAMP_OFF_HEX);
    });

    void litCount;
    panelGlowLight.intensity = 0;

    // 22 Switch Register angles (symmetric CAD throw: UP = -0.34 rad, DOWN = +0.34 rad)
    for (let bit = 0; bit < 22; bit++) {
      const isUp = ((state.switchRegister >>> bit) & 1) === 1;
      const sw = srSwitches[bit];
      sw.targetAngle = isUp ? PADDLE_UP_RAD : PADDLE_DOWN_RAD;
      if (immediate) {
        sw.currentAngle = sw.targetAngle;
        sw.pivot.rotation.x = sw.currentAngle;
      }
    }

    lampTestHandle.targetAngle = state.lampTest ? PADDLE_DOWN_RAD : PADDLE_UP_RAD;
    if (immediate) {
      lampTestHandle.currentAngle = lampTestHandle.targetAngle;
      lampTestHandle.pivot.rotation.x = lampTestHandle.currentAngle;
    }

    const eh = ctrlSwitches.get('ENABLE_HALT');
    if (eh) {
      eh.targetAngle = state.enableSwitch ? PADDLE_UP_RAD : PADDLE_DOWN_RAD;
      if (immediate) {
        eh.currentAngle = eh.targetAngle;
        eh.pivot.rotation.x = eh.currentAngle;
      }
    }

    // Two black pointer knobs sweeping in authentic ~20° (ADDR) and 30° (DATA) rotary detents
    const addrIdx = ADDR_SELECT_ORDER.indexOf(state.addrSelect);
    const dataIdx = DATA_SELECT_ORDER.indexOf(state.dataSelect);
    targetAddrKnobZ = -1.22 + (addrIdx / 7) * 2.44;
    targetDataKnobZ = -0.785 + (dataIdx / 3) * 1.57;

    // Keylock exact reference positions: POWER (top-left), LOCK (top-right), OFF (straight down)
    targetKeylockZ =
      state.keylock === 'OFF' ? Math.PI : state.keylock === 'POWER' ? 0.62 : -0.62;

    if (immediate) {
      addrKnobPivot.rotation.z = targetAddrKnobZ;
      dataKnobPivot.rotation.z = targetDataKnobZ;
      keylockPivot.rotation.z = targetKeylockZ;
    }
  };

  const pulseTimers: number[] = [];
  const pulseControlSwitch = (id: ControlSwitchId, direction: 'up' | 'down') => {
    const sw = ctrlSwitches.get(id);
    if (!sw || !sw.momentary) return;
    sw.targetAngle = direction === 'up' ? PADDLE_UP_RAD : PADDLE_DOWN_RAD;
    const t = window.setTimeout(() => {
      sw.targetAngle = id === 'DEP' ? PADDLE_DOWN_RAD : PADDLE_UP_RAD;
    }, 150);
    pulseTimers.push(t);
  };

  const stepAnimations = (dt: number, instant = false): boolean => {
    let moving = false;

    const dampAngle = (cur: number, tgt: number, spd: number): number => {
      if (instant || Math.abs(cur - tgt) < 0.004) return tgt;
      moving = true;
      return THREE.MathUtils.damp(cur, tgt, spd, dt);
    };

    for (let i = 0; i < srSwitches.length; i++) {
      const sw = srSwitches[i];
      if (Math.abs(sw.currentAngle - sw.targetAngle) > 0.004) {
        sw.currentAngle = dampAngle(sw.currentAngle, sw.targetAngle, 26);
        sw.pivot.rotation.x = sw.currentAngle;
      }
    }

    if (Math.abs(lampTestHandle.currentAngle - lampTestHandle.targetAngle) > 0.004) {
      lampTestHandle.currentAngle = dampAngle(
        lampTestHandle.currentAngle,
        lampTestHandle.targetAngle,
        26,
      );
      lampTestHandle.pivot.rotation.x = lampTestHandle.currentAngle;
    }

    ctrlSwitches.forEach((sw) => {
      if (Math.abs(sw.currentAngle - sw.targetAngle) > 0.004) {
        sw.currentAngle = dampAngle(sw.currentAngle, sw.targetAngle, 26);
        sw.pivot.rotation.x = sw.currentAngle;
      }
    });

    if (Math.abs(addrKnobPivot.rotation.z - targetAddrKnobZ) > 0.004) {
      addrKnobPivot.rotation.z = dampAngle(addrKnobPivot.rotation.z, targetAddrKnobZ, 18);
    }
    if (Math.abs(dataKnobPivot.rotation.z - targetDataKnobZ) > 0.004) {
      dataKnobPivot.rotation.z = dampAngle(dataKnobPivot.rotation.z, targetDataKnobZ, 18);
    }
    if (Math.abs(keylockPivot.rotation.z - targetKeylockZ) > 0.004) {
      keylockPivot.rotation.z = dampAngle(keylockPivot.rotation.z, targetKeylockZ, 18);
    }

    if (activeKeylock && !instant) {
      panelGlowLight.intensity = 0;
    }

    return moving;
  };

  const dispose = () => {
    pulseTimers.forEach((t) => window.clearTimeout(t));
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  };

  return {
    root,
    hitMeshes,
    addrLeds,
    dataLeds,
    statusLeds,
    addrMatrixLeds,
    dataMatrixLeds,
    srSwitches,
    ctrlSwitches,
    addrKnobPivot,
    dataKnobPivot,
    keylockPivot,
    panelGlowLight,
    syncState,
    pulseControlSwitch,
    stepAnimations,
    dispose,
  };
}
