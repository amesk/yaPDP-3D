import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  createContactShadowTexture,
  createCrinkleTextures,
  createDECHeaderTexture,
  createMatteGrainBumpTexture,
  createPTR11FaceTexture,
  createRA81FaceTexture,
  createRK05LabelTexture,
  createRL02FaceTexture,
  createRP06ControlTexture,
  createTE16EyebrowTexture,
  createTE16StatusTexture,
  createTU56HeaderTexture,
} from './panelTextures';
import { PANEL_OUTER_H, PANEL_OUTER_W } from './panelGeometry';
import { RP06_FOOTPRINT, RP06_RACKS } from '../scene/roomLayout';

export const H960_BAY_W = 0.56;
export const H960_HEIGHT = 1.94;
export const H960_DEPTH = 0.76;
export const H960_FRONT_Z = H960_DEPTH / 2; // +0.38 m

/** Bay X centers for the 5-bay H960 suite: TE16 | TU56+RK05 | CPU+Panel | 3×RL02 | PTR11+RA81 */
export const BAY_X = {
  te16: -H960_BAY_W * 1.5, // -0.84
  storage: -H960_BAY_W * 0.5, // -0.28
  cpu: H960_BAY_W * 0.5, // +0.28
  rl02: H960_BAY_W * 1.5, // +0.84
  aux: H960_BAY_W * 2.5, // +1.40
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
    depth: 0.003,
    bevelEnabled: false,
    curveSegments: 24,
  });
}

