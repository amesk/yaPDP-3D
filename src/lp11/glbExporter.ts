import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

export interface Lp11ExportStats {
  bytes: number;
  fileName: string;
  controlCount: number;
  nodeCount: number;
}

/**
 * Exports the live Three.js DEC LP11 line printer Group to a binary .glb file and triggers download.
 * Named interactive nodes (Key_LINE_FEED, Key_FORM_FEED, Key_ONLINE, Switch_POWER, Acoustic_Hood_Pivot, etc.)
 * are preserved with userData extras for yaPDP integration.
 */
export async function exportLP11ToGlb(
  root: THREE.Group,
  fileName = 'dec-lp11-yapdp.glb',
): Promise<Lp11ExportStats> {
  const exporter = new GLTFExporter();

  let controlCount = 0;
  let nodeCount = 0;
  root.traverse((obj) => {
    nodeCount += 1;
    if ((obj.name.startsWith('Key_') || obj.name.startsWith('Switch_')) && obj instanceof THREE.Group) {
      controlCount += 1;
    }
  });

  const arrayBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      root,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(result);
        } else {
          const json = JSON.stringify(result);
          const enc = new TextEncoder().encode(json);
          resolve(enc.buffer);
        }
      },
      (err) => reject(err),
      {
        binary: true,
        onlyVisible: true,
        includeCustomExtensions: false,
      },
    );
  });

  const blob = new Blob([arrayBuffer], { type: 'model/gltf-binary' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return {
    bytes: arrayBuffer.byteLength,
    fileName,
    controlCount,
    nodeCount,
  };
}
