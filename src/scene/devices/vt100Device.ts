import * as THREE from 'three';
import { VT100Assembly, buildVT100Terminal } from '../../vt100/vt100Geometry';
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

export interface VT100DeviceState {
  terminal: TerminalState;
  phosphor: PhosphorType;
  showGridGuide: boolean;
  ledOnline: boolean;
  ledLocal: boolean;
  ledKbdLocked: boolean;
  ledL1: boolean;
}

export interface VT100DeviceParams {
  maxAniso: number;
  initialState: VT100DeviceState;
  /**
   * Software WebGL fallback: keycap press travel snaps to its target
   * instead of easing, matching the standalone VT100Viewport behaviour.
   */
  isSoftwareGl?: boolean;
  /**
   * Optional instance label. Every VT100 terminal keeps its own canvas,
   * textures and geometry, so several terminals can live in one scene; this
   * label only disambiguates the root group name and is never applied to GLB
   * key node names (Key_<id>).
   */
  instanceId?: string;
}

export interface VT100Device {
  id: 'vt100';
  instanceId: string;
  /** Room placement group: task desk + terminal body. */
  root: THREE.Group;
  /**
   * Terminal-only group in device-local coordinates. Used by the GLB export
   * so the desk and room placement are not baked into the model.
   */
  modelRoot: THREE.Group;
  hitMeshes: THREE.Object3D[];
  syncScreen: (
    terminal: TerminalState,
    phosphor: PhosphorType,
    gridGuide: boolean,
  ) => void;
  syncLeds: (
    online: boolean,
    local: boolean,
    kbdLocked: boolean,
    l1: boolean,
  ) => void;
  setKeyPressed: (id: string, pressed: boolean) => void;
  pulseKey: (id: string) => void;
  step: (dt: number, instant?: boolean) => void;
  redrawForExport: () => void;
  dispose: () => void;
}

const CURSOR_BLINK_PERIOD = 0.56; // Authentic ~1.8 Hz cursor blink
const KEY_PULSE_MS = 120;

/**
 * Builds a DEC VT100 terminal with its task desk as a scene-agnostic device
 * module. No renderer, camera, room lighting or animation loop lives here:
 * the host viewport owns the frame loop and calls step(dt).
 *
 * The factory keeps no module-level mutable state, so several terminals can be
 * instantiated at once; each instance owns its canvas, textures and timers.
 */
export function createVT100Device(params: VT100DeviceParams): VT100Device {
  const isSoftwareGl = params.isSoftwareGl ?? false;
  const initial = params.initialState;
  const instanceId = params.instanceId ?? 'vt100';

  const root = new THREE.Group();
  root.name = `VT100_Device_${instanceId}`;

  // Night Shift task desk the terminal rests on: walnut HPL top on a steel frame
  const desk = createDesk({ maxAniso: params.maxAniso, namePrefix: 'VT100' });
  root.add(desk.root);

  let currentTerminal = initial.terminal;
  let currentPhosphor = initial.phosphor;
  let currentGridGuide = initial.showGridGuide;
  let cursorVisible = true;
  let blinkElapsed = 0;

  // Live 80x25 CRT CanvasTexture
  const crtCanvas = createCrtCanvas();
  renderCrtScreen(
    crtCanvas,
    currentTerminal,
    currentPhosphor,
    cursorVisible,
    currentGridGuide,
  );

  const assembly: VT100Assembly = buildVT100Terminal(crtCanvas, params.maxAniso);
  // Terminal rests on the tabletop, which is lifted to desk height above the floor.
  assembly.root.position.y = DESK_HEIGHT;
  root.add(assembly.root);

  const applyLeds = (
    online: boolean,
    local: boolean,
    kbdLocked: boolean,
    l1: boolean,
  ) => {
    assembly.leds.online.emissiveIntensity = online ? 1.9 : 0;
    assembly.leds.online.color.setHex(online ? 0xff9b32 : 0x3b1f1b);

    assembly.leds.local.emissiveIntensity = local ? 1.9 : 0;
    assembly.leds.local.color.setHex(local ? 0xff5a2e : 0x3b1f1b);

    assembly.leds.kbdLocked.emissiveIntensity = kbdLocked ? 1.9 : 0;
    assembly.leds.kbdLocked.color.setHex(kbdLocked ? 0xff4238 : 0x3b1f1b);

    assembly.leds.l1.emissiveIntensity = l1 ? 1.9 : 0;
    assembly.leds.l1.color.setHex(l1 ? 0xff4a38 : 0x3b1f1b);
  };

  // Apply the initial front-panel LED mirror state
  applyLeds(
    initial.ledOnline,
    initial.ledLocal,
    initial.ledKbdLocked,
    initial.ledL1,
  );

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

  // Always-on live CRT phosphor effects ported from the 2D terminal CSS.
  // The emissiveIntensity baked into the geometry stays the nominal reference.
  const screenNominalEmissive = assembly.screenMaterial.emissiveIntensity;
  const screenTexture = assembly.screenMaterial.emissiveMap ?? assembly.screenMaterial.map;
  // The roll band is one extra transparent quad, so it is skipped on software WebGL.
  const rollBandEnabled = !isSoftwareGl;
  let fxTime = 0;

  const applyCrtFx = (t: number) => {
    const frame = crtFxFrame(t);
    assembly.screenMaterial.emissiveIntensity = screenNominalEmissive * frame.emissiveFactor;
    // Horizontal micro-jerk: shift the raster sampling window, never the texture data
    if (screenTexture) screenTexture.offset.x = frame.jitterUv;
    syncCrtRollBand(assembly.crtRollBandMaterial, {
      position: frame.roll.position,
      intensity: rollBandEnabled ? frame.roll.intensity : 0,
    });
  };

  const setKeyTarget = (id: string, pressed: boolean) => {
    const kh = assembly.keys.get(id);
    if (!kh) return;
    kh.targetPress = pressed ? 1 : 0;
    keysAnimating = true;
  };

  const syncScreen: VT100Device['syncScreen'] = (terminal, phosphor, gridGuide) => {
    currentTerminal = terminal;
    currentPhosphor = phosphor;
    currentGridGuide = gridGuide;
    // Any screen change restarts the blink cycle with a visible cursor.
    cursorVisible = true;
    blinkElapsed = 0;
    redrawScreen(true);
  };

  const step: VT100Device['step'] = (dt, instant = false) => {
    // Live CRT effects run off elapsed time, independent of key press state
    fxTime += dt;
    applyCrtFx(fxTime);

    // Authentic ~1.8 Hz cursor blink driven by the host tick (no private rAF)
    blinkElapsed += dt;
    if (blinkElapsed >= CURSOR_BLINK_PERIOD) {
      blinkElapsed -= CURSOR_BLINK_PERIOD;
      cursorVisible = !cursorVisible;
      redrawScreen(cursorVisible);
    }

    // Smooth physical keycap travel animation (3.8mm real switch stroke)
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
  };

  return {
    id: 'vt100',
    instanceId,
    root,
    modelRoot: assembly.root,
    hitMeshes: assembly.keyHitMeshes,
    syncScreen,
    syncLeds: applyLeds,
    setKeyPressed: setKeyTarget,
    pulseKey: (id) => {
      setKeyTarget(id, true);
      scheduleTimer(() => setKeyTarget(id, false), KEY_PULSE_MS);
    },
    step,
    redrawForExport: () => {
      cursorVisible = true;
      blinkElapsed = 0;
      // Deterministic export frame: reset every live CRT effect to nominal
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
