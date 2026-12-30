import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {
  createContactShadowTexture,
  createServerFloorTexture,
} from '../pdp11/panelTextures';
import type { LightingMode } from './views/types';

export interface SoloEnvironmentApi {
  applyLighting: (mode: LightingMode) => void;
  /**
   * Resizes the single grounding shadow under the staged device.
   * Called whenever the solo device changes or the stage is re-entered.
   */
  setContactShadow: (width: number, depth: number, opacity: number) => void;
  dispose: () => void;
}

/** Solo stage footprint; large enough that the fog swallows the horizon. */
const SOLO_FLOOR_SIZE = 24;

/** Raised-floor tile period used by the shared floor texture (18 m / 12 tiles). */
const FLOOR_TILE_PERIOD = 1.5;

/**
 * Neutral studio environment for the solo (single device) scene. Runs on the
 * same WebGLRenderer as the room scene, so it never creates its own context.
 * When the room environment passes its PMREM texture the generator is skipped.
 */
export function createSoloEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
  envTexture?: THREE.Texture,
): SoloEnvironmentApi {
  const nightBg = new THREE.Color(0x0d1218);
  const studioBg = new THREE.Color(0x1b2532);
  scene.background = studioBg.clone();
  const fog = new THREE.FogExp2(0x1b2532, 0.05);
  scene.fog = fog;

  // Borrow the room IBL when available; only a self-owned PMREM is disposed here.
  let ownedEnvTex: THREE.Texture | null = null;
  if (envTexture) {
    scene.environment = envTexture;
  } else {
    const pmrem = new THREE.PMREMGenerator(renderer);
    ownedEnvTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = ownedEnvTex;
    pmrem.dispose();
  }

  const hemi = new THREE.HemisphereLight(0x9db9dc, 0x2a2520, 1.05);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xffe9d2, 2.05);
  keyLight.position.set(2.6, 4.4, 3.2);
  keyLight.castShadow = !isSoftwareGl;
  const shadowSize = isSoftwareGl ? 1024 : 2048;
  keyLight.shadow.mapSize.set(shadowSize, shadowSize);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 14;
  const sd = 3.2;
  keyLight.shadow.camera.left = -sd;
  keyLight.shadow.camera.right = sd;
  keyLight.shadow.camera.top = sd;
  keyLight.shadow.camera.bottom = -sd;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x5f9fe8, 1.0);
  rimLight.position.set(-2.4, 2.6, -2.6);
  scene.add(rimLight);

  let softbox: THREE.RectAreaLight | null = null;
  if (!isSoftwareGl) {
    RectAreaLightUniformsLib.init();
    softbox = new THREE.RectAreaLight(0xffeedb, 1.0, 2.4, 1.2);
    softbox.position.set(-1.6, 2.1, 2.2);
    softbox.lookAt(0, 0.9, 0.2);
    scene.add(softbox);
  }

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const floorTex = createServerFloorTexture(maxAniso);
  floorTex.repeat.set(SOLO_FLOOR_SIZE / FLOOR_TILE_PERIOD, SOLO_FLOOR_SIZE / FLOOR_TILE_PERIOD);
  const floorGeo = new THREE.PlaneGeometry(SOLO_FLOOR_SIZE, SOLO_FLOOR_SIZE);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    color: 0xd4dae3,
    roughness: 0.76,
    metalness: 0.08,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = -0.001;
  floor.receiveShadow = true;
  scene.add(floor);

  // One reusable grounding shadow; only its scale/opacity follow the device.
  const shadowTex = createContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(1, 1);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.85,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  // Plane local Y maps onto world Z after this rotation, so scale.y is depth.
  shadowMesh.rotation.x = -Math.PI / 2;
  const shadowGroup = new THREE.Group();
  shadowGroup.position.set(0, 0.001, 0);
  shadowGroup.add(shadowMesh);
  scene.add(shadowGroup);

  const setContactShadow = (width: number, depth: number, opacity: number) => {
    shadowMesh.scale.set(Math.max(0.01, width), Math.max(0.01, depth), 1);
    shadowMat.opacity = opacity;
  };

  const applyLighting = (mode: LightingMode) => {
    if (mode === 'night') {
      scene.background = nightBg.clone();
      fog.color.copy(nightBg);
      fog.density = 0.06;
      hemi.intensity = 0.78;
      keyLight.intensity = 1.65;
      rimLight.intensity = 0.85;
      if (softbox) softbox.intensity = 0.7;
      floorMat.color.setHex(0x8f9aa8);
    } else {
      scene.background = studioBg.clone();
      fog.color.copy(studioBg);
      fog.density = 0.04;
      hemi.intensity = 1.05;
      keyLight.intensity = 2.05;
      rimLight.intensity = 1.0;
      if (softbox) softbox.intensity = 1.0;
      floorMat.color.setHex(0xd4dae3);
    }
  };

  const dispose = () => {
    scene.remove(hemi, keyLight, rimLight);
    if (softbox) scene.remove(softbox);
    scene.remove(floor);
    scene.remove(shadowGroup);

    floorGeo.dispose();
    floorMat.dispose();
    floorTex.dispose();
    shadowGeo.dispose();
    shadowMat.dispose();
    shadowTex.dispose();
    ownedEnvTex?.dispose();

    scene.environment = null;
    scene.fog = null;
    scene.background = null;
  };

  return {
    applyLighting,
    setContactShadow,
    dispose,
  };
}
