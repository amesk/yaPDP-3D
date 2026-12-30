import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { DESK_HEIGHT, LAYOUT, ROOM_PROPS } from './roomLayout';
import type { RoomPropsState } from './roomLayout';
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
const GLAZING_GLOW = { studio: 1.35, night: 0.42 } as const;
const BLINDS_GLOW = { studio: 0.85, night: 0.28 } as const;

/**
 * Horizontal venetian slats. Alternating light slat faces and dark gaps make
 * the glowing stripes that read as daylight leaking through the blinds.
 */
function createBlindsSlatTexture(): THREE.CanvasTexture {
  const width = 64;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#c9ccbe';
  ctx.fillRect(0, 0, width, height);

  const slats = 16;
  const band = height / slats;
  for (let i = 0; i < slats; i += 1) {
    const y = i * band;
    // Painted slat face.
    ctx.fillStyle = '#d8dacd';
    ctx.fillRect(0, y, width, band * 0.72);
    // Gap between slats: the dark stripe between two lit slats.
    ctx.fillStyle = '#3a3d36';
    ctx.fillRect(0, y + band * 0.72, width, band * 0.28);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(0, 0, width, 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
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

/**
 * Framed windows with venetian blinds on the north and west walls. The glazing
 * and the slats carry an emissive map, so the striped daylight brightens in
 * studio mode and dims at night.
 */
export function createBlindsWindows(): THREE.Group {
  const group = new THREE.Group();
  group.name = ROOM_PROP_GROUP_NAMES.blinds;

  const slatTex = createBlindsSlatTexture();
  const frameMat = new THREE.MeshStandardMaterial({
    name: 'Prop_Window_Frame',
    color: EQUIPMENT_GRAY,
    roughness: 0.55,
    metalness: 0.25,
  });
  const glazingMat = new THREE.MeshStandardMaterial({
    name: 'Prop_Glazing_North',
    color: GLAZING_NORTH,
    emissive: new THREE.Color(GLAZING_NORTH),
    emissiveIntensity: GLAZING_GLOW.studio,
    roughness: 0.33,
    metalness: 0,
  });
  const slatMat = new THREE.MeshStandardMaterial({
    name: 'Prop_Venetian_Linen',
    map: slatTex,
    emissiveMap: slatTex,
    emissive: new THREE.Color(0xfff2d0),
    emissiveIntensity: BLINDS_GLOW.studio,
    roughness: 0.45,
    metalness: 0.31,
  });

  for (const win of ROOM_PROPS.blinds.windows) {
    const unit = new THREE.Group();
    unit.name = 'BlindsWindow';
    unit.position.set(win.center[0], win.center[1], win.center[2]);
    unit.rotation.y = win.yaw;

    // Local +Z faces into the room: frame, glazing, then the blind slats.
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(win.width + 0.12, win.height + 0.12, 0.05),
      frameMat,
    );
    frame.name = 'WindowFrame';
    unit.add(frame);

    const glass = new THREE.Mesh(new THREE.PlaneGeometry(win.width, win.height), glazingMat);
    glass.name = 'WindowGlazing';
    glass.position.z = 0.03;
    unit.add(glass);

    // Blinds are lowered over the upper 82 % of the light, leaving a strip of glazing.
    const slatHeight = win.height * 0.82;
    const slats = new THREE.Mesh(new THREE.PlaneGeometry(win.width, slatHeight), slatMat);
    slats.name = 'BlindsSlats';
    slats.position.set(0, (win.height - slatHeight) / 2, 0.045);
    unit.add(slats);

    group.add(unit);
  }

  return group;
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

/** Red-oxide fire extinguisher on its bracket on the north wall. */
export function createExtinguisher(): THREE.Group {
  const group = new THREE.Group();
  group.name = ROOM_PROP_GROUP_NAMES.extinguisher;

  const enamelMat = new THREE.MeshStandardMaterial({
    name: 'Prop_Extinguisher_RedOxide',
    color: RED_OXIDE_ENAMEL,
    roughness: 0.38,
    metalness: 0,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    name: 'Prop_Extinguisher_Trim',
    color: EQUIPMENT_GRAY,
    roughness: 0.34,
    metalness: 0.5,
  });

  const anchor = ROOM_PROPS.extinguisher;
  const unit = new THREE.Group();
  unit.name = 'ExtinguisherUnit';
  unit.position.set(anchor.position[0], anchor.position[1], anchor.position[2]);
  unit.rotation.y = anchor.yaw;

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.46, 14), enamelMat);
  body.name = 'ExtinguisherBody';
  body.position.y = 0.78;
  unit.add(body);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 0.1, 10), metalMat);
  neck.name = 'ExtinguisherNeck';
  neck.position.y = 1.06;
  unit.add(neck);

  const valve = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.045, 0.055), metalMat);
  valve.name = 'ExtinguisherValve';
  valve.position.set(0, 1.13, 0.01);
  unit.add(valve);

  const lever = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.03), metalMat);
  lever.name = 'ExtinguisherLever';
  lever.position.set(0.02, 1.17, 0);
  unit.add(lever);

  // Wall bracket holds the cylinder against the north wall plane.
  const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.05), metalMat);
  bracket.name = 'ExtinguisherBracket';
  bracket.position.set(0, 0.94, -0.12);
  unit.add(bracket);

  group.add(unit);
  return group;
}

