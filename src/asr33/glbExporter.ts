import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

export interface ASR33ExportStats {
  bytes: number;
  fileName: string;
  keyCount: number;
  nodeCount: number;
}

/**
 * Exports the live Three.js Teletype Model 33 ASR Group to binary .glb
 * preserving named interactive nodes (Key_*, Switch_LINE_OFF_LOCAL, Switch_FDX_HDX,
 * Punch_*, Reader_Control_Switch, Hood_Pivot, Carriage_Pivot, Tape_Reader_Gate, etc.).
 */
export async function exportASR33ToGlb(
  root: THREE.Group,
  fileName = 'teletype-model-33-asr-yapdp.glb',
): Promise<ASR33ExportStats> {
  const exporter = new GLTFExporter();

  let keyCount = 0;
  let nodeCount = 0;
  root.traverse((obj) => {
    nodeCount += 1;
    if (
      (obj.name.startsWith('Key_') ||
        obj.name.startsWith('Switch_') ||
        obj.name.startsWith('Punch_')) &&
      obj instanceof THREE.Group
    ) {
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
