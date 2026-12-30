import type { RoomBounds, Vec3 } from '../roomLayout';

export interface FitResult {
  position: Vec3;
  target: Vec3;
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-8) return [0, 0, 1];
  return [v[0] / len, v[1] / len, v[2] / len];
}

/**
 * Computes a camera position along `dir` (from bounds center toward the camera)
 * so that every corner of `bounds` fits inside the perspective frustum.
 * Mirrors the Night Shift Watch framing approach but accounts for depth.
 */
export function fitCameraToBounds(
  bounds: RoomBounds,
  dir: Vec3,
  fovDeg: number,
  aspect: number,
  margin = 1,
): FitResult {
  const center: Vec3 = [
    (bounds.min[0] + bounds.max[0]) / 2,
    (bounds.min[1] + bounds.max[1]) / 2,
    (bounds.min[2] + bounds.max[2]) / 2,
  ];
  const d = normalize(dir);
  const forward: Vec3 = [-d[0], -d[1], -d[2]];
  const up: Vec3 = [0, 1, 0];
  let right = normalize(cross(forward, up));
  if (!Number.isFinite(right[0])) right = [1, 0, 0];
  const upCam = normalize(cross(right, forward));

  const tanV = Math.tan((fovDeg * Math.PI) / 360);
  const safeAspect = Number.isFinite(aspect) && aspect > 0.01 ? aspect : 16 / 9;
  const tanH = tanV * safeAspect;
  const safeMargin = Number.isFinite(margin) && margin > 0 ? margin : 1;

  let required = 0;
  for (const x of [bounds.min[0], bounds.max[0]]) {
    for (const y of [bounds.min[1], bounds.max[1]]) {
      for (const z of [bounds.min[2], bounds.max[2]]) {
        const rel: Vec3 = [x - center[0], y - center[1], z - center[2]];
        const along = dot(rel, d);
        const rx = Math.abs(dot(rel, right));
        const ry = Math.abs(dot(rel, upCam));
        const need = along + Math.max(rx / tanH, ry / tanV);
        if (need > required) required = need;
      }
    }
  }

  const distance = Math.max(0.01, required * safeMargin);
  return {
    position: [center[0] + d[0] * distance, center[1] + d[1] * distance, center[2] + d[2] * distance],
    target: center,
  };
}
