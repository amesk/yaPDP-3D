import * as THREE from 'three';
import {
  ASR33Assembly,
  ASR33ControlTarget,
  buildASR33Teletype,
} from '../../asr33/asr33Geometry';
import {
  ASR33_PAPER_STOCKS,
  ASR33PaperStock,
  createASR33PaperCanvas,
  createTapeStripCanvas,
  renderASR33Paper,
  renderTapeStrip,
} from '../../asr33/asr33Paper';
import {
  ASR33Duplex,
  ASR33LineMode,
  ASR33PaperState,
  ASR33ReaderMode,
} from '../../asr33/asr33Buffer';

export interface ASR33DeviceState {
  paper: ASR33PaperState;
  paperStock: ASR33PaperStock;
  showMarginGuide: boolean;
  lineMode: ASR33LineMode;
  duplex: ASR33Duplex;
  punchOn: boolean;
  punchBytes: number[];
  readerMode: ASR33ReaderMode;
  readerBytes: Uint8Array;
  readerCursor: number;
  hoodOpen: boolean;
  readerGateOpen: boolean;
}

export interface ASR33DeviceParams {
  maxAniso: number;
  initialState: ASR33DeviceState;
  /**
   * Software WebGL fallback: chads keep falling disabled and motion snaps,
   * matching the original ASR33Viewport behaviour under SwiftShader.
   */
  isSoftwareGl?: boolean;
}

export interface ASR33Device {
  id: 'asr33';
  root: THREE.Group;
  hitMeshes: THREE.Object3D[];
  syncPaper: (
    paper: ASR33PaperState,
    stock: ASR33PaperStock,
    marginGuide: boolean,
  ) => void;
  syncLineMode: (mode: ASR33LineMode) => void;
  syncDuplex: (duplex: ASR33Duplex) => void;
  syncPunchOn: (on: boolean) => void;
  syncPunchBytes: (bytes: number[]) => void;
  syncReaderMode: (mode: ASR33ReaderMode) => void;
  syncReader: (bytes: Uint8Array, cursor: number) => void;
  syncHoodOpen: (open: boolean) => void;
  syncReaderGateOpen: (open: boolean) => void;
  pulseKey: (id: string) => void;
  setKeyPressed: (id: string, pressed: boolean) => void;
  pulsePunchButton: (id: string) => void;
  triggerHammerStrike: () => void;
  triggerBellShake: () => void;
  handleControlDown: (target: ASR33ControlTarget) => void;
  handleControlUp: (target: ASR33ControlTarget) => void;
  step: (dt: number, instant?: boolean) => void;
  redrawForExport: () => void;
  dispose: () => void;
}

const HOOD_OPEN_ANGLE = -1.04;
const READER_GATE_OPEN_ANGLE = 1.15;
const KEY_PULSE_MS = 110;
const PUNCH_PULSE_MS = 140;

/**
 * Builds the Teletype Model 33 ASR as a scene-agnostic device module.
 * No renderer, camera, room lighting or animation loop lives here:
 * the host viewport owns the frame loop and calls step(dt).
 */
