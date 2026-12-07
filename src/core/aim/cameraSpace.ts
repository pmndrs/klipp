import { degreesToRadians, quat, vec3, type Quat, type Vec3 } from 'math';

import * as basis from '../basis';
import type { CameraState } from '../cameraState';

const scratchInverse: Quat = [0, 0, 0, 1];
const scratchDirection: Vec3 = [0, 0, 0];
const scratchAxis: Vec3 = [0, 0, 0];
const scratchDelta: Quat = [0, 0, 0, 1];

/** `point` in the space of a camera at `position` turned by `rotation`: x right, y up, looking down -z. */
export function fromWorld(out: Vec3, position: Vec3, rotation: Quat, point: Vec3): Vec3 {
  vec3.subtract(out, point, position);
  return vec3.transformQuat(out, out, quat.conjugate(scratchInverse, rotation));
}

/** Half the view's height at `depth` ahead of the camera: `orthographicSize` at any depth if orthographic. */
export const halfHeightAt = (lens: CameraState, orthographic: boolean, depth: number): number =>
  orthographic ? lens.orthographicSize : depth * Math.tan(degreesToRadians(lens.fov) / 2);

/** Half the vertical angle, in radians, of the middle `freeHeight` of a view with this `fov`, in degrees. */
export const freeHalfFov = (fov: number, freeHeight: number): number =>
  Math.atan(Math.tan(degreesToRadians(fov) / 2) * freeHeight);

/** Whether `lens` shows anything to frame: a `fov` or `orthographicSize` of 0 has no view to place a target in. */
export const hasView = (lens: CameraState, orthographic: boolean): boolean => halfHeightAt(lens, orthographic, 1) > 0;

/** Moves camera-space point `out` along the view axis to `distance` from the camera, in front of it. */
export function placeAtDistance(out: Vec3, distance: number): Vec3 {
  out[2] = -Math.sqrt(Math.max(0, distance * distance - out[0] * out[0] - out[1] * out[1]));
  return out;
}

/** Turns `lookAt`, which looks straight at a point, so the point lies along camera-space `direction` instead. */
export function rotateToDirection(out: Quat, lookAt: Quat, direction: Vec3): Quat {
  vec3.normalize(scratchDirection, direction);
  // Not quat.rotationTo: it snaps angles under ~0.08° to identity. `direction` must not point backward.
  vec3.cross(scratchAxis, scratchDirection, basis.forward);
  const w = vec3.dot(scratchDirection, basis.forward) + 1;
  quat.normalize(scratchDelta, quat.set(scratchDelta, scratchAxis[0], scratchAxis[1], scratchAxis[2], w));
  return quat.multiply(out, lookAt, scratchDelta);
}
