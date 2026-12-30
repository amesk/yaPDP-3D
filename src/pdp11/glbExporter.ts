import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

export interface PDP11ExportStats {
  bytes: number;
  fileName: string;
  nodeCount: number;
  interactiveCount: number;
}

/**
 * Exports either the standalone detachable PDP-11/70 Front Panel Group OR
 * the full 3-bay H960 rack assembly to binary .glb.
 */
export async function exportObjectToGlb(
  target: THREE.Object3D,
  fileName: string,
): Promise<PDP11ExportStats> {
  const exporter = new GLTFExporter();

  let nodeCount = 0;
  let interactiveCount = 0;
  target.traverse((obj) => {
    nodeCount += 1;
    if (
      obj.name.startsWith('Switch_') ||
      obj.name.startsWith('Knob_') ||
      obj.name.startsWith('LED_')
    ) {
      interactiveCount += 1;
    }
  });

  const arrayBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      target,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(result);
        } else {
          const json = JSON.stringify(result);
          resolve(new TextEncoder().encode(json).buffer);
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
    nodeCount,
    interactiveCount,
  };
}
