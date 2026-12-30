import * as THREE from 'three';
import { DESK_FOOTPRINT, DESK_HEIGHT } from './roomLayout';

/**
 * Task desk borrowed from Night Shift Watch (the scanned computer-room desk):
 * a walnut high-pressure laminate top on an olive-gray enamel steel frame.
 *
 * All proportions and finishes were measured on the Night Shift scan (batch "A"):
 * top 1.609 x 0.828 m, 47 mm thick, 0.761 m above the floor, steel frame
 * 1.515 x 0.753 m; walnut HPL colour (0.250, 0.080, 0.031 linear) at roughness
 * 0.32, olive-gray enamel (0.181, 0.202, 0.162 linear) at metalness 0.36 and
 * roughness 0.32. The desk itself stays at our DESK_HEIGHT so the terminal
 * camera presets keep their framing.
 */
export const DESK_TOP_THICKNESS = 0.047;

const DESK_CORNER_RADIUS = 0.04;
const DESK_EDGE_BEVEL = 0.003;
// Measured frame overhang: the steel frame is narrower than the laminate top
// on all four sides, leaving the 47 mm edge visible from above.
const FRAME_INSET_X = 0.047;
const FRAME_INSET_Z = 0.038;
// Square steel tube section shared by legs and apron rails.
const TUBE = 0.04;
const RAIL_HEIGHT = 0.06;
const GLIDE_HEIGHT = 0.012;
const PEDESTAL_WIDTH = 0.42;
const PEDESTAL_CLEARANCE = 0.02;
const DRAWER_GAP = 0.008;
const DRAWER_MARGIN = 0.02;
const DRAWER_PANEL_THICKNESS = 0.018;
const PULL_WIDTH = 0.13;
// Laminate grain scale: one texture tile spans 620 mm on the tabletop.
const HPL_TILE_METERS = 0.62;

// Finishes from the scan, converted from linear to sRGB.
const WALNUT_HPL_COLOR = '#895031';
const OLIVE_ENAMEL_COLOR = 0x767c70;
const BRUSHED_STEEL_COLOR = 0x9aa1a1;
const GLIDE_COLOR = 0x1b1b19;

export interface DeskParams {
  maxAniso: number;
  /** Node-name prefix, so several desks can be told apart in the scene graph. */
  namePrefix: string;
}

export interface DeskAssembly {
  /** Desk standing on the room floor, tabletop surface at DESK_HEIGHT. */
  root: THREE.Group;
  dispose: () => void;
}

/**
 * Walnut HPL tabletop texture. High-pressure laminate is nearly uniform, so the
 * grain stays low-contrast; it only has to read as timber at grazing angles.
 */
function createWalnutHplTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = WALNUT_HPL_COLOR;
  ctx.fillRect(0, 0, size, size);

  let seed = 19740916;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Grain runs along the desk width (texture U), the way the veneer is laid up.
  for (let i = 0; i < 260; i += 1) {
    const y = rand() * size;
    const thickness = 0.6 + rand() * 2.4;
    const tone = rand();
    ctx.fillStyle =
      tone < 0.4
        ? 'rgba(96, 48, 22, 0.20)'
        : tone < 0.75
          ? 'rgba(150, 92, 46, 0.16)'
          : 'rgba(178, 120, 68, 0.13)';
    ctx.fillRect(0, y, size, thickness);
  }

  // Sparse pores keep the top from reading as flat plastic under the lamps.
  for (let i = 0; i < 900; i += 1) {
    ctx.fillStyle = rand() < 0.5 ? 'rgba(60, 28, 12, 0.12)' : 'rgba(190, 130, 74, 0.10)';
    ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 3, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  // ExtrudeGeometry caps carry world-space (metre) UVs, so the repeat turns the
  // tile size into metres directly.
  tex.repeat.set(1 / HPL_TILE_METERS, 1 / HPL_TILE_METERS);
  return tex;
}

