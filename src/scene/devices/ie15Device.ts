import * as THREE from 'three';
import {
  IE15Assembly,
  IE15IndicatorState,
  buildIE15Terminal,
} from '../../ie15/ie15Geometry';
import {
  PhosphorType,
  createCrtCanvas,
  renderCrtScreen,
} from '../../vt100/screenRenderer';
import { TerminalState } from '../../vt100/terminalBuffer';
import { DESK_HEIGHT } from '../roomLayout';
import { createDesk } from '../deskGeometry';
import { CRT_FX_IDLE_TIME, crtFxFrame } from '../crtFx';
import { syncCrtRollBand } from '../crtRollBand';

export interface IE15DeviceState {
  terminal: TerminalState;
  phosphor: PhosphorType;
  showGridGuide: boolean;
  indicators: IE15IndicatorState;
  powerOn: boolean;
  brightness: number;
}

export interface IE15DeviceParams {
  maxAniso: number;
  initialState: IE15DeviceState;
  isSoftwareGl?: boolean;
  instanceId?: string;
}

export interface IE15Device {
  id: 'ie15';
  instanceId: string;
  /** Room placement group: task desk + terminal body. */
  root: THREE.Group;
  /** Terminal-only group in device-local coordinates (for desk-free GLB export). */
  modelRoot: THREE.Group;
  hitMeshes: THREE.Object3D[];
  syncScreen: (
    terminal: TerminalState,
    phosphor: PhosphorType,
    gridGuide: boolean,
  ) => void;
  syncIndicators: (state: IE15IndicatorState) => void;
  syncPowerOn: (on: boolean) => void;
  syncBrightness: (value: number) => void;
  setKeyPressed: (id: string, pressed: boolean) => void;
  pulseKey: (id: string) => void;
  step: (dt: number, instant?: boolean) => void;
  redrawForExport: () => void;
  dispose: () => void;
}

const CURSOR_BLINK_PERIOD = 0.56;
const KEY_PULSE_MS = 120;
const NOMINAL_SCREEN_EMISSIVE = 0.96;

/**
 * Builds the Soviet Elektronika 15IE-00-013 terminal with its task desk as a
 * scene-agnostic device module. No private renderer or animation loop lives here:
 * the host RoomViewport calls step(dt).
 */