export function createASR33Device(params: ASR33DeviceParams): ASR33Device {
  const isSoftwareGl = params.isSoftwareGl ?? false;
  const initial = params.initialState;

  const root = new THREE.Group();
  root.name = 'ASR33_Teletype';

  // Live procedural canvases (paper roll + punch tape + reader tape)
  const paperCanvas = createASR33PaperCanvas();
  const punchTapeCanvas = createTapeStripCanvas();
  const readerTapeCanvas = createTapeStripCanvas();

  let currentPaper = initial.paper;
  let currentStock = initial.paperStock;
  let currentMarginGuide = initial.showMarginGuide;
  let currentPunchBytes = initial.punchBytes;
  let currentReaderBytes = initial.readerBytes;
  let currentReaderCursor = initial.readerCursor;

  renderTapeStrip(
    punchTapeCanvas,
    currentPunchBytes,
    Math.max(0, currentPunchBytes.length - 1),
    'buff',
    'punch',
  );
  renderTapeStrip(readerTapeCanvas, currentReaderBytes, currentReaderCursor, 'buff', 'reader');

  const assembly: ASR33Assembly = buildASR33Teletype(
    paperCanvas,
    punchTapeCanvas,
    readerTapeCanvas,
    params.maxAniso,
  );
  root.add(assembly.root);

  renderASR33Paper(
    paperCanvas,
    currentPaper,
    currentStock,
    currentMarginGuide,
    0.214,
    assembly.paperWebLength,
  );
  assembly.paperTexture.needsUpdate = true;
  assembly.punchTapeTexture.needsUpdate = true;
  assembly.readerTapeTexture.needsUpdate = true;
  assembly.setLineModeVisual(initial.lineMode);
  assembly.setDuplexVisual(initial.duplex);
  assembly.setPunchVisual(initial.punchOn);
  assembly.punchButtonHandles.forEach((pb) => {
    pb.currentPress = pb.targetPress;
    pb.group.position.y = pb.restLocalY - pb.currentPress * pb.travel;
  });
  assembly.setReaderModeVisual(initial.readerMode);
  assembly.setChadLevel(currentPunchBytes.length);
  assembly.setPunchTapeLength(currentPunchBytes.length);
  assembly.setReaderTapeRemaining(
    Math.max(0, currentReaderBytes.length - currentReaderCursor),
    currentReaderBytes.length,
  );
  assembly.setCarriageColumn(currentPaper.col, 0);

  // Mutable animation state carried over from the standalone viewport
  let targetHoodAngle = initial.hoodOpen ? HOOD_OPEN_ANGLE : 0;
  let currentHoodAngle = targetHoodAngle;
  assembly.hoodPivot.rotation.x = currentHoodAngle;

  let targetGateAngle = initial.readerGateOpen ? READER_GATE_OPEN_ANGLE : 0;
  let currentGateAngle = targetGateAngle;
  assembly.readerGatePivot.rotation.z = currentGateAngle;

  let displayCol = currentPaper.col;
  let hammerKick = 0;
  let bellShake = 0;
  const bellRestX = assembly.bellCup.position.x;
  let lastLineCount = currentPaper.lines.length;
  let lastPunchLen = currentPunchBytes.length;
  let lastReaderIdx = currentReaderCursor;
  let keysAnimating = false;
  let punchBtnsAnimating = false;
  let chadsAnimating = false;

  const pulseTimers = new Set<number>();
  const scheduleTimer = (fn: () => void, delay: number) => {
    let timer = 0;
    timer = window.setTimeout(() => {
      pulseTimers.delete(timer);
      fn();
    }, delay);
    pulseTimers.add(timer);
  };

  const redrawPaperCanvas = () => {
    renderASR33Paper(
      paperCanvas,
      currentPaper,
      currentStock,
      currentMarginGuide,
      0.214,
      assembly.paperWebLength,
    );
    assembly.setPaperStockColor(ASR33_PAPER_STOCKS[currentStock].base);
    assembly.paperTexture.needsUpdate = true;
  };

  const redrawPunchTapeCanvas = () => {
    const arr = currentPunchBytes;
    renderTapeStrip(punchTapeCanvas, arr, Math.max(0, arr.length - 1), 'buff', 'punch');
    assembly.punchTapeTexture.needsUpdate = true;
    assembly.setChadLevel(arr.length);
    assembly.setPunchTapeLength(arr.length);
    if (arr.length > lastPunchLen) {
      assembly.tapeSupplyRoll.rotation.x += (arr.length - lastPunchLen) * 0.14;
      if (!isSoftwareGl) {
        assembly.triggerChadFall(Math.min(8, Math.max(4, (arr.length - lastPunchLen) * 3)));
        chadsAnimating = true;
      }
    }
    lastPunchLen = arr.length;
  };

  const redrawReaderTapeCanvas = () => {
    const arr = currentReaderBytes;
    const cur = currentReaderCursor;
    renderTapeStrip(readerTapeCanvas, arr, cur, 'buff', 'reader');
    assembly.readerTapeTexture.needsUpdate = true;
    assembly.setReaderTapeRemaining(Math.max(0, arr.length - cur), arr.length);
    if (cur !== lastReaderIdx) {
      lastReaderIdx = cur;
    }
  };

  const setKeyTarget = (id: string, pressed: boolean) => {
    const kh = assembly.keys.get(id);
    if (!kh) return;
    kh.targetPress = pressed ? 1 : 0;
    keysAnimating = true;
  };

  const setPunchBtnTarget = (id: string, pressed: boolean) => {
    const pb = assembly.punchButtonHandles.get(id);
    if (!pb) return;
    pb.targetPress = pressed ? 1 : 0;
    punchBtnsAnimating = true;
  };

  const syncPaper: ASR33Device['syncPaper'] = (paper, stock, marginGuide) => {
    currentPaper = paper;
    currentStock = stock;
    currentMarginGuide = marginGuide;
    if (paper.lines.length !== lastLineCount) {
      const dl = paper.lines.length - lastLineCount;
      assembly.platenRoller.rotation.x += dl * 0.35;
      assembly.paperSupplyRoll.rotation.x -= dl * 0.14;
      lastLineCount = paper.lines.length;
    }
    if (paper.lastAction === 'type') {
      hammerKick = 1.0;
      assembly.ribbonSpools.forEach((sp, i) => {
        sp.rotation.y += (i === 0 ? 1 : -1) * 0.12;
      });
    } else if (paper.lastAction === 'bell') {
      bellShake = 1.0;
    }
    redrawPaperCanvas();
  };

  const syncPunchBytes: ASR33Device['syncPunchBytes'] = (bytes) => {
    currentPunchBytes = bytes;
    redrawPunchTapeCanvas();
  };

  const syncReader: ASR33Device['syncReader'] = (bytes, cursor) => {
    currentReaderBytes = bytes;
    currentReaderCursor = cursor;
    redrawReaderTapeCanvas();
  };

  const step: ASR33Device['step'] = (dt, instant = false) => {
    // Smooth hinged acrylic acoustic cover hood
    if (Math.abs(currentHoodAngle - targetHoodAngle) > 0.002) {
      currentHoodAngle = instant
        ? targetHoodAngle
        : THREE.MathUtils.damp(currentHoodAngle, targetHoodAngle, 8.5, dt);
      assembly.hoodPivot.rotation.x = currentHoodAngle;
    }

    // Smooth hinged clear tape reader gate
    if (Math.abs(currentGateAngle - targetGateAngle) > 0.002) {
      currentGateAngle = instant
        ? targetGateAngle
        : THREE.MathUtils.damp(currentGateAngle, targetGateAngle, 10, dt);
      assembly.readerGatePivot.rotation.z = currentGateAngle;
    }

    // Smooth carriage horizontal glide & fast CR whip-back + hammer kick
    const targetCol = currentPaper.col;
    if (Math.abs(displayCol - targetCol) > 0.015 || hammerKick > 0.005) {
      if (instant) {
        displayCol = targetCol;
        hammerKick = 0;
      } else {
        const lambda = targetCol < displayCol ? 16 : 26;
        displayCol = THREE.MathUtils.damp(displayCol, targetCol, lambda, dt);
        hammerKick = Math.max(0, hammerKick - dt * 11);
        assembly.typeboxDrum.rotation.y += dt * 18 * hammerKick;
      }
      assembly.setCarriageColumn(displayCol, hammerKick);
    }

    // Brass bell cup vibration + striker kick
    if (bellShake > 0.004) {
      if (instant) {
        bellShake = 0;
        assembly.bellCup.position.x = bellRestX;
        assembly.bellStriker.rotation.z = 0;
      } else {
        bellShake = Math.max(0, bellShake - dt * 2.8);
        assembly.bellCup.position.x = bellRestX + Math.sin(bellShake * 64) * 0.0018 * bellShake;
        assembly.bellStriker.rotation.z = Math.sin(bellShake * 38) * 0.28 * bellShake;
      }
    }

    // Smooth keycap press travel
    if (keysAnimating) {
      let activeCount = 0;
      assembly.keys.forEach((kh) => {
        if (Math.abs(kh.currentPress - kh.targetPress) > 0.005) {
          if (instant) {
            kh.currentPress = kh.targetPress;
          } else {
            const spd = kh.targetPress > kh.currentPress ? 45 : 26;
            kh.currentPress = THREE.MathUtils.damp(kh.currentPress, kh.targetPress, spd, dt);
            activeCount += 1;
          }
          kh.group.position.y = kh.restLocalPos.y - kh.currentPress * kh.travel;
        } else if (kh.currentPress !== kh.targetPress) {
          kh.currentPress = kh.targetPress;
          kh.group.position.y = kh.restLocalPos.y - kh.currentPress * kh.travel;
        }
      });
      if (activeCount === 0) keysAnimating = false;
    }

    // Smooth ASR punch plunger travel (ON/OFF stay latched; REL/B.SP spring back)
    if (punchBtnsAnimating) {
      let activePunch = 0;
      assembly.punchButtonHandles.forEach((pb) => {
        if (Math.abs(pb.currentPress - pb.targetPress) > 0.005) {
          if (instant) {
            pb.currentPress = pb.targetPress;
          } else {
            const spd = pb.targetPress > pb.currentPress ? 38 : 24;
            pb.currentPress = THREE.MathUtils.damp(pb.currentPress, pb.targetPress, spd, dt);
            activePunch += 1;
          }
          pb.group.position.y = pb.restLocalY - pb.currentPress * pb.travel;
        } else if (pb.currentPress !== pb.targetPress) {
          pb.currentPress = pb.targetPress;
          pb.group.position.y = pb.restLocalY - pb.currentPress * pb.travel;
        }
      });
      if (activePunch === 0) punchBtnsAnimating = false;
    }

    // Fluttering paper chads falling inside translucent bin after punching
    if (chadsAnimating) {
      if (instant) {
        chadsAnimating = false;
      } else {
        const alive = assembly.stepFallingChads(dt);
        if (!alive) chadsAnimating = false;
      }
    }
  };

  return {
    id: 'asr33',
    root,
    hitMeshes: assembly.hitMeshes,
    syncPaper,
    syncLineMode: (mode) => assembly.setLineModeVisual(mode),
    syncDuplex: (duplex) => assembly.setDuplexVisual(duplex),
    syncPunchOn: (on) => {
      assembly.setPunchVisual(on);
      punchBtnsAnimating = true;
    },
    syncPunchBytes,
    syncReaderMode: (mode) => assembly.setReaderModeVisual(mode),
    syncReader,
    syncHoodOpen: (open) => {
      targetHoodAngle = open ? HOOD_OPEN_ANGLE : 0;
    },
    syncReaderGateOpen: (open) => {
      targetGateAngle = open ? READER_GATE_OPEN_ANGLE : 0;
    },
    pulseKey: (id) => {
      setKeyTarget(id, true);
      scheduleTimer(() => setKeyTarget(id, false), KEY_PULSE_MS);
    },
    setKeyPressed: setKeyTarget,
    pulsePunchButton: (id) => {
      const pb = assembly.punchButtonHandles.get(id);
      if (!pb || pb.latching) return;
      setPunchBtnTarget(id, true);
      scheduleTimer(() => setPunchBtnTarget(id, false), PUNCH_PULSE_MS);
    },
    triggerHammerStrike: () => {
      hammerKick = 1.0;
    },
    triggerBellShake: () => {
      bellShake = 1.0;
    },
    handleControlDown: (target) => {
      if (target.kind === 'key') {
        setKeyTarget(target.id, true);
      } else if (target.kind === 'punch') {
        const pb = assembly.punchButtonHandles.get(target.id);
        if (pb && !pb.latching) {
          setPunchBtnTarget(target.id, true);
        }
      }
    },
    handleControlUp: (target) => {
      if (target.kind === 'key') {
        setKeyTarget(target.id, false);
      } else if (target.kind === 'punch') {
        const pb = assembly.punchButtonHandles.get(target.id);
        if (pb && !pb.latching) {
          setPunchBtnTarget(target.id, false);
        }
      }
    },
    step,
    redrawForExport: () => {
      redrawPaperCanvas();
      redrawPunchTapeCanvas();
      redrawReaderTapeCanvas();
    },
    dispose: () => {
      pulseTimers.forEach((t) => window.clearTimeout(t));
      pulseTimers.clear();
      assembly.dispose();
    },
  };
}
