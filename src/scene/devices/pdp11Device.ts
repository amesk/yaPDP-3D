import * as THREE from 'three';
import {
  buildPDP11FrontPanel,
  PDP11FrontPanelAssembly,
} from '../../pdp11/panelGeometry';
import {
  buildPDP11RackSuite,
  PANEL_MOUNT_POS,
  PDP11RackSuiteAssembly,
} from '../../pdp11/rackGeometry';
import { ControlSwitchId, PDP11State } from '../../pdp11/pdp11Machine';
import { PANEL_DETACHED_Z_OFFSET } from '../views/pdp11Presets';
import type { PDP11PanelMode } from '../views/types';

export interface PDP11DeviceParams {
  maxAniso: number;
  isSoftwareGl: boolean;
  initialState: PDP11State;
  panelMode: PDP11PanelMode;
}

export interface PDP11Device {
  id: 'pdp11';
  /** Exportable group containing the rack suite and the front panel. */
  root: THREE.Group;
  panelRoot: THREE.Group;
  hitMeshes: THREE.Object3D[];
  syncState: (state: PDP11State) => void;
  applyPanelMode: (mode: PDP11PanelMode) => void;
  pulseControlSwitch: (id: ControlSwitchId, dir: 'up' | 'down') => void;
  step: (dt: number, instant?: boolean) => void;
  dispose: () => void;
}

/**
 * Builds the PDP-11/70 H960 rack suite and its detachable front panel as a
 * scene-agnostic device module (no renderer, camera or room lighting inside).
 */
export function createPDP11Device(params: PDP11DeviceParams): PDP11Device {
  const root = new THREE.Group();
  root.name = 'PDP11_70_Suite';

  const racks: PDP11RackSuiteAssembly = buildPDP11RackSuite(
    params.maxAniso,
    params.isSoftwareGl,
  );
  root.add(racks.root);

  const panel: PDP11FrontPanelAssembly = buildPDP11FrontPanel(params.maxAniso);
  panel.root.position.copy(PANEL_MOUNT_POS);
  panel.syncState(params.initialState, true);
  root.add(panel.root);

  const desiredPanelPos = PANEL_MOUNT_POS.clone();
  let lastState = params.initialState;

  const applyPanelMode = (mode: PDP11PanelMode) => {
    desiredPanelPos.copy(PANEL_MOUNT_POS);
    if (mode === 'detached') {
      desiredPanelPos.z += PANEL_DETACHED_Z_OFFSET;
      panel.cpuDrawerRoot.visible = true;
    }
  };
  applyPanelMode(params.panelMode);

  const syncState = (state: PDP11State) => {
    lastState = state;
    panel.syncState(state, false);
    racks.setPoweredVisual(state.keylock !== 'OFF');
  };

  const step = (dt: number, instant = false) => {
    if (panel.root.position.distanceTo(desiredPanelPos) > 0.001) {
      if (instant) {
        panel.root.position.copy(desiredPanelPos);
      } else {
        panel.root.position.x = THREE.MathUtils.damp(
          panel.root.position.x,
          desiredPanelPos.x,
          6.5,
          dt,
        );
        panel.root.position.y = THREE.MathUtils.damp(
          panel.root.position.y,
          desiredPanelPos.y,
          6.5,
          dt,
        );
        panel.root.position.z = THREE.MathUtils.damp(
          panel.root.position.z,
          desiredPanelPos.z,
          6.5,
          dt,
        );
      }
    }

    panel.cpuDrawerRoot.visible =
      panel.root.position.z - PANEL_MOUNT_POS.z > 0.002 ||
      desiredPanelPos.z - PANEL_MOUNT_POS.z > 0.002;

    panel.stepAnimations(dt, instant);
    racks.stepPeripherals(dt, lastState.keylock !== 'OFF', lastState.running);
  };

  return {
    id: 'pdp11',
    root,
    panelRoot: panel.root,
    hitMeshes: panel.hitMeshes,
    syncState,
    applyPanelMode,
    pulseControlSwitch: (id, dir) => panel.pulseControlSwitch(id, dir),
    step,
    dispose: () => {
      panel.dispose();
      racks.dispose();
    },
  };
}