export function createIE15Device(params: IE15DeviceParams): IE15Device {
  const isSoftwareGl = params.isSoftwareGl ?? false;
  const initial = params.initialState;
  const instanceId = params.instanceId ?? 'ie15';

  const root = new THREE.Group();
  root.name = `IE15_Device_${instanceId}`;

  const desk = createDesk({ maxAniso: params.maxAniso, namePrefix: 'IE15' });
  root.add(desk.root);

  let currentTerminal = initial.terminal;
  let currentPhosphor: PhosphorType = initial.phosphor;
  let currentGridGuide = initial.showGridGuide;
  let currentIndicators: IE15IndicatorState = { ...initial.indicators };
  let currentPowerOn = initial.powerOn;
  let currentBrightness = initial.brightness;
  let cursorVisible = true;
  let blinkElapsed = 0;

  const crtCanvas = createCrtCanvas();
  renderCrtScreen(
    crtCanvas,
    currentTerminal,
    currentPhosphor,
    cursorVisible,
    currentGridGuide,
  );

  const assembly: IE15Assembly = buildIE15Terminal(crtCanvas, params.maxAniso);
  assembly.setPowerOn(currentPowerOn);
  assembly.setBrightness(currentBrightness);
  assembly.setIndicators(currentIndicators);
  assembly.root.position.y = DESK_HEIGHT;
  root.add(assembly.root);

  let keysAnimating = false;
  const pulseTimers = new Set<number>();

  const scheduleTimer = (fn: () => void, delay: number) => {
    let timer = 0;
    timer = window.setTimeout(() => {
      pulseTimers.delete(timer);
      fn();
    }, delay);
    pulseTimers.add(timer);
  };

  const redrawScreen = (showCursor: boolean) => {
    renderCrtScreen(
      crtCanvas,
      currentTerminal,
      currentPhosphor,
      showCursor,
      currentGridGuide,
    );
    const map = assembly.screenMaterial.map;
    if (map) map.needsUpdate = true;
  };

  const screenTexture = assembly.screenMaterial.emissiveMap ?? assembly.screenMaterial.map;
  const rollBandEnabled = !isSoftwareGl;
  let fxTime = 0;

  const applyCrtFx = (t: number) => {
    const frame = crtFxFrame(t);
    assembly.screenMaterial.emissiveIntensity = currentPowerOn
      ? NOMINAL_SCREEN_EMISSIVE * currentBrightness * frame.emissiveFactor
      : 0.0;
    if (screenTexture) screenTexture.offset.x = frame.jitterUv;
    syncCrtRollBand(assembly.crtRollBandMaterial, {
      position: frame.roll.position,
      intensity: currentPowerOn && rollBandEnabled ? frame.roll.intensity : 0,
    });
  };

  applyCrtFx(0);

  const setKeyTarget = (id: string, pressed: boolean) => {
    const kh = assembly.keys.get(id);
    if (!kh) return;
    kh.targetPress = pressed ? 1 : 0;
    keysAnimating = true;
  };

  // The "СЕТЬ" control is a latching push button: it stays sunk while the terminal is
  // powered and pops back out against the housing when the power is switched off.
  const powerButton = assembly.powerButton;
  let powerAnimating = false;
  const setPowerButtonLatch = (latched: boolean, instant = false) => {
    powerButton.targetPress = latched ? 1 : 0;
    if (instant) {
      powerButton.currentPress = powerButton.targetPress;
      powerButton.mesh.position.z =
        powerButton.restZ - powerButton.currentPress * powerButton.travel;
    }
    powerAnimating = true;
  };
  setPowerButtonLatch(currentPowerOn, true);

  const syncScreen: IE15Device['syncScreen'] = (terminal, phosphor, gridGuide) => {
    currentTerminal = terminal;
    currentPhosphor = phosphor;
    currentGridGuide = gridGuide;
    cursorVisible = true;
    blinkElapsed = 0;
    redrawScreen(true);
  };

  const syncIndicators: IE15Device['syncIndicators'] = (state) => {
    currentIndicators = { ...state };
    assembly.setIndicators(currentIndicators);
  };

  const syncPowerOn: IE15Device['syncPowerOn'] = (on) => {
    currentPowerOn = on;
    assembly.setPowerOn(on);
    setPowerButtonLatch(on);
    assembly.setIndicators(currentIndicators);
    applyCrtFx(fxTime);
  };

  const syncBrightness: IE15Device['syncBrightness'] = (value) => {
    currentBrightness = THREE.MathUtils.clamp(value, 0.2, 1.4);
    assembly.setBrightness(currentBrightness);
    applyCrtFx(fxTime);
  };

  const step: IE15Device['step'] = (dt, instant = false) => {
    fxTime += dt;
    applyCrtFx(fxTime);

    if (currentPowerOn) {
      blinkElapsed += dt;
      if (blinkElapsed >= CURSOR_BLINK_PERIOD) {
        blinkElapsed -= CURSOR_BLINK_PERIOD;
        cursorVisible = !cursorVisible;
        redrawScreen(cursorVisible);
      }
    }

    if (keysAnimating) {
      let activeCount = 0;
      assembly.keys.forEach((kh) => {
        const diff = Math.abs(kh.currentPress - kh.targetPress);
        if (diff > 0.005) {
          if (instant || isSoftwareGl) {
            kh.currentPress = kh.targetPress;
          } else {
            const speed = kh.targetPress > kh.currentPress ? 38 : 22;
            kh.currentPress = THREE.MathUtils.damp(kh.currentPress, kh.targetPress, speed, dt);
            activeCount += 1;
          }
          kh.group.position.y = kh.restLocalY - kh.currentPress * kh.travel;
        } else if (kh.currentPress !== kh.targetPress) {
          kh.currentPress = kh.targetPress;
          kh.group.position.y = kh.restLocalY - kh.currentPress * kh.travel;
        }
      });
      if (activeCount === 0) keysAnimating = false;
    }

    // The power push button only travels inward along -Z, never tilting sideways.
    if (powerAnimating) {
      if (instant || isSoftwareGl) {
        powerButton.currentPress = powerButton.targetPress;
      } else {
        const speed = powerButton.targetPress > powerButton.currentPress ? 44 : 26;
        powerButton.currentPress = THREE.MathUtils.damp(
          powerButton.currentPress,
          powerButton.targetPress,
          speed,
          dt,
        );
      }
      if (Math.abs(powerButton.currentPress - powerButton.targetPress) <= 0.005) {
        powerButton.currentPress = powerButton.targetPress;
        powerAnimating = false;
      }
      powerButton.mesh.position.z =
        powerButton.restZ - powerButton.currentPress * powerButton.travel;
    }
  };

  return {
    id: 'ie15',
    instanceId,
    root,
    modelRoot: assembly.root,
    hitMeshes: assembly.keyHitMeshes,
    syncScreen,
    syncIndicators,
    syncPowerOn,
    syncBrightness,
    setKeyPressed: setKeyTarget,
    pulseKey: (id) => {
      setKeyTarget(id, true);
      scheduleTimer(() => setKeyTarget(id, false), KEY_PULSE_MS);
    },
    step,
    redrawForExport: () => {
      cursorVisible = true;
      blinkElapsed = 0;
      fxTime = CRT_FX_IDLE_TIME;
      applyCrtFx(fxTime);
      redrawScreen(true);
    },
    dispose: () => {
      pulseTimers.forEach((t) => window.clearTimeout(t));
      pulseTimers.clear();
      assembly.dispose();
      desk.dispose();
    },
  };
}