/**
 * Three-bay magnetic tape library along the east wall, rebuilt from the Night
 * Shift "Tape library / Bay 1..3" batches. A Night Shift bay measures
 * 1.055 x 0.411 x 2.088 m and stands on a recessed 0.146 m graphite plinth:
 * an olive-gray carcass around a dark cavity, four olive-gray shelf boards
 * with satin-mushroom lips and manila index cards, five rows of four 0.30 m
 * reel cases (cobalt with claret, aubergine, celadon, putty, ochre and
 * tangerine mixed in) carrying printed label strips and nickel pulls, and a
 * petrol-enamel header fascia with a linen bay name plate.
 */
export function createTapeShelves(): THREE.Group {
  const group = new THREE.Group();
  group.name = ROOM_PROP_GROUP_NAMES.tapeShelves;

  const carcassMat = finishMaterial('Prop_Shelf_Carcass', TASK_DESK_OLIVE_GRAY, 0.42, 0.2);
  const plinthMat = finishMaterial('Prop_Shelf_Plinth', GRAPHITE_POLYMER, 0.5, 0.05);
  const cavityMat = finishMaterial('Prop_Shelf_Cavity', VENTILATION_SHADOW, 0.75, 0);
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

    // Reel cases: four columns per bay, fitted between the side panels.
    const innerWidth = bayWidth - 0.05;
    const columnPitch = innerWidth / CASE_COLUMNS;
    const caseWidth = columnPitch - 0.016;
    const caseDepth = 0.27;
    const caseGeo = new THREE.BoxGeometry(caseWidth, CASE_HEIGHT, caseDepth);
    const stripGeo = new THREE.BoxGeometry(caseWidth * 0.6, 0.05, 0.003);
    const pullGeo = new THREE.BoxGeometry(0.09, 0.016, 0.012);

    for (let bay = 0; bay < BAY_COUNT; bay += 1) {
      const bayGroup = new THREE.Group();
      bayGroup.name = 'TapeShelfBay';
      bayGroup.position.x = -shelf.length / 2 + bayWidth * (bay + 0.5);

      // Recessed graphite plinth, 4.3 cm behind the bay front.
      const plinth = new THREE.Mesh(plinthGeo, plinthMat);
      plinth.name = 'TapeShelfPlinth';
      plinth.position.set(0, PLINTH_HEIGHT / 2, -0.0135);
      bayGroup.add(plinth);

      // Olive-gray carcass: back panel, two side panels and a dark cavity.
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

      const cavity = new THREE.Mesh(cavityGeo, cavityMat);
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

  const terminals: Array<{ id: 'vt52' | 'vt100'; mirror: number }> = [
    { id: 'vt52', mirror: 1 },
    { id: 'vt100', mirror: -1 },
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
export function createRoomProps(): RoomPropsApi {
  const group = new THREE.Group();
  group.name = 'RoomProps';

  const blinds = createBlindsWindows();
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
      if (mat instanceof THREE.MeshStandardMaterial) {
        if (mat.map) textures.add(mat.map);
        if (mat.emissiveMap && mat.emissiveMap !== mat.map) textures.add(mat.emissiveMap);
      }
    }
  });

  const setVisible = (state: RoomPropsState) => {
    for (const key of Object.keys(groups) as Array<keyof RoomPropsState>) {
      groups[key].visible = state[key];
    }
  };

  const applyLighting = (mode: LightingMode) => {
    const studio = mode === 'studio';
    const glazing = materialByName.get('Prop_Glazing_North');
    if (glazing) glazing.emissiveIntensity = studio ? GLAZING_GLOW.studio : GLAZING_GLOW.night;
    const slats = materialByName.get('Prop_Venetian_Linen');
    if (slats) slats.emissiveIntensity = studio ? BLINDS_GLOW.studio : BLINDS_GLOW.night;
  };

  const dispose = () => {
    for (const geo of geometries) geo.dispose();
    for (const mat of materials) mat.dispose();
    for (const tex of textures) tex.dispose();
  };

  return { group, setVisible, applyLighting, dispose };
}
