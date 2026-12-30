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
 * Deep ruby-glass lens colors calibrated for ACESFilmicToneMapping (exposure 1.08).
 * Keeping linear emissive below ACES's highlight shoulder and lit diffuse dark ruby
 * prevents bright red from skewing into orange under warm room spotlights.
 */
const LAMP_OFF_HEX = 0x380c12;
const LAMP_RED_LIT_HEX = 0x660008;
const LAMP_RED_EMISSIVE_HEX = 0xff0022;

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
    [0, 'rgba(255, 0, 24, 0.62)'],
    [0.32, 'rgba(215, 0, 20, 0.36)'],
    [0.62, 'rgba(150, 0, 14, 0.14)'],
    [0.86, 'rgba(100, 0, 10, 0.03)'],
    [1, 'rgba(80, 0, 8, 0.0)'],
  ];
  for (const [radius, tint] of stops) gradient.addColorStop(radius, tint);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Molded rim of the DEC paddle: rounded edge thickness and profile inset. */
const PADDLE_BEVEL = 0.0016;

/**
 * Iconic DEC PDP-11/70 sculpted paddle toggle switch ("boot/wedge" contour):
 * wide back hinge, concave sweeping top ramp, chunky thumb lip and tapered bottom
 * flank. Every corner of the real injection-molded paddle is round, so the profile
 * uses curves only, the rim is beveled generously and the resulting mesh is welded
 * into one smooth surface — no sharp edge is allowed to catch a highlight.
 */
