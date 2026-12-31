import * as THREE from 'three';

export interface RoomFloorGrillesApi {
  group: THREE.Group;
  dispose: () => void;
}

/** Raised-floor tile pitch matching createServerFloorTexture (18 m / 12 repeats / 2). */
const FLOOR_TILE_SIZE = 0.75;
const GRILLE_SIZE = 0.735;

/**
 * Tile-aligned raised-floor cooling grilles placed in the cold and exhaust
 * aisles around the PDP-11/70 suite and the LP11 printer. Every coordinate is
 * an exact half-integer multiple of the 0.75 m tile grid so the frames drop
 * cleanly inside the floor seams.
 */
const GRILLE_CENTERS: ReadonlyArray<readonly [number, number]> = [
  // Cold-aisle supply pair directly in front of the PDP-11/70 rack.
  [-0.375, 1.125],
  [0.375, 1.125],
  // Rear exhaust pair behind the PDP-11/70 cabinets.
  [-0.375, -1.125],
  [1.125, -1.125],
  // Side-aisle supply grille between the LP11 printer and the tape library.
  [3.375, 1.125],
];

/**
 * Brushed-aluminum perforated airflow tile texture with dense slotted vents,
 * center stiffener rib and recessed corner hex bolts (DEC / raised-floor style).
 */
function createFloorGrilleTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  // Base brushed anodized aluminum frame.
  ctx.fillStyle = '#5c646d';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#6c6c6c';
  rctx.fillRect(0, 0, size, size);

  // Outer bevel highlight and dark perimeter gasket.
  ctx.strokeStyle = '#1b1f25';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, size - 10, size - 10);
  ctx.strokeStyle = '#8b949e';
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 14, size - 28, size - 28);

  // Recessed interior panel field.
  const pad = 28;
  ctx.fillStyle = '#3f464f';
  ctx.fillRect(pad, pad, size - pad * 2, size - pad * 2);

  // Center structural cross rib dividing the grille into two symmetric halves.
  const midX = size / 2;
  const ribW = 16;

  // Dense elongated airflow slots (classic raised-floor damper grate).
  const cols = 2;
  const slotColsPerSide = 6;
  const slotRows = 22;
  const innerW = (size - pad * 2 - ribW) / cols;
  const innerH = size - pad * 2;
  const slotPadX = 12;
  const slotPadY = 14;
  const cellW = (innerW - slotPadX * 2) / slotColsPerSide;
  const cellH = (innerH - slotPadY * 2) / slotRows;

  for (let side = 0; side < cols; side += 1) {
    const startX = pad + side * (innerW + ribW) + slotPadX;
    for (let c = 0; c < slotColsPerSide; c += 1) {
      const x = startX + c * cellW;
      for (let r = 0; r < slotRows; r += 1) {
        const y = pad + slotPadY + r * cellH;
        const sw = cellW - 7;
        const sh = cellH - 8;

        // Dark under-floor plenum slot.
        ctx.fillStyle = '#0d1015';
        ctx.fillRect(x, y, sw, sh);
        // Subtle metallic bevel on the slot lip.
        ctx.fillStyle = 'rgba(180, 194, 210, 0.25)';
        ctx.fillRect(x, y + sh, sw, 1.5);

        // Slot voids are matte dark, bars stay shinier.
        rctx.fillStyle = '#e8e8e8';
        rctx.fillRect(x, y, sw, sh);
      }
    }
  }

  // Painted center bar over the gap with subtle brushed sheen.
  ctx.fillStyle = '#68717c';
  ctx.fillRect(midX - ribW / 2, pad - 2, ribW, size - (pad - 2) * 2);
  ctx.fillStyle = 'rgba(220, 230, 240, 0.28)';
  ctx.fillRect(midX - ribW / 2 + 2, pad, 2, size - pad * 2);
  rctx.fillStyle = '#585858';
  rctx.fillRect(midX - ribW / 2, pad - 2, ribW, size - (pad - 2) * 2);

  // Subtle horizontal brushed-metal streaks across the solid bars.
  ctx.fillStyle = 'rgba(225, 235, 245, 0.04)';
  for (let y = pad; y < size - pad; y += 6) {
    ctx.fillRect(pad, y, size - pad * 2, 1);
  }

  // Corner flush hex mounting bolts.
  const boltOffset = 18;
  for (const [bx, by] of [
    [boltOffset, boltOffset],
    [size - boltOffset, boltOffset],
    [boltOffset, size - boltOffset],
    [size - boltOffset, size - boltOffset],
  ]) {
    ctx.fillStyle = '#252a30';
    ctx.beginPath();
    ctx.arc(bx, by, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#9aa4b0';
    ctx.beginPath();
    ctx.arc(bx, by, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAniso;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = maxAniso;

  return { map, roughnessMap };
}

/**
 * Builds the raised-floor cooling grilles aligned to the 0.75 m tile seams.
 * Uses a thin proud perimeter rim and a slotted surface slightly above the
 * floor plane (y = -0.001) so there is zero z-fighting even from overview.
 */
export function createRoomFloorGrilles(maxAniso: number): RoomFloorGrillesApi {
  const group = new THREE.Group();
  group.name = 'RoomFloorGrilles';

  const { map, roughnessMap } = createFloorGrilleTextures(maxAniso);

  const grateMat = new THREE.MeshStandardMaterial({
    name: 'Floor_Grille_Panel',
    map,
    roughnessMap,
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.62,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    name: 'Floor_Grille_Rim',
    color: 0x767f89,
    roughness: 0.36,
    metalness: 0.75,
  });

  const panelGeo = new THREE.PlaneGeometry(GRILLE_SIZE, GRILLE_SIZE);
  panelGeo.rotateX(-Math.PI / 2);

  const rimThickness = 0.018;
  const rimHeight = 0.0035;
  const edgeXGeo = new THREE.BoxGeometry(GRILLE_SIZE + rimThickness * 2, rimHeight, rimThickness);
  const edgeZGeo = new THREE.BoxGeometry(rimThickness, rimHeight, GRILLE_SIZE);

  for (let i = 0; i < GRILLE_CENTERS.length; i += 1) {
    const [x, z] = GRILLE_CENTERS[i];
    const unit = new THREE.Group();
    unit.name = `FloorGrille_${i}`;
    unit.position.set(x, 0, z);

    const panel = new THREE.Mesh(panelGeo, grateMat);
    panel.name = 'FloorGrillePanel';
    panel.position.y = 0.0012;
    panel.receiveShadow = true;
    unit.add(panel);

    const half = GRILLE_SIZE / 2 + rimThickness / 2;
    const north = new THREE.Mesh(edgeXGeo, rimMat);
    north.position.set(0, 0.0005, -half);
    north.receiveShadow = true;
    const south = new THREE.Mesh(edgeXGeo, rimMat);
    south.position.set(0, 0.0005, half);
    south.receiveShadow = true;
    const west = new THREE.Mesh(edgeZGeo, rimMat);
    west.position.set(-half, 0.0005, 0);
    west.receiveShadow = true;
    const east = new THREE.Mesh(edgeZGeo, rimMat);
    east.position.set(half, 0.0005, 0);
    east.receiveShadow = true;
    unit.add(north, south, west, east);

    group.add(unit);
  }

  // Export tile pitch check via metadata if needed later.
  group.userData.tileSize = FLOOR_TILE_SIZE;

  const dispose = () => {
    panelGeo.dispose();
    edgeXGeo.dispose();
    edgeZGeo.dispose();
    grateMat.dispose();
    rimMat.dispose();
    map.dispose();
    roughnessMap.dispose();
  };

  return { group, dispose };
}
