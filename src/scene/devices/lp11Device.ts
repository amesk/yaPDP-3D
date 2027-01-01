import * as THREE from 'three';
import {
  buildLP11Printer,
  LP11Assembly,
  LP11ControlId,
} from '../../lp11/lp11Geometry';
import {
  createPaperCanvas,
  PaperStockType,
  renderPaperWeb,
} from '../../lp11/paperRenderer';
import { getPageNumber, PaperState } from '../../lp11/printerBuffer';

export interface LP11DeviceState {
  paper: PaperState;
  paperStock: PaperStockType;
  showGridGuide: boolean;
  hoodOpen: boolean;
  online: boolean;
  powered: boolean;
}

export interface LP11DeviceParams {
  maxAniso: number;
  initialState: LP11DeviceState;
  /**
   * Software WebGL fallback: paper feed and control travel snap to their
   * targets instead of easing, matching the standalone LP11Viewport behaviour.
   */
  isSoftwareGl?: boolean;
}

export interface LP11Device {
  id: 'lp11';
  root: THREE.Group;
  hitMeshes: THREE.Object3D[];
  syncPaper: (paper: PaperState) => void;
  syncPaperStock: (stock: PaperStockType) => void;
  syncGridGuide: (show: boolean) => void;
  syncHoodOpen: (open: boolean) => void;
  syncOnline: (online: boolean) => void;
  syncPowered: (powered: boolean) => void;
  setControlPressed: (id: LP11ControlId, pressed: boolean) => void;
  pulseControl: (id: LP11ControlId) => void;
  step: (dt: number, instant?: boolean) => void;
  redrawForExport: () => void;
  dispose: () => void;
}

const HOOD_OPEN_ANGLE = -1.04;
const CONTROL_PULSE_MS = 160;
/** Resting Z offset of the impact hammer bar inside the assembly. */
const HAMMER_REST_Z = 0.128;

/**
 * Builds the DEC LP11 line printer as a scene-agnostic device module.
 * No renderer, camera, room lighting or animation loop lives here:
 * the host viewport owns the frame loop and calls step(dt).
 */