function createDecSculptedPaddleGeometry(width: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  // Hinge sits at x=0; blade extends outward toward +X.
  s.moveTo(-0.002, -0.0085);
  s.lineTo(-0.002, 0.0085); // Hinge back face
  s.quadraticCurveTo(-0.0015, 0.0132, 0.0045, 0.0131); // Rounded hinge shoulder
  s.quadraticCurveTo(0.019, 0.0126, 0.0305, 0.0082); // Concave upper ramp swoop
  s.quadraticCurveTo(0.0375, 0.0068, 0.0400, 0.0046); // Rounded thumb shoulder
  s.quadraticCurveTo(0.0422, 0.0028, 0.0422, 0.0); // Rounded nose
  s.quadraticCurveTo(0.0422, -0.0036, 0.0398, -0.0064); // Nose bottom
  s.quadraticCurveTo(0.0360, -0.0128, 0.0280, -0.0156); // Tapered bottom flank
  s.quadraticCurveTo(0.0140, -0.0170, 0.0030, -0.0158); // Soft base curve
  s.quadraticCurveTo(-0.0016, -0.0150, -0.002, -0.0085); // Rounded hinge bottom
  s.closePath();

  const depth = width - 2 * PADDLE_BEVEL;
  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: PADDLE_BEVEL,
    bevelSize: 0.0014,
    bevelSegments: 4,
    curveSegments: 12,
  });
  // Center width along Z then rotate so blade protrudes cleanly along +Z, centered on X=0
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(-Math.PI / 2);

  // Weld the extrude seams and re-derive normals so the bevel blends into the faces
  // instead of drawing a hard crease along every edge of the paddle.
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

  // Straight trapezoidal side cheek profile: wider at base, narrower at top, no middle kink.
  const cheekShape = new THREE.Shape();
  cheekShape.moveTo(0, -PANEL_OUTER_H / 2);
  cheekShape.lineTo(PANEL_DEPTH_BASE + 0.004, -PANEL_OUTER_H / 2);
  cheekShape.lineTo(0.034, PANEL_OUTER_H / 2);
  cheekShape.lineTo(0, PANEL_OUTER_H / 2);
  cheekShape.closePath();

  const cheekGeo = trackGeo(
    new THREE.ExtrudeGeometry(cheekShape, {
      depth: 0.017,
      bevelEnabled: true,
      bevelThickness: 0.0020,
      bevelSize: 0.0018,
      bevelSegments: 2,
    }),
  );
  cheekGeo.rotateY(-Math.PI / 2);

  const leftCheek = new THREE.Mesh(cheekGeo, puttyBezelMat);
  leftCheek.position.set(-PANEL_OUTER_W / 2 + 0.017, 0, 0.006);
  leftCheek.castShadow = true;
  leftCheek.receiveShadow = true;
  bezelGroup.add(leftCheek);

  const rightCheek = new THREE.Mesh(cheekGeo, puttyBezelMat);
  rightCheek.position.set(PANEL_OUTER_W / 2, 0, 0.006);
  rightCheek.castShadow = true;
  rightCheek.receiveShadow = true;
  bezelGroup.add(rightCheek);

  // Slim vertical upper molded brow hood
  const topBrow = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(PANEL_OUTER_W, 0.036, 0.036)),
    puttyBezelMat,
  );
  topBrow.position.set(0, PANEL_OUTER_H / 2 - 0.018, 0.024);
  topBrow.castShadow = true;
  topBrow.receiveShadow = true;
  bezelGroup.add(topBrow);

  // Authentic embossed `digital` logo badge molded flush into top-left corner of outer cream bezel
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
  const digitalBadge = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.066, 0.0165, 0.002)),
    digitalBadgeMat,
  );
  digitalBadge.position.set(-PANEL_OUTER_W / 2 + 0.052, PANEL_OUTER_H / 2 - 0.018, 0.0428);
  bezelGroup.add(digitalBadge);

  // Lowered putty shelf tray beneath sculpted switches (clears full DOWN stroke including momentary 0.38 rad).
  const botShelfH = 0.022;
  const botShelf = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(PANEL_OUTER_W, botShelfH, PANEL_DEPTH_BASE + 0.006)),
    puttyBezelMat,
  );
  botShelf.position.set(0, -PANEL_OUTER_H / 2 + botShelfH / 2, (PANEL_DEPTH_BASE + 0.006) / 2 + 0.004);
  botShelf.castShadow = true;
  botShelf.receiveShadow = true;
  bezelGroup.add(botShelf);

  // Tiny metallic panel captive latch screw centered on the lowered bottom-right lip under START
  const latchScrew = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0040, 0.0040, 0.006, 12)),
    chromeMat,
  );
  latchScrew.rotation.x = Math.PI / 2;
  latchScrew.position.set(PANEL_OUTER_W / 2 - 0.024, -PANEL_OUTER_H / 2 + botShelfH / 2, 0.049);
  bezelGroup.add(latchScrew);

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
    new THREE.MeshPhysicalMaterial({
      map: faceTex,
      bumpMap: faceGrainTex,
      bumpScale: 0.00022,
      roughness: 0.28,
      metalness: 0.04,
      clearcoat: 0.55,
      clearcoatRoughness: 0.20,
      envMapIntensity: 0.95,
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

  // Subtle, historically restrained ruby-red glow hugging only the smoked lens window
  const panelGlowLight = new THREE.PointLight(0xff0020, 0.03, 0.22, 2);
  panelGlowLight.position.set(-0.04, 0.018, 0.042);
  root.add(panelGlowLight);

  // --- 3. Recessed Volumetric Red Glass Dome Lamps behind Smoked Windows ---
  // 3.9 mm hemispherical ruby lenses with dark molded bezel rings and un-tonemapped red halos.
  const roundLampGeo = trackGeo(
    new THREE.SphereGeometry(0.0039, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
  );
  roundLampGeo.rotateX(Math.PI / 2);
  const statusLampGeo = roundLampGeo;
  const lampBezelGeo = trackGeo(new THREE.TorusGeometry(0.0040, 0.00055, 8, 20));
  const lampBezelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x160b0e,
      roughness: 0.42,
      metalness: 0.12,
      envMapIntensity: 0.45,
    }),
  );
  const matrixDotGeo = trackGeo(new THREE.BoxGeometry(0.0034, 0.0070, 0.0022));

  const lampHaloGeo = trackGeo(new THREE.PlaneGeometry(0.0145, 0.0145));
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
  const addLampHalo = (mat: THREE.MeshStandardMaterial, lx: number, ly: number) => {
    const halo = new THREE.Mesh(lampHaloGeo, lampHaloMat);
    halo.name = 'LED_Halo';
    halo.position.set(lx, ly, 0.0051);
    halo.visible = false;
    faceGroup.add(halo);
    lampHalos.set(mat, halo);
    lampBezelPositions.push([lx, ly]);
  };

  // ADDRESS 22-bit lamps (sitting cleanly inside dark slots below colored triad bars)
  const addrLeds: THREE.MeshStandardMaterial[] = [];
  for (let bit = 0; bit < 22; bit++) {
    const [lx, ly] = uvToFaceXY(getSrBitU(bit), FACE_LED_V.addrRow + 0.014);
    const mat = trackMat(makeIncandescentLampMat(LAMP_RED_EMISSIVE_HEX, LAMP_OFF_HEX));
    addrLeds[bit] = mat;
    const lamp = new THREE.Mesh(roundLampGeo, mat);
    lamp.name = `LED_ADDR_${bit}`;
    lamp.position.set(lx, ly, 0.0044);
    faceGroup.add(lamp);
    addLampHalo(mat, lx, ly);
  }

  // DATA 16-bit lamps
  const dataLeds: THREE.MeshStandardMaterial[] = [];
  for (let bit = 0; bit < 16; bit++) {
    const [lx, ly] = uvToFaceXY(getDataBitU(bit), FACE_LED_V.dataRow + 0.014);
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
    const vOffset = isParity ? 0.022 : isAddrNum ? 0.022 : 0.024;
    const [lx, ly] = uvToFaceXY(spec.u, spec.v + vOffset);
    const mat = trackMat(makeIncandescentLampMat(LAMP_RED_EMISSIVE_HEX, LAMP_OFF_HEX));
    statusLeds.set(spec.id, mat);
    const lamp = new THREE.Mesh(statusLampGeo, mat);
    lamp.name = `LED_STATUS_${spec.id}`;
    lamp.position.set(lx, ly, 0.0044);
    faceGroup.add(lamp);
    addLampHalo(mat, lx, ly);
  });

  // Single instanced mesh for the molded dark collar rings seating every glass dome
  const lampBezels = new THREE.InstancedMesh(lampBezelGeo, lampBezelMat, lampBezelPositions.length);
  lampBezels.name = 'LED_Bezels';
  lampBezelPositions.forEach(([lx, ly], i) => {
    dummy.position.set(lx, ly, 0.0045);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    lampBezels.setMatrixAt(i, dummy.matrix);
  });
  lampBezels.instanceMatrix.needsUpdate = true;
  lampBezels.computeBoundingSphere();
  faceGroup.add(lampBezels);

  // Backlit indicator ticks next to active ADDR SELECT & DATA SELECT matrix words
  const addrMatrixLeds = new Map<string, THREE.MeshStandardMaterial>();
  ADDR_MATRIX_SPECS.forEach((spec) => {
    const [lx, ly] = uvToFaceXY(spec.u - 0.028, spec.v);
    const mat = trackMat(makeIncandescentLampMat(LAMP_RED_EMISSIVE_HEX, 0x240c10));
    addrMatrixLeds.set(spec.key, mat);
    const tick = new THREE.Mesh(matrixDotGeo, mat);
    tick.position.set(lx, ly, 0.0052);
    faceGroup.add(tick);
  });

  const dataMatrixLeds = new Map<string, THREE.MeshStandardMaterial>();
  DATA_MATRIX_SPECS.forEach((spec) => {
    const [lx, ly] = uvToFaceXY(spec.u - 0.029, spec.v);
    const mat = trackMat(makeIncandescentLampMat(LAMP_RED_EMISSIVE_HEX, 0x240c10));
    dataMatrixLeds.set(spec.key, mat);
    const tick = new THREE.Mesh(matrixDotGeo, mat);
    tick.position.set(lx, ly, 0.0052);
    faceGroup.add(tick);
  });

  // --- 4. Keylock Switch (POWER / LOCK / OFF) + Authentic Hanging Beaded Chain! ---
  const [kx, ky] = uvToFaceXY(FACE_KNOB_UV.keylock.u, FACE_KNOB_UV.keylock.v);
  const lockOuterCollar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0112, 0.0124, 0.005, 18)),
    blackKnobMat,
  );
  lockOuterCollar.rotation.x = Math.PI / 2;
  lockOuterCollar.position.set(kx, ky, 0.0068);
  faceGroup.add(lockOuterCollar);

  const lockNut = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.0088, 0.0088, 0.004, 6)),
    chromeMat,
  );
  lockNut.rotation.x = Math.PI / 2;
  lockNut.position.set(kx, ky, 0.0096);
  faceGroup.add(lockNut);

  const keylockPivot = new THREE.Group();
  keylockPivot.name = 'Switch_Keylock';
  keylockPivot.position.set(kx, ky, 0.0115);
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
    new THREE.Vector3(kx - 0.002, ky - 0.002, 0.029),
    new THREE.Vector3(kx - 0.011, ky - 0.026, 0.044),
    new THREE.Vector3(kx - 0.008, ky - 0.068, 0.056),
    new THREE.Vector3(kx + 0.001, ky - 0.072, 0.058),
    new THREE.Vector3(kx + 0.006, ky - 0.036, 0.048),
    new THREE.Vector3(kx + 0.001, ky - 0.004, 0.031),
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

  // --- 5. Two Matte Phenolic Tapered Pointer Knobs (Right of Word Matrices) ---
  const createFlutedPointerKnob = (
    name: string,
    u: number,
    v: number,
    target: PDP11ControlTarget,
  ): THREE.Group => {
    const [nx, ny] = uvToFaceXY(u, v);
    const pivot = new THREE.Group();
    pivot.name = name;
    pivot.position.set(nx, ny, 0.005);
    faceGroup.add(pivot);

    const base = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0108, 0.0128, 0.009, 20)),
      blackKnobMat,
    );
    base.rotation.x = Math.PI / 2;
    pivot.add(base);

    // Tapered DEC winged pointer bar pointing toward -X (toward the word matrices!)
    const wing = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.022, 0.0085, 0.015)),
      blackKnobMat,
    );
    wing.position.set(-0.002, 0, 0.0095);
    pivot.add(wing);

    // Crisp white engraved pointer stripe on top face of knob
    const stripe = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.016, 0.0018, 0.0018)),
      creamSpacerMat,
    );
    stripe.position.set(-0.004, 0, 0.0172);
    pivot.add(stripe);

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

  // --- 6. Authentic Sculpted Edge-to-Edge DEC Wedge Paddle Switches! ---
  // Tightly spaced like piano keys matching the exact close-up reference photo
  const paddleGeo = trackGeo(createDecSculptedPaddleGeometry(0.0123));
  const spacerGeo = trackGeo(createDecSculptedPaddleGeometry(0.0121));
  const switchRowY = -PANEL_OUTER_H / 2 + 0.052;
  const switchRowZ = 0.024;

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
      targetAngle: 0.36, // Down = 0
      currentAngle: 0.36,
      momentary: false,
    };
    pivot.rotation.x = 0.36;
  }

  // Iconic single cream-ivory divider spacer key right between SR[0] and LOAD ADRS!
  const [spacerX] = uvToFaceXY(SPACER_SWITCH_U, 0);
  const spacerKey = new THREE.Mesh(spacerGeo, creamSpacerMat);
  spacerKey.name = 'Spacer_White_Key';
  spacerKey.position.set(spacerX, switchRowY, switchRowZ);
  spacerKey.rotation.x = -0.14; // Fixed neutral divider lip matching photo
  spacerKey.castShadow = true;
  spacerKey.receiveShadow = true;
  root.add(spacerKey);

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
    const restAng = spec.id === 'DEP' ? 0.22 : isLatched ? -0.16 : -0.14;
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

    let litCount = 0;
    for (let bit = 0; bit < 22; bit++) {
      const on = powered && ((dispAddr >>> bit) & 1) === 1;
      if (on) litCount += 1;
      setLamp(addrLeds[bit], on, 0.72, LAMP_RED_LIT_HEX, LAMP_OFF_HEX);
    }

    for (let bit = 0; bit < 16; bit++) {
      const on = powered && ((dispData >>> bit) & 1) === 1;
      if (on) litCount += 1;
      setLamp(dataLeds[bit], on, 0.72, LAMP_RED_LIT_HEX, LAMP_OFF_HEX);
    }

    statusLeds.forEach((mat, id) => {
      const on = Boolean(stLeds[id as keyof typeof stLeds]);
      if (on) litCount += 1;
      setLamp(mat, on, 0.70, LAMP_RED_LIT_HEX, LAMP_OFF_HEX);
    });

    // Sync matrix indicators beside the two black pointer knobs
    addrMatrixLeds.forEach((mat, key) => {
      setLamp(mat, powered && state.addrSelect === key, 0.72, LAMP_RED_LIT_HEX, 0x240c10);
    });

    dataMatrixLeds.forEach((mat, key) => {
      setLamp(mat, powered && state.dataSelect === key, 0.72, LAMP_RED_LIT_HEX, 0x240c10);
    });

    panelGlowLight.intensity = powered ? Math.min(0.055, litCount * 0.0028) : 0;

    // 22 Switch Register angles (authentic reference: UP sits level at -0.14 rad, DOWN drops cleanly to +0.34 rad!)
    for (let bit = 0; bit < 22; bit++) {
      const isUp = ((state.switchRegister >>> bit) & 1) === 1;
      const sw = srSwitches[bit];
      sw.targetAngle = isUp ? -0.18 : 0.34;
      if (immediate) {
        sw.currentAngle = sw.targetAngle;
        sw.pivot.rotation.x = sw.currentAngle;
      }
    }

    const eh = ctrlSwitches.get('ENABLE_HALT');
    if (eh) {
      eh.targetAngle = state.enableSwitch ? -0.18 : 0.34;
      if (immediate) {
        eh.currentAngle = eh.targetAngle;
        eh.pivot.rotation.x = eh.currentAngle;
      }
    }

    // Two black pointer knobs sweeping neatly across left-side matrix positions
    const addrIdx = ADDR_SELECT_ORDER.indexOf(state.addrSelect);
    const dataIdx = DATA_SELECT_ORDER.indexOf(state.dataSelect);
    targetAddrKnobZ = -0.35 + (addrIdx / 7) * 0.72;
    targetDataKnobZ = -0.28 + (dataIdx / 3) * 0.56;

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
    sw.targetAngle = direction === 'up' ? -0.28 : 0.38;
    const t = window.setTimeout(() => {
      sw.targetAngle = id === 'DEP' ? 0.22 : -0.14;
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
      panelGlowLight.intensity = THREE.MathUtils.clamp(panelGlowLight.intensity, 0.0, 0.055);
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
