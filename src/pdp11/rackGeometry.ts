import * as THREE from 'three';
import {
  createCrinkleTextures,
  createDECHeaderTexture,
  createMatteGrainBumpTexture,
  createRK05LabelTexture,
  createRL02FaceTexture,
  createTE16StatusTexture,
  createTU56HeaderTexture,
} from './panelTextures';
import { PANEL_OUTER_H, PANEL_OUTER_W } from './panelGeometry';

export const H960_BAY_W = 0.56;
export const H960_HEIGHT = 1.94;
export const H960_DEPTH = 0.76;
export const H960_FRONT_Z = H960_DEPTH / 2; // +0.38 m

/** Bay X centers for the 4-bay H960 suite: TE16 | TU56+RK05 | CPU+Panel | 3×RL02 */
export const BAY_X = {
  te16: -H960_BAY_W * 1.5, // -0.84
  storage: -H960_BAY_W * 0.5, // -0.28
  cpu: H960_BAY_W * 0.5, // +0.28
  rl02: H960_BAY_W * 1.5, // +0.84
};

/** World-space mounting point where the detachable PDP-11/70 front panel docks flush inside Bay 2 */
export const PANEL_MOUNT_POS = new THREE.Vector3(BAY_X.cpu, 0.87, H960_FRONT_Z - 0.046);

export interface PDP11RackSuiteAssembly {
  root: THREE.Group;
  tu56Reels: THREE.Group[];
  te16Reels: THREE.Group[];
  marqueeMats: THREE.MeshStandardMaterial[];
  indicatorMats: THREE.MeshStandardMaterial[];
  stepPeripherals: (dt: number, powered: boolean, running: boolean) => void;
  setPoweredVisual: (powered: boolean) => void;
  dispose: () => void;
}

/** 10.5" flanged 9-track reel geometry with 3 authentic rounded window cutouts */
function createMagtapeFlangeGeometry(outerR: number, innerR: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.absarc(0, 0, outerR, 0, Math.PI * 2, false);

  // Center hub hole
  const hub = new THREE.Path();
  hub.absarc(0, 0, innerR, 0, Math.PI * 2, true);
  s.holes.push(hub);

  // 3 wide curved cutout slots like real IBM/DEC 10.5" aluminum reels
  for (let i = 0; i < 3; i++) {
    const a0 = (i * Math.PI * 2) / 3 + 0.24;
    const a1 = a0 + 1.18;
    const hole = new THREE.Path();
    hole.absarc(0, 0, outerR * 0.72, a0, a1, false);
    hole.absarc(0, 0, outerR * 0.36, a1, a0, true);
    hole.closePath();
    s.holes.push(hole);
  }

  return new THREE.ExtrudeGeometry(s, {
    depth: 0.004,
    bevelEnabled: false,
    curveSegments: 22,
  });
}

/** 2D external tangent points between two circles (sign = +1 or -1 selects which outer side) */
function computeOuterTangent2D(
  c1x: number,
  c1y: number,
  r1: number,
  c2x: number,
  c2y: number,
  r2: number,
  sign: 1 | -1,
): { p1: [number, number]; p2: [number, number]; normalAngle: number } {
  const dx = c2x - c1x;
  const dy = c2y - c1y;
  const dist = Math.max(1e-5, Math.hypot(dx, dy));
  const base = Math.atan2(dy, dx);
  const cosBeta = THREE.MathUtils.clamp((r1 - r2) / dist, -1, 1);
  const normalAngle = base + sign * Math.acos(cosBeta);
  const nx = Math.cos(normalAngle);
  const ny = Math.sin(normalAngle);
  return {
    p1: [c1x + r1 * nx, c1y + r1 * ny],
    p2: [c2x + r2 * nx, c2y + r2 * ny],
    normalAngle,
  };
}

