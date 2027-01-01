import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {
  createServerFloorNormalTexture,
  createServerFloorTexture,
} from '../pdp11/panelTextures';
import { PANEL_MOUNT_POS } from '../pdp11/rackGeometry';
import { createRoomCeiling } from './roomCeiling';
import { createRoomContactShadows } from './roomContactShadows';
import { createRoomFloorGrilles } from './roomFloorGrilles';
import { createRoomProps } from './roomProps';
import { createRoughnessNoiseTexture } from './roomSurfaceMaps';
import { createRoomWalls } from './roomWalls';
import { ROOM_FLOOR_SIZE } from './roomLayout';
import type { RoomPropsState } from './roomLayout';
import type { LightingMode } from './views/types';

export interface RoomEnvironmentApi {
  applyLighting: (mode: LightingMode) => void;
  /** Independently switches the ceiling fluorescent lighting on or off. */
  setOverheadLights: (on: boolean) => void;
  setPanelDetached: (detached: boolean) => void;
  /** Shows or hides the procedural room details (blinds, chairs, cabinets, ...). */
  setRoomProps: (state: RoomPropsState) => void;
  /**
   * Keeps the suspended ceiling in sync with the camera height: above the tile
   * plane it hides, so the high overview camera still looks into an open room.
   */
  syncCeiling: (cameraY: number) => void;
  /** Advances animated exterior details (e.g. night TV tower beacons). */
  step: (dt: number) => void;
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
  const nightBg = new THREE.Color(0x090d14);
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
  // three 0.188 dropped PCFSoftShadowMap, so the penumbra comes from the PCF
  // blur radius instead: wider taps soften the contact line of every rack.
  keyLight.shadow.radius = 3;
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
  const floorNormal = createServerFloorNormalTexture(maxAniso);
  // Wear patches across the raised floor: without them the whole slab shares
  // one roughness and the specular highlight reads as flat plastic.
  const floorRoughness = createRoughnessNoiseTexture(1974, 6, 0.3);
  floorRoughness.repeat.set(4, 4);
  const floorGeo = new THREE.PlaneGeometry(ROOM_FLOOR_SIZE, ROOM_FLOOR_SIZE);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    normalMap: floorNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: floorRoughness,
    color: 0xffffff,
    // Raised slightly so the noise map averages back to matte-satin HPL sheen.
    roughness: 0.82,
    metalness: 0.06,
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

  // Tile-aligned raised-floor airflow cooling grilles in the equipment aisles.
  const floorGrilles = createRoomFloorGrilles(maxAniso);
  scene.add(floorGrilles.group);

  // Procedural room dressing: blinds, operator chairs, cabinets, extinguisher
  // and the magnetic tape shelves built on the shared ROOM_PROPS anchors.
  const roomProps = createRoomProps(isSoftwareGl);
  scene.add(roomProps.group);

  // Contact shadows ground the equipment and the floor-standing props: the key
  // light shadow alone leaves the object-floor joint as bright as open floor.
  const contactShadows = createRoomContactShadows();
  scene.add(contactShadows.group);

  let currentMode: LightingMode = 'night';
  let overheadLightsOn = false;

  const syncRoomLighting = () => {
    ceiling.applyLighting(currentMode);
    ceiling.setOverheadLights(overheadLightsOn);
    walls.applyLighting(currentMode);
    roomProps.applyLighting(currentMode);
    if (currentMode === 'night') {
      scene.background = nightBg.clone();
      fog.color.copy(nightBg);
      fog.density = overheadLightsOn ? 0.056 : 0.068;
      hemi.color.setHex(overheadLightsOn ? 0x8ea0b5 : 0x648ab8);
      hemi.groundColor.setHex(overheadLightsOn ? 0x261f1a : 0x120f0d);
      // Night mode with overhead lights off stays deeply shadowed; switching
      // them on adds a soft warm floor/ceiling bounce matching the lit tubes.
      hemi.intensity = overheadLightsOn ? 0.18 : 0.1;
      keyLight.intensity = overheadLightsOn ? 0.56 : 0.38;
      rimLight.intensity = overheadLightsOn ? 0.22 : 0.28;
      panelSpot.intensity = overheadLightsOn ? 0.85 : 1.15;
      if (softbox) softbox.intensity = overheadLightsOn ? 0.12 : 0.06;
      scene.environmentIntensity = overheadLightsOn ? 0.22 : 0.14;
      floorMat.color.setHex(overheadLightsOn ? 0x7b838f : 0x5c6472);
      renderer.toneMappingExposure = overheadLightsOn ? 0.88 : 0.78;
    } else {
      scene.background = studioBg.clone();
      fog.color.copy(studioBg);
      fog.density = 0.036;
      hemi.color.setHex(0xc4daf2);
      hemi.groundColor.setHex(0x4b433b);
      // Visible-source day mode: let the windows and (when enabled) ceiling
      // troffers carry the room; keep only subtle bounce and soft shadow key.
      hemi.intensity = overheadLightsOn ? 0.18 : 0.14;
      keyLight.intensity = overheadLightsOn ? 0.42 : 0.34;
      rimLight.intensity = 0;
      panelSpot.intensity = 0;
      if (softbox) softbox.intensity = 0;
      scene.environmentIntensity = overheadLightsOn ? 0.22 : 0.18;
      floorMat.color.setHex(0xb4bcc6);
      renderer.toneMappingExposure = overheadLightsOn ? 0.98 : 0.96;
    }
    hemi.visible = hemi.intensity > 0;
    keyLight.visible = keyLight.intensity > 0;
    rimLight.visible = rimLight.intensity > 0;
    panelSpot.visible = panelSpot.intensity > 0;
    if (softbox) softbox.visible = softbox.intensity > 0;
  };

  // Floor, walls, floor grilles and contact shadows are static after construction.
  const freezeStatic = (root: THREE.Object3D) => {
    root.traverse((obj) => {
      obj.updateMatrix();
      obj.matrixAutoUpdate = false;
    });
  };
  freezeStatic(floor);
  freezeStatic(walls.group);
  freezeStatic(floorGrilles.group);
  freezeStatic(contactShadows.group);

  const applyLighting = (mode: LightingMode) => {
    currentMode = mode;
    syncRoomLighting();
  };

  const setOverheadLights = (on: boolean) => {
    overheadLightsOn = on;
    syncRoomLighting();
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

  const setRoomProps = (state: RoomPropsState) => {
    roomProps.setVisible(state);
  };

  const syncCeiling = (cameraY: number) => {
    ceiling.syncCamera(cameraY);
  };

  const step = (dt: number) => {
    roomProps.step(dt);
  };

  const dispose = () => {
    scene.remove(hemi, keyLight, rimLight, panelSpot, panelSpot.target);
    if (softbox) scene.remove(softbox);
    scene.remove(floor, walls.group, floorGrilles.group);
    scene.remove(ceiling.group, ceiling.lights);
    scene.remove(roomProps.group, contactShadows.group);
    walls.dispose();
    ceiling.dispose();
    floorGrilles.dispose();
    roomProps.dispose();
    contactShadows.dispose();

    floorGeo.dispose();
    floorMat.dispose();
    floorTex.dispose();
    floorNormal.dispose();
    floorRoughness.dispose();
    scene.environmentIntensity = 1;

    envTex.dispose();
    scene.environment = null;
    scene.fog = null;
    scene.background = null;
  };

  return {
    applyLighting,
    setOverheadLights,
    setPanelDetached,
    setRoomProps,
    syncCeiling,
    step,
    envTexture: envTex,
    dispose,
  };
}
