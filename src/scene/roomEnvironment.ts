import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {
  createContactShadowTexture,
  createServerFloorTexture,
} from '../pdp11/panelTextures';
import { PANEL_MOUNT_POS } from '../pdp11/rackGeometry';
import { createRoomCeiling } from './roomCeiling';
import { createRoomWalls } from './roomWalls';
import { ROOM_FLOOR_SIZE } from './roomLayout';
import type { LightingMode, Vec3 } from './views/types';

export interface ContactShadowParams {
  width: number;
  depth: number;
  position: Vec3;
  yaw?: number;
  opacity?: number;
}

export interface RoomEnvironmentApi {
  applyLighting: (mode: LightingMode) => void;
  setPanelDetached: (detached: boolean) => void;
  /**
   * Keeps the suspended ceiling in sync with the camera height: above the tile
   * plane it hides, so the high overview camera still looks into an open room.
   */
  syncCeiling: (cameraY: number) => void;
  createContactShadow: (params: ContactShadowParams) => THREE.Group;
  /**
   * Pre-filtered PMREM environment texture owned by the room environment.
   * Read-only for other consumers (e.g. the solo studio scene): the room
   * environment disposes it, so nobody else may do so.
   */
  envTexture: THREE.Texture;
  dispose: () => void;
}

/**
 * Owns the shared room shell: floor, walls, fog, environment map and the
 * night/studio lighting rig. One instance per WebGL scene.
 */
export function createRoomEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
): RoomEnvironmentApi {
  const nightBg = new THREE.Color(0x0f151e);
  const studioBg = new THREE.Color(0x233040);
  scene.background = nightBg.clone();
  const fog = new THREE.FogExp2(0x0f151e, 0.055);
  scene.fog = fog;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0x88acd4, 0x26211e, 0.72);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xffe6cc, 1.45);
  keyLight.position.set(2.6, 4.6, 3.4);
  keyLight.castShadow = !isSoftwareGl;
  const shadowSize = isSoftwareGl ? 1024 : 2048;
  keyLight.shadow.mapSize.set(shadowSize, shadowSize);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 16;
  const sd = 4.6;
  keyLight.shadow.camera.left = -sd;
  keyLight.shadow.camera.right = sd;
  keyLight.shadow.camera.top = sd;
  keyLight.shadow.camera.bottom = -sd;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x5c9ce6, 0.92);
  rimLight.position.set(-2.2, 2.6, -2.2);
  scene.add(rimLight);

  const panelSpot = new THREE.SpotLight(0xfff1dc, 1.8, 4.5, Math.PI / 4.2, 0.62, 1.6);
  panelSpot.position.set(PANEL_MOUNT_POS.x, 2.25, 1.65);
  panelSpot.target.position.set(PANEL_MOUNT_POS.x, PANEL_MOUNT_POS.y, PANEL_MOUNT_POS.z);
  scene.add(panelSpot);
  scene.add(panelSpot.target);

  let softbox: THREE.RectAreaLight | null = null;
  if (!isSoftwareGl) {
    RectAreaLightUniformsLib.init();
    softbox = new THREE.RectAreaLight(0xffeed6, 0.55, 2.6, 1.1);
    softbox.position.set(-1.5, 2.2, 2.0);
    softbox.lookAt(0, 0.92, 0.2);
    scene.add(softbox);
  }

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const floorTex = createServerFloorTexture(maxAniso);
  const floorGeo = new THREE.PlaneGeometry(ROOM_FLOOR_SIZE, ROOM_FLOOR_SIZE);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.1,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = -0.001;
  floor.receiveShadow = true;
  scene.add(floor);

  // Painted wall shell with the Night Shift paint bands, skirting board and
  // ceiling wall angle; the ceiling closes the room from above.
  const walls = createRoomWalls();
  scene.add(walls.group);

  // Suspended ceiling with the troffer lamps closes the room from above.
  // Its light group stays in the scene even when the ceiling hides itself.
  const ceiling = createRoomCeiling(maxAniso, isSoftwareGl);
  scene.add(ceiling.group, ceiling.lights);

  const shadowTex = createContactShadowTexture();
  const shadowGeos: THREE.BufferGeometry[] = [];
  const shadowMats: THREE.Material[] = [];
  const shadowGroups: THREE.Group[] = [];

  const applyLighting = (mode: LightingMode) => {
    ceiling.applyLighting(mode);
    walls.applyLighting(mode);
    if (mode === 'night') {
      scene.background = nightBg.clone();
      fog.color.copy(nightBg);
      fog.density = 0.055;
      hemi.color.setHex(0x88acd4);
      hemi.groundColor.setHex(0x241f1c);
      hemi.intensity = 0.72;
      keyLight.intensity = 1.45;
      rimLight.intensity = 0.92;
      panelSpot.intensity = 2.0;
      if (softbox) softbox.intensity = 0.55;
      floorMat.color.setHex(0x9aa4b2);
      renderer.toneMappingExposure = 1.06;
    } else {
      scene.background = studioBg.clone();
      fog.color.copy(studioBg);
      fog.density = 0.035;
      hemi.color.setHex(0xc8dcf4);
      hemi.groundColor.setHex(0x52483f);
      hemi.intensity = 1.15;
      keyLight.intensity = 2.3;
      rimLight.intensity = 1.25;
      panelSpot.intensity = 0.9;
      if (softbox) softbox.intensity = 1.25;
      floorMat.color.setHex(0xd4dae3);
      renderer.toneMappingExposure = 1.12;
    }
  };

  const setPanelDetached = (detached: boolean) => {
    panelSpot.position.set(PANEL_MOUNT_POS.x, 2.25, detached ? 2.05 : 1.65);
    panelSpot.target.position.set(
      PANEL_MOUNT_POS.x,
      PANEL_MOUNT_POS.y,
      PANEL_MOUNT_POS.z + (detached ? 0.44 : 0),
    );
    panelSpot.target.updateMatrixWorld();
  };

  const createContactShadow = (params: ContactShadowParams): THREE.Group => {
    const group = new THREE.Group();
    group.position.set(params.position[0], 0.001, params.position[2]);
    group.rotation.y = params.yaw ?? 0;

    const geo = new THREE.PlaneGeometry(params.width, params.depth);
    const mat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: params.opacity ?? 0.85,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    group.add(mesh);

    scene.add(group);
    shadowGeos.push(geo);
    shadowMats.push(mat);
    shadowGroups.push(group);
    return group;
  };

  const syncCeiling = (cameraY: number) => {
    ceiling.syncCamera(cameraY);
  };

  const dispose = () => {
    scene.remove(hemi, keyLight, rimLight, panelSpot, panelSpot.target);
    if (softbox) scene.remove(softbox);
    scene.remove(floor, walls.group);
    scene.remove(ceiling.group, ceiling.lights);
    walls.dispose();
    ceiling.dispose();
    for (const group of shadowGroups) scene.remove(group);

    floorGeo.dispose();
    floorMat.dispose();
    floorTex.dispose();
    shadowTex.dispose();
    for (const geo of shadowGeos) geo.dispose();
    for (const mat of shadowMats) mat.dispose();

    envTex.dispose();
    scene.environment = null;
    scene.fog = null;
    scene.background = null;
  };

  return {
    applyLighting,
    setPanelDetached,
    syncCeiling,
    createContactShadow,
    envTexture: envTex,
    dispose,
  };
}