/** Creates a dead-straight flat magnetic tape ribbon segment in the XY plane */
function createFlatTapeSegment(
  p1: [number, number],
  p2: [number, number],
  zCenter: number,
  tapeWidthZ: number,
  thickness: number,
  mat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Mesh {
  const dx = p2[0] - p1[0];
  const dy = p2[1] - p1[1];
  const len = Math.max(0.001, Math.hypot(dx, dy));
  const geo = trackGeo(new THREE.BoxGeometry(len, thickness, tapeWidthZ));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set((p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2, zCenter);
  mesh.rotation.z = Math.atan2(dy, dx);
  return mesh;
}

export function buildPDP11RackSuite(maxAniso: number, isSoftwareGl: boolean): PDP11RackSuiteAssembly {
  const root = new THREE.Group();
  root.name = 'PDP11_70_H960_Racks';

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

  const crinkle = createCrinkleTextures();
  trackTex(crinkle.colorMap);
  trackTex(crinkle.bumpMap);
  const matteGrain = trackTex(createMatteGrainBumpTexture(90210, 4));

  // --- Shared Authentic H960 Matte Materials ---
  const puttyFrameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd6d2c8,
      bumpMap: matteGrain,
      bumpScale: 0.0005,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.26,
    }),
  );

  const creamBorderMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8c9a8, // Classic DEC warm gold-beige trim around crinkle panels
      roughness: 0.82,
      metalness: 0.02,
      envMapIntensity: 0.26,
    }),
  );

  const sideDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x26282d,
      roughness: 0.78,
      metalness: 0.16,
      envMapIntensity: 0.32,
    }),
  );

  const crinkleMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: crinkle.colorMap,
      bumpMap: crinkle.bumpMap,
      bumpScale: 0.0025,
      roughness: 0.88,
      metalness: 0.06,
      envMapIntensity: 0.24,
    }),
  );

  const cavityMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x101114,
      roughness: 0.90,
      metalness: 0.22,
      envMapIntensity: 0.22,
    }),
  );

  const steelRailMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c626c,
      roughness: 0.44,
      metalness: 0.82,
    }),
  );

  const aluminumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb8bec7,
      roughness: 0.30,
      metalness: 0.86,
    }),
  );

  const darkHubMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1f2024,
      roughness: 0.76,
      metalness: 0.04,
      envMapIntensity: 0.22,
    }),
  );

  const reelCreamMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6decb,
      roughness: 0.72,
      metalness: 0.0,
      envMapIntensity: 0.26,
    }),
  );

  const reelBlueRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b6ca8,
      roughness: 0.45,
      metalness: 0.05,
    }),
  );

  const magTapeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x35251e, // Brown iron-oxide magnetic tape pack
      roughness: 0.48,
      metalness: 0.12,
      envMapIntensity: 0.25,
      side: THREE.DoubleSide,
    }),
  );

  const smokedGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xcbd4dc,
      roughness: 0.12,
      metalness: 0.02,
      transparent: true,
      opacity: isSoftwareGl ? 0.22 : 0.19,
      depthWrite: false,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    }),
  );

  const indicatorMats: THREE.MeshStandardMaterial[] = [];
  const indicatorEntries: { mat: THREE.MeshStandardMaterial; onIntensity: number }[] = [];
  const marqueeMats: THREE.MeshStandardMaterial[] = [];
  const tu56Reels: THREE.Group[] = [];
  const te16Reels: THREE.Group[] = [];

  const addBlankPanel = (parent: THREE.Group, yCenter: number, h: number, zFront = H960_FRONT_Z - 0.014) => {
    const g = new THREE.Group();
    g.position.set(0, yCenter, zFront);

    // Cream outer border frame sits behind the dark crinkle face with generous depth separation
    const frame = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.494, h, 0.014)),
      creamBorderMat,
    );
    frame.position.z = -0.001;
    frame.receiveShadow = true;
    g.add(frame);

    const face = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.478, h - 0.016, 0.012)),
      crinkleMat,
    );
    face.position.z = 0.006; // Front at +0.012 vs frame front +0.006 — zero Z-fighting!
    face.receiveShadow = true;
    g.add(face);

    parent.add(g);
  };

  const addLouverPanel = (
    parent: THREE.Group,
    yCenter: number,
    h: number,
    slatCount: number,
    zFront = H960_FRONT_Z - 0.014,
  ) => {
    const g = new THREE.Group();
    g.position.set(0, yCenter, zFront);

    // Dark recessed backing strictly behind the tilted slats (front at +0.001)
    const backing = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.494, h - 0.006, 0.012)),
      cavityMat,
    );
    backing.position.z = -0.005;
    g.add(backing);

    // Cream top/bottom trim bars extending cleanly proud of backing & slats
    const frameTop = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.496, 0.008, 0.022)),
      creamBorderMat,
    );
    frameTop.position.set(0, h / 2 - 0.004, 0.005); // [-0.006, +0.016]
    g.add(frameTop);

    const frameBot = frameTop.clone();
    frameBot.position.y = -h / 2 + 0.004;
    g.add(frameBot);

    // Tilted louver slats cleanly in front of backing (+0.004..+0.016) with zero intersection
    const slatH = ((h - 0.024) / slatCount) * 0.56;
    const slatGeo = trackGeo(new THREE.BoxGeometry(0.476, slatH, 0.009));
    const slatInst = new THREE.InstancedMesh(slatGeo, crinkleMat, slatCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < slatCount; i++) {
      const sy = -h / 2 + 0.018 + (i + 0.5) * ((h - 0.032) / slatCount);
      dummy.position.set(0, sy, 0.010);
      dummy.rotation.set(0.26, 0, 0);
      dummy.updateMatrix();
      slatInst.setMatrixAt(i, dummy.matrix);
    }
    slatInst.instanceMatrix.needsUpdate = true;
    slatInst.computeBoundingSphere();
    g.add(slatInst);

    parent.add(g);
  };

  /** Builds one H960 cabinet structural shell with authentic anti-tip front stabilizer skis */
  const buildCabinetShell = (bayIndex: number, bayX: number, subtitle: string, showBrand: boolean) => {
    const bay = new THREE.Group();
    bay.name = `H960_Bay_${bayIndex}`;
    bay.position.set(bayX, 0, 0);
    root.add(bay);

    const footH = 0.042;
    const topCapH = 0.022;
    const sideH = H960_HEIGHT - footH - topCapH; // Stops cleanly under topCap — zero roof bleed/Z-fighting!
    const bodyH = sideH - 0.118;

    // Authentic H960 front stabilizer ski rails (visible in image_ebcca795.png!)
    [-H960_BAY_W / 2 + 0.045, H960_BAY_W / 2 - 0.045].forEach((fx) => {
      const ski = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.036, footH, H960_DEPTH + 0.18)),
        cavityMat,
      );
      ski.position.set(fx, footH / 2, 0.08);
      ski.castShadow = true;
      ski.receiveShadow = true;
      bay.add(ski);
    });

    const body = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(H960_BAY_W - 0.024, bodyH, H960_DEPTH - 0.032)),
      sideDarkMat,
    );
    body.position.set(0, footH + bodyH / 2, -0.016);
    body.castShadow = true;
    body.receiveShadow = true;
    bay.add(body);

    // Outer cream/putty end panels only on bay 0 (left) and bay 3 (right), recessed behind corner rails
    if (bayIndex === 0) {
      const leftPanel = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.018, sideH, H960_DEPTH - 0.036)),
        puttyFrameMat,
      );
      leftPanel.position.set(-H960_BAY_W / 2 + 0.009, footH + sideH / 2, -0.018);
      leftPanel.castShadow = true;
      leftPanel.receiveShadow = true;
      bay.add(leftPanel);
    }
    if (bayIndex === 3) {
      const rightPanel = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.018, sideH, H960_DEPTH - 0.036)),
        puttyFrameMat,
      );
      rightPanel.position.set(H960_BAY_W / 2 - 0.009, footH + sideH / 2, -0.018);
      rightPanel.castShadow = true;
      rightPanel.receiveShadow = true;
      bay.add(rightPanel);
    }

    // Iconic front vertical putty corner rails — flush under topCap so nothing pokes through roof
    [-H960_BAY_W / 2 + 0.017, H960_BAY_W / 2 - 0.017].forEach((px) => {
      const rail = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.026, sideH, 0.036)),
        puttyFrameMat,
      );
      rail.position.set(px, footH + sideH / 2, H960_FRONT_Z - 0.018);
      rail.castShadow = true;
      rail.receiveShadow = true;
      bay.add(rail);
    });

    // Solid dark roof cap spanning strictly above all side panels, rails, and marquee frame
    const topCap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(H960_BAY_W, topCapH, H960_DEPTH)),
      sideDarkMat,
    );
    topCap.position.set(0, H960_HEIGHT - topCapH / 2, 0);
    topCap.castShadow = true;
    topCap.receiveShadow = true;
    bay.add(topCap);

    // Signature DEC crimson-magenta backlit header marquee seated cleanly beneath topCap
    const marqueeH = 0.114;
    const marqueeY = H960_HEIGHT - topCapH - marqueeH / 2;
    const marqueeTex = trackTex(createDECHeaderTexture(subtitle, maxAniso, showBrand));
    const marqueeMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: marqueeTex,
        emissiveMap: marqueeTex,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.24,
        roughness: 0.56,
        metalness: 0.04,
        envMapIntensity: 0.25,
      }),
    );
    marqueeMats.push(marqueeMat);

    const marqueeFrame = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(H960_BAY_W - 0.014, marqueeH - 0.002, 0.038)),
      cavityMat,
    );
    marqueeFrame.position.set(0, marqueeY, H960_FRONT_Z - 0.022); // Front at H960_FRONT_Z - 0.003
    bay.add(marqueeFrame);

    const marqueeFace = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(H960_BAY_W - 0.028, marqueeH - 0.014)),
      marqueeMat,
    );
    marqueeFace.position.set(0, marqueeY, H960_FRONT_Z + 0.003); // 6 mm proud of frame — zero flicker!
    bay.add(marqueeFace);

    const kick = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(H960_BAY_W - 0.04, 0.044, 0.028)),
      cavityMat,
    );
    kick.position.set(0, footH + 0.022, H960_FRONT_Z - 0.016);
    bay.add(kick);

    return bay;
  };

  // =========================================================================
  // BAY 0 (FAR LEFT): Authentic TE16 / TU10 9-Track Magnetic Tape Transport
  // (matches image_ebcca795.png far left: vertical glass door, aluminum 3-lobe
  //  reels, tape path across read/write head, vertical right button column!)
  // =========================================================================
  const te16Bay = buildCabinetShell(0, BAY_X.te16, 'MAGTAPE TE16', false);

  const te16 = new THREE.Group();
  te16.name = 'TE16_Magtape_Drive';
  te16.position.set(0, 1.32, H960_FRONT_Z - 0.016);
  te16Bay.add(te16);

  // Recessed dark transport deck
  const transportBack = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.494, 0.88, 0.045)),
    cavityMat,
  );
  transportBack.position.z = -0.025;
  te16.add(transportBack);

  // Interior brushed deck plate behind reels (authentic light metallic panel)
  const deckPlate = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.39, 0.78)),
    steelRailMat,
  );
  deckPlate.position.set(-0.036, -0.02, 0.0005);
  te16.add(deckPlate);

  // Top narrow black eyebrow status strip
  const topEyebrow = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.494, 0.056, 0.028)),
    cavityMat,
  );
  topEyebrow.position.set(0, 0.412, 0.010);
  te16.add(topEyebrow);

  // Right vertical operator control column (exact reference!)
  const ctrlColTex = trackTex(createTE16StatusTexture(maxAniso));
  const ctrlCol = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.068, 0.81, 0.022)),
    [cavityMat, cavityMat, cavityMat, cavityMat, trackMat(new THREE.MeshStandardMaterial({ map: ctrlColTex, roughness: 0.48, metalness: 0.08 })), cavityMat],
  );
  ctrlCol.position.set(0.210, -0.02, 0.012);
  te16.add(ctrlCol);

  // Authentic 3-lobe flanged 10.5" magnetic tape reels
  const flangeGeo = trackGeo(createMagtapeFlangeGeometry(0.145, 0.034));
  const packGeo = trackGeo(new THREE.CylinderGeometry(0.118, 0.118, 0.018, 32));
  packGeo.rotateX(Math.PI / 2);
  const hubRingGeo = trackGeo(new THREE.TorusGeometry(0.045, 0.005, 8, 28));
  const centerClampGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.022, 18));
  centerClampGeo.rotateX(Math.PI / 2);

  [
    { y: 0.165, mat: aluminumMat, ring: reelBlueRingMat, packR: 0.94 },
    { y: -0.155, mat: reelCreamMat, ring: darkHubMat, packR: 0.82 },
  ].forEach((cfg, idx) => {
    const reel = new THREE.Group();
    reel.name = `TE16_Reel_${idx}`;
    reel.position.set(-0.036, cfg.y, 0.012);

    // Back flange
    const backFlange = new THREE.Mesh(flangeGeo, cfg.mat);
    backFlange.position.z = -0.010;
    reel.add(backFlange);

    // Wound brown iron-oxide tape pack
    const pack = new THREE.Mesh(packGeo, magTapeMat);
    pack.scale.set(cfg.packR, cfg.packR, 1);
    reel.add(pack);

    // Front flange
    const frontFlange = new THREE.Mesh(flangeGeo, cfg.mat);
    frontFlange.position.z = 0.008;
    reel.add(frontFlange);

    // Colored reel identification ring + central tri-lock clamp
    const ring = new THREE.Mesh(hubRingGeo, cfg.ring);
    ring.position.z = 0.012;
    reel.add(ring);

    const clamp = new THREE.Mesh(centerClampGeo, aluminumMat);
    clamp.position.z = 0.008;
    reel.add(clamp);

    te16.add(reel);
    te16Reels.push(reel);
  });

  // Taut flat 1/2" magnetic tape path with precision chrome idler rollers & read/write head
  const upperReelX = -0.036;
  const upperReelY = 0.165;
  const upperPackR = 0.118 * 0.94;
  const lowerReelX = -0.036;
  const lowerReelY = -0.155;
  const lowerPackR = 0.118 * 0.82;
  const rollerX = -0.180;
  const rollerR = 0.013;
  const upperRollerY = 0.082;
  const lowerRollerY = -0.072;
  const tapeZ = 0.011;
  const tapeWidthZ = 0.0125;

  const rollerSleeveGeo = trackGeo(new THREE.CylinderGeometry(rollerR, rollerR, 0.019, 20));
  rollerSleeveGeo.rotateX(Math.PI / 2);
  const rollerCapGeo = trackGeo(new THREE.CylinderGeometry(0.0055, 0.0055, 0.022, 12));
  rollerCapGeo.rotateX(Math.PI / 2);
  [upperRollerY, lowerRollerY].forEach((ry) => {
    const roller = new THREE.Mesh(rollerSleeveGeo, aluminumMat);
    roller.position.set(rollerX, ry, tapeZ);
    te16.add(roller);
    const cap = new THREE.Mesh(rollerCapGeo, darkHubMat);
    cap.position.set(rollerX, ry, tapeZ);
    te16.add(cap);
  });

  // Read/write magnetic head assembly flush along the straight vertical tape line
  const tapeHead = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.036, 0.044, 0.021)),
    aluminumMat,
  );
  tapeHead.position.set(rollerX - rollerR + 0.018, 0.005, tapeZ);
  te16.add(tapeHead);
  const headFace = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.006, 0.034, 0.015)),
    darkHubMat,
  );
  headFace.position.set(rollerX - rollerR + 0.002, 0.005, tapeZ);
  te16.add(headFace);

  // Exact tangent straight flat tape segments: upper pack -> upper roller -> vertical across head -> lower roller -> lower pack
  const tUpper = computeOuterTangent2D(upperReelX, upperReelY, upperPackR, rollerX, upperRollerY, rollerR, -1);
  const tLower = computeOuterTangent2D(rollerX, lowerRollerY, rollerR, lowerReelX, lowerReelY, lowerPackR, -1);
  const vertLeftX = rollerX - rollerR;

  te16.add(createFlatTapeSegment(tUpper.p1, tUpper.p2, tapeZ, tapeWidthZ, 0.0018, magTapeMat, trackGeo));
  te16.add(
    createFlatTapeSegment(
      [vertLeftX, upperRollerY],
      [vertLeftX, lowerRollerY],
      tapeZ,
      tapeWidthZ,
      0.0018,
      magTapeMat,
      trackGeo,
    ),
  );
  te16.add(createFlatTapeSegment(tLower.p1, tLower.p2, tapeZ, tapeWidthZ, 0.0018, magTapeMat, trackGeo));

  // Partial wrap bands tightly hugging each chrome idler roller (exact XY angles after geo.rotateX)
  const normAngle2Pi = (a: number) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

  const upperStart = normAngle2Pi(tUpper.normalAngle);
  const upperWrapGeo = trackGeo(
    new THREE.CylinderGeometry(
      rollerR + 0.0011,
      rollerR + 0.0011,
      tapeWidthZ,
      12,
      1,
      true,
      upperStart + Math.PI / 2,
      Math.max(0.05, Math.PI - upperStart),
    ),
  );
  upperWrapGeo.rotateX(Math.PI / 2);
  const upperWrap = new THREE.Mesh(upperWrapGeo, magTapeMat);
  upperWrap.position.set(rollerX, upperRollerY, tapeZ);
  te16.add(upperWrap);

  const lowerEnd = normAngle2Pi(tLower.normalAngle);
  const lowerWrapGeo = trackGeo(
    new THREE.CylinderGeometry(
      rollerR + 0.0011,
      rollerR + 0.0011,
      tapeWidthZ,
      12,
      1,
      true,
      Math.PI + Math.PI / 2,
      Math.max(0.05, lowerEnd - Math.PI),
    ),
  );
  lowerWrapGeo.rotateX(Math.PI / 2);
  const lowerWrap = new THREE.Mesh(lowerWrapGeo, magTapeMat);
  lowerWrap.position.set(rollerX, lowerRollerY, tapeZ);
  te16.add(lowerWrap);

  // Brushed vertical door frame mullions surrounding the tinted glass
  const glassFrameLeft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.016, 0.81, 0.024)), aluminumMat);
  glassFrameLeft.position.set(-0.236, -0.02, 0.016);
  te16.add(glassFrameLeft);
  const glassFrameRight = glassFrameLeft.clone();
  glassFrameRight.position.x = 0.168;
  te16.add(glassFrameRight);

  const te16Glass = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.394, 0.795)),
    smokedGlassMat,
  );
  te16Glass.position.set(-0.034, -0.02, 0.024);
  te16Glass.renderOrder = 2;
  te16.add(te16Glass);

  // Lower tall solid matte-charcoal cabinet panel (exact match to image_ebcca795.png!)
  const te16LowerDoor = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.494, 0.79, 0.024)),
    crinkleMat,
  );
  te16LowerDoor.position.set(0, 0.48, H960_FRONT_Z - 0.010);
  te16LowerDoor.receiveShadow = true;
  te16Bay.add(te16LowerDoor);

  // =========================================================================
  // BAY 1 (CENTER-LEFT): Authentic TU56 Dual DECtape + Dual RK05 DECpacks
  // (matches image_5f136d3a.png & image_9ca7cb73.png!)
  // =========================================================================
  const storageBay = buildCabinetShell(1, BAY_X.storage, 'DECTAPE & RK05', false);

  addBlankPanel(storageBay, 1.56, 0.39);

  // Rebuilt Authentic TU56 Dual DECtape (Drives 5 & 6)
  const tu56 = new THREE.Group();
  tu56.name = 'TU56_Dual_DECtape';
  tu56.position.set(0, 1.18, H960_FRONT_Z - 0.010);
  storageBay.add(tu56);

  const tuOuter = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.494, 0.315, 0.024)),
    puttyFrameMat,
  );
  tu56.add(tuOuter);

  const tuFace = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.474, 0.295, 0.026)),
    crinkleMat,
  );
  tuFace.position.z = 0.002;
  tu56.add(tuFace);

  // Upper twin switch bezel strip (well clear of tuFace front at z=0.015)
  const tuHeaderTex = trackTex(createTU56HeaderTexture(maxAniso));
  const tuHeader = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.464, 0.070)),
    trackMat(new THREE.MeshStandardMaterial({ map: tuHeaderTex, roughness: 0.62, metalness: 0.04, envMapIntensity: 0.25 })),
  );
  tuHeader.position.set(0, 0.104, 0.019);
  tu56.add(tuHeader);

  // Small 3D black horizontal rocker switches on TU56 switch bar (3 per drive)
  const rockerGeo = trackGeo(new THREE.BoxGeometry(0.018, 0.011, 0.010));
  [-0.18, -0.118, -0.056, 0.056, 0.118, 0.18].forEach((rx) => {
    const rocker = new THREE.Mesh(rockerGeo, darkHubMat);
    rocker.position.set(rx, 0.104, 0.023);
    tu56.add(rocker);
  });

  // Authentic TU56 molded black semicircular tape guide cheeks flanking central white flipper head block
  // (exact match to image_5f136d3a.png — NO front silver cylindrical rollers!)
  const makeGuideCheekGeo = (side: -1 | 1): THREE.ExtrudeGeometry => {
    const r = 0.046;
    const innerX = side * 0.010;
    const baseY = -0.002;
    const s = new THREE.Shape();
    s.moveTo(innerX, baseY);
    if (side === -1) {
      s.lineTo(innerX - r, baseY);
      s.absarc(innerX, baseY, r, Math.PI, Math.PI / 2, true);
    } else {
      s.lineTo(innerX + r, baseY);
      s.absarc(innerX, baseY, r, 0, Math.PI / 2, false);
    }
    s.closePath();
    return trackGeo(
      new THREE.ExtrudeGeometry(s, {
        depth: 0.010,
        bevelEnabled: true,
        bevelThickness: 0.0014,
        bevelSize: 0.001,
        bevelSegments: 2,
        curveSegments: 20,
      }),
    );
  };
  const leftCheekGeo = makeGuideCheekGeo(-1);
  const rightCheekGeo = makeGuideCheekGeo(1);

  [-0.118, 0.118].forEach((dx) => {
    // Pair of matte-black semicircular tape guides split by the central head slot
    const leftShoe = new THREE.Mesh(leftCheekGeo, darkHubMat);
    leftShoe.position.set(dx, 0, 0.0155);
    tu56.add(leftShoe);

    const rightShoe = new THREE.Mesh(rightCheekGeo, darkHubMat);
    rightShoe.position.set(dx, 0, 0.0155);
    tu56.add(rightShoe);

    // Central dark magnetic head housing & iconic protruding white vertical flipper door
    const headBase = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.022, 0.052, 0.014)),
      cavityMat,
    );
    headBase.position.set(dx, 0.022, 0.018);
    tu56.add(headBase);

    const headFlipper = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.018, 0.044, 0.020)),
      reelCreamMat,
    );
    headFlipper.position.set(dx, 0.022, 0.023);
    tu56.add(headFlipper);

    // Taut flat DECtape runs rising straight off each reel into the outer underside of its semicircular black guide
    const lReelX = dx - 0.056;
    const rReelX = dx + 0.056;
    const reelY = -0.056;
    const tapeZ = 0.020;

    // Straight tangent runs from each reel pack directly into the lower lip of the semicircular guide
    tu56.add(
      createFlatTapeSegment(
        [lReelX - 0.015, reelY + 0.008],
        [dx - 0.054, -0.002],
        tapeZ,
        0.009,
        0.0014,
        magTapeMat,
        trackGeo,
      ),
    );
    tu56.add(
      createFlatTapeSegment(
        [rReelX + 0.031, reelY + 0.014],
        [dx + 0.054, -0.002],
        tapeZ,
        0.009,
        0.0014,
        magTapeMat,
        trackGeo,
      ),
    );
  });

  // Authentic TU56 6-spoke reels: dark empty take-up hubs on left, cream/tan loaded reels on right!
  const tuRimGeo = trackGeo(new THREE.TorusGeometry(0.039, 0.006, 8, 24));
  const tuPackGeo = trackGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.012, 20));
  tuPackGeo.rotateX(Math.PI / 2);
  const tuHubGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.018, 12));
  tuHubGeo.rotateX(Math.PI / 2);
  const tuSpokeGeo = trackGeo(new THREE.BoxGeometry(0.0038, 0.072, 0.005));

  [
    { x: -0.174, loaded: false, rimMat: darkHubMat },
    { x: -0.062, loaded: true, rimMat: reelCreamMat },
    { x: 0.062, loaded: false, rimMat: darkHubMat },
    { x: 0.174, loaded: true, rimMat: creamBorderMat },
  ].forEach((cfg, idx) => {
    const reel = new THREE.Group();
    reel.name = `TU56_Reel_${idx}`;
    reel.position.set(cfg.x, -0.056, 0.022);

    reel.add(new THREE.Mesh(tuRimGeo, cfg.rimMat));
    if (cfg.loaded) {
      const pack = new THREE.Mesh(tuPackGeo, magTapeMat);
      pack.position.z = -0.003;
      reel.add(pack);
    }
    const hub = new THREE.Mesh(tuHubGeo, aluminumMat);
    hub.position.z = 0.002;
    reel.add(hub);

    // 6-spoke star core (dark molded plastic matching photo!)
    for (let s = 0; s < 3; s++) {
      const sp = new THREE.Mesh(tuSpokeGeo, darkHubMat);
      sp.position.z = 0.004;
      sp.rotation.z = (s * Math.PI) / 3;
      reel.add(sp);
    }

    tu56.add(reel);
    tu56Reels.push(reel);
  });

  // Two Authentic RK05 DECpack Removable Disk Cartridge Drives (matches image_9ca7cb73.png!)
  [0, 1].forEach((unitIdx) => {
    const rk = new THREE.Group();
    rk.name = `RK05_Drive_${unitIdx}`;
    rk.position.set(0, unitIdx === 0 ? 0.855 : 0.545, H960_FRONT_Z - 0.008);
    storageBay.add(rk);

    // Crisp outer aluminum/cream surround bezel
    const outer = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.494, 0.285, 0.026)),
      aluminumMat,
    );
    rk.add(outer);

    const innerBody = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.478, 0.269, 0.028)),
      cavityMat,
    );
    innerBody.position.z = 0.002;
    rk.add(innerBody);

    // Smoked horizontal cartridge window showing disk pack platter edge inside
    const platter = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.145, 0.145, 0.022, 24)),
      reelCreamMat,
    );
    platter.position.set(0, 0.056, -0.025);
    rk.add(platter);

    const winGlass = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.448, 0.112)),
      smokedGlassMat,
    );
    winGlass.position.set(0, 0.062, 0.017);
    winGlass.renderOrder = 2;
    rk.add(winGlass);

    // Lower `decpack` control faceplate decal (with horizontal chrome/black grille!)
    const rkTex = trackTex(createRK05LabelTexture(unitIdx, maxAniso));
    const rkLabel = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.460, 0.118)),
      trackMat(new THREE.MeshStandardMaterial({ map: rkTex, roughness: 0.52, metalness: 0.06 })),
    );
    rkLabel.position.set(0, -0.066, 0.019);
    rk.add(rkLabel);

    // Two authentic vertical sculpted cream/grey door-release latch handles!
    [0.036, 0.062].forEach((lx) => {
      const latch = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.018, 0.044, 0.014)),
        puttyFrameMat,
      );
      latch.position.set(lx, -0.042, 0.022);
      rk.add(latch);
    });

    // Softly illuminated amber RDY lamp square (realistic backlit translucent switch)
    const rdyMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf2c256,
        emissive: 0xe6941a,
        emissiveIntensity: 0.68,
        roughness: 0.52,
        envMapIntensity: 0.28,
      }),
    );
    indicatorMats.push(rdyMat);
    indicatorEntries.push({ mat: rdyMat, onIntensity: 0.68 });
    const rdyLamp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.016, 0.005)), rdyMat);
    rdyLamp.position.set(0.130, -0.034, 0.020);
    rk.add(rdyLamp);
  });

  addBlankPanel(storageBay, 0.235, 0.28);

  // =========================================================================
  // BAY 2 (CENTER-RIGHT): HERO PDP-11/70 CPU BAY (Flush Detachable Panel!)
  // =========================================================================
  const cpuBay = buildCabinetShell(2, BAY_X.cpu, 'PDP-11/70 CPU', true);

  addBlankPanel(cpuBay, 1.56, 0.39);
  addLouverPanel(cpuBay, 1.24, 0.21, 9);

  // Recessed interior bay cavity aligned directly at world PANEL_MOUNT_POS
  const mountBay = new THREE.Group();
  mountBay.name = 'Panel_Mount_Cavity';
  mountBay.position.set(0, PANEL_MOUNT_POS.y, PANEL_MOUNT_POS.z);
  cpuBay.add(mountBay);

  const cavityBack = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(PANEL_OUTER_W - 0.004, PANEL_OUTER_H + 0.004, 0.012)),
    cavityMat,
  );
  cavityBack.position.set(0, 0, -0.128);
  mountBay.add(cavityBack);

  [-0.228, 0.228].forEach((rx) => {
    const rail = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.018, PANEL_OUTER_H, 0.095)),
      steelRailMat,
    );
    rail.position.set(rx, 0, -0.068);
    mountBay.add(rail);
  });

  [-0.105, 0.095].forEach((cx) => {
    const ribbon = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.056, 0.145, 0.004)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x6f7680, roughness: 0.72, metalness: 0.08 })),
    );
    ribbon.position.set(cx, -0.03, -0.098);
    ribbon.rotation.x = 0.14;
    mountBay.add(ribbon);
  });

  addBlankPanel(cpuBay, 0.54, 0.34);
  addLouverPanel(cpuBay, 0.225, 0.26, 11);

  // =========================================================================
  // BAY 3 (FAR RIGHT): Dedicated 3× RL02 Removable Disk Cartridge Rack!
  // (matches image_5f136d3a.png & image_31a2789c.png putty-cream front bezels!)
  // =========================================================================
  const rl02Bay = buildCabinetShell(3, BAY_X.rl02, 'RL02 DISK ARRAY', false);

  addBlankPanel(rl02Bay, 1.60, 0.31);

  const rl02Tex = trackTex(createRL02FaceTexture(maxAniso));
  const rl02FrontMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: rl02Tex,
      bumpMap: matteGrain,
      bumpScale: 0.0005,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.26,
    }),
  );

  // 3 stacked authentic RL02 cartridge drives (top load drawer styling!)
  [1.24, 0.90, 0.56].forEach((ry, idx) => {
    const drive = new THREE.Group();
    drive.name = `RL02_Drive_${idx}`;
    drive.position.set(0, ry, H960_FRONT_Z - 0.008);
    rl02Bay.add(drive);

    // Main putty-cream rectangular front cover (flush vertical face matching ref!)
    const housing = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.494, 0.305, 0.028)),
      [puttyFrameMat, puttyFrameMat, puttyFrameMat, puttyFrameMat, rl02FrontMat, puttyFrameMat],
    );
    housing.castShadow = true;
    housing.receiveShadow = true;
    drive.add(housing);

    // Iconic wide recessed horizontal drawer handle groove near bottom edge
    const groove = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.454, 0.028, 0.014)),
      cavityMat,
    );
    groove.position.set(0, -0.098, 0.011);
    drive.add(groove);

    // Iconic 4-button illuminated status cluster (yellow LOAD, white READY, red FAULT, yellow PROT)
    const btns = [
      { col: 0xe6b83c, em: 0xd99f1c, lit: idx === 0 }, // LOAD
      { col: 0xebe6d8, em: 0xffe9b0, lit: true }, // READY
      { col: 0xc92c3e, em: 0xc92c3e, lit: idx === 1 }, // FAULT / ACTIVE
      { col: 0xe6b83c, em: 0xffa822, lit: idx === 0 }, // PROT
    ];
    btns.forEach((b, bi) => {
      const litIntensity = 0.56;
      const bm = trackMat(
        new THREE.MeshStandardMaterial({
          color: b.col,
          emissive: b.em,
          emissiveIntensity: b.lit ? litIntensity : 0.02,
          roughness: 0.58,
          envMapIntensity: 0.28,
        }),
      );
      if (b.lit) {
        indicatorMats.push(bm);
        indicatorEntries.push({ mat: bm, onIntensity: litIntensity });
      }
      const btn = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.022, 0.026, 0.008)),
        bm,
      );
      btn.position.set(0.104 + bi * 0.027, 0.002, 0.016);
      drive.add(btn);
    });
  });

  addBlankPanel(rl02Bay, 0.24, 0.29);

  // --- Subtle Peripheral Motion ---
  let tapeClock = 0;
  const stepPeripherals = (dt: number, powered: boolean, running: boolean) => {
    if (!powered) return;
    tapeClock += dt;
    const speed = running ? 1.0 : 0.08;

    tu56Reels[0].rotation.z += dt * 0.45 * speed;
    tu56Reels[1].rotation.z -= dt * 0.42 * speed;
    tu56Reels[2].rotation.z += dt * Math.sin(tapeClock * 0.75) * 0.50 * speed;
    tu56Reels[3].rotation.z += dt * Math.sin(tapeClock * 0.75) * 0.48 * speed;

    const shuttle = Math.sin(tapeClock * 0.52) * 0.62 * speed;
    te16Reels[0].rotation.z += dt * shuttle;
    te16Reels[1].rotation.z += dt * shuttle * 0.94;
  };

  const setPoweredVisual = (powered: boolean) => {
    marqueeMats.forEach((m) => {
      m.emissiveIntensity = powered ? 0.24 : 0.02;
    });
    indicatorEntries.forEach(({ mat, onIntensity }) => {
      mat.emissiveIntensity = powered ? onIntensity : 0.02;
    });
  };

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  };

  return {
    root,
    tu56Reels,
    te16Reels,
    marqueeMats,
    indicatorMats,
    stepPeripherals,
    setPoweredVisual,
    dispose,
  };
}