export function createLP11Device(params: LP11DeviceParams): LP11Device {
  const isSoftwareGl = params.isSoftwareGl ?? false;
  const initial = params.initialState;

  const root = new THREE.Group();
  root.name = 'LP11_LinePrinter';

  // Live procedural fanfold paper web canvas
  const paperCanvas = createPaperCanvas();

  let currentPaper = initial.paper;
  let currentStock = initial.paperStock;
  let currentGridGuide = initial.showGridGuide;
  let displayLine = currentPaper.currentLine;

  renderPaperWeb(paperCanvas, currentPaper, displayLine, currentStock, currentGridGuide);

  const assembly: LP11Assembly = buildLP11Printer(paperCanvas, currentStock, params.maxAniso);
  root.add(assembly.root);
  assembly.paperTexture.needsUpdate = true;
  assembly.setOnlineState(initial.online);
  assembly.setPowerState(initial.powered);
  assembly.setOutputStackPages(getPageNumber(currentPaper.currentLine));
  assembly.setPaperScroll(displayLine);
  renderPaperWeb(
    assembly.outputPaperCanvas,
    currentPaper,
    displayLine + assembly.outputPaperScrollOffset,
    currentStock,
    currentGridGuide,
    assembly.outputPaperSpan,
  );
  assembly.outputPaperTexture.needsUpdate = true;

  // Mutable animation state carried over from the standalone viewport
  let targetHoodAngle = initial.hoodOpen ? HOOD_OPEN_ANGLE : 0;
  let currentHoodAngle = targetHoodAngle;
  assembly.hoodPivot.rotation.x = currentHoodAngle;

  let paperAnimating = false;
  let hammerVibration = 0;
  let controlsAnimating = false;
  const pulseTimers = new Set<number>();

  const redrawPaperCanvas = () => {
    renderPaperWeb(paperCanvas, currentPaper, displayLine, currentStock, currentGridGuide);
    assembly.paperTexture.needsUpdate = true;
    // The rear drape carries the same printed sheet further down the paper path, one
    // whole drape span ahead of the print display line.
    renderPaperWeb(
      assembly.outputPaperCanvas,
      currentPaper,
      displayLine + assembly.outputPaperScrollOffset,
      currentStock,
      currentGridGuide,
      assembly.outputPaperSpan,
    );
    assembly.outputPaperTexture.needsUpdate = true;
    // The lower feed web scrolls its instanced markers with the printed sheet.
    assembly.setPaperScroll(displayLine);
  };

  const setControlTarget = (id: LP11ControlId, pressed: boolean) => {
    const ch = assembly.controls.get(id);
    if (!ch || ch.travel <= 0) return;
    ch.targetPress = pressed ? 1 : 0;
    controlsAnimating = true;
  };

  const syncPaper: LP11Device['syncPaper'] = (paper) => {
    currentPaper = paper;
    assembly.setOutputStackPages(getPageNumber(paper.currentLine));
    if (paper.lastAction === 'clear' || paper.lastAction === 'init') {
      // Fresh sheet or demo listing: jump straight to the new position.
      displayLine = paper.currentLine;
      paperAnimating = false;
      redrawPaperCanvas();
    } else {
      paperAnimating = true;
      if (paper.lastAction === 'print') {
        hammerVibration = 1.0;
      }
    }
  };

  const step: LP11Device['step'] = (dt, instant = isSoftwareGl) => {
    // Smooth hinged acrylic acoustic hood animation
    if (Math.abs(currentHoodAngle - targetHoodAngle) > 0.002) {
      currentHoodAngle = instant
        ? targetHoodAngle
        : THREE.MathUtils.damp(currentHoodAngle, targetHoodAngle, 9, dt);
      assembly.hoodPivot.rotation.x = currentHoodAngle;
    } else if (currentHoodAngle !== targetHoodAngle) {
      currentHoodAngle = targetHoodAngle;
      assembly.hoodPivot.rotation.x = currentHoodAngle;
    }

    // Continuous paper web feed + synchronized sprocket/drum/ribbon motion
    const targetLine = currentPaper.currentLine;
    if (paperAnimating || Math.abs(displayLine - targetLine) > 0.005) {
      const prevLine = displayLine;
      if (instant || Math.abs(targetLine - displayLine) > 120) {
        displayLine = targetLine;
        paperAnimating = false;
      } else {
        const dist = Math.abs(targetLine - displayLine);
        // Faster slew during FORM FEED, crisp single-step ease on PRINT / LF
        const lambda = dist > 2 ? 7.5 : 18.0;
        displayLine = THREE.MathUtils.damp(displayLine, targetLine, lambda, dt);
        if (Math.abs(displayLine - targetLine) < 0.01) {
          displayLine = targetLine;
          paperAnimating = false;
        }
      }

      const deltaLines = displayLine - prevLine;
      assembly.tractors.forEach((tr) => {
        tr.rotation.x -= deltaLines * 0.42;
      });
      assembly.printDrum.rotation.x += deltaLines * 1.4;
      assembly.ribbonSpools.forEach((sp, idx) => {
        sp.rotation.y += (idx === 0 ? 1 : -1) * Math.abs(deltaLines) * 0.35;
      });

      redrawPaperCanvas();
    }

    // Brief tactile impact hammer bar recoil on print line
    if (hammerVibration > 0.001) {
      if (instant) {
        hammerVibration = 0;
        assembly.hammerBar.position.z = HAMMER_REST_Z;
      } else {
        hammerVibration = Math.max(0, hammerVibration - dt * 5.2);
        const jolt = Math.sin(hammerVibration * 42) * hammerVibration * 0.0022;
        assembly.hammerBar.position.z = HAMMER_REST_Z + jolt;
      }
    }

    // Smooth bezel button travel animation
    if (controlsAnimating) {
      let activeCount = 0;
      assembly.controls.forEach((ch) => {
        if (ch.travel <= 0) return;
        const diff = Math.abs(ch.currentPress - ch.targetPress);
        if (diff > 0.005) {
          if (instant) {
            ch.currentPress = ch.targetPress;
          } else {
            const speed = ch.targetPress > ch.currentPress ? 42 : 24;
            ch.currentPress = THREE.MathUtils.damp(ch.currentPress, ch.targetPress, speed, dt);
            activeCount += 1;
          }
          ch.group.position.z = ch.restLocalPos.z - ch.currentPress * ch.travel;
        } else if (ch.currentPress !== ch.targetPress) {
          ch.currentPress = ch.targetPress;
          ch.group.position.z = ch.restLocalPos.z - ch.currentPress * ch.travel;
        }
      });
      if (activeCount === 0) controlsAnimating = false;
    }
  };

  return {
    id: 'lp11',
    root,
    hitMeshes: assembly.hitMeshes,
    syncPaper,
    syncPaperStock: (stock) => {
      if (stock === currentStock) return;
      currentStock = stock;
      assembly.setPaperStock(stock);
      redrawPaperCanvas();
    },
    syncGridGuide: (show) => {
      if (show === currentGridGuide) return;
      currentGridGuide = show;
      redrawPaperCanvas();
    },
    syncHoodOpen: (open) => {
      targetHoodAngle = open ? HOOD_OPEN_ANGLE : 0;
    },
    syncOnline: (online) => assembly.setOnlineState(online),
    syncPowered: (powered) => assembly.setPowerState(powered),
    setControlPressed: setControlTarget,
    pulseControl: (id) => {
      setControlTarget(id, true);
      let timer = 0;
      timer = window.setTimeout(() => {
        pulseTimers.delete(timer);
        setControlTarget(id, false);
      }, CONTROL_PULSE_MS);
      pulseTimers.add(timer);
    },
    step,
    redrawForExport: () => {
      displayLine = currentPaper.currentLine;
      redrawPaperCanvas();
    },
    dispose: () => {
      pulseTimers.forEach((t) => window.clearTimeout(t));
      pulseTimers.clear();
      assembly.dispose();
    },
  };
}
