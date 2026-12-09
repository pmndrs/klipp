import { clamp, vec3, type Vec3 } from 'math';

import type { CameraState } from '../cameraState';
import type { Obstacles } from '../Obstacles';

import { blocks } from '../obstacles/blocks';

/** How near the camera a target counts as the point it stands on. */
export const ON_TARGET = 1e-3;

/** Gap left before the surface the camera stops at, so the next cast doesn't start on it. */
export const PRECISION = 1e-3;

/** The point the camera has to see: the Aim's target, or the Body's when the camera doesn't stand on it. */
export function target(out: CameraState): Vec3 | null {
  if (out.hasLookAtTarget) return out.lookAtTarget;
  if (out.hasTarget && vec3.squaredDistance(out.target, out.position) > ON_TARGET * ON_TARGET) return out.target;
  return null;
}

/**
 * How far a sphere of `radius` gets from `from` to `to`: `1` all the way. One that starts on something, like the
 * floor under a target or a wall beside the line, gets as far as the line itself, less `radius`.
 */
export function cast(obstacles: Obstacles, from: Vec3, to: Vec3, radius: number): number {
  const fraction = clamp(obstacles.cast(from, to, radius), 0, 1);
  if (fraction > 0 || radius <= 0) return fraction;
  const line = clamp(obstacles.cast(from, to, 0), 0, 1);
  return line < 1 ? Math.max(0, line - radius / vec3.distance(from, to)) : 1;
}

/** Whether `cast` gives less than `1`, answered at the first touch for a ray. */
export function blocked(obstacles: Obstacles, from: Vec3, to: Vec3, radius: number): boolean {
  return radius > 0 ? cast(obstacles, from, to, radius) < 1 : blocks(obstacles, from, to, 0);
}
