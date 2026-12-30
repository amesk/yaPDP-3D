import type { Vec3 } from '../roomLayout';

export interface CameraPose {
  pos: Vec3;
  target: Vec3;
  fov: number;
}

export interface CameraTween {
  active: boolean;
  elapsed: number;
  duration: number;
  from: CameraPose;
  to: CameraPose;
  current: CameraPose;
}

export const CAMERA_TWEEN_DURATION = 0.47;

function clonePose(p: CameraPose): CameraPose {
  return {
    pos: [p.pos[0], p.pos[1], p.pos[2]],
    target: [p.target[0], p.target[1], p.target[2]],
    fov: p.fov,
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec(a: Vec3, b: Vec3, t: number): Vec3 {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

export function easeInOutCubic(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function createCameraTween(initial: CameraPose): CameraTween {
  return {
    active: false,
    elapsed: 0,
    duration: CAMERA_TWEEN_DURATION,
    from: clonePose(initial),
    to: clonePose(initial),
    current: clonePose(initial),
  };
}

export function startCameraTween(
  tween: CameraTween,
  to: CameraPose,
  duration = CAMERA_TWEEN_DURATION,
): void {
  tween.from = clonePose(tween.current);
  tween.to = clonePose(to);
  tween.elapsed = 0;
  tween.duration = Math.max(0.001, duration);
  tween.active = true;
}

export function stepCameraTween(tween: CameraTween, dt: number): CameraPose | null {
  if (!tween.active) return null;
  const safeDt = Math.max(0, dt);
  tween.elapsed = Math.min(tween.duration, tween.elapsed + safeDt);
  const f = tween.elapsed / tween.duration;
  const e = easeInOutCubic(f);
  tween.current = {
    pos: lerpVec(tween.from.pos, tween.to.pos, e),
    target: lerpVec(tween.from.target, tween.to.target, e),
    fov: lerp(tween.from.fov, tween.to.fov, e),
  };
  if (f >= 1) {
    tween.current = clonePose(tween.to);
    tween.active = false;
  }
  return tween.current;
}

export function cancelCameraTween(tween: CameraTween, snapTo?: CameraPose): void {
  tween.active = false;
  if (snapTo) {
    tween.current = clonePose(snapTo);
    tween.from = clonePose(snapTo);
    tween.to = clonePose(snapTo);
  }
}