/** Shared soft radial glow texture tinted per illuminated peripheral pushbutton. */
function createButtonHaloTexture(): THREE.CanvasTexture {
  const size = 96;
  const half = size / 2;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.28, 'rgba(255, 255, 255, 0.56)');
  grad.addColorStop(0.62, 'rgba(255, 255, 255, 0.14)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Generates paired diffuse and emissive textures for a raised 3D illuminated
 * DEC pushbutton cap so legends stay crisp while lit caps genuinely glow.
 */
function createBacklitButtonTextures(
  label: string,
  baseHex: string,
  litGlowHex: string,
  textHex: string,
  maxAniso: number,
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const w = 128;
  const h = 96;
  const make = (isEmissive: boolean) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;

    if (isEmissive) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      // Brighter warm bulb hotspot near the center of the translucent diffuser lens.
      const grad = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w * 0.58);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.45, litGlowHex);
      grad.addColorStop(1, 'rgba(0,0,0,0.45)');
      ctx.fillStyle = grad;
      ctx.fillRect(4, 4, w - 8, h - 8);
      // Subtle translucent glow through the border; keep legend text darker for contrast.
      ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    } else {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      // Molded lens rim bevel highlight.
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 5;
      ctx.strokeRect(4, 4, w - 8, h - 8);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.lineWidth = 3;
      ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
      ctx.fillStyle = textHex;
    }

    const lines = label.split('\n');
    const fontSize = label.length > 5 && lines.length === 1 ? 20 : lines.length > 1 ? 20 : 26;
    ctx.font = `700 ${fontSize}px "IBM Plex Mono", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (lines.length === 1) {
      ctx.fillText(lines[0], w / 2, h / 2 + 1);
    } else {
      ctx.fillText(lines[0], w / 2, h / 2 - 12);
      ctx.fillText(lines[1], w / 2, h / 2 + 13);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    return tex;
  };
  return { map: make(false), emissiveMap: make(true) };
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

  const buttonHaloTex = trackTex(createButtonHaloTexture());
  const haloGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const noopRaycast = () => {};

  const indicatorMats: THREE.MeshStandardMaterial[] = [];
  const indicatorEntries: {
    mat: THREE.MeshStandardMaterial;
    onIntensity: number;
    haloMat?: THREE.MeshBasicMaterial;
    haloOpacity?: number;
  }[] = [];
  const activityButtons: {
    mat: THREE.MeshStandardMaterial;
    haloMat: THREE.MeshBasicMaterial;
    baseIntensity: number;
    baseHaloOpacity: number;
    kind: 'rd' | 'wt';
    phase: number;
  }[] = [];
  const marqueeMats: THREE.MeshStandardMaterial[] = [];
  const tu56Reels: THREE.Group[] = [];
  const te16Reels: THREE.Group[] = [];
  const te16VacLoops: THREE.Group[] = [];
  const ptr11Reels: THREE.Group[] = [];
  const rp06Packs: THREE.Group[] = [];

  /**
   * Builds a raised 3D backlit DEC pushbutton with a crisp legend face,
   * dark recessed bezel frame, tone-mapped internal glow, and additive halo.
   */
  const addBacklitButton = (opts: {
    parent: THREE.Group;
    x: number;
    y: number;
    z: number;
    w: number;
    h: number;
    depth?: number;
    label: string;
    baseHex: string;
    glowHex: string;
    textHex: string;
    lit: boolean;
    emissiveIntensity?: number;
    haloOpacity?: number;
    haloScale?: number;
    activity?: { kind: 'rd' | 'wt'; phase: number };
  }) => {
    const depth = opts.depth ?? 0.008;
    const { map, emissiveMap } = createBacklitButtonTextures(
      opts.label,
      opts.baseHex,
      opts.glowHex,
      opts.textHex,
      maxAniso,
    );
    trackTex(map);
    trackTex(emissiveMap);

    // Thin dark molded socket frame behind the pushbutton cap.
    const collar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(opts.w + 0.003, opts.h + 0.003, depth * 0.65)),
      darkHubMat,
    );
    collar.position.set(opts.x, opts.y, opts.z - depth * 0.28);
    opts.parent.add(collar);

    const onIntensity = opts.emissiveIntensity ?? 1.45;
    const sideMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(opts.baseHex),
        emissive: new THREE.Color(opts.glowHex),
        emissiveIntensity: opts.lit ? onIntensity * 0.42 : 0,
        roughness: 0.36,
        metalness: 0.04,
        toneMapped: false,
      }),
    );
    const frontMat = trackMat(
      new THREE.MeshStandardMaterial({
        map,
        emissiveMap,
        emissive: new THREE.Color(opts.glowHex),
        emissiveIntensity: opts.lit ? onIntensity : 0,
        roughness: 0.28,
        metalness: 0.02,
        envMapIntensity: 0.35,
        toneMapped: false,
      }),
    );

    const cap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(opts.w, opts.h, depth)),
      [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat],
    );
    cap.position.set(opts.x, opts.y, opts.z);
    opts.parent.add(cap);

    const haloOp = opts.haloOpacity ?? 0.5;
    const haloScale = opts.haloScale ?? 2.35;
    const haloMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: buttonHaloTex,
        color: new THREE.Color(opts.glowHex),
        transparent: true,
        opacity: opts.lit ? haloOp : 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.set(opts.x, opts.y, opts.z + depth * 0.5 + 0.0012);
    halo.scale.set(opts.w * haloScale, opts.h * haloScale, 1);
    halo.renderOrder = 3;
    halo.raycast = noopRaycast;
    opts.parent.add(halo);

    if (opts.lit) {
      indicatorMats.push(frontMat);
      indicatorEntries.push({ mat: frontMat, onIntensity, haloMat, haloOpacity: haloOp });
      indicatorEntries.push({ mat: sideMat, onIntensity: onIntensity * 0.42 });
    }
    if (opts.activity) {
      activityButtons.push({
        mat: frontMat,
        haloMat,
        baseIntensity: onIntensity,
        baseHaloOpacity: haloOp,
        kind: opts.activity.kind,
        phase: opts.activity.phase,
      });
    }
  };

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
  const buildCabinetShell = (
    bayIndex: number,
    bayX: number,
    subtitle: string,
    showBrand: boolean,
    aperture?: { yMin: number; yMax: number; cavityDepth: number },
  ) => {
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

    const bodyW = H960_BAY_W - 0.024;
    const bodyD = H960_DEPTH - 0.032;
    const bodyZ = -0.016;
    const bodyFrontZ = bodyZ + bodyD / 2; // +0.348
    const bodyBackZ = bodyZ - bodyD / 2; // -0.380
    const bodyTopY = footH + bodyH;

    if (!aperture) {
      const body = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(bodyW, bodyH, bodyD)),
        sideDarkMat,
      );
      body.position.set(0, footH + bodyH / 2, bodyZ);
      body.castShadow = true;
      body.receiveShadow = true;
      bay.add(body);
    } else {
      // Split Bay 2 cabinet body around a genuine open recessed CPU drawer cavity
      const upperH = bodyTopY - aperture.yMax;
      if (upperH > 0.001) {
        const upperBody = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(bodyW, upperH, bodyD)),
          sideDarkMat,
        );
        upperBody.position.set(0, aperture.yMax + upperH / 2, bodyZ);
        upperBody.castShadow = true;
        upperBody.receiveShadow = true;
        bay.add(upperBody);
      }

      const lowerH = aperture.yMin - footH;
      if (lowerH > 0.001) {
        const lowerBody = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(bodyW, lowerH, bodyD)),
          sideDarkMat,
        );
        lowerBody.position.set(0, footH + lowerH / 2, bodyZ);
        lowerBody.castShadow = true;
        lowerBody.receiveShadow = true;
        bay.add(lowerBody);
      }

      const apH = aperture.yMax - aperture.yMin;
      const apMidY = (aperture.yMin + aperture.yMax) / 2;
      const cavBackZ = bodyFrontZ - aperture.cavityDepth;
      const rearD = cavBackZ - bodyBackZ;
      if (rearD > 0.001) {
        const rearBlock = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(bodyW, apH, rearD)),
          sideDarkMat,
        );
        rearBlock.position.set(0, apMidY, bodyBackZ + rearD / 2);
        rearBlock.castShadow = true;
        rearBlock.receiveShadow = true;
        bay.add(rearBlock);
      }

      // Recessed inner side walls sealing the open bay cavity on left & right
      const wallT = 0.020;
      [-bodyW / 2 + wallT / 2, bodyW / 2 - wallT / 2].forEach((wx) => {
        const sideWall = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(wallT, apH, aperture.cavityDepth)),
          cavityMat,
        );
        sideWall.position.set(wx, apMidY, cavBackZ + aperture.cavityDepth / 2);
        sideWall.receiveShadow = true;
        bay.add(sideWall);
      });
    }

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
    if (bayIndex === 4) {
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
  // BAY 0 (FAR LEFT): Authentic TE16 9-Track Magnetic Tape Transport
  // Zero-coplanar recessed deck, flanged 10.5" reels clear of smoked glass,
  // head shield + capstan path, top eyebrow badge, and dual vacuum columns.
  // =========================================================================
  const te16Bay = buildCabinetShell(0, BAY_X.te16, 'MAGTAPE TE16', false);

  const te16 = new THREE.Group();
  te16.name = 'TE16_Magtape_Drive';
  te16.position.set(0, 1.32, H960_FRONT_Z - 0.016); // local z=-0.016 hits cabinet body front
  te16Bay.add(te16);

  // Interior brushed deck plate (z ∈ [-0.012, -0.008], 4 mm proud of body front)
  const deckPlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.410, 0.800, 0.004)),
    steelRailMat,
  );
  deckPlate.position.set(-0.034, -0.018, -0.010);
  te16.add(deckPlate);

  // Subtle recessed dark interior perimeter walls closing the transport chamber
  // (x ∈ [-0.239, +0.171], y ∈ [-0.418, +0.382], z ∈ [-0.012, +0.025])
  const cavWallDepth = 0.037;
  const cavWallZ = -0.012 + cavWallDepth / 2;
  const cavSideGeo = trackGeo(new THREE.BoxGeometry(0.010, 0.800, cavWallDepth));
  const cavLeftWall = new THREE.Mesh(cavSideGeo, cavityMat);
  cavLeftWall.position.set(-0.244, -0.018, cavWallZ);
  te16.add(cavLeftWall);
  const cavRightWall = new THREE.Mesh(cavSideGeo, cavityMat);
  cavRightWall.position.set(0.171, -0.018, cavWallZ);
  te16.add(cavRightWall);
  const cavHorizGeo = trackGeo(new THREE.BoxGeometry(0.425, 0.010, cavWallDepth));
  const cavTopWall = new THREE.Mesh(cavHorizGeo, cavityMat);
  cavTopWall.position.set(-0.0365, 0.377, cavWallZ);
  te16.add(cavTopWall);
  const cavBotWall = new THREE.Mesh(cavHorizGeo, cavityMat);
  cavBotWall.position.set(-0.0365, -0.413, cavWallZ);
  te16.add(cavBotWall);

  // Two dark recessed vacuum throat slots in the floor of the upper transport deck
  const throatGeo = trackGeo(new THREE.BoxGeometry(0.072, 0.012, 0.020));
  [-0.115, 0.075].forEach((tx) => {
    const throat = new THREE.Mesh(throatGeo, darkHubMat);
    throat.position.set(tx, -0.402, 0.005);
    te16.add(throat);
  });

  // Top narrow graphite eyebrow status strip with DEC `digital TE16` badge
  // (y ∈ [0.384, 0.442], z ∈ [0.000, 0.028]; decal at z = +0.030, well clear of glass)
  const topEyebrow = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.498, 0.058, 0.028)),
    cavityMat,
  );
  topEyebrow.position.set(0, 0.413, 0.014);
  te16.add(topEyebrow);

  const eyebrowTex = trackTex(createTE16EyebrowTexture(maxAniso));
  const eyebrowDecal = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.488, 0.048)),
    trackMat(new THREE.MeshStandardMaterial({ map: eyebrowTex, roughness: 0.56, metalness: 0.06, envMapIntensity: 0.25 })),
  );
  eyebrowDecal.position.set(0, 0.413, 0.030);
  te16.add(eyebrowDecal);

  // Right vertical operator control column (clean 4 mm gap below eyebrow, 5 mm clear of door stile)
  // x ∈ [0.176, 0.248], y ∈ [-0.418, +0.380], z ∈ [0.002, +0.024]
  const ctrlCol = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.072, 0.798, 0.022)),
    cavityMat,
  );
  ctrlCol.position.set(0.212, -0.019, 0.013);
  te16.add(ctrlCol);

  const ctrlColTex = trackTex(createTE16StatusTexture(maxAniso));
  const ctrlFace = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.068, 0.792)),
    trackMat(new THREE.MeshStandardMaterial({ map: ctrlColTex, roughness: 0.52, metalness: 0.08, envMapIntensity: 0.24 })),
  );
  ctrlFace.position.set(0.212, -0.019, 0.0255);
  te16.add(ctrlFace);

  const te16Buttons: ReadonlyArray<{
    lbl: string;
    baseHex: string;
    glowHex: string;
    textHex: string;
    lit: boolean;
    emissive?: number;
    halo?: number;
  }> = [
    { lbl: 'PWR', baseHex: '#d43f48', glowHex: '#ff303c', textHex: '#ffffff', lit: true, emissive: 1.55, halo: 0.56 },
    { lbl: 'LOAD', baseHex: '#c8c4b8', glowHex: '#ffecc0', textHex: '#18181b', lit: false },
    { lbl: 'ON\nLINE', baseHex: '#3c78c8', glowHex: '#4a98ff', textHex: '#ffffff', lit: true, emissive: 1.45, halo: 0.5 },
    { lbl: 'WRT\nEN', baseHex: '#e0b03a', glowHex: '#ffb824', textHex: '#18181b', lit: true, emissive: 1.38, halo: 0.46 },
    { lbl: 'REW', baseHex: '#c8c4b8', glowHex: '#ffecc0', textHex: '#18181b', lit: false },
    { lbl: 'UNLD', baseHex: '#c8c4b8', glowHex: '#ffecc0', textHex: '#18181b', lit: false },
    { lbl: '800', baseHex: '#3c78c8', glowHex: '#4890ff', textHex: '#ffffff', lit: true, emissive: 1.28, halo: 0.42 },
    { lbl: '1600', baseHex: '#c8c4b8', glowHex: '#ffecc0', textHex: '#18181b', lit: false },
  ];
  te16Buttons.forEach((b, idx) => {
    const cy = 70 + idx * 84;
    const by = -0.019 + (0.5 - cy / 768) * 0.792;
    addBacklitButton({
      parent: te16,
      x: 0.212,
      y: by,
      z: 0.0302, // back at 0.02595, clean clearance in front of ctrlFace (0.0255)
      w: (72 / 128) * 0.068,
      h: (52 / 768) * 0.792,
      depth: 0.0085,
      label: b.lbl,
      baseHex: b.baseHex,
      glowHex: b.glowHex,
      textHex: b.textHex,
      lit: b.lit,
      emissiveIntensity: b.emissive,
      haloOpacity: b.halo,
      haloScale: 2.2,
    });
  });

  // Authentic 10.5" flanged 9-track magnetic tape reels stacked cleanly inside the recess
  // Reel center at z = +0.006; glass sits at z = +0.030 (6 mm clear of outermost ring!)
  const upperReelX = 0.004;
  const upperReelY = 0.168;
  const lowerReelX = 0.004;
  const lowerReelY = -0.152;
  const reelZ = 0.006;

  const flangeGeo = trackGeo(createMagtapeFlangeGeometry(0.145, 0.034)); // depth 0.003
  const packGeo = trackGeo(new THREE.CylinderGeometry(0.118, 0.118, 0.0125, 36));
  packGeo.rotateX(Math.PI / 2);
  const hubRingGeo = trackGeo(new THREE.TorusGeometry(0.044, 0.0035, 10, 28));
  const centerClampGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.032, 0.006, 20));
  centerClampGeo.rotateX(Math.PI / 2);
  const spindleCapGeo = trackGeo(new THREE.CylinderGeometry(0.010, 0.010, 0.003, 12));
  spindleCapGeo.rotateX(Math.PI / 2);
  const spindleBossGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.032, 0.004, 18));
  spindleBossGeo.rotateX(Math.PI / 2);

  [
    { y: upperReelY, mat: aluminumMat, ring: reelBlueRingMat, packR: 0.94 },
    { y: lowerReelY, mat: reelCreamMat, ring: darkHubMat, packR: 0.80 },
  ].forEach((cfg, idx) => {
    // Stationary mounting spindle boss bridging deckPlate (-0.008) to backFlange (-0.0045)
    const boss = new THREE.Mesh(spindleBossGeo, darkHubMat);
    boss.position.set(upperReelX, cfg.y, -0.0065);
    te16.add(boss);

    const reel = new THREE.Group();
    reel.name = `TE16_Reel_${idx}`;
    reel.position.set(upperReelX, cfg.y, reelZ);

    // Back flange: reel z ∈ [-0.0105, -0.0075] (1.25 mm clear of tape pack)
    const backFlange = new THREE.Mesh(flangeGeo, cfg.mat);
    backFlange.position.z = -0.0105;
    reel.add(backFlange);

    // Wound brown iron-oxide tape pack: reel z ∈ [-0.00625, +0.00625]
    const pack = new THREE.Mesh(packGeo, magTapeMat);
    pack.scale.set(cfg.packR, cfg.packR, 1);
    reel.add(pack);

    // Front flange: reel z ∈ [+0.0075, +0.0105] (1.25 mm clear of pack)
    const frontFlange = new THREE.Mesh(flangeGeo, cfg.mat);
    frontFlange.position.z = 0.0075;
    reel.add(frontFlange);

    // Colored reel identification ring: reel z ∈ [+0.0110, +0.0180] (6 mm behind glass)
    const ring = new THREE.Mesh(hubRingGeo, cfg.ring);
    ring.position.z = 0.0145;
    reel.add(ring);

    // Central tri-lock clamp & spindle cap: reel z ∈ [+0.0110, +0.0200] (4 mm behind glass)
    const clamp = new THREE.Mesh(centerClampGeo, aluminumMat);
    clamp.position.z = 0.014;
    reel.add(clamp);

    const cap = new THREE.Mesh(spindleCapGeo, darkHubMat);
    cap.position.z = 0.0185;
    reel.add(cap);

    te16.add(reel);
    te16Reels.push(reel);
  });

  // Taut flat 1/2" magnetic tape path with chrome guide rollers, capstan, erase & R/W head shield
  const upperPackR = 0.118 * 0.94;
  const lowerPackR = 0.118 * 0.80;
  const rollerX = -0.181;
  const rollerR = 0.013;
  const upperRollerY = 0.105;
  const lowerRollerY = -0.095;
  const tapeZ = reelZ; // centered inside reel tape pack!
  const tapeWidthZ = 0.0125;

  const rollerPostGeo = trackGeo(new THREE.CylinderGeometry(0.0075, 0.009, 0.008, 12));
  rollerPostGeo.rotateX(Math.PI / 2);
  const rollerSleeveGeo = trackGeo(new THREE.CylinderGeometry(rollerR, rollerR, 0.018, 20));
  rollerSleeveGeo.rotateX(Math.PI / 2);
  const rollerCapGeo = trackGeo(new THREE.CylinderGeometry(0.0055, 0.0055, 0.003, 12));
  rollerCapGeo.rotateX(Math.PI / 2);
  [upperRollerY, lowerRollerY].forEach((ry) => {
    const post = new THREE.Mesh(rollerPostGeo, darkHubMat);
    post.position.set(rollerX, ry, -0.004);
    te16.add(post);
    const roller = new THREE.Mesh(rollerSleeveGeo, aluminumMat);
    roller.position.set(rollerX, ry, tapeZ);
    te16.add(roller);
    const cap = new THREE.Mesh(rollerCapGeo, darkHubMat);
    cap.position.set(rollerX, ry, tapeZ + 0.0105);
    te16.add(cap);
  });

  // Lower throat guide rollers steering slack toward the vacuum columns
  const throatRollerGeo = trackGeo(new THREE.CylinderGeometry(0.010, 0.010, 0.017, 16));
  throatRollerGeo.rotateX(Math.PI / 2);
  [
    { x: -0.168, y: -0.352 },
    { x: -0.072, y: -0.352 },
  ].forEach(({ x, y }) => {
    const r = new THREE.Mesh(throatRollerGeo, aluminumMat);
    r.position.set(x, y, tapeZ);
    te16.add(r);
    const c = new THREE.Mesh(rollerCapGeo, darkHubMat);
    c.position.set(x, y, tapeZ + 0.010);
    te16.add(c);
  });

  // Subtle descending brown tape feed ribbons dropping from lower guide roller into left throat
  te16.add(
    createFlatTapeSegment(
      [-0.178, -0.352],
      [-0.130, -0.402],
      tapeZ,
      tapeWidthZ,
      0.0014,
      magTapeMat,
      trackGeo,
    ),
  );
  te16.add(
    createFlatTapeSegment(
      [-0.082, -0.352],
      [0.056, -0.402],
      tapeZ,
      tapeWidthZ,
      0.0014,
      magTapeMat,
      trackGeo,
    ),
  );

  // Capstan flywheel + rubberized pinch rim positioned cleanly to the RIGHT of vertical tape line
  const capstanTire = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.017, 22)).rotateX(Math.PI / 2),
    darkHubMat,
  );
  capstanTire.position.set(-0.1767, 0.056, tapeZ); // left edge -0.1927 (0.4 mm clear of tape inner face)
  te16.add(capstanTire);
  const capstanHub = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.010, 0.010, 0.003, 18)).rotateX(Math.PI / 2),
    aluminumMat,
  );
  capstanHub.position.set(-0.1767, 0.056, tapeZ + 0.010);
  te16.add(capstanHub);

  // Read/write magnetic head assembly sitting cleanly to the RIGHT of the vertical tape line
  // Tape center = -0.194, inner face = -0.1931; head ferrite pole face starts at -0.1927!
  const headFace = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.008, 0.036, 0.015)),
    darkHubMat,
  );
  headFace.position.set(-0.1887, 0.005, tapeZ);
  te16.add(headFace);
  const tapeHead = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.031, 0.048, 0.020)),
    aluminumMat,
  );
  tapeHead.position.set(-0.1692, 0.005, tapeZ);
  te16.add(tapeHead);
  const headShield = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.026, 0.036, 0.003)),
    steelRailMat,
  );
  headShield.position.set(-0.171, 0.005, tapeZ + 0.0115);
  te16.add(headShield);

  // Smaller erase head below main R/W head, also kissing the inner side of the tape
  const eraseFace = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.007, 0.022, 0.014)),
    darkHubMat,
  );
  eraseFace.position.set(-0.1892, -0.048, tapeZ);
  te16.add(eraseFace);
  const eraseBody = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.022, 0.028, 0.018)),
    aluminumMat,
  );
  eraseBody.position.set(-0.1747, -0.048, tapeZ);
  te16.add(eraseBody);

  // Exact tangent straight flat tape segments: upper pack -> upper roller -> vertical across head -> lower roller -> lower pack
  const tUpper = computeOuterTangent2D(upperReelX, upperReelY, upperPackR, rollerX, upperRollerY, rollerR, -1);
  const tLower = computeOuterTangent2D(rollerX, lowerRollerY, rollerR, lowerReelX, lowerReelY, lowerPackR, -1);
  const vertLeftX = rollerX - rollerR; // -0.194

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

  // Partial wrap bands hugging each chrome guide roller at the tape ribbon centerline
  const normAngle2Pi = (a: number) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

  const upperStart = normAngle2Pi(tUpper.normalAngle);
  const upperWrapGeo = trackGeo(
    new THREE.CylinderGeometry(
      rollerR + 0.0009,
      rollerR + 0.0009,
      tapeWidthZ,
      14,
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
      rollerR + 0.0009,
      rollerR + 0.0009,
      tapeWidthZ,
      14,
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

  // 4-sided brushed-aluminum door frame enclosing the smoked glass with ZERO overlap
  // Outer span: x ∈ [-0.249, +0.171], y ∈ [-0.418, +0.382], z ∈ [+0.025, +0.036]
  const stileGeo = trackGeo(new THREE.BoxGeometry(0.010, 0.800, 0.011));
  const doorLeftStile = new THREE.Mesh(stileGeo, aluminumMat);
  doorLeftStile.position.set(-0.244, -0.018, 0.0305);
  te16.add(doorLeftStile);
  const doorRightStile = new THREE.Mesh(stileGeo, aluminumMat);
  doorRightStile.position.set(0.166, -0.018, 0.0305);
  te16.add(doorRightStile);
  const railGeo = trackGeo(new THREE.BoxGeometry(0.400, 0.010, 0.011));
  const doorTopRail = new THREE.Mesh(railGeo, aluminumMat);
  doorTopRail.position.set(-0.039, 0.377, 0.0305);
  te16.add(doorTopRail);
  const doorBotRail = new THREE.Mesh(railGeo, aluminumMat);
  doorBotRail.position.set(-0.039, -0.413, 0.0305);
  te16.add(doorBotRail);

  // Door hinges on left stile + anodized vertical pull handle on right stile
  const hingeGeo = trackGeo(new THREE.CylinderGeometry(0.0055, 0.0055, 0.044, 10));
  [0.24, -0.26].forEach((hy) => {
    const hinge = new THREE.Mesh(hingeGeo, darkHubMat);
    hinge.position.set(-0.248, hy, 0.036);
    te16.add(hinge);
  });
  const doorHandle = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.007, 0.140, 0.012)),
    darkHubMat,
  );
  doorHandle.position.set(0.166, -0.02, 0.042);
  te16.add(doorHandle);

  // Smoked glass pane fitted strictly inside frame opening (6 mm clear of reel rings!)
  const te16Glass = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.396, 0.776)),
    smokedGlassMat,
  );
  te16Glass.position.set(-0.039, -0.018, 0.030);
  te16Glass.renderOrder = 2;
  te16.add(te16Glass);

  // Lower cabinet door with dual authentic glass vacuum columns + animated tape loops
  // y ∈ [0.087, 0.895] (7 mm crisp shadow seam beneath upper transport deck)
  const te16Lower = new THREE.Group();
  te16Lower.name = 'TE16_Vacuum_Columns';
  te16Lower.position.set(0, 0.491, H960_FRONT_Z - 0.016);
  te16Bay.add(te16Lower);

  const vacWallD = 0.038;
  const vacWallZ = -0.014 + vacWallD / 2; // z ∈ [-0.014, +0.024]
  const addLowerPanel = (cx: number, cy: number, w: number, h: number) => {
    const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, vacWallD)), crinkleMat);
    m.position.set(cx, cy, vacWallZ);
    m.receiveShadow = true;
    te16Lower.add(m);
  };

  // Surround panels framing two tall vacuum chambers & bottom intake louver cutout
  // Front header fascia leaves a rear pocket (z < +0.012) so the tape loops tuck cleanly behind it
  const vacHeader = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.498, 0.060, 0.012)), crinkleMat);
  vacHeader.position.set(0, 0.374, 0.018);
  vacHeader.receiveShadow = true;
  te16Lower.add(vacHeader);
  addLowerPanel(-0.227, 0.049, 0.044, 0.590); // left outer stile
  addLowerPanel(0, 0.049, 0.050, 0.590); // center mullion
  addLowerPanel(0.227, 0.049, 0.044, 0.590); // right outer stile
  addLowerPanel(0, -0.271, 0.498, 0.050); // divider below chambers
  addLowerPanel(-0.227, -0.331, 0.044, 0.070); // bottom-left flank
  addLowerPanel(0.227, -0.331, 0.044, 0.070); // bottom-right flank
  addLowerPanel(0, -0.385, 0.498, 0.038); // base sill

  const vacBackGeo = trackGeo(new THREE.BoxGeometry(0.180, 0.590, 0.004));
  const vacBackMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.86, metalness: 0.08 }),
  );
  const vacTickGeo = trackGeo(new THREE.BoxGeometry(0.120, 0.0025, 0.002));
  const vacBezelVertGeo = trackGeo(new THREE.BoxGeometry(0.008, 0.590, 0.008));
  const vacBezelHorizGeo = trackGeo(new THREE.BoxGeometry(0.164, 0.008, 0.008));
  const vacGlassGeo = trackGeo(new THREE.PlaneGeometry(0.160, 0.570));
  const vacLoopLegGeo = trackGeo(new THREE.BoxGeometry(0.0018, 0.460, 0.0125));
  const vacLoopBendGeo = trackGeo(new THREE.TorusGeometry(0.036, 0.0012, 6, 18, Math.PI));

  [-0.115, 0.115].forEach((cx, idx) => {
    // Deep recessed chamber backplate (z ∈ [-0.012, -0.008])
    const back = new THREE.Mesh(vacBackGeo, vacBackMat);
    back.position.set(cx, 0.049, -0.010);
    te16Lower.add(back);

    // Subtle vacuum-sensor calibration tick bars along the backplate
    for (let t = 0; t < 5; t++) {
      const tick = new THREE.Mesh(vacTickGeo, steelRailMat);
      tick.position.set(cx, -0.14 + t * 0.095, -0.006);
      te16Lower.add(tick);
    }

    // Animated hanging brown magnetic tape loop suspended at z = +0.004 (12 mm behind glass, tucked inside header)
    const loop = new THREE.Group();
    loop.name = `TE16_VacLoop_${idx}`;
    loop.position.set(cx, idx === 0 ? 0.044 : 0.036, 0.004);
    const leftLeg = new THREE.Mesh(vacLoopLegGeo, magTapeMat);
    leftLeg.position.set(-0.036, 0.11, 0);
    loop.add(leftLeg);
    const rightLeg = new THREE.Mesh(vacLoopLegGeo, magTapeMat);
    rightLeg.position.set(0.036, 0.11, 0);
    loop.add(rightLeg);
    const bend = new THREE.Mesh(vacLoopBendGeo, magTapeMat);
    bend.rotation.z = Math.PI; // droop U-curve downward
    bend.scale.set(1, 1, 5.2);
    bend.position.set(0, -0.12, 0);
    loop.add(bend);
    te16Lower.add(loop);
    te16VacLoops.push(loop);

    // Brushed aluminum inner window frame surrounding the glass (strictly non-overlapping)
    const bL = new THREE.Mesh(vacBezelVertGeo, aluminumMat);
    bL.position.set(cx - 0.086, 0.049, 0.022);
    te16Lower.add(bL);
    const bR = new THREE.Mesh(vacBezelVertGeo, aluminumMat);
    bR.position.set(cx + 0.086, 0.049, 0.022);
    te16Lower.add(bR);
    const bT = new THREE.Mesh(vacBezelHorizGeo, aluminumMat);
    bT.position.set(cx, 0.340, 0.022);
    te16Lower.add(bT);
    const bB = new THREE.Mesh(vacBezelHorizGeo, aluminumMat);
    bB.position.set(cx, -0.242, 0.022);
    te16Lower.add(bB);

    const glass = new THREE.Mesh(vacGlassGeo, smokedGlassMat);
    glass.position.set(cx, 0.049, 0.022);
    glass.renderOrder = 2;
    te16Lower.add(glass);
  });

  // Recessed bottom louvered cooling air-intake grille
  const intakeBack = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.410, 0.070, 0.004)),
    cavityMat,
  );
  intakeBack.position.set(0, -0.331, -0.008);
  te16Lower.add(intakeBack);
  const louverGeo = trackGeo(new THREE.BoxGeometry(0.398, 0.006, 0.014));
  for (let i = 0; i < 4; i++) {
    const slat = new THREE.Mesh(louverGeo, steelRailMat);
    slat.position.set(0, -0.354 + i * 0.0155, 0.010);
    slat.rotation.x = 0.34;
    te16Lower.add(slat);
  }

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
  tuFace.position.z = 0.002; // front at z = +0.015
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
    // Pair of matte-black semicircular tape guides (z = 0.0175 → back bevel at 0.0161, clear of tuFace!)
    const leftShoe = new THREE.Mesh(leftCheekGeo, darkHubMat);
    leftShoe.position.set(dx, 0, 0.0175);
    tu56.add(leftShoe);

    const rightShoe = new THREE.Mesh(rightCheekGeo, darkHubMat);
    rightShoe.position.set(dx, 0, 0.0175);
    tu56.add(rightShoe);

    // Central dark magnetic head housing & iconic protruding white vertical flipper door
    const headBase = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.022, 0.052, 0.014)),
      cavityMat,
    );
    headBase.position.set(dx, 0.022, 0.022);
    tu56.add(headBase);

    const headFlipper = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.018, 0.044, 0.018)),
      reelCreamMat,
    );
    headFlipper.position.set(dx, 0.022, 0.027);
    tu56.add(headFlipper);

    // Symmetric taut DECtape runs well clear of tuFace (tapeZ=0.023, back=0.019)
    const lReelX = dx - 0.056;
    const rReelX = dx + 0.056;
    const reelY = -0.056;
    const tapeZ = 0.023;
    const tLeft = computeOuterTangent2D(lReelX, reelY, 0.034, dx - 0.054, -0.002, 0.001, 1);
    const tRight = computeOuterTangent2D(rReelX, reelY, 0.034, dx + 0.054, -0.002, 0.001, -1);

    tu56.add(
      createFlatTapeSegment(
        tLeft.p1,
        [dx - 0.054, -0.002],
        tapeZ,
        0.008,
        0.0014,
        magTapeMat,
        trackGeo,
      ),
    );
    tu56.add(
      createFlatTapeSegment(
        tRight.p1,
        [dx + 0.054, -0.002],
        tapeZ,
        0.008,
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
  const tuHubGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.011, 0.016, 12));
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
    reel.position.set(cfg.x, -0.056, 0.0245); // pack back at 0.017, clear of tuFace (0.015)

    reel.add(new THREE.Mesh(tuRimGeo, cfg.rimMat));
    if (cfg.loaded) {
      const pack = new THREE.Mesh(tuPackGeo, magTapeMat);
      pack.position.z = -0.002;
      reel.add(pack);
    }
    const hub = new THREE.Mesh(tuHubGeo, aluminumMat);
    hub.position.z = 0.002;
    reel.add(hub);

    // 6-spoke star core (dark molded plastic matching photo!)
    for (let s = 0; s < 3; s++) {
      const sp = new THREE.Mesh(tuSpokeGeo, darkHubMat);
      sp.position.z = 0.005;
      sp.rotation.z = (s * Math.PI) / 3;
      reel.add(sp);
    }

    tu56.add(reel);
    tu56Reels.push(reel);
  });

  // Two Authentic RK05 DECpack Removable Disk Cartridge Drives with real
  // recessed cartridge bays, visible 14" packs, putty DEC bezels & 3D grilles.
  const rkIntakeRibGeo = trackGeo(new THREE.BoxGeometry(0.0028, 0.026, 0.005));
  const rkIntakeRibMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x5c626b, roughness: 0.36, metalness: 0.68 }),
  );
  const rkCavityWallMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: 0.88, metalness: 0.05 }),
  );
  const rkCavityBackMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x20232a, roughness: 0.9, metalness: 0.02 }),
  );
  const rkScrewGeo = trackGeo(new THREE.CylinderGeometry(0.0038, 0.0038, 0.003, 10));
  rkScrewGeo.rotateX(Math.PI / 2);

  [0, 1].forEach((unitIdx) => {
    const rk = new THREE.Group();
    rk.name = `RK05_Drive_${unitIdx}`;
    // Tight authentic H960 vertical spacing (~8 mm seam between the two drives).
    rk.position.set(0, unitIdx === 0 ? 0.858 : 0.546, H960_FRONT_Z - 0.008);
    storageBay.add(rk);

    const frameW = 0.494;
    const frameH = 0.304;
    const bezelT = 0.016;
    const frontZ = 0.018;
    const bezelDepth = 0.028;
    const bezelCenterZ = frontZ - bezelDepth / 2;

    // Outer DEC putty-cream perimeter surround bezel (4 bars framing the recessed bay).
    const topBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(frameW, bezelT, bezelDepth)),
      puttyFrameMat,
    );
    topBar.position.set(0, frameH / 2 - bezelT / 2, bezelCenterZ);
    const botBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(frameW, 0.012, bezelDepth)),
      puttyFrameMat,
    );
    botBar.position.set(0, -frameH / 2 + 0.006, bezelCenterZ);
    const leftBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(bezelT, frameH - bezelT - 0.012, bezelDepth)),
      puttyFrameMat,
    );
    leftBar.position.set(-frameW / 2 + bezelT / 2, 0.002, bezelCenterZ);
    const rightBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(bezelT, frameH - bezelT - 0.012, bezelDepth)),
      puttyFrameMat,
    );
    rightBar.position.set(frameW / 2 - bezelT / 2, 0.002, bezelCenterZ);
    rk.add(topBar, botBar, leftBar, rightBar);

    // Recessed dark inner rack-mount corner screws.
    for (const sx of [-frameW / 2 + 0.008, frameW / 2 - 0.008]) {
      for (const sy of [-frameH / 2 + 0.032, frameH / 2 - 0.032]) {
        const screw = new THREE.Mesh(rkScrewGeo, darkHubMat);
        screw.position.set(sx, sy, frontZ + 0.001);
        rk.add(screw);
      }
    }

    // --- True enclosed recessed upper cartridge bay (y in [0.004, 0.136], z down to -0.32) ---
    const bayBackZ = -0.32;
    const bayDepth = frontZ - bayBackZ;
    const bayCenterZ = (frontZ + bayBackZ) / 2;
    const bayW = frameW - bezelT * 2;
    const bayH = 0.132;
    const bayCenterY = 0.07;

    const bayBack = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(bayW, bayH, 0.008)),
      rkCavityBackMat,
    );
    bayBack.position.set(0, bayCenterY, bayBackZ);
    const bayTop = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(bayW, 0.008, bayDepth)),
      rkCavityWallMat,
    );
    bayTop.position.set(0, bayCenterY + bayH / 2 - 0.004, bayCenterZ);
    const bayFloor = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(bayW, 0.008, bayDepth)),
      rkCavityWallMat,
    );
    bayFloor.position.set(0, bayCenterY - bayH / 2 + 0.004, bayCenterZ);
    const bayLeft = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.008, bayH, bayDepth)),
      rkCavityWallMat,
    );
    bayLeft.position.set(-bayW / 2 + 0.004, bayCenterY, bayCenterZ);
    const bayRight = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.008, bayH, bayDepth)),
      rkCavityWallMat,
    );
    bayRight.position.set(bayW / 2 - 0.004, bayCenterY, bayCenterZ);
    rk.add(bayBack, bayTop, bayFloor, bayLeft, bayRight);

    // Subtle interior recessed trim frame lining the smoked acrylic door opening.
    const trimTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(bayW, 0.008, 0.012)), cavityMat);
    trimTop.position.set(0, bayCenterY + bayH / 2 - 0.004, 0.012);
    const trimBot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(bayW, 0.008, 0.012)), cavityMat);
    trimBot.position.set(0, bayCenterY - bayH / 2 + 0.004, 0.012);
    rk.add(trimTop, trimBot);

    // --- Visible 14" RK05 DECpack removable disk cartridge inside the chamber ---
    // Centered at z = -0.155 so its frontmost rim sits at z = +0.005 (8 mm clear of glass).
    const packZ = -0.155;
    const packR = 0.16;
    const packGroup = new THREE.Group();
    packGroup.position.set(0, 0.064, packZ);

    const upperShell = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(packR, packR, 0.026, 36)),
      reelCreamMat,
    );
    upperShell.position.y = 0.012;
    const platterSlot = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(packR + 0.001, packR + 0.001, 0.009, 36)),
      darkHubMat,
    );
    platterSlot.position.y = -0.005;
    // Bright metallic aluminum disk platter rim glinting inside the cartridge seam.
    const platterEdge = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(packR + 0.002, packR + 0.002, 0.0028, 36)),
      aluminumMat,
    );
    platterEdge.position.y = -0.005;
    const lowerShell = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(packR + 0.001, packR + 0.001, 0.012, 36)),
      cavityMat,
    );
    lowerShell.position.y = -0.015;
    packGroup.add(upperShell, platterSlot, platterEdge, lowerShell);

    // Front DECpack molded cartridge handle clasp and pale label insert on the visible rim.
    const handleBody = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.112, 0.022, 0.012)),
      darkHubMat,
    );
    handleBody.position.set(0, 0.012, packR - 0.004);
    const handleLip = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.096, 0.007, 0.015)),
      aluminumMat,
    );
    handleLip.position.set(0, 0.019, packR - 0.002);
    const handleTag = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.068, 0.009, 0.003)),
      reelCreamMat,
    );
    handleTag.position.set(0, 0.008, packR + 0.0025);
    packGroup.add(handleBody, handleLip, handleTag);
    rk.add(packGroup);

    // Smoked acrylic door glass closing the recessed cartridge opening.
    const winGlass = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(bayW - 0.004, bayH - 0.008)),
      smokedGlassMat,
    );
    winGlass.position.set(0, bayCenterY, 0.0145);
    winGlass.renderOrder = 2;
    rk.add(winGlass);

    // Signature full-width horizontal cartridge-door pull bar separating door from controls.
    const doorBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(bayW, 0.013, 0.018)),
      puttyFrameMat,
    );
    doorBar.position.set(0, 0.001, 0.014);
    const doorBarTrim = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(bayW - 0.024, 0.004, 0.006)),
      aluminumMat,
    );
    doorBarTrim.position.set(0, 0.001, 0.024);
    rk.add(doorBar, doorBarTrim);

    // --- Solid lower dark control panel (y in [-0.140, -0.006]) ---
    const lowerBack = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(bayW, 0.136, bezelDepth)),
      cavityMat,
    );
    lowerBack.position.set(0, -0.072, bezelCenterZ);
    rk.add(lowerBack);

    const rkTex = trackTex(createRK05LabelTexture(unitIdx, maxAniso));
    const rkLabel = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.460, 0.118)),
      trackMat(new THREE.MeshStandardMaterial({ map: rkTex, roughness: 0.52, metalness: 0.06 })),
    );
    rkLabel.position.set(0, -0.072, 0.019);
    rk.add(rkLabel);

    // Real 3D vertical-ribbed brushed aluminum air intake grille across the lower strip.
    const ribCount = 34;
    const ribSpanX = 0.422;
    const ribY = -0.1047;
    for (let r = 0; r < ribCount; r += 1) {
      const rx = -ribSpanX / 2 + (r / (ribCount - 1)) * ribSpanX;
      const rib = new THREE.Mesh(rkIntakeRibGeo, rkIntakeRibMat);
      rib.position.set(rx, ribY, 0.0212);
      rk.add(rib);
    }

    // Full 2×4 matrix of real 3D illuminated RK05 pushbuttons aligned to the faceplate decal.
    const rkButtons: ReadonlyArray<{
      lbl: string;
      baseHex: string;
      glowHex: string;
      textHex: string;
      lit: boolean;
      emissive?: number;
      halo?: number;
      activity?: { kind: 'rd' | 'wt'; phase: number };
    }> = [
      { lbl: 'PWR', baseHex: '#e5dec9', glowHex: '#ffefc2', textHex: '#18181a', lit: true, emissive: 1.35, halo: 0.42 },
      { lbl: 'RDY', baseHex: '#e0b84b', glowHex: '#ffb820', textHex: '#18181a', lit: true, emissive: 1.5, halo: 0.5 },
      { lbl: 'ON\nCYL', baseHex: '#e0b84b', glowHex: '#ffad1a', textHex: '#18181a', lit: true, emissive: 1.32, halo: 0.42 },
      { lbl: 'WT\nPRT', baseHex: '#d2cec6', glowHex: '#ffae24', textHex: '#18181a', lit: unitIdx === 1, emissive: 1.22, halo: 0.38 },
      { lbl: 'LOAD', baseHex: '#c8c4bc', glowHex: '#ffecc0', textHex: '#18181a', lit: false },
      {
        lbl: 'WT',
        baseHex: '#d4b868',
        glowHex: '#ff9618',
        textHex: '#18181a',
        lit: false,
        emissive: 1.45,
        halo: 0.46,
        activity: { kind: 'wt', phase: unitIdx * 2.1 + 0.4 },
      },
      {
        lbl: 'RD',
        baseHex: '#7ea878',
        glowHex: '#5ee86a',
        textHex: '#101812',
        lit: false,
        emissive: 1.4,
        halo: 0.44,
        activity: { kind: 'rd', phase: unitIdx * 1.7 + 1.1 },
      },
      { lbl: 'FAULT', baseHex: '#8a2230', glowHex: '#ff2a38', textHex: '#ffffff', lit: false },
    ];
    rkButtons.forEach((b, i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const u = (716 + col * 68 + 28) / 1024;
      const v = (24 + row * 56 + 21) / 224;
      addBacklitButton({
        parent: rk,
        x: (u - 0.5) * 0.46,
        y: -0.072 + (0.5 - v) * 0.118,
        z: 0.0225,
        w: (56 / 1024) * 0.46,
        h: (42 / 224) * 0.118,
        depth: 0.007,
        label: b.lbl,
        baseHex: b.baseHex,
        glowHex: b.glowHex,
        textHex: b.textHex,
        lit: b.lit,
        emissiveIntensity: b.emissive,
        haloOpacity: b.halo,
        haloScale: 2.35,
        activity: b.activity,
      });
    });
  });

  addBlankPanel(storageBay, 0.235, 0.28);

  // =========================================================================
  // BAY 2 (CENTER-RIGHT): HERO PDP-11/70 CPU BAY (Flush Detachable Panel!)
  // =========================================================================
  const cpuBay = buildCabinetShell(2, BAY_X.cpu, 'PDP-11/70 CPU', true, {
    yMin: PANEL_MOUNT_POS.y - PANEL_OUTER_H / 2,
    yMax: PANEL_MOUNT_POS.y + PANEL_OUTER_H / 2,
    cavityDepth: 0.26,
  });

  addBlankPanel(cpuBay, 1.56, 0.39);
  addLouverPanel(cpuBay, 1.24, 0.21, 9);

  // Recessed interior bay cavity aligned directly at world PANEL_MOUNT_POS
  // Cavity spans local z ∈ [-0.246, +0.014] (world z ∈ [+0.088, +0.348])
  const mountBay = new THREE.Group();
  mountBay.name = 'Panel_Mount_Cavity';
  mountBay.position.set(0, PANEL_MOUNT_POS.y, PANEL_MOUNT_POS.z);
  cpuBay.add(mountBay);

  // Deep rear lining plate inside open cavity (z = -0.240, clear of rearBlock at -0.246)
  const cavityBack = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.492, PANEL_OUTER_H - 0.008, 0.008)),
    cavityMat,
  );
  cavityBack.position.set(0, 0, -0.240);
  mountBay.add(cavityBack);

  // Fixed inner RETMA 19" mounting rails & horizontal chassis support angles (clear of drawer slides at ±0.230)
  [-0.240, 0.240].forEach((rx) => {
    const rail = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.014, PANEL_OUTER_H - 0.016, 0.244)),
      steelRailMat,
    );
    rail.position.set(rx, 0, -0.114);
    mountBay.add(rail);
  });

  // Upper & lower horizontal structural cross-bars framing the rear power bay
  [-0.092, 0.092].forEach((by) => {
    const brace = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.454, 0.014, 0.018)),
      steelRailMat,
    );
    brace.position.set(0, by, -0.224);
    mountBay.add(brace);
  });

  // Recessed H744 / H765 rack power distribution terminal block & copper bus strip
  const pwrBox = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.18, 0.145, 0.036)),
    sideDarkMat,
  );
  pwrBox.position.set(0.125, -0.004, -0.218);
  mountBay.add(pwrBox);

  const busCopperMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc58246, roughness: 0.32, metalness: 0.86 }),
  );
  const rearBusBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.14, 0.014, 0.008)),
    busCopperMat,
  );
  rearBusBar.position.set(0.125, 0.038, -0.195);
  mountBay.add(rearBusBar);

  // Left-side rear UNIBUS / MASSBUS bulkhead connector panel (distinct from dark back)
  const unibusPlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.22, 0.155, 0.014)),
    aluminumMat,
  );
  unibusPlate.position.set(-0.095, 0, -0.230);
  mountBay.add(unibusPlate);

  // Twin thick flexible gray UNIBUS / power harness bundles running right into the back of the extended drawer
  const harnessMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x6f7680, roughness: 0.72, metalness: 0.08 }),
  );
  [-0.12, -0.06, 0.09].forEach((cx, ci) => {
    const cableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(cx, ci === 2 ? -0.03 : 0.02, -0.215),
      new THREE.Vector3(cx * 0.9, -0.055, -0.115),
      new THREE.Vector3(cx * 0.85, -0.042, 0.004),
    ]);
    const tubeGeo = trackGeo(new THREE.TubeGeometry(cableCurve, 12, ci === 2 ? 0.009 : 0.007, 6, false));
    mountBay.add(new THREE.Mesh(tubeGeo, ci === 2 ? darkHubMat : harnessMat));
  });

  addBlankPanel(cpuBay, 0.54, 0.34);
  addLouverPanel(cpuBay, 0.225, 0.26, 11);

  // =========================================================================
  // BAY 3 (FAR RIGHT): Dedicated 3× RL02 Removable Disk Cartridge Rack!
  // Sculpted putty-cream drawer fronts, truly recessed control strip & handle
  // groove, bottom air intake slot, tight seams & realistic status lamps.
  // =========================================================================
  const rl02Bay = buildCabinetShell(3, BAY_X.rl02, 'RL02 DISK ARRAY', false);

  addBlankPanel(rl02Bay, 1.60, 0.31);

  const rl02ControlStates: ReadonlyArray<
    ReadonlyArray<{
      lbl: string;
      baseHex: string;
      glowHex: string;
      textHex: string;
      lit: boolean;
      em: number;
      halo: number;
    }>
  > = [
    // Unit 0: system pack online & write-protected.
    [
      { lbl: 'LOAD', baseHex: '#c9a848', glowHex: '#ffb420', textHex: '#1c1810', lit: false, em: 1.42, halo: 0.48 },
      { lbl: 'RDY', baseHex: '#ebe6d8', glowHex: '#ffefc4', textHex: '#1b1a16', lit: true, em: 1.48, halo: 0.46 },
      { lbl: 'FLT', baseHex: '#8a2230', glowHex: '#ff2b38', textHex: '#ffffff', lit: false, em: 1.62, halo: 0.56 },
      { lbl: 'PROT', baseHex: '#d9a838', glowHex: '#ffa620', textHex: '#1c1810', lit: true, em: 1.38, halo: 0.44 },
    ],
    // Unit 1: healthy active read/write data pack.
    [
      { lbl: 'LOAD', baseHex: '#c9a848', glowHex: '#ffb420', textHex: '#1c1810', lit: false, em: 1.42, halo: 0.48 },
      { lbl: 'RDY', baseHex: '#ebe6d8', glowHex: '#ffefc4', textHex: '#1b1a16', lit: true, em: 1.48, halo: 0.46 },
      { lbl: 'FLT', baseHex: '#8a2230', glowHex: '#ff2b38', textHex: '#ffffff', lit: false, em: 1.62, halo: 0.56 },
      { lbl: 'PROT', baseHex: '#c9a848', glowHex: '#ffa620', textHex: '#1c1810', lit: false, em: 1.38, halo: 0.44 },
    ],
    // Unit 2: parked/offline awaiting cartridge load.
    [
      { lbl: 'LOAD', baseHex: '#d9b13a', glowHex: '#ffb420', textHex: '#1c1810', lit: true, em: 1.42, halo: 0.48 },
      { lbl: 'RDY', baseHex: '#cbc7ba', glowHex: '#ffefc4', textHex: '#1b1a16', lit: false, em: 1.48, halo: 0.46 },
      { lbl: 'FLT', baseHex: '#8a2230', glowHex: '#ff2b38', textHex: '#ffffff', lit: false, em: 1.62, halo: 0.56 },
      { lbl: 'PROT', baseHex: '#c9a848', glowHex: '#ffa620', textHex: '#1c1810', lit: false, em: 1.38, halo: 0.44 },
    ],
  ];

  // Tightly stacked 3× RL02 drives (~14 mm reveal seam between drives).
  [1.258, 0.914, 0.57].forEach((ry, idx) => {
    const drive = new THREE.Group();
    drive.name = `RL02_Drive_${idx}`;
    drive.position.set(0, ry, H960_FRONT_Z - 0.008);
    rl02Bay.add(drive);

    const w = 0.494;
    const h = 0.33;
    const frontZ = 0.02;

    // Closed rear dark enclosure backing every recessed strip & groove,
    // terminating cleanly at z = 0 and inset in X/Y to avoid coplanar edges with putty panels.
    const backing = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w - 0.004, h - 0.004, 0.018)),
      cavityMat,
    );
    backing.position.set(0, 0, -0.009);
    drive.add(backing);

    // Sculpted upper overhanging top-load lid fascia (slightly proud at z = +0.022).
    const upperCover = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w, 0.109, 0.022)),
      puttyFrameMat,
    );
    upperCover.position.set(0, 0.1105, 0.011);
    upperCover.castShadow = true;
    upperCover.receiveShadow = true;
    drive.add(upperCover);

    // Subtle shadowed top lid seam line across the upper edge.
    const lidSeam = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w - 0.012, 0.003, 0.004)),
      darkHubMat,
    );
    lidSeam.position.set(0, 0.159, 0.022);
    drive.add(lidSeam);

    // Left & right putty-cream cheeks framing the truly recessed horizontal control fascia.
    const cheekW = 0.014;
    const ctrlLeftCheek = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(cheekW, 0.072, 0.02)),
      puttyFrameMat,
    );
    ctrlLeftCheek.position.set(-w / 2 + cheekW / 2, 0.02, 0.01);
    const ctrlRightCheek = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(cheekW, 0.072, 0.02)),
      puttyFrameMat,
    );
    ctrlRightCheek.position.set(w / 2 - cheekW / 2, 0.02, 0.01);
    drive.add(ctrlLeftCheek, ctrlRightCheek);

    // Inset dark-graphite control fascia decal (`digital RL02 UNIT n`).
    const ctrlW = w - cheekW * 2;
    const ctrlTex = trackTex(createRL02FaceTexture(maxAniso, idx));
    const ctrlFace = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(ctrlW, 0.068)),
      trackMat(new THREE.MeshStandardMaterial({ map: ctrlTex, roughness: 0.56, metalness: 0.08 })),
    );
    ctrlFace.position.set(0, 0.02, 0.0115);
    drive.add(ctrlFace);

    // Four real 3D illuminated pushbuttons seated inside the right bezel of the recessed fascia.
    const btns = rl02ControlStates[idx];
    btns.forEach((b, bi) => {
      const u = (700 + bi * 74 + 30) / 1024;
      const bx = (u - 0.5) * ctrlW;
      addBacklitButton({
        parent: drive,
        x: bx,
        y: 0.0225,
        z: 0.0158,
        w: 0.027,
        h: 0.027,
        depth: 0.0085,
        label: b.lbl,
        baseHex: b.baseHex,
        glowHex: b.glowHex,
        textHex: b.textHex,
        lit: b.lit,
        emissiveIntensity: b.em,
        haloOpacity: b.halo,
        haloScale: 2.25,
      });
    });

    // Mid putty-cream fascia panel between the control strip and the handle groove.
    const midPanel = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w, 0.072, 0.02)),
      puttyFrameMat,
    );
    midPanel.position.set(0, -0.052, 0.01);
    midPanel.castShadow = true;
    midPanel.receiveShadow = true;
    drive.add(midPanel);

    // Truly RECESSED full-width drawer pull-handle groove (14 mm deep cavity, NOT protruding!).
    const handleLeftCheek = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.016, 0.03, 0.02)),
      puttyFrameMat,
    );
    handleLeftCheek.position.set(-w / 2 + 0.008, -0.103, 0.01);
    const handleRightCheek = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.016, 0.03, 0.02)),
      puttyFrameMat,
    );
    handleRightCheek.position.set(w / 2 - 0.008, -0.103, 0.01);
    const handleRecessBack = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w - 0.032, 0.03, 0.006)),
      darkHubMat,
    );
    handleRecessBack.position.set(0, -0.103, 0.003);
    const handleMetalLip = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w - 0.036, 0.006, 0.008)),
      aluminumMat,
    );
    handleMetalLip.position.set(0, -0.092, 0.013);
    drive.add(handleLeftCheek, handleRightCheek, handleRecessBack, handleMetalLip);

    // Lower putty-cream skirt above & below the bottom air-intake louver slot.
    const lowerSkirt = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w, 0.024, 0.02)),
      puttyFrameMat,
    );
    lowerSkirt.position.set(0, -0.13, 0.01);
    const ventBack = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w - 0.032, 0.016, 0.007)),
      darkHubMat,
    );
    ventBack.position.set(0, -0.15, 0.0035);
    const ventLouver = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w - 0.034, 0.004, 0.008)),
      steelRailMat,
    );
    ventLouver.position.set(0, -0.15, 0.013);
    const ventLeftCheek = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.016, 0.016, 0.02)),
      puttyFrameMat,
    );
    ventLeftCheek.position.set(-w / 2 + 0.008, -0.15, 0.01);
    const ventRightCheek = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.016, 0.016, 0.02)),
      puttyFrameMat,
    );
    ventRightCheek.position.set(w / 2 - 0.008, -0.15, 0.01);
    const bottomLip = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w, 0.007, 0.02)),
      puttyFrameMat,
    );
    bottomLip.position.set(0, -0.1615, 0.01);
    drive.add(lowerSkirt, ventBack, ventLouver, ventLeftCheek, ventRightCheek, bottomLip);

    // Subtle corner rack-mount screws.
    for (const sx of [-w / 2 + 0.008, w / 2 - 0.008]) {
      for (const sy of [-0.052, 0.11]) {
        const screw = new THREE.Mesh(rkScrewGeo, darkHubMat);
        screw.position.set(sx, sy, frontZ + 0.0025);
        drive.add(screw);
      }
    }
  });

  addBlankPanel(rl02Bay, 0.24, 0.29);

  // =========================================================================
  // BAY 4 (FAR RIGHT): PC11 (PTR11/PTP11 Paper Tape) + RA81 + UDA50 MSCP
  // =========================================================================
  const auxBay = buildCabinetShell(4, BAY_X.aux, 'PTR11 & RA81', false);

  // Top filler strip directly beneath marquee
  addBlankPanel(auxBay, 1.77, 0.068);

  // --- PC11 (PTR11 Optical Reader + PTP11 Punch) ---
  const ptr11 = new THREE.Group();
  ptr11.name = 'PTR11_PTP11_PaperTape';
  ptr11.position.set(0, 1.535, H960_FRONT_Z - 0.014);
  auxBay.add(ptr11);

  const ptrW = 0.496;
  const ptrH = 0.382;
  const ptrOuter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(ptrW, ptrH, 0.026)), puttyFrameMat);
  ptr11.add(ptrOuter);

  const ptrBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.474, 0.360, 0.020)), cavityMat);
  ptrBack.position.z = 0.005; // front at +0.015
  ptr11.add(ptrBack);

  const ptrTex = trackTex(createPTR11FaceTexture(maxAniso));
  const ptrFace = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.468, 0.354)),
    trackMat(new THREE.MeshStandardMaterial({ map: ptrTex, roughness: 0.54, metalness: 0.06, envMapIntensity: 0.24 })),
  );
  ptrFace.position.z = 0.017; // 2 mm proud of ptrBack
  ptr11.add(ptrFace);

  // Shared materials for buff/yellow-tan perforated paper tape
  const paperTapeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xe6d39c, roughness: 0.88, metalness: 0.0, side: THREE.DoubleSide }),
  );
  const paperFlangeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc2c7cf, roughness: 0.36, metalness: 0.72 }),
  );

  // Left optical reader: recessed tray + 2 rotating paper-tape reels + taut tape + optical read head + acrylic guard
  const ptrReelFlangeGeo = trackGeo(new THREE.CylinderGeometry(0.056, 0.056, 0.0025, 24)).rotateX(Math.PI / 2);
  const ptrReelPackGeo = trackGeo(new THREE.CylinderGeometry(0.046, 0.046, 0.012, 24)).rotateX(Math.PI / 2);
  const ptrHubGeo = trackGeo(new THREE.CylinderGeometry(0.013, 0.013, 0.018, 14)).rotateX(Math.PI / 2);

  [-0.172, -0.048].forEach((rx, idx) => {
    const reel = new THREE.Group();
    reel.name = `PTR11_Reel_${idx}`;
    reel.position.set(rx, -0.008, 0.029); // back flange at +0.0205, clear of ptrFace (+0.017)

    const backF = new THREE.Mesh(ptrReelFlangeGeo, paperFlangeMat);
    backF.position.z = -0.0078;
    reel.add(backF);
    const pack = new THREE.Mesh(ptrReelPackGeo, paperTapeMat);
    pack.scale.set(idx === 0 ? 0.96 : 0.72, idx === 0 ? 0.96 : 0.72, 1);
    reel.add(pack);
    const frontF = new THREE.Mesh(ptrReelFlangeGeo, paperFlangeMat);
    frontF.position.z = 0.0078;
    reel.add(frontF);
    const hub = new THREE.Mesh(ptrHubGeo, darkHubMat);
    hub.position.z = 0.002;
    reel.add(hub);

    ptr11.add(reel);
    ptr11Reels.push(reel);
  });

  // Optical read head bridge across the lower tape span + taut yellow paper tape strip
  const readHeadBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.064, 0.024, 0.016)), aluminumMat);
  readHeadBase.position.set(-0.110, -0.095, 0.026);
  ptr11.add(readHeadBase);
  const readHeadCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.014, 0.012)), darkHubMat);
  readHeadCap.position.set(-0.110, -0.088, 0.036);
  ptr11.add(readHeadCap);
  // Taut perforated tape path bridging left reel -> read head -> right reel
  ptr11.add(createFlatTapeSegment([-0.172, -0.052], [-0.132, -0.092], 0.029, 0.011, 0.0014, paperTapeMat, trackGeo));
  ptr11.add(createFlatTapeSegment([-0.132, -0.092], [-0.088, -0.092], 0.029, 0.011, 0.0014, paperTapeMat, trackGeo));
  ptr11.add(createFlatTapeSegment([-0.088, -0.092], [-0.048, -0.042], 0.029, 0.011, 0.0014, paperTapeMat, trackGeo));

  // Clear smoked acrylic dust cover over reader head/reels (strictly proud of front flange at +0.038!)
  const ptrCover = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.244, 0.215)), smokedGlassMat);
  ptrCover.position.set(-0.110, -0.025, 0.044);
  ptrCover.renderOrder = 2;
  ptr11.add(ptrCover);

  // Right PTP11 punch die block + narrow exit chute + draped perforated paper tail
  const punchHousing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.168, 0.098, 0.022)), aluminumMat);
  punchHousing.position.set(0.128, 0.018, 0.029);
  ptr11.add(punchHousing);
  const punchSlot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.120, 0.010, 0.008)), darkHubMat);
  punchSlot.position.set(0.128, -0.016, 0.039);
  ptr11.add(punchSlot);
  const punchTail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.092, 0.0016)), paperTapeMat);
  punchTail.position.set(0.128, -0.060, 0.042);
  punchTail.rotation.x = -0.10;
  ptr11.add(punchTail);

  // 4 backlit DEC status/control buttons inside the bottom-right bezel well
  const ptrButtons: ReadonlyArray<{
    lbl: string; baseHex: string; glowHex: string; textHex: string; lit: boolean; emissive?: number; halo?: number;
  }> = [
    { lbl: 'PWR', baseHex: '#d43f48', glowHex: '#ff303c', textHex: '#ffffff', lit: true, emissive: 1.5, halo: 0.52 },
    { lbl: 'RDY', baseHex: '#2f9c5b', glowHex: '#3cff7e', textHex: '#ffffff', lit: true, emissive: 1.45, halo: 0.50 },
    { lbl: 'ON\nLINE', baseHex: '#3c78c8', glowHex: '#4a98ff', textHex: '#ffffff', lit: true, emissive: 1.38, halo: 0.46 },
    { lbl: 'ERR', baseHex: '#d8a636', glowHex: '#ffbf32', textHex: '#18181b', lit: false },
  ];
  ptrButtons.forEach((b, bi) => {
    const cx = 636 + bi * 98;
    const u = cx / 1024;
    const bx = (u - 0.5) * 0.468;
    const by = (0.5 - 409 / 512) * 0.354;
    addBacklitButton({
      parent: ptr11,
      x: bx,
      y: by,
      z: 0.0215,
      w: 0.036,
      h: 0.036,
      depth: 0.0085,
      label: b.lbl,
      baseHex: b.baseHex,
      glowHex: b.glowHex,
      textHex: b.textHex,
      lit: b.lit,
      emissiveIntensity: b.emissive,
      haloOpacity: b.halo,
      haloScale: 2.3,
    });
  });

  // Thin dark horizontal spacer between PC11 and RA81
  addBlankPanel(auxBay, 1.312, 0.048);

  // --- RA81 456 MB MSCP Winchester Disk Drive ---
  const ra81 = new THREE.Group();
  ra81.name = 'RA81_Drive_0';
  ra81.position.set(0, 1.09, H960_FRONT_Z - 0.014);
  auxBay.add(ra81);

  const raW = 0.496;
  const raH = 0.382;
  const raBacking = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(raW, raH, 0.024)), cavityMat);
  raBacking.position.z = -0.006; // front at +0.006
  ra81.add(raBacking);

  // Sculpted upper putty-cream cover with subtle top chamfer seam
  const raUpper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(raW, 0.145, 0.020)), puttyFrameMat);
  raUpper.position.set(0, 0.118, 0.012); // front at +0.022
  raUpper.castShadow = true;
  raUpper.receiveShadow = true;
  ra81.add(raUpper);
  const raSeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(raW - 0.004, 0.004, 0.006)), darkHubMat);
  raSeam.position.set(0, 0.184, 0.021);
  ra81.add(raSeam);

  // Recessed dark-slate horizontal RA81 control fascia strip (y ∈ [-0.036, +0.046])
  const raLeftCheek = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.082, 0.020)), puttyFrameMat);
  raLeftCheek.position.set(-raW / 2 + 0.007, 0.005, 0.012);
  const raRightCheek = raLeftCheek.clone();
  raRightCheek.position.x = raW / 2 - 0.007;
  ra81.add(raLeftCheek, raRightCheek);

  const raTex = trackTex(createRA81FaceTexture(maxAniso, 0));
  const raCtrlW = 0.468;
  const raCtrlH = 0.078;
  const raFace = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(raCtrlW, raCtrlH)),
    trackMat(new THREE.MeshStandardMaterial({ map: raTex, roughness: 0.50, metalness: 0.08, envMapIntensity: 0.24 })),
  );
  raFace.position.set(0, 0.005, 0.0115); // recessed ~10.5 mm behind upper cover!
  ra81.add(raFace);

  const raButtons: ReadonlyArray<{
    lbl: string; baseHex: string; glowHex: string; textHex: string; lit: boolean; emissive?: number; halo?: number;
  }> = [
    { lbl: 'RUN', baseHex: '#3c78c8', glowHex: '#4a98ff', textHex: '#ffffff', lit: true, emissive: 1.45, halo: 0.48 },
    { lbl: 'RDY', baseHex: '#2f9c5b', glowHex: '#3cff7e', textHex: '#ffffff', lit: true, emissive: 1.50, halo: 0.52 },
    { lbl: 'FLT', baseHex: '#d43f48', glowHex: '#ff303c', textHex: '#ffffff', lit: false },
    { lbl: 'PROT', baseHex: '#d8a636', glowHex: '#ffbf32', textHex: '#18181b', lit: false },
  ];
  raButtons.forEach((b, bi) => {
    const cx = 698 + bi * 82;
    const u = cx / 1024;
    const bx = (u - 0.5) * raCtrlW;
    addBacklitButton({
      parent: ra81,
      x: bx,
      y: 0.006,
      z: 0.016,
      w: 0.029,
      h: 0.032,
      depth: 0.0085,
      label: b.lbl,
      baseHex: b.baseHex,
      glowHex: b.glowHex,
      textHex: b.textHex,
      lit: b.lit,
      emissiveIntensity: b.emissive,
      haloOpacity: b.halo,
      haloScale: 2.3,
    });
  });

  // Mid putty panel + truly recessed full-width horizontal handle groove + lower louvered intake
  const raMid = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(raW, 0.072, 0.018)), puttyFrameMat);
  raMid.position.set(0, -0.072, 0.011); // front at +0.020
  ra81.add(raMid);
  const raHandleLip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(raW - 0.044, 0.006, 0.014)), steelRailMat);
  raHandleLip.position.set(0, -0.114, 0.013);
  ra81.add(raHandleLip);
  const raLower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(raW, 0.040, 0.018)), puttyFrameMat);
  raLower.position.set(0, -0.150, 0.011); // y ∈ [-0.170, -0.130]
  ra81.add(raLower);
  // Bottom air-intake slats in dark recess (y ∈ [-0.191, -0.170])
  for (let i = 0; i < 3; i++) {
    const slat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(raW - 0.036, 0.004, 0.012)), steelRailMat);
    slat.position.set(0, -0.174 - i * 0.006, 0.009);
    ra81.add(slat);
  }

  // --- UDA50 MSCP Controller faceplate ---
  const udaPanel = new THREE.Group();
  udaPanel.name = 'UDA50_Controller';
  udaPanel.position.set(0, 0.80, H960_FRONT_Z - 0.012);
  auxBay.add(udaPanel);
  const udaBezel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.494, 0.165, 0.022)), puttyFrameMat);
  udaPanel.add(udaBezel);
  const udaFace = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.468, 0.140, 0.020)), crinkleMat);
  udaFace.position.z = 0.004; // front at +0.014
  udaPanel.add(udaFace);
  // 3 small status indicators on UDA50
  [
    { x: 0.14, baseHex: '#2f9c5b', glowHex: '#3cff7e', lbl: 'PWR' },
    { x: 0.175, baseHex: '#3c78c8', glowHex: '#4a98ff', lbl: 'ACT' },
    { x: 0.21, baseHex: '#d43f48', glowHex: '#ff303c', lbl: 'ERR' },
  ].forEach((led, li) => {
    addBacklitButton({
      parent: udaPanel,
      x: led.x,
      y: 0.02,
      z: 0.0185,
      w: 0.024,
      h: 0.022,
      depth: 0.007,
      label: led.lbl,
      baseHex: led.baseHex,
      glowHex: led.glowHex,
      textHex: '#ffffff',
      lit: li < 2,
      emissiveIntensity: li === 0 ? 1.4 : 1.15,
      haloOpacity: li === 0 ? 0.42 : 0.34,
      haloScale: 2.2,
    });
  });

  // Lower vented rack blanking panels closing Bay 4 down to the kick plate
  addBlankPanel(auxBay, 0.56, 0.30);
  addBlankPanel(auxBay, 0.24, 0.31);

  // =========================================================================
  // PAIR OF FREESTANDING FLOOR-STANDING DEC RP06 MASSBUS DISK DRIVES
  // Classic waist-high "washing machine" cabinets right beside Bay 4
  // (0.78 × 0.84 × 0.94 m) with domed acrylic hatch & spinning 14" disk pack.
  // =========================================================================
  const rp06ShadowTex = trackTex(createContactShadowTexture());
  const rp06ShadowGeo = trackGeo(new THREE.PlaneGeometry(1.16, 1.24));
  rp06ShadowGeo.rotateX(-Math.PI / 2);
  const rp06ShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: rp06ShadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
  );

  const rp06OrangeAccentMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b6ca8, roughness: 0.56, metalness: 0.14 }),
  );
  const rp06PlatterGeo = trackGeo(new THREE.CylinderGeometry(0.175, 0.175, 0.006, 36));
  const rp06SpacerGeo = trackGeo(new THREE.CylinderGeometry(0.115, 0.115, 0.011, 24));
  const rp06TopCapGeo = trackGeo(new THREE.CylinderGeometry(0.178, 0.178, 0.012, 36));
  const rp06KnobGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.044, 0.030, 18));

  // Position and yaw come from the shared room layout (the pair flanks the
  // H960 suite, mirrored about its mid-plane); the second unit is the one with
  // the lit write-protect lamp.
  const rp06Units: ReadonlyArray<{ x: number; z: number; yaw: number; protLit: boolean }> =
    RP06_RACKS.map((anchor, idx) => ({
      x: anchor.position[0],
      z: anchor.position[2],
      yaw: anchor.yaw,
      protLit: idx === 1,
    }));

  rp06Units.forEach((cfg, idx) => {
    const rp = new THREE.Group();
    rp.name = `RP06_Drive_${idx}`;
    rp.position.set(cfg.x, 0, cfg.z);
    rp.rotation.y = cfg.yaw;
    root.add(rp);

    // Grounded floor contact shadow decal
    const sh = new THREE.Mesh(rp06ShadowGeo, rp06ShadowMat);
    sh.position.y = 0.002;
    sh.raycast = noopRaycast;
    rp.add(sh);

    const w = RP06_FOOTPRINT.width;
    const d = RP06_FOOTPRINT.depth;

    // Dark recessed plinth / toe-kick (y ∈ [0, 0.09])
    const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w - 0.06, 0.09, d - 0.08)), cavityMat);
    plinth.position.set(0, 0.045, -0.01);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    rp.add(plinth);

    // Main cream/putty steel body (y ∈ [0.09, 0.83])
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 0.74, d)), puttyFrameMat);
    body.position.set(0, 0.46, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    rp.add(body);

    // Matte-charcoal front lower service door panel (z proud of body front +0.42 by 4 mm)
    const frontDoor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w - 0.04, 0.50, 0.016)), crinkleMat);
    frontDoor.position.set(0, 0.37, d / 2 + 0.008);
    frontDoor.receiveShadow = true;
    rp.add(frontDoor);

    // Subtle DEC blue trim stripe wrapping front waist seam
    const waistTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.006, 0.016, d + 0.006)), rp06OrangeAccentMat);
    waistTrim.position.set(0, 0.635, 0);
    rp.add(waistTrim);

    // Front recessed lower louvered cooling grille (y ∈ [0.16, 0.31], strictly proud of frontDoor!)
    const grilleBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w - 0.14, 0.15, 0.006)), cavityMat);
    grilleBack.position.set(0, 0.235, d / 2 + 0.018);
    rp.add(grilleBack);
    for (let s = 0; s < 5; s++) {
      const slat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w - 0.16, 0.008, 0.012)), steelRailMat);
      slat.position.set(0, 0.18 + s * 0.027, d / 2 + 0.023);
      slat.rotation.x = 0.35;
      rp.add(slat);
    }

    // Upper front dark-slate control fascia (`digital RP06 UNIT n · 176 MB`)
    const ctrlBacking = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w - 0.03, 0.155, 0.016)), cavityMat);
    ctrlBacking.position.set(0, 0.735, d / 2 + 0.008);
    rp.add(ctrlBacking);

    const rpTex = trackTex(createRP06ControlTexture(maxAniso, idx));
    const ctrlW = w - 0.05;
    const ctrlH = 0.138;
    const ctrlFace = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(ctrlW, ctrlH)),
      trackMat(new THREE.MeshStandardMaterial({ map: rpTex, roughness: 0.50, metalness: 0.08, envMapIntensity: 0.24 })),
    );
    ctrlFace.position.set(0, 0.735, d / 2 + 0.018);
    rp.add(ctrlFace);

    // 4 real 3D backlit DEC pushbuttons on the RP06 operator strip
    const rpButtons: ReadonlyArray<{
      lbl: string; baseHex: string; glowHex: string; textHex: string; lit: boolean; emissive?: number; halo?: number;
    }> = [
      { lbl: 'STRT', baseHex: '#3c78c8', glowHex: '#4a98ff', textHex: '#ffffff', lit: true, emissive: 1.45, halo: 0.48 },
      { lbl: 'RDY', baseHex: '#2f9c5b', glowHex: '#3cff7e', textHex: '#ffffff', lit: true, emissive: 1.52, halo: 0.54 },
      { lbl: 'FLT', baseHex: '#d43f48', glowHex: '#ff303c', textHex: '#ffffff', lit: false },
      { lbl: 'PROT', baseHex: '#d8a636', glowHex: '#ffbf32', textHex: '#18181b', lit: cfg.protLit, emissive: 1.32, halo: 0.44 },
    ];
    rpButtons.forEach((b, bi) => {
      const cx = 690 + bi * 86;
      const u = cx / 1024;
      const bx = (u - 0.5) * ctrlW;
      addBacklitButton({
        parent: rp,
        x: bx,
        y: 0.742,
        z: d / 2 + 0.0225,
        w: 0.044,
        h: 0.044,
        depth: 0.010,
        label: b.lbl,
        baseHex: b.baseHex,
        glowHex: b.glowHex,
        textHex: b.textHex,
        lit: b.lit,
        emissiveIntensity: b.emissive,
        haloOpacity: b.halo,
        haloScale: 2.3,
      });
    });

    // Top deck perimeter surround creating a real recessed disk-pack well (y ∈ [0.83, 0.90])
    // Well opening: x ∈ [-0.24, +0.24], z ∈ [-0.24, +0.24]
    const rimH = 0.070;
    const rimY = 0.83 + rimH / 2;
    const rimLeft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.15, rimH, d)), puttyFrameMat);
    rimLeft.position.set(-0.315, rimY, 0);
    const rimRight = rimLeft.clone();
    rimRight.position.x = 0.315;
    const rimBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.48, rimH, 0.18)), puttyFrameMat);
    rimBack.position.set(0, rimY, -0.33);
    const rimFront = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.48, rimH, 0.18)), puttyFrameMat);
    rimFront.position.set(0, rimY, 0.33);
    rp.add(rimLeft, rimRight, rimBack, rimFront);

    // Dark recessed well floor & inner collar (strictly below top deck rim!)
    const wellFloor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.48, 0.008, 0.48)), cavityMat);
    wellFloor.position.set(0, 0.834, 0);
    rp.add(wellFloor);

    // Silver read/write actuator arm peeking from the rear of the platter well
    const armBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.036, 0.12)), aluminumMat);
    armBody.position.set(0.08, 0.862, -0.18);
    rp.add(armBody);

    // Spinning 14" multi-platter removable RP06 disk pack
    const pack = new THREE.Group();
    pack.name = `RP06_Pack_${idx}`;
    pack.position.set(0, 0.838, 0);
    for (let p = 0; p < 4; p++) {
      const py = 0.009 + p * 0.014;
      const platter = new THREE.Mesh(rp06PlatterGeo, aluminumMat);
      platter.position.y = py;
      pack.add(platter);
      if (p < 3) {
        const spacer = new THREE.Mesh(rp06SpacerGeo, darkHubMat);
        spacer.position.y = py + 0.007;
        pack.add(spacer);
      }
    }
    const topCap = new THREE.Mesh(rp06TopCapGeo, reelCreamMat);
    topCap.position.y = 0.064;
    pack.add(topCap);
    const handleKnob = new THREE.Mesh(rp06KnobGeo, rp06OrangeAccentMat);
    handleKnob.position.y = 0.082;
    pack.add(handleKnob);
    rp.add(pack);
    rp06Packs.push(pack);

    // Hinged tinted acrylic top hatch frame covering the disk-pack well (y = 0.945, clear of knob at 0.935!)
    const hatchFrameGeo = trackGeo(new THREE.BoxGeometry(0.51, 0.014, 0.018));
    const hFront = new THREE.Mesh(hatchFrameGeo, darkHubMat);
    hFront.position.set(0, 0.942, 0.255);
    const hBack = hFront.clone();
    hBack.position.z = -0.255;
    const hSideGeo = trackGeo(new THREE.BoxGeometry(0.018, 0.014, 0.492));
    const hLeft = new THREE.Mesh(hSideGeo, darkHubMat);
    hLeft.position.set(-0.246, 0.942, 0);
    const hRight = hLeft.clone();
    hRight.position.x = 0.246;
    const hatchHandle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.010, 0.022)), aluminumMat);
    hatchHandle.position.set(0, 0.944, 0.272);
    rp.add(hFront, hBack, hLeft, hRight, hatchHandle);

    const hatchGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.472, 0.488)), smokedGlassMat);
    hatchGlass.rotation.x = -Math.PI / 2;
    hatchGlass.position.set(0, 0.942, 0);
    hatchGlass.renderOrder = 2;
    rp.add(hatchGlass);

    // Clear smoked-acrylic side skirts seating the domed hood cleanly onto the deck at y = 0.90
    const skirtH = 0.038;
    const skirtY = 0.90 + skirtH / 2;
    const hoodFB = trackGeo(new THREE.PlaneGeometry(0.492, skirtH));
    const hSkirtF = new THREE.Mesh(hoodFB, smokedGlassMat);
    hSkirtF.position.set(0, skirtY, 0.252);
    hSkirtF.renderOrder = 2;
    const hSkirtB = new THREE.Mesh(hoodFB, smokedGlassMat);
    hSkirtB.rotation.y = Math.PI;
    hSkirtB.position.set(0, skirtY, -0.252);
    hSkirtB.renderOrder = 2;
    const hoodLR = trackGeo(new THREE.PlaneGeometry(0.504, skirtH));
    const hSkirtL = new THREE.Mesh(hoodLR, smokedGlassMat);
    hSkirtL.rotation.y = -Math.PI / 2;
    hSkirtL.position.set(-0.246, skirtY, 0);
    hSkirtL.renderOrder = 2;
    const hSkirtR = new THREE.Mesh(hoodLR, smokedGlassMat);
    hSkirtR.rotation.y = Math.PI / 2;
    hSkirtR.position.set(0.246, skirtY, 0);
    hSkirtR.renderOrder = 2;
    rp.add(hSkirtF, hSkirtB, hSkirtL, hSkirtR);

    // Rear metal hinge blocks anchoring the dust hood to the top deck
    const hingeBlockGeo = trackGeo(new THREE.BoxGeometry(0.044, 0.036, 0.022));
    [-0.14, 0.14].forEach((hx) => {
      const hb = new THREE.Mesh(hingeBlockGeo, aluminumMat);
      hb.position.set(hx, 0.918, -0.264);
      rp.add(hb);
    });
  });

  // --- Subtle Peripheral Motion ---
  let tapeClock = 0;
  let lastPowered = true;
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
    if (te16VacLoops.length >= 2) {
      const bob = Math.sin(tapeClock * 0.52) * 0.016 * (running ? 1.0 : 0.2);
      te16VacLoops[0].position.y = 0.044 + bob;
      te16VacLoops[1].position.y = 0.036 - bob;
    }

    // Subtle paper-tape reel motion on PTR11 and spinning 14" RP06 disk packs
    if (ptr11Reels.length >= 2) {
      const ptrSpeed = running ? 0.55 : 0.0;
      ptr11Reels[0].rotation.z -= dt * ptrSpeed;
      ptr11Reels[1].rotation.z -= dt * ptrSpeed * 1.18;
    }
    for (const pack of rp06Packs) {
      pack.rotation.y += dt * (running ? 6.4 : 1.4);
    }

    // Subtle disk RD / WT indicator flicker when the CPU is running.
    if (lastPowered) {
      for (const act of activityButtons) {
        const wave = Math.sin(tapeClock * (act.kind === 'rd' ? 6.2 : 3.9) + act.phase);
        const burst = Math.sin(tapeClock * (act.kind === 'rd' ? 2.3 : 1.7) + act.phase * 1.4);
        const level = running ? (wave > 0.25 && burst > -0.2 ? 1.0 : 0.12) : 0.0;
        act.mat.emissiveIntensity = act.baseIntensity * level;
        act.haloMat.opacity = act.baseHaloOpacity * level;
      }
    }
  };

  const setPoweredVisual = (powered: boolean) => {
    lastPowered = powered;
    marqueeMats.forEach((m) => {
      m.emissiveIntensity = powered ? 0.24 : 0.02;
    });
    indicatorEntries.forEach(({ mat, onIntensity, haloMat, haloOpacity }) => {
      mat.emissiveIntensity = powered ? onIntensity : 0.0;
      if (haloMat && haloOpacity !== undefined) {
        haloMat.opacity = powered ? haloOpacity : 0.0;
      }
    });
    if (!powered) {
      for (const act of activityButtons) {
        act.mat.emissiveIntensity = 0;
        act.haloMat.opacity = 0;
      }
    }
  };

  // --- Safe zero-loss batching: deduplicate identical static materials,
  // merge static sibling meshes sharing the same material/flags, and freeze
  // static local matrices. Animated groups, named meshes, and power/activity
  // materials are strictly excluded so motion, picking, and indicators stay 1:1.
  const dynamicMats = new Set<THREE.Material>(marqueeMats);
  indicatorEntries.forEach(({ mat, haloMat }) => {
    dynamicMats.add(mat);
    if (haloMat) dynamicMats.add(haloMat);
  });
  activityButtons.forEach(({ mat, haloMat }) => {
    dynamicMats.add(mat);
    dynamicMats.add(haloMat);
  });

  const dynamicRoots = new Set<THREE.Object3D>([
    ...tu56Reels,
    ...te16Reels,
    ...te16VacLoops,
    ...ptr11Reels,
    ...rp06Packs,
  ]);
  const isInsideDynamic = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== root) {
      if (dynamicRoots.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  };

  const materialKey = (mat: THREE.Material): string | null => {
    if (dynamicMats.has(mat)) return null;
    if (mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return null;
    const base = [
      mat.type,
      mat.transparent ? 1 : 0,
      mat.opacity.toFixed(4),
      mat.depthWrite ? 1 : 0,
      mat.depthTest ? 1 : 0,
      mat.side,
      mat.blending,
      mat.alphaTest.toFixed(4),
      mat.polygonOffset ? 1 : 0,
      mat.polygonOffsetFactor,
      mat.polygonOffsetUnits,
      mat.vertexColors ? 1 : 0,
      mat.visible ? 1 : 0,
    ];
    if (mat instanceof THREE.MeshBasicMaterial) {
      base.push(
        mat.color.getHexString(),
        mat.map?.uuid ?? '',
        mat.alphaMap?.uuid ?? '',
        mat.toneMapped ? 1 : 0,
        mat.fog ? 1 : 0,
      );
      return base.join('|');
    }
    if (mat instanceof THREE.MeshStandardMaterial) {
      base.push(
        mat.color.getHexString(),
        mat.emissive.getHexString(),
        mat.emissiveIntensity.toFixed(4),
        mat.roughness.toFixed(4),
        mat.metalness.toFixed(4),
        mat.envMapIntensity.toFixed(4),
        mat.flatShading ? 1 : 0,
        mat.wireframe ? 1 : 0,
        mat.bumpScale.toFixed(4),
        mat.normalScale.x.toFixed(4),
        mat.normalScale.y.toFixed(4),
        mat.map?.uuid ?? '',
        mat.normalMap?.uuid ?? '',
        mat.roughnessMap?.uuid ?? '',
        mat.metalnessMap?.uuid ?? '',
        mat.bumpMap?.uuid ?? '',
        mat.emissiveMap?.uuid ?? '',
        mat.alphaMap?.uuid ?? '',
      );
      if (mat instanceof THREE.MeshPhysicalMaterial) {
        base.push(
          mat.clearcoat.toFixed(4),
          mat.clearcoatRoughness.toFixed(4),
          mat.transmission.toFixed(4),
          mat.ior.toFixed(4),
          mat.thickness.toFixed(4),
          mat.reflectivity.toFixed(4),
          mat.specularIntensity.toFixed(4),
          mat.specularColor.getHexString(),
          mat.attenuationColor.getHexString(),
          mat.attenuationDistance,
        );
      }
      return base.join('|');
    }
    return null;
  };

  const canonicalMats = new Map<string, THREE.Material>();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || Array.isArray(obj.material)) return;
    if (isInsideDynamic(obj)) return;
    const key = materialKey(obj.material);
    if (!key) return;
    const existing = canonicalMats.get(key);
    if (existing) {
      obj.material = existing;
    } else {
      canonicalMats.set(key, obj.material);
    }
  });

  // Merge static unnamed sibling meshes sharing identical material and render flags.
  const groupsToBatch: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj.children.length > 1 && !isInsideDynamic(obj)) {
      groupsToBatch.push(obj);
    }
  });
  for (const parent of groupsToBatch) {
    const buckets = new Map<string, THREE.Mesh[]>();
    for (const child of parent.children) {
      if (!(child instanceof THREE.Mesh)) continue;
      if (child instanceof THREE.InstancedMesh) continue;
      if (child.children.length > 0 || child.name !== '' || !child.visible) continue;
      if (isInsideDynamic(child) || Array.isArray(child.material)) continue;
      const attrSig = Object.keys(child.geometry.attributes).sort().join(',');
      if (!attrSig) continue;
      const key = [
        child.material.uuid,
        child.castShadow ? 1 : 0,
        child.receiveShadow ? 1 : 0,
        child.renderOrder,
        child.layers.mask,
        child.frustumCulled ? 1 : 0,
        attrSig,
      ].join('|');
      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      list.push(child);
    }
    for (const list of buckets.values()) {
      if (list.length < 2) continue;
      const sample = list[0];
      const prepared: THREE.BufferGeometry[] = [];
      for (const m of list) {
        m.updateMatrix();
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        g.applyMatrix4(m.matrix);
        prepared.push(g);
      }
      const merged = mergeGeometries(prepared, false);
      prepared.forEach((g) => g.dispose());
      if (!merged) continue;
      merged.computeBoundingSphere();
      geometries.push(merged);
      const batched = new THREE.Mesh(merged, sample.material);
      batched.castShadow = sample.castShadow;
      batched.receiveShadow = sample.receiveShadow;
      batched.renderOrder = sample.renderOrder;
      batched.layers.mask = sample.layers.mask;
      batched.frustumCulled = sample.frustumCulled;
      list.forEach((m) => parent.remove(m));
      parent.add(batched);
    }
  }

  // Freeze local matrices on all static nodes inside the rack suite.
  root.traverse((obj) => {
    if (obj === root || isInsideDynamic(obj)) return;
    obj.updateMatrix();
    obj.matrixAutoUpdate = false;
  });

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
