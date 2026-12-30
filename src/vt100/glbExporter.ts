import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

export interface ExportStats {
  bytes: number;
  fileName: string;
  keyCount: number;
  nodeCount: number;
}

/**
 * Exports the live Three.js DEC VT52 Group to a binary .glb file and triggers download.
 * Every key node retains its name (Key_A, Key_RETURN, etc.) and userData extras for yaPDP.
 */
export async function exportVT100ToGlb(
  root: THREE.Group,
  fileName = 'dec-vt52-yapdp.glb',
): Promise<ExportStats> {
  const exporter = new GLTFExporter();

  let keyCount = 0;
  let nodeCount = 0;
  root.traverse((obj) => {
    nodeCount += 1;
    if (obj.name.startsWith('Key_') && obj instanceof THREE.Group) {
      keyCount += 1;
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
    keyCount,
    nodeCount,
  };
}
