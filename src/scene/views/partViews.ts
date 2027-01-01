import type { DeviceId } from '../roomLayout';
import type { ViewId } from './types';

/**
 * Structural subset of THREE.Object3D needed to walk a picked mesh up to its
 * device root, so the part-to-view rules stay testable without a renderer.
 */
export interface PartNode {
  readonly name: string;
  readonly parent: PartNode | null;
}

/**
 * Double-click view mapping: the first named ancestor of a picked mesh that
 * matches a rule decides which camera view the device opens. Names are the
 * object names used by the geometry builders (see rackGeometry.ts,
 * panelGeometry.ts and the other device builders).
 */
export const DEVICE_PART_VIEWS: Record<
  DeviceId,
  ReadonlyArray<{ names: ReadonlySet<string>; view: ViewId }>
> = {
  pdp11: [
    {
      names: new Set(['PDP11_70_FrontPanel']),
      view: 'pdp11.panel',
    },
    // Left RP06 disk cabinet (RP06_RACKS[0]); the right one keeps the overview.
    {
      names: new Set(['RP06_Drive_0']),
      view: 'pdp11.rp06Left',
    },
    // PC11 reader/punch faceplate in the aux bay.
    {
      names: new Set(['PTR11_PTP11_PaperTape']),
      view: 'pdp11.ptr11',
    },
    // RA81 drive stacked right below the PTR11 in the same aux bay.
    {
      names: new Set(['RA81_Drive_0']),
      view: 'pdp11.ra81',
    },
    // Both RK05 cartridge drives share one close-up view.
    {
      names: new Set(['RK05_Drive_0', 'RK05_Drive_1']),
      view: 'pdp11.rk05',
    },
  ],
  asr33: [
    {
      names: new Set([
        'ASR33_Vertical_Paper_Rack',
        'Paper_Display_Backplate',
        'Paper_Supply_Roll',
        'Continuous_Roll_Paper_Web',
        'Platen_Roller',
        'Hood_Pivot',
      ]),
      view: 'asr33.paper',
    },
    {
      names: new Set(['ASR33_Keyboard']),
      view: 'asr33.keyboard',
    },
  ],
  lp11: [
    {
      names: new Set([
        'Paper_Supply_Stack',
        'Paper_Lower_Feed_Web',
        'Paper_Web',
        'LP11_Output_Paper_Basket',
        'Paper_Output_Stack',
        'Paper_Output_Drape_Web',
        'Paper_Bail_Bar',
        'Acoustic_Hood_Window',
      ]),
      view: 'lp11.paper',
    },
    {
      names: new Set(['LP11_Operator_Control_Panel']),
      view: 'lp11.panel',
    },
  ],
  vt52: [
    {
      names: new Set([
        'VT52_CRT_Assembly',
        'VT52_CRT_Screen',
        'VT52_CRT_Glass',
        'CRT_Bezel_Gasket',
      ]),
      view: 'vt52.screen',
    },
    {
      names: new Set([
        'VT52_Keyboard_Deck',
        'Keyboard_Dark_Faceplate',
        'VT52_Keys_Main',
        'VT52_Keys_Keypad',
      ]),
      view: 'vt52.keyboard',
    },
  ],
  vt100: [
    {
      names: new Set([
        'VT100_Front_CRT_Assembly',
        'VT100_CRT_Screen',
        'VT100_CRT_Glass',
        'CRT_Hood_Funnel',
        'CRT_Dark_Top_Band',
      ]),
      view: 'vt100.screen',
    },
    {
      names: new Set([
        'VT100_Keyboard',
        'Keyboard_Lower_Shell',
        'Keyboard_Upper_Shell',
        'VT100_Key_Bed',
        'Keyboard_Dark_Faceplate',
        'VT100_Keys',
      ]),
      view: 'vt100.keyboard',
    },
  ],
  ie15: [
    {
      names: new Set([
        'IE15_Monitor_Head',
        'IE15_CRT_Screen',
        'IE15_CRT_Glass',
        'IE15_CRT_Bezel',
      ]),
      view: 'ie15.screen',
    },
    {
      names: new Set([
        'IE15_Keyboard',
        'IE15_Keyboard_Faceplate',
        'IE15_Keys_Main',
        'IE15_Keys_Func',
        'IE15_Keys_Numpad',
        'IE15_Keys_Cursor',
      ]),
      view: 'ie15.keyboard',
    },
  ],
};

/**
 * Resolves the view a double-clicked mesh opens: walks the parent chain from
 * the hit mesh up to (excluding) the device root and returns the view of the
 * first named ancestor matching a rule. Undefined falls back to the device's
 * default view.
 */
export function resolvePartView<T extends PartNode>(
  device: DeviceId,
  hitObject: T,
  deviceRoot: T,
): ViewId | undefined {
  const rules = DEVICE_PART_VIEWS[device];
  let cur: PartNode | null = hitObject;
  while (cur && cur !== deviceRoot) {
    if (cur.name) {
      for (const rule of rules) {
        if (rule.names.has(cur.name)) return rule.view;
      }
    }
    cur = cur.parent;
  }
  return undefined;
}
