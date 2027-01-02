import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PDP11ControlTarget } from '../pdp11/panelGeometry';
import { ControlSwitchId, PDP11State } from '../pdp11/pdp11Machine';
import { exportObjectToGlb, PDP11ExportStats } from '../pdp11/glbExporter';
import { ASR33ControlTarget } from '../asr33/asr33Geometry';
import { ASR33ExportStats, exportASR33ToGlb } from '../asr33/glbExporter';
import { LP11ControlId } from '../lp11/lp11Geometry';
import { exportLP11ToGlb, Lp11ExportStats } from '../lp11/glbExporter';
import { VT52KeyDef, VT52_KEY_BY_ID } from '../vt52/keyLayout';
import { VT100KeyDef, KEY_BY_ID as VT100_KEY_BY_ID } from '../vt100/keyLayout';
import { IE15KeyDef, IE15_KEY_BY_ID } from '../ie15/keyLayout';
import { exportVT100ToGlb, ExportStats } from '../vt100/glbExporter';
import { LAYOUT } from './roomLayout';
import type { DeviceId, RoomPropsState } from './roomLayout';
import { createRoomEnvironment } from './roomEnvironment';
import { createSoloEnvironment } from './soloEnvironment';
import { createPDP11Device } from './devices/pdp11Device';
import { ASR33DeviceState, createASR33Device } from './devices/asr33Device';
import { createLP11Device, LP11DeviceState } from './devices/lp11Device';
import { createVT52Device, VT52DeviceState } from './devices/vt52Device';
import { createVT100Device, VT100DeviceState } from './devices/vt100Device';
import { createIE15Device, IE15DeviceState } from './devices/ie15Device';
import {
  CAMERA_TWEEN_DURATION,
  CameraPose,
  cancelCameraTween,
  createCameraTween,
  startCameraTween,
  stepCameraTween,
} from './views/cameraTween';
import {
  getSoloDeviceForView,
  getVisibleDevicesForView,
  resolveView,
  VIEW_REGISTRY,
} from './views/registry';
import { resolvePartView } from './views/partViews';
import type { LightingMode, PDP11PanelMode, SceneMode, ViewId } from './views/types';

export interface RoomViewportHandle {
  exportPDP11SuiteGlb: () => Promise<PDP11ExportStats>;
  exportPDP11PanelGlb: () => Promise<PDP11ExportStats>;
  exportASR33Glb: () => Promise<ASR33ExportStats>;
  exportLP11Glb: () => Promise<Lp11ExportStats>;
  exportVT52Glb: () => Promise<ExportStats>;
  exportVT100Glb: () => Promise<ExportStats>;
  exportIE15Glb: () => Promise<ExportStats>;
  /** Exports every device of the room on its room placement as one GLB. */
  exportRoomGlb: () => Promise<PDP11ExportStats>;
  cancelTween: () => void;
  /** Re-applies a view preset even when it is already the active React state. */
  goToView: (viewId: ViewId) => void;
  pulseControlSwitch: (id: ControlSwitchId, dir: 'up' | 'down') => void;
  pulseKey: (id: string) => void;
  setKeyPressed: (id: string, pressed: boolean) => void;
  pulsePunchButton: (id: string) => void;
  triggerHammerStrike: () => void;
  triggerBellShake: () => void;
  pulseLP11Control: (id: LP11ControlId) => void;
  pulseVT52Key: (id: string) => void;
  setVT52KeyPressed: (id: string, pressed: boolean) => void;
  pulseVT100Key: (id: string) => void;
  setVT100KeyPressed: (id: string, pressed: boolean) => void;
  pulseIE15Key: (id: string) => void;
  setIE15KeyPressed: (id: string, pressed: boolean) => void;
}

export interface ASR33ViewportCallbacks {
  onControlDown: (target: ASR33ControlTarget) => void;
  onControlUp: (target: ASR33ControlTarget) => void;
}

export interface LP11ViewportCallbacks {
  onControlDown: (id: LP11ControlId) => void;
  onControlUp: (id: LP11ControlId) => void;
}

export interface VT52ViewportCallbacks {
  onKeyDown: (def: VT52KeyDef) => void;
  onKeyUp: (def: VT52KeyDef) => void;
}

export interface VT100ViewportCallbacks {
  onKeyDown: (def: VT100KeyDef) => void;
  onKeyUp: (def: VT100KeyDef) => void;
}

export interface IE15ViewportCallbacks {
  onKeyDown: (def: IE15KeyDef) => void;
  onKeyUp: (def: IE15KeyDef) => void;
  /** "СЕТЬ" push button on the electronics unit front panel toggles the power. */
  onPower?: () => void;
}

interface RoomViewportProps {
  view: ViewId;
  /** 'solo' renders the active device in its own studio scene, 'room' the full room. */
  sceneMode: SceneMode;
  machineState: PDP11State;
  panelMode: PDP11PanelMode;
  lightingMode: LightingMode;
  /** Independent toggle for the ceiling fluorescent lights. */
  overheadLights: boolean;
  /** Room dock toggles for the procedural room details. */
  roomProps: RoomPropsState;
  /**
   * Allows free orbit, pan and zoom with the mouse. Off locks the camera to the
   * view poses: view buttons and fly-overs still work, but the operator cannot
   * move the camera by hand.
   */
  freeCamera: boolean;
  onControlTrigger: (target: PDP11ControlTarget) => void;
  asr33State: ASR33DeviceState;
  asr33Callbacks: ASR33ViewportCallbacks;
  lp11State: LP11DeviceState;
  lp11Callbacks: LP11ViewportCallbacks;
  vt52State: VT52DeviceState;
  vt52Callbacks: VT52ViewportCallbacks;
  vt100State: VT100DeviceState;
  vt100Callbacks: VT100ViewportCallbacks;
  ie15State: IE15DeviceState;
  ie15Callbacks: IE15ViewportCallbacks;
  onDeviceSelect?: (device: DeviceId, targetView?: ViewId) => void;
}

/**
 * Single WebGL renderer / scene / camera for the whole computer room.
 * Views are camera poses resolved by the view registry; switching a view
 * flies the camera inside the same room (Night Shift Watch pattern).
 */