/** Laminate top outline: a rectangle with soft, worn corners instead of sharp boxes. */
function createRoundedRectShape(width: number, depth: number, radius: number): THREE.Shape {
  const w = width / 2;
  const d = depth / 2;
  const r = Math.min(radius, w, d);
  const shape = new THREE.Shape();
  shape.moveTo(-w + r, -d);
  shape.lineTo(w - r, -d);
  shape.quadraticCurveTo(w, -d, w, -d + r);
  shape.lineTo(w, d - r);
  shape.quadraticCurveTo(w, d, w - r, d);
  shape.lineTo(-w + r, d);
  shape.quadraticCurveTo(-w, d, -w, d - r);
  shape.lineTo(-w, -d + r);
  shape.quadraticCurveTo(-w, -d, -w + r, -d);
  return shape;
}

/**
 * Builds the Night Shift task desk as a scene-agnostic module: no renderer,
 * camera, room lighting or animation loop lives here. The caller places the
 * returned group on the room floor at the device origin.
 */
export function createDesk(params: DeskParams): DeskAssembly {
  const { maxAniso, namePrefix } = params;

  const root = new THREE.Group();
  root.name = `${namePrefix}_Desk`;

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const hplTex = createWalnutHplTexture(maxAniso);
  textures.push(hplTex);

  const topMat = new THREE.MeshStandardMaterial({
    map: hplTex,
    roughness: 0.32,
    metalness: 0,
  });
  const enamelMat = new THREE.MeshStandardMaterial({
    color: OLIVE_ENAMEL_COLOR,
    roughness: 0.32,
    metalness: 0.36,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: BRUSHED_STEEL_COLOR,
    roughness: 0.3,
    metalness: 0.85,
  });
  const glideMat = new THREE.MeshStandardMaterial({
    color: GLIDE_COLOR,
    roughness: 0.9,
    metalness: 0.05,
  });
  materials.push(topMat, enamelMat, steelMat, glideMat);

  const addMesh = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    name: string,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh => {
    geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };

  // ---- Tabletop: walnut HPL slab with a bevelled laminate edge ----
  // The shape is inset by the bevel so the widest point of the finished slab
  // matches the measured footprint exactly.
  const topShape = createRoundedRectShape(
    DESK_FOOTPRINT.width - DESK_EDGE_BEVEL * 2,
    DESK_FOOTPRINT.depth - DESK_EDGE_BEVEL * 2,
    DESK_CORNER_RADIUS,
  );
  // ExtrudeGeometry grows the bevel *outside* the [0, depth] range, so the core
  // extrusion is shortened by both bevels to keep the measured 47 mm slab.
  const topCoreDepth = DESK_TOP_THICKNESS - DESK_EDGE_BEVEL * 2;
  const topGeo = new THREE.ExtrudeGeometry(topShape, {
    depth: topCoreDepth,
    bevelEnabled: true,
    bevelThickness: DESK_EDGE_BEVEL,
    bevelSize: DESK_EDGE_BEVEL,
    bevelSegments: 2,
    curveSegments: 6,
    steps: 1,
  });
  const top = addMesh(
    topGeo,
    topMat,
    `${namePrefix}_Desk_Top`,
    0,
    DESK_HEIGHT - DESK_TOP_THICKNESS + DESK_EDGE_BEVEL,
    0,
  );
  // Extrusion runs along +Z; stand it up so the slab fills
  // y = DESK_HEIGHT - DESK_TOP_THICKNESS .. DESK_HEIGHT.
  top.rotation.x = -Math.PI / 2;

  // ---- Steel frame: four legs, front/back apron rails, end rails ----
  const frameSpanX = DESK_FOOTPRINT.width - FRAME_INSET_X * 2;
  const frameSpanZ = DESK_FOOTPRINT.depth - FRAME_INSET_Z * 2;
  const legX = frameSpanX / 2 - TUBE / 2;
  const legZ = frameSpanZ / 2 - TUBE / 2;
  const underside = DESK_HEIGHT - DESK_TOP_THICKNESS;
  const apronCenterY = underside - RAIL_HEIGHT / 2;
  const legHeight = underside - GLIDE_HEIGHT;

  const legGeo = new THREE.BoxGeometry(TUBE, legHeight, TUBE);
  const legOffsets: [number, number][] = [
    [-legX, -legZ],
    [legX, -legZ],
    [-legX, legZ],
    [legX, legZ],
  ];
  legOffsets.forEach(([x, z], index) => {
    addMesh(legGeo, enamelMat, `${namePrefix}_Desk_Leg_${index}`, x, GLIDE_HEIGHT + legHeight / 2, z);
  });

  const glideGeo = new THREE.CylinderGeometry(0.018, 0.016, GLIDE_HEIGHT, 12);
  legOffsets.forEach(([x, z], index) => {
    addMesh(glideGeo, glideMat, `${namePrefix}_Desk_Glide_${index}`, x, GLIDE_HEIGHT / 2, z);
  });

  const longRailGeo = new THREE.BoxGeometry(frameSpanX, RAIL_HEIGHT, TUBE);
  [-legZ, legZ].forEach((z, index) => {
    addMesh(longRailGeo, enamelMat, `${namePrefix}_Desk_Apron_${index}`, 0, apronCenterY, z);
  });

  const endRailGeo = new THREE.BoxGeometry(TUBE, RAIL_HEIGHT, frameSpanZ);
  [-legX, legX].forEach((x, index) => {
    addMesh(endRailGeo, enamelMat, `${namePrefix}_Desk_EndRail_${index}`, x, apronCenterY, 0);
  });

  // ---- Drawer pedestal under the right-hand end ----
  const pedestalDepth = frameSpanZ - TUBE * 2;
  const pedestalHeight = underside - RAIL_HEIGHT - PEDESTAL_CLEARANCE;
  const pedestalX = legX - TUBE / 2 - PEDESTAL_WIDTH / 2;
  const pedestalFrontZ = pedestalDepth / 2;

  const pedestalGeo = new THREE.BoxGeometry(PEDESTAL_WIDTH, pedestalHeight, pedestalDepth);
  addMesh(
    pedestalGeo,
    enamelMat,
    `${namePrefix}_Desk_Pedestal`,
    pedestalX,
    PEDESTAL_CLEARANCE + pedestalHeight / 2,
    0,
  );

  // Shallow secretarial drawer on top, two file drawers below ("1 : 2 : 2").
  const usableHeight = pedestalHeight - DRAWER_MARGIN * 2 - DRAWER_GAP * 2;
  const unit = usableHeight / 5;
  const drawerHeights = [unit, unit * 2, unit * 2];
  const pullGeo = new THREE.BoxGeometry(PULL_WIDTH, 0.012, 0.014);

  let drawerTop = PEDESTAL_CLEARANCE + pedestalHeight - DRAWER_MARGIN;
  drawerHeights.forEach((height, index) => {
    const centerY = drawerTop - height / 2;
    const frontGeo = new THREE.BoxGeometry(
      PEDESTAL_WIDTH - 0.02,
      height,
      DRAWER_PANEL_THICKNESS,
    );
    addMesh(
      frontGeo,
      enamelMat,
      `${namePrefix}_Desk_Drawer_${index}`,
      pedestalX,
      centerY,
      pedestalFrontZ + DRAWER_PANEL_THICKNESS / 2,
    );
    addMesh(
      pullGeo,
      steelMat,
      `${namePrefix}_Desk_Pull_${index}`,
      pedestalX,
      drawerTop - 0.028,
      pedestalFrontZ + DRAWER_PANEL_THICKNESS + 0.007,
    );
    drawerTop -= height + DRAWER_GAP;
  });

  return {
    root,
    dispose: () => {
      geometries.forEach((geo) => geo.dispose());
      materials.forEach((mat) => mat.dispose());
      textures.forEach((tex) => tex.dispose());
    },
  };
}