export const RoomViewport = forwardRef<RoomViewportHandle, RoomViewportProps>(
  function RoomViewport(
    {
      view,
      sceneMode,
      machineState,
      panelMode,
      lightingMode,
      overheadLights,
      roomProps,
      freeCamera,
      onControlTrigger,
      asr33State,
      asr33Callbacks,
      lp11State,
      lp11Callbacks,
      vt52State,
      vt52Callbacks,
      vt100State,
      vt100Callbacks,
      ie15State,
      ie15Callbacks,
      onDeviceSelect,
    },
    ref,
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [contextLost, setContextLost] = useState(false);

    const stateRef = useRef(machineState);
    const panelModeRef = useRef(panelMode);
    const lightingRef = useRef(lightingMode);
    const overheadLightsRef = useRef(overheadLights);
    const roomPropsRef = useRef(roomProps);
    const freeCameraRef = useRef(freeCamera);
    const viewRef = useRef(view);
    const sceneModeRef = useRef(sceneMode);
    const onControlRef = useRef(onControlTrigger);
    const asr33StateRef = useRef(asr33State);
    const asr33CallbacksRef = useRef(asr33Callbacks);
    const lp11StateRef = useRef(lp11State);
    const lp11CallbacksRef = useRef(lp11Callbacks);
    const vt52StateRef = useRef(vt52State);
    const vt52CallbacksRef = useRef(vt52Callbacks);
    const vt100StateRef = useRef(vt100State);
    const vt100CallbacksRef = useRef(vt100Callbacks);
    const ie15StateRef = useRef(ie15State);
    const ie15CallbacksRef = useRef(ie15Callbacks);
    const onDeviceSelectRef = useRef(onDeviceSelect);

    stateRef.current = machineState;
    panelModeRef.current = panelMode;
    lightingRef.current = lightingMode;
    overheadLightsRef.current = overheadLights;
    roomPropsRef.current = roomProps;
    freeCameraRef.current = freeCamera;
    viewRef.current = view;
    sceneModeRef.current = sceneMode;
    onControlRef.current = onControlTrigger;
    onDeviceSelectRef.current = onDeviceSelect;

    const viewEffectFirst = useRef(true);
    const panelEffectFirst = useRef(true);
    const sceneModeEffectFirst = useRef(true);

    asr33StateRef.current = asr33State;
    asr33CallbacksRef.current = asr33Callbacks;
    lp11StateRef.current = lp11State;
    lp11CallbacksRef.current = lp11Callbacks;
    vt52StateRef.current = vt52State;
    vt52CallbacksRef.current = vt52Callbacks;
    vt100StateRef.current = vt100State;
    vt100CallbacksRef.current = vt100Callbacks;
    ie15StateRef.current = ie15State;
    ie15CallbacksRef.current = ie15Callbacks;

    const apiRef = useRef<{
      setView: (viewId: ViewId) => void;
      applySceneMode: (mode: SceneMode) => void;
      applyLighting: (mode: LightingMode) => void;
      applyOverheadLights: (on: boolean) => void;
      applyRoomProps: (state: RoomPropsState) => void;
      applyFreeCamera: (free: boolean) => void;
      applyPanelMode: (mode: PDP11PanelMode) => void;
      syncMachine: (s: PDP11State) => void;
      pulseControlSwitch: (id: ControlSwitchId, dir: 'up' | 'down') => void;
      exportSuiteGlb: () => Promise<PDP11ExportStats>;
      exportPanelGlb: () => Promise<PDP11ExportStats>;
      exportASR33Glb: () => Promise<ASR33ExportStats>;
      exportLP11Glb: () => Promise<Lp11ExportStats>;
      exportVT52Glb: () => Promise<ExportStats>;
      exportVT100Glb: () => Promise<ExportStats>;
      exportIE15Glb: () => Promise<ExportStats>;
      exportRoomGlb: () => Promise<PDP11ExportStats>;
      syncASR33Paper: (
        paper: ASR33DeviceState['paper'],
        stock: ASR33DeviceState['paperStock'],
        marginGuide: boolean,
      ) => void;
      syncASR33LineMode: (mode: ASR33DeviceState['lineMode']) => void;
      syncASR33Duplex: (duplex: ASR33DeviceState['duplex']) => void;
      syncASR33PunchOn: (on: boolean) => void;
      syncASR33PunchBytes: (bytes: number[]) => void;
      syncASR33ReaderMode: (mode: ASR33DeviceState['readerMode']) => void;
      syncASR33Reader: (bytes: Uint8Array, cursor: number) => void;
      syncASR33HoodOpen: (open: boolean) => void;
      syncASR33ReaderGateOpen: (open: boolean) => void;
      syncLP11Paper: (paper: LP11DeviceState['paper']) => void;
      syncLP11PaperStock: (stock: LP11DeviceState['paperStock']) => void;
      syncLP11GridGuide: (show: boolean) => void;
      syncLP11HoodOpen: (open: boolean) => void;
      syncLP11Online: (online: boolean) => void;
      syncLP11Powered: (powered: boolean) => void;
      pulseLP11Control: (id: LP11ControlId) => void;
      syncVT52Screen: (
        terminal: VT52DeviceState['terminal'],
        phosphor: VT52DeviceState['phosphor'],
        gridGuide: boolean,
      ) => void;
      syncVT52KeypadVisible: (visible: boolean) => void;
      syncVT100Screen: (
        terminal: VT100DeviceState['terminal'],
        phosphor: VT100DeviceState['phosphor'],
        gridGuide: boolean,
      ) => void;
      syncVT100Leds: (
        online: boolean,
        local: boolean,
        kbdLocked: boolean,
        l1: boolean,
      ) => void;
      pulseVT52Key: (id: string) => void;
      setVT52KeyPressed: (id: string, pressed: boolean) => void;
      pulseVT100Key: (id: string) => void;
      setVT100KeyPressed: (id: string, pressed: boolean) => void;
      syncIE15Screen: (
        terminal: IE15DeviceState['terminal'],
        phosphor: IE15DeviceState['phosphor'],
        gridGuide: boolean,
      ) => void;
      syncIE15Indicators: (state: IE15DeviceState['indicators']) => void;
      syncIE15PowerOn: (on: boolean) => void;
      syncIE15Brightness: (value: number) => void;
      pulseIE15Key: (id: string) => void;
      setIE15KeyPressed: (id: string, pressed: boolean) => void;
      pulseKey: (id: string) => void;
      setKeyPressed: (id: string, pressed: boolean) => void;
      pulsePunchButton: (id: string) => void;
      triggerHammerStrike: () => void;
      triggerBellShake: () => void;
      cancelTween: () => void;
    } | null>(null);

    useImperativeHandle(ref, () => ({
      async exportPDP11SuiteGlb() {
        const api = apiRef.current;
        if (!api) throw new Error('3D сцена ещё не готова');
        return api.exportSuiteGlb();
      },
      async exportPDP11PanelGlb() {
        const api = apiRef.current;
        if (!api) throw new Error('3D сцена ещё не готова');
        return api.exportPanelGlb();
      },
      async exportASR33Glb() {
        const api = apiRef.current;
        if (!api) throw new Error('3D сцена ещё не готова');
        return api.exportASR33Glb();
      },
      async exportLP11Glb() {
        const api = apiRef.current;
        if (!api) throw new Error('3D сцена ещё не готова');
        return api.exportLP11Glb();
      },
      async exportVT52Glb() {
        const api = apiRef.current;
        if (!api) throw new Error('3D сцена ещё не готова');
        return api.exportVT52Glb();
      },
      async exportVT100Glb() {
        const api = apiRef.current;
        if (!api) throw new Error('3D сцена ещё не готова');
        return api.exportVT100Glb();
      },
      async exportIE15Glb() {
        const api = apiRef.current;
        if (!api) throw new Error('3D сцена ещё не готова');
        return api.exportIE15Glb();
      },
      async exportRoomGlb() {
        const api = apiRef.current;
        if (!api) throw new Error('3D сцена ещё не готова');
        return api.exportRoomGlb();
      },
      cancelTween: () => apiRef.current?.cancelTween(),
      goToView: (viewId) => apiRef.current?.setView(viewId),
      pulseControlSwitch: (id, dir) => apiRef.current?.pulseControlSwitch(id, dir),
      pulseKey: (id) => apiRef.current?.pulseKey(id),
      setKeyPressed: (id, pressed) => apiRef.current?.setKeyPressed(id, pressed),
      pulsePunchButton: (id) => apiRef.current?.pulsePunchButton(id),
      triggerHammerStrike: () => apiRef.current?.triggerHammerStrike(),
      triggerBellShake: () => apiRef.current?.triggerBellShake(),
      pulseLP11Control: (id) => apiRef.current?.pulseLP11Control(id),
      pulseVT52Key: (id) => apiRef.current?.pulseVT52Key(id),
      setVT52KeyPressed: (id, pressed) => apiRef.current?.setVT52KeyPressed(id, pressed),
      pulseVT100Key: (id) => apiRef.current?.pulseVT100Key(id),
      setVT100KeyPressed: (id, pressed) => apiRef.current?.setVT100KeyPressed(id, pressed),
      pulseIE15Key: (id) => apiRef.current?.pulseIE15Key(id),
      setIE15KeyPressed: (id, pressed) => apiRef.current?.setIE15KeyPressed(id, pressed),
    }));

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = (() => {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      })();

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = !isSoftwareGl;
      // three 0.188 removed PCFSoftShadowMap; the penumbra of the key light is
      // produced by its PCF blur radius instead (see roomEnvironment).
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = true;
      renderer.setSize(container.clientWidth, container.clientHeight);
      container.appendChild(renderer.domElement);

      let shadowDirtyUntil = 0;
      const invalidateShadowMap = () => {
        if (!isSoftwareGl) renderer.shadowMap.needsUpdate = true;
      };
      const bumpShadowUpdates = (durationMs = 950) => {
        if (isSoftwareGl) return;
        renderer.shadowMap.needsUpdate = true;
        shadowDirtyUntil = Math.max(shadowDirtyUntil, performance.now() + durationMs);
      };

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const handleContextRestored = () => {
        setContextLost(false);
        invalidateShadowMap();
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

      const roomScene = new THREE.Scene();
      const soloScene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(
        38,
        Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
        0.08,
        40,
      );

      const env = createRoomEnvironment(roomScene, renderer, isSoftwareGl);
      env.applyLighting(lightingRef.current);
      env.setOverheadLights(overheadLightsRef.current);
      env.setRoomProps(roomPropsRef.current);

      // Every device lives inside one room container, so the whole computer room
      // can be exported as a single GLB and visibility-gated per view.
      const roomDevicesRoot = new THREE.Group();
      roomDevicesRoot.name = 'RoomDevices';
      roomScene.add(roomDevicesRoot);

      // Solo studio scene: rendered by the same WebGLRenderer, holds one device
      // at the origin. It reuses the room PMREM texture (no second generator).
      const soloEnv = createSoloEnvironment(soloScene, renderer, isSoftwareGl, env.envTexture);
      soloEnv.applyLighting(lightingRef.current);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.065;
      controls.enablePan = true;
      controls.enableRotate = freeCameraRef.current;
      controls.enablePan = freeCameraRef.current;
      controls.enableZoom = freeCameraRef.current;
      controls.minDistance = 0.15;
      controls.maxDistance = 12;
      controls.maxPolarAngle = Math.PI * 0.495;

      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      const placement = LAYOUT.pdp11;

      const pdp11 = createPDP11Device({
        maxAniso,
        isSoftwareGl,
        initialState: stateRef.current,
        panelMode: panelModeRef.current,
      });
      pdp11.root.position.set(...placement.position);
      pdp11.root.rotation.y = placement.yaw;
      roomDevicesRoot.add(pdp11.root);

      env.setPanelDetached(panelModeRef.current === 'detached');

      const asrPlacement = LAYOUT.asr33;
      const asr33 = createASR33Device({
        maxAniso,
        isSoftwareGl,
        initialState: asr33StateRef.current,
      });
      asr33.root.position.set(...asrPlacement.position);
      asr33.root.rotation.y = asrPlacement.yaw;
      roomDevicesRoot.add(asr33.root);

      const lp11Placement = LAYOUT.lp11;
      const lp11 = createLP11Device({
        maxAniso,
        isSoftwareGl,
        initialState: lp11StateRef.current,
      });
      lp11.root.position.set(...lp11Placement.position);
      lp11.root.rotation.y = lp11Placement.yaw;
      roomDevicesRoot.add(lp11.root);

      const vt52Placement = LAYOUT.vt52;
      const vt52 = createVT52Device({
        maxAniso,
        isSoftwareGl,
        initialState: vt52StateRef.current,
        instanceId: 'room',
      });
      vt52.root.position.set(...vt52Placement.position);
      vt52.root.rotation.y = vt52Placement.yaw;
      roomDevicesRoot.add(vt52.root);

      const vt100Placement = LAYOUT.vt100;
      const vt100 = createVT100Device({
        maxAniso,
        isSoftwareGl,
        initialState: vt100StateRef.current,
        instanceId: 'room',
      });
      vt100.root.position.set(...vt100Placement.position);
      vt100.root.rotation.y = vt100Placement.yaw;
      roomDevicesRoot.add(vt100.root);

      const ie15Placement = LAYOUT.ie15;
      const ie15 = createIE15Device({
        maxAniso,
        isSoftwareGl,
        initialState: ie15StateRef.current,
        instanceId: 'room',
      });
      ie15.root.position.set(...ie15Placement.position);
      ie15.root.rotation.y = ie15Placement.yaw;
      roomDevicesRoot.add(ie15.root);

      const deviceRoots: Record<DeviceId, THREE.Group> = {
        pdp11: pdp11.root,
        asr33: asr33.root,
        lp11: lp11.root,
        vt52: vt52.root,
        vt100: vt100.root,
        ie15: ie15.root,
      };
      const DEVICE_IDS = Object.keys(deviceRoots) as DeviceId[];

      const applyPose = (pose: CameraPose) => {
        camera.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
        controls.target.set(pose.target[0], pose.target[1], pose.target[2]);
        camera.fov = pose.fov;
        camera.updateProjectionMatrix();
      };

      const tween = createCameraTween(
        resolveView(viewRef.current, {
          aspect: camera.aspect,
          pdp11PanelMode: panelModeRef.current,
          sceneMode: 'room',
        }),
      );
      let currentViewId: ViewId = viewRef.current;
      let currentSceneMode: SceneMode = 'room';
      let soloDeviceId: DeviceId | null = null;
      let activeScene: THREE.Scene = roomScene;
      let userAdjusted = false;

      // The shared room scene keeps all devices mounted and visible; camera
      // framing decides what is on screen. Solo mode renders one device alone.
      const applyRoomVisibility = (viewId: ViewId) => {
        const visibleIds = getVisibleDevicesForView(viewId);
        for (const id of DEVICE_IDS) {
          const root = deviceRoots[id];
          // The solo device is detached from the room tree and always visible.
          if (root.parent === roomDevicesRoot) {
            root.visible = visibleIds.includes(id);
          }
        }
      };

      const enterSolo = (deviceId: DeviceId) => {
        const root = deviceRoots[deviceId];
        soloScene.add(root);
        // The solo stage is centered on the origin: camera presets stay local.
        root.position.set(0, 0, 0);
        root.rotation.set(0, 0, 0);
        root.visible = true;
        soloDeviceId = deviceId;
        activeScene = soloScene;
      };

      const exitSolo = (deviceId: DeviceId) => {
        const root = deviceRoots[deviceId];
        roomDevicesRoot.add(root);
        const placement = LAYOUT[deviceId];
        root.position.set(...placement.position);
        root.rotation.set(0, placement.yaw, 0);
        soloDeviceId = null;
        activeScene = roomScene;
      };

      /**
       * Applies a view id together with the active scene mode. Scene or device
       * switches snap the camera; preset changes inside the same scene and the
       * same device fly over.
       */
      const applyView = (viewId: ViewId, animate: boolean) => {
        const soloId = sceneModeRef.current === 'solo' ? getSoloDeviceForView(viewId) : null;
        const sceneChanged = soloId !== soloDeviceId;

        if (sceneChanged) {
          if (soloDeviceId) exitSolo(soloDeviceId);
          if (soloId) enterSolo(soloId);
        }

        currentViewId = viewId;
        currentSceneMode = soloId ? 'solo' : 'room';
        applyRoomVisibility(viewId);
        if (sceneChanged) invalidateShadowMap();
        userAdjusted = false;

        const pose = resolveView(viewId, {
          aspect: camera.aspect,
          pdp11PanelMode: panelModeRef.current,
          sceneMode: currentSceneMode,
        });

        const samePose =
          Math.abs(camera.position.x - pose.pos[0]) < 1e-4 &&
          Math.abs(camera.position.y - pose.pos[1]) < 1e-4 &&
          Math.abs(camera.position.z - pose.pos[2]) < 1e-4 &&
          Math.abs(controls.target.x - pose.target[0]) < 1e-4 &&
          Math.abs(controls.target.y - pose.target[1]) < 1e-4 &&
          Math.abs(controls.target.z - pose.target[2]) < 1e-4 &&
          Math.abs(camera.fov - pose.fov) < 1e-4;

        if (!animate || isSoftwareGl || sceneChanged || samePose) {
          cancelCameraTween(tween, pose);
          applyPose(pose);
          controls.enabled = true;
          controls.update();
          return;
        }
        tween.current = {
          pos: [camera.position.x, camera.position.y, camera.position.z],
          target: [controls.target.x, controls.target.y, controls.target.z],
          fov: camera.fov,
        };
        startCameraTween(tween, pose, CAMERA_TWEEN_DURATION);
        controls.enabled = false;
      };

      applyView(viewRef.current, false);

      const onControlStart = () => {
        userAdjusted = true;
        if (tween.active) {
          cancelCameraTween(tween);
          controls.enabled = true;
        }
      };
      controls.addEventListener('start', onControlStart);

      // Interrupt a camera fly-over as soon as the operator grabs the mouse.
      const interruptTween = (ev: Event) => {
        if (ev.type === 'pointerdown' && (ev as PointerEvent).button !== 0) return;
        if (tween.active) {
          cancelCameraTween(tween);
          controls.enabled = true;
        }
      };
      renderer.domElement.addEventListener('pointerdown', interruptTween, true);
      renderer.domElement.addEventListener('wheel', interruptTween, true);

      // Unified raycasting across every device in the room:
      // PDP-11/70 front panel paddles, Teletype Model 33 ASR, LP11 controls and VT52 keys.
      const raycaster = new THREE.Raycaster();
      const pointer = new THREE.Vector2();
      let lastHover = 0;

      type DeviceOwner = 'pdp11' | 'asr33' | 'lp11' | 'vt52' | 'vt100' | 'ie15';
      const allHitMeshes = [
        ...pdp11.hitMeshes,
        ...asr33.hitMeshes,
        ...lp11.hitMeshes,
        ...vt52.hitMeshes,
        ...vt100.hitMeshes,
        ...ie15.hitMeshes,
      ];
      const meshOwner = new Map<THREE.Object3D, DeviceOwner>();
      pdp11.hitMeshes.forEach((mesh) => meshOwner.set(mesh, 'pdp11'));
      asr33.hitMeshes.forEach((mesh) => meshOwner.set(mesh, 'asr33'));
      lp11.hitMeshes.forEach((mesh) => meshOwner.set(mesh, 'lp11'));
      vt52.hitMeshes.forEach((mesh) => meshOwner.set(mesh, 'vt52'));
      vt100.hitMeshes.forEach((mesh) => meshOwner.set(mesh, 'vt100'));
      ie15.hitMeshes.forEach((mesh) => meshOwner.set(mesh, 'ie15'));
      const CONTROL_HIT_DISTANCE = 5.0;

      // Only devices mounted in the currently rendered scene are interactive:
      // in solo mode just the staged device, in the room mode the visible ones.
      const activeHitMeshes = (): THREE.Object3D[] =>
        allHitMeshes.filter((mesh) => {
          const owner = meshOwner.get(mesh);
          if (!owner) return false;
          const root = deviceRoots[owner];
          if (!root.visible) return false;
          return activeScene === soloScene
            ? root.parent === soloScene
            : root.parent === roomDevicesRoot;
        });

      type ActiveControl = {
        owner: DeviceOwner;
        target:
          | PDP11ControlTarget
          | ASR33ControlTarget
          | LP11ControlId
          | VT52KeyDef
          | VT100KeyDef
          | IE15KeyDef
          | 'IE15_POWER';
      };
      let activeControl: ActiveControl | null = null;

      // Hidden controls (e.g. the VT52 keypad when switched off) must not be clickable.
      const isVisibleInHierarchy = (obj: THREE.Object3D): boolean => {
        let cur: THREE.Object3D | null = obj;
        while (cur) {
          if (!cur.visible) return false;
          cur = cur.parent;
        }
        return true;
      };

      const updatePointer = (ev: PointerEvent | MouseEvent) => {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      };

      const handlePointerDown = (ev: PointerEvent) => {
        if (ev.button !== 0) return;
        updatePointer(ev);
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(activeHitMeshes(), false);
        const hit = hits.find(
          (h) => h.distance <= CONTROL_HIT_DISTANCE && isVisibleInHierarchy(h.object),
        );
        if (!hit) return;
        const hitObject = hit.object;
        const owner = meshOwner.get(hitObject);
        if (!owner) return;
        // VT52 key hit meshes carry `keyId` instead of a control target.
        if (owner === 'vt52') {
          const keyId = hitObject.userData?.keyId as string | undefined;
          const keyDef = keyId ? VT52_KEY_BY_ID.get(keyId) : undefined;
          if (!keyDef) return;
          activeControl = { owner, target: keyDef };
          controls.enabled = false;
          vt52.setKeyPressed(keyDef.id, true);
          vt52CallbacksRef.current.onKeyDown(keyDef);
          return;
        }
        // VT100 key hit meshes use the same `keyId` convention.
        if (owner === 'vt100') {
          const keyId = hitObject.userData?.keyId as string | undefined;
          const keyDef = keyId ? VT100_KEY_BY_ID.get(keyId) : undefined;
          if (!keyDef) return;
          activeControl = { owner, target: keyDef };
          controls.enabled = false;
          vt100.setKeyPressed(keyDef.id, true);
          vt100CallbacksRef.current.onKeyDown(keyDef);
          return;
        }
        // Elektronika 15IE-00-013 key hit meshes use the same `keyId` convention.
        if (owner === 'ie15') {
          // The front-panel power push button toggles power instead of typing.
          if (hitObject.userData?.controlId === 'IE15_POWER') {
            activeControl = { owner, target: 'IE15_POWER' };
            controls.enabled = false;
            ie15CallbacksRef.current.onPower?.();
            return;
          }
          const keyId = hitObject.userData?.keyId as string | undefined;
          const keyDef = keyId ? IE15_KEY_BY_ID.get(keyId) : undefined;
          if (!keyDef) return;
          activeControl = { owner, target: keyDef };
          controls.enabled = false;
          ie15.setKeyPressed(keyDef.id, true);
          ie15CallbacksRef.current.onKeyDown(keyDef);
          return;
        }
        // LP11 controls carry `controlId`; PDP-11 and ASR33 carry `controlTarget`.
        const target =
          owner === 'lp11'
            ? (hitObject.userData?.controlId as LP11ControlId | undefined)
            : (hitObject.userData?.controlTarget as
                | PDP11ControlTarget
                | ASR33ControlTarget
                | undefined);
        if (!target) return;

        activeControl = { owner, target };
        controls.enabled = false;
        if (owner === 'lp11') {
          lp11.setControlPressed(target as LP11ControlId, true);
          lp11CallbacksRef.current.onControlDown(target as LP11ControlId);
        } else if (owner === 'asr33') {
          asr33.handleControlDown(target as ASR33ControlTarget);
          asr33CallbacksRef.current.onControlDown(target as ASR33ControlTarget);
        } else {
          onControlRef.current(target as PDP11ControlTarget);
        }
      };

      const releasePointer = () => {
        const active = activeControl;
        if (!active) return;
        activeControl = null;
        if (!tween.active) controls.enabled = true;
        if (active.owner === 'lp11') {
          const id = active.target as LP11ControlId;
          lp11.setControlPressed(id, false);
          lp11CallbacksRef.current.onControlUp(id);
        } else if (active.owner === 'asr33') {
          const target = active.target as ASR33ControlTarget;
          asr33.handleControlUp(target);
          asr33CallbacksRef.current.onControlUp(target);
        } else if (active.owner === 'vt52') {
          const keyDef = active.target as VT52KeyDef;
          vt52.setKeyPressed(keyDef.id, false);
          vt52CallbacksRef.current.onKeyUp(keyDef);
        } else if (active.owner === 'vt100') {
          const keyDef = active.target as VT100KeyDef;
          vt100.setKeyPressed(keyDef.id, false);
          vt100CallbacksRef.current.onKeyUp(keyDef);
        } else if (active.owner === 'ie15') {
          // The latching power button keeps its sunk state until the next click.
          if (active.target !== 'IE15_POWER') {
            const keyDef = active.target as IE15KeyDef;
            ie15.setKeyPressed(keyDef.id, false);
            ie15CallbacksRef.current.onKeyUp(keyDef);
          }
        }
      };

      const handlePointerMove = (ev: PointerEvent) => {
        if (activeControl) return;
        const now = performance.now();
        if (now - lastHover < 55) return;
        lastHover = now;
        updatePointer(ev);
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(activeHitMeshes(), false);
        const active = hits.some(
          (h) => h.distance <= CONTROL_HIT_DISTANCE && isVisibleInHierarchy(h.object),
        );
        renderer.domElement.style.cursor = active ? 'pointer' : 'grab';
      };

      const handleDoubleClick = (ev: MouseEvent) => {
        if (ev.button !== 0 || !onDeviceSelectRef.current) return;
        updatePointer(ev);
        raycaster.setFromCamera(pointer, camera);

        // Ignore double-clicks that land on an interactive control that would trigger.
        const controlHits = raycaster.intersectObjects(activeHitMeshes(), false);
        const hitControl = controlHits.some(
          (h) => h.distance <= CONTROL_HIT_DISTANCE && isVisibleInHierarchy(h.object),
        );
        if (hitControl) return;

        const mountedParent = activeScene === soloScene ? soloScene : roomDevicesRoot;
        const mountedRoots = DEVICE_IDS.map((id) => deviceRoots[id]).filter(
          (root) => root.visible && root.parent === mountedParent,
        );
        if (mountedRoots.length === 0) return;

        const bodyHits = raycaster.intersectObjects(mountedRoots, true);
        const bodyHit = bodyHits.find((h) => {
          if (!(h.object instanceof THREE.Mesh)) return false;
          if (!isVisibleInHierarchy(h.object)) return false;
          const mat = h.object.material;
          if (Array.isArray(mat)) return mat.some((m) => m.visible);
          return mat.visible;
        });
        if (!bodyHit) return;

        let cur: THREE.Object3D | null = bodyHit.object;
        while (cur) {
          const owner = DEVICE_IDS.find((id) => deviceRoots[id] === cur);
          if (owner) {
            const targetView = resolvePartView(owner, bodyHit.object, deviceRoots[owner]);
            onDeviceSelectRef.current(owner, targetView);
            return;
          }
          cur = cur.parent;
        }
      };

      renderer.domElement.addEventListener('pointerdown', handlePointerDown);
      window.addEventListener('pointerup', releasePointer);
      renderer.domElement.addEventListener('pointermove', handlePointerMove);
      renderer.domElement.addEventListener('dblclick', handleDoubleClick);

      const handleResize = () => {
        const w = Math.max(1, container.clientWidth);
        const h = Math.max(1, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);

        const def = VIEW_REGISTRY[currentViewId] ?? VIEW_REGISTRY.room;
        if (def.refitOnResize && !userAdjusted && !tween.active) {
          const pose = resolveView(currentViewId, {
            aspect: camera.aspect,
            pdp11PanelMode: panelModeRef.current,
            sceneMode: currentSceneMode,
          });
          cancelCameraTween(tween, pose);
          applyPose(pose);
          controls.update();
        }
      };
      window.addEventListener('resize', handleResize);

      if (!isSoftwareGl) {
        renderer.compile(roomScene, camera);
        renderer.compile(soloScene, camera);
      }

      apiRef.current = {
        setView: (viewId) => applyView(viewId, true),
        applySceneMode: (mode) => {
          sceneModeRef.current = mode;
          applyView(viewRef.current, true);
        },
        applyLighting: (mode) => {
          env.applyLighting(mode);
          soloEnv.applyLighting(mode);
          invalidateShadowMap();
        },
        applyOverheadLights: (on) => {
          env.setOverheadLights(on);
          invalidateShadowMap();
        },
        applyRoomProps: (state) => {
          env.setRoomProps(state);
          invalidateShadowMap();
        },
        // Only the three interaction flags are switched here: controls.enabled
        // belongs to the camera tween, which turns it off during a fly-over and
        // back on afterwards, and would otherwise override the operator's lock.
        applyFreeCamera: (free) => {
          controls.enableRotate = free;
          controls.enablePan = free;
          controls.enableZoom = free;
        },
        applyPanelMode: (mode) => {
          pdp11.applyPanelMode(mode);
          env.setPanelDetached(mode === 'detached');
          bumpShadowUpdates(1100);
        },
        syncMachine: (s) => pdp11.syncState(s),
        pulseControlSwitch: (id, dir) => pdp11.pulseControlSwitch(id, dir),
        exportSuiteGlb: () => exportObjectToGlb(pdp11.root, 'pdp11-70-racks-yapdp.glb'),
        exportPanelGlb: () =>
          exportObjectToGlb(pdp11.panelRoot, 'pdp11-70-front-panel-yapdp.glb'),
        exportASR33Glb: () => {
          asr33.redrawForExport();
          // Export the device in local space so the GLB is not offset by room placement.
          const pos = asr33.root.position.clone();
          const rot = asr33.root.rotation.clone();
          asr33.root.position.set(0, 0, 0);
          asr33.root.rotation.set(0, 0, 0);
          asr33.root.updateMatrixWorld(true);
          return exportASR33ToGlb(asr33.root, 'teletype-model-33-asr-yapdp.glb').finally(() => {
            asr33.root.position.copy(pos);
            asr33.root.rotation.copy(rot);
            asr33.root.updateMatrixWorld(true);
          });
        },
        exportLP11Glb: () => {
          lp11.redrawForExport();
          // Export the device in local space so the GLB is not offset by room placement.
          const pos = lp11.root.position.clone();
          const rot = lp11.root.rotation.clone();
          lp11.root.position.set(0, 0, 0);
          lp11.root.rotation.set(0, 0, 0);
          lp11.root.updateMatrixWorld(true);
          return exportLP11ToGlb(lp11.root, 'dec-lp11-yapdp.glb').finally(() => {
            lp11.root.position.copy(pos);
            lp11.root.rotation.copy(rot);
            lp11.root.updateMatrixWorld(true);
          });
        },
        exportVT52Glb: () => {
          vt52.redrawForExport();
          // Export the terminal model in local space; the oak desk stays in the room.
          const pos = vt52.modelRoot.position.clone();
          const rot = vt52.modelRoot.rotation.clone();
          vt52.modelRoot.position.set(0, 0, 0);
          vt52.modelRoot.rotation.set(0, 0, 0);
          vt52.modelRoot.updateMatrixWorld(true);
          return exportVT100ToGlb(vt52.modelRoot, 'dec-vt52-yapdp.glb').finally(() => {
            vt52.modelRoot.position.copy(pos);
            vt52.modelRoot.rotation.copy(rot);
            vt52.modelRoot.updateMatrixWorld(true);
          });
        },
        exportVT100Glb: () => {
          vt100.redrawForExport();
          // Export the terminal model in local space; the walnut desk stays in the room.
          const pos = vt100.modelRoot.position.clone();
          const rot = vt100.modelRoot.rotation.clone();
          vt100.modelRoot.position.set(0, 0, 0);
          vt100.modelRoot.rotation.set(0, 0, 0);
          vt100.modelRoot.updateMatrixWorld(true);
          return exportVT100ToGlb(vt100.modelRoot, 'dec-vt100-yapdp.glb').finally(() => {
            vt100.modelRoot.position.copy(pos);
            vt100.modelRoot.rotation.copy(rot);
            vt100.modelRoot.updateMatrixWorld(true);
          });
        },
        exportIE15Glb: () => {
          ie15.redrawForExport();
          const pos = ie15.modelRoot.position.clone();
          const rot = ie15.modelRoot.rotation.clone();
          ie15.modelRoot.position.set(0, 0, 0);
          ie15.modelRoot.rotation.set(0, 0, 0);
          ie15.modelRoot.updateMatrixWorld(true);
          return exportVT100ToGlb(ie15.modelRoot, 'elektronika-15ie-00-013-yapdp.glb').finally(() => {
            ie15.modelRoot.position.copy(pos);
            ie15.modelRoot.rotation.copy(rot);
            ie15.modelRoot.updateMatrixWorld(true);
          });
        },
        exportRoomGlb: async () => {
          // The room GLB always contains every device on its room placement:
          // a staged solo device is returned to the room for the export only.
          const restoreSolo = soloDeviceId;
          if (restoreSolo) exitSolo(restoreSolo);
          const savedVisible = DEVICE_IDS.map((id) => deviceRoots[id].visible);
          for (const id of DEVICE_IDS) deviceRoots[id].visible = true;
          roomDevicesRoot.updateMatrixWorld(true);
          try {
            return await exportObjectToGlb(roomDevicesRoot, 'pdp11-room-yapdp.glb');
          } finally {
            DEVICE_IDS.forEach((id, index) => {
              deviceRoots[id].visible = savedVisible[index];
            });
            if (restoreSolo) {
              applyView(viewRef.current, false);
            } else {
              applyRoomVisibility(currentViewId);
            }
          }
        },
        syncASR33Paper: (paper, stock, marginGuide) => {
          asr33.syncPaper(paper, stock, marginGuide);
          bumpShadowUpdates(600);
        },
        syncASR33LineMode: (mode) => asr33.syncLineMode(mode),
        syncASR33Duplex: (duplex) => asr33.syncDuplex(duplex),
        syncASR33PunchOn: (on) => asr33.syncPunchOn(on),
        syncASR33PunchBytes: (bytes) => {
          asr33.syncPunchBytes(bytes);
          bumpShadowUpdates(600);
        },
        syncASR33ReaderMode: (mode) => asr33.syncReaderMode(mode),
        syncASR33Reader: (bytes, cursor) => {
          asr33.syncReader(bytes, cursor);
          bumpShadowUpdates(600);
        },
        syncASR33HoodOpen: (open) => {
          asr33.syncHoodOpen(open);
          bumpShadowUpdates(1200);
        },
        syncASR33ReaderGateOpen: (open) => {
          asr33.syncReaderGateOpen(open);
          bumpShadowUpdates(1200);
        },
        syncLP11Paper: (paper) => {
          lp11.syncPaper(paper);
          bumpShadowUpdates(600);
        },
        syncLP11PaperStock: (stock) => lp11.syncPaperStock(stock),
        syncLP11GridGuide: (show) => lp11.syncGridGuide(show),
        syncLP11HoodOpen: (open) => {
          lp11.syncHoodOpen(open);
          bumpShadowUpdates(1200);
        },
        syncLP11Online: (online) => lp11.syncOnline(online),
        syncLP11Powered: (powered) => lp11.syncPowered(powered),
        syncVT52Screen: (terminal, phosphor, gridGuide) =>
          vt52.syncScreen(terminal, phosphor, gridGuide),
        syncVT52KeypadVisible: (visible) => vt52.syncKeypadVisible(visible),
        syncVT100Screen: (terminal, phosphor, gridGuide) =>
          vt100.syncScreen(terminal, phosphor, gridGuide),
        syncVT100Leds: (online, local, kbdLocked, l1) =>
          vt100.syncLeds(online, local, kbdLocked, l1),
        pulseLP11Control: (id) => {
          lp11.pulseControl(id);
          bumpShadowUpdates(450);
        },
        pulseVT52Key: (id) => {
          vt52.pulseKey(id);
          bumpShadowUpdates(450);
        },
        setVT52KeyPressed: (id, pressed) => {
          vt52.setKeyPressed(id, pressed);
          bumpShadowUpdates(450);
        },
        pulseVT100Key: (id) => {
          vt100.pulseKey(id);
          bumpShadowUpdates(450);
        },
        setVT100KeyPressed: (id, pressed) => {
          vt100.setKeyPressed(id, pressed);
          bumpShadowUpdates(450);
        },
        syncIE15Screen: (terminal, phosphor, gridGuide) =>
          ie15.syncScreen(terminal, phosphor, gridGuide),
        syncIE15Indicators: (state) => ie15.syncIndicators(state),
        syncIE15PowerOn: (on) => ie15.syncPowerOn(on),
        syncIE15Brightness: (value) => ie15.syncBrightness(value),
        pulseIE15Key: (id) => {
          ie15.pulseKey(id);
          bumpShadowUpdates(450);
        },
        setIE15KeyPressed: (id, pressed) => {
          ie15.setKeyPressed(id, pressed);
          bumpShadowUpdates(450);
        },
        pulseKey: (id) => {
          asr33.pulseKey(id);
          bumpShadowUpdates(450);
        },
        setKeyPressed: (id, pressed) => {
          asr33.setKeyPressed(id, pressed);
          bumpShadowUpdates(450);
        },
        pulsePunchButton: (id) => {
          asr33.pulsePunchButton(id);
          bumpShadowUpdates(450);
        },
        triggerHammerStrike: () => {
          asr33.triggerHammerStrike();
          bumpShadowUpdates(600);
        },
        triggerBellShake: () => {
          asr33.triggerBellShake();
          bumpShadowUpdates(600);
        },
        cancelTween: () => {
          if (tween.active) {
            cancelCameraTween(tween);
            controls.enabled = true;
          }
        },
      };

      // Animation loop with software-WebGL afterDraw pacing
      let disposed = false;
      let frameId = 0;
      let lastTime = performance.now();

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || !gl.fenceSync) {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (st === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      };

      const tick = (now = performance.now()) => {
        if (disposed) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        if (tween.active) {
          const pose = stepCameraTween(tween, dt);
          if (pose) applyPose(pose);
          if (!tween.active) {
            controls.enabled = true;
            controls.update();
          }
        } else {
          controls.update();
        }

        pdp11.step(dt, isSoftwareGl);
        asr33.step(dt, isSoftwareGl);
        lp11.step(dt, isSoftwareGl);
        vt52.step(dt, isSoftwareGl);
        vt100.step(dt, isSoftwareGl);
        ie15.step(dt, isSoftwareGl);

        // Ceiling hides itself whenever the camera floats above it, so the
        // doll-house room overview stays open while close views get a ceiling.
        env.syncCeiling(camera.position.y);
        env.step(dt);

        // Keep the shadow map live only while animated shadow casters are moving.
        if (!isSoftwareGl && now < shadowDirtyUntil) {
          renderer.shadowMap.needsUpdate = true;
        }
        renderer.render(activeScene, camera);

        if (isSoftwareGl) {
          afterDraw(() => tick(performance.now()));
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      tick(performance.now());

      return () => {
        disposed = true;
        apiRef.current = null;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        window.removeEventListener('resize', handleResize);
        window.removeEventListener('pointerup', releasePointer);
        renderer.domElement.removeEventListener('pointerdown', interruptTween, true);
        renderer.domElement.removeEventListener('wheel', interruptTween, true);
        renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
        renderer.domElement.removeEventListener('pointermove', handlePointerMove);
        renderer.domElement.removeEventListener('dblclick', handleDoubleClick);
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
        controls.removeEventListener('start', onControlStart);
        controls.dispose();
        // Never leave a device detached from the room before tearing down.
        if (soloDeviceId) exitSolo(soloDeviceId);
        ie15.dispose();
        vt100.dispose();
        vt52.dispose();
        lp11.dispose();
        asr33.dispose();
        pdp11.dispose();
        soloEnv.dispose();
        env.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    }, []);

    useEffect(() => {
      apiRef.current?.syncMachine(machineState);
    }, [machineState]);

    useEffect(() => {
      if (panelEffectFirst.current) {
        panelEffectFirst.current = false;
        return;
      }
      apiRef.current?.applyPanelMode(panelMode);
      if (viewRef.current === 'pdp11.panel') {
        apiRef.current?.setView('pdp11.panel');
      }
    }, [panelMode]);

    useEffect(() => {
      apiRef.current?.applyLighting(lightingMode);
    }, [lightingMode]);

    useEffect(() => {
      apiRef.current?.applyOverheadLights(overheadLights);
    }, [overheadLights]);

    useEffect(() => {
      apiRef.current?.applyRoomProps(roomProps);
    }, [roomProps]);

    useEffect(() => {
      apiRef.current?.applyFreeCamera(freeCamera);
    }, [freeCamera]);

    useEffect(() => {
      if (viewEffectFirst.current) {
        viewEffectFirst.current = false;
        return;
      }
      apiRef.current?.setView(view);
    }, [view]);

    useEffect(() => {
      if (sceneModeEffectFirst.current) {
        sceneModeEffectFirst.current = false;
        return;
      }
      apiRef.current?.applySceneMode(sceneMode);
    }, [sceneMode]);

    useEffect(() => {
      apiRef.current?.syncASR33Paper(
        asr33State.paper,
        asr33State.paperStock,
        asr33State.showMarginGuide,
      );
    }, [asr33State.paper, asr33State.paperStock, asr33State.showMarginGuide]);

    useEffect(() => {
      apiRef.current?.syncASR33LineMode(asr33State.lineMode);
    }, [asr33State.lineMode]);

    useEffect(() => {
      apiRef.current?.syncASR33Duplex(asr33State.duplex);
    }, [asr33State.duplex]);

    useEffect(() => {
      apiRef.current?.syncASR33PunchOn(asr33State.punchOn);
    }, [asr33State.punchOn]);

    useEffect(() => {
      apiRef.current?.syncASR33PunchBytes(asr33State.punchBytes);
    }, [asr33State.punchBytes]);

    useEffect(() => {
      apiRef.current?.syncASR33ReaderMode(asr33State.readerMode);
    }, [asr33State.readerMode]);

    useEffect(() => {
      apiRef.current?.syncASR33Reader(asr33State.readerBytes, asr33State.readerCursor);
    }, [asr33State.readerBytes, asr33State.readerCursor]);

    useEffect(() => {
      apiRef.current?.syncASR33HoodOpen(asr33State.hoodOpen);
    }, [asr33State.hoodOpen]);

    useEffect(() => {
      apiRef.current?.syncASR33ReaderGateOpen(asr33State.readerGateOpen);
    }, [asr33State.readerGateOpen]);

    useEffect(() => {
      apiRef.current?.syncLP11Paper(lp11State.paper);
    }, [lp11State.paper]);

    useEffect(() => {
      apiRef.current?.syncLP11PaperStock(lp11State.paperStock);
    }, [lp11State.paperStock]);

    useEffect(() => {
      apiRef.current?.syncLP11GridGuide(lp11State.showGridGuide);
    }, [lp11State.showGridGuide]);

    useEffect(() => {
      apiRef.current?.syncLP11HoodOpen(lp11State.hoodOpen);
    }, [lp11State.hoodOpen]);

    useEffect(() => {
      apiRef.current?.syncLP11Online(lp11State.online);
    }, [lp11State.online]);

    useEffect(() => {
      apiRef.current?.syncLP11Powered(lp11State.powered);
    }, [lp11State.powered]);

    useEffect(() => {
      apiRef.current?.syncVT52Screen(
        vt52State.terminal,
        vt52State.phosphor,
        vt52State.showGridGuide,
      );
    }, [vt52State.terminal, vt52State.phosphor, vt52State.showGridGuide]);

    useEffect(() => {
      apiRef.current?.syncVT52KeypadVisible(vt52State.showKeypad);
    }, [vt52State.showKeypad]);

    useEffect(() => {
      apiRef.current?.syncVT100Screen(
        vt100State.terminal,
        vt100State.phosphor,
        vt100State.showGridGuide,
      );
    }, [vt100State.terminal, vt100State.phosphor, vt100State.showGridGuide]);

    useEffect(() => {
      apiRef.current?.syncVT100Leds(
        vt100State.ledOnline,
        vt100State.ledLocal,
        vt100State.ledKbdLocked,
        vt100State.ledL1,
      );
    }, [
      vt100State.ledOnline,
      vt100State.ledLocal,
      vt100State.ledKbdLocked,
      vt100State.ledL1,
    ]);

    useEffect(() => {
      apiRef.current?.syncIE15Screen(
        ie15State.terminal,
        ie15State.phosphor,
        ie15State.showGridGuide,
      );
    }, [ie15State.terminal, ie15State.phosphor, ie15State.showGridGuide]);

    useEffect(() => {
      apiRef.current?.syncIE15Indicators(ie15State.indicators);
    }, [ie15State.indicators]);

    useEffect(() => {
      apiRef.current?.syncIE15PowerOn(ie15State.powerOn);
    }, [ie15State.powerOn]);

    useEffect(() => {
      apiRef.current?.syncIE15Brightness(ie15State.brightness);
    }, [ie15State.brightness]);

    return (
      <div className="relative w-full h-full overflow-hidden bg-[#0f151e]">
        <div ref={mountRef} className="w-full h-full" />
        {contextLost && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0f151e] text-[#eef0f3]">
            <div className="text-center px-6">
              <p className="text-base font-medium">Контекст WebGL временно потерян</p>
              <p className="text-sm text-[#9ca3af] mt-1">Ожидание восстановления графического рендера…</p>
            </div>
          </div>
        )}
      </div>
    );
  },
);
