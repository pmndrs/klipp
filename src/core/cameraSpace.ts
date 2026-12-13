import { clamp, degreesToRadians, quat, vec3, type Quat, type Vec3 } from 'math';

import type { CameraState } from './cameraState';

const scratchInverse: Quat = [0, 0, 0, 1];
const scratchDirection: Vec3 = [0, 0, 0];
const scratchUp: Vec3 = [0, 0, 0];
const scratchTurn: Quat = [0, 0, 0, 1];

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

/**
 * Turns `lookAt`, which looks straight at a point with its horizon level with `up`, so the point lies along
 * camera-space `direction` instead, with the horizon still level. `direction` must not point backward.
 */
export function rotateToDirection(out: Quat, lookAt: Quat, direction: Vec3, up: Vec3): Quat {
  vec3.normalize(scratchDirection, direction);
  const x = scratchDirection[0];
  const y = scratchDirection[1];
  const z = scratchDirection[2];
  // Sine of the point's elevation, read off `up` in the space of the camera looking at it.
  vec3.transformQuat(scratchUp, up, quat.conjugate(scratchInverse, lookAt));
  const rise = clamp(-scratchUp[2] / vec3.length(scratchUp), -1, 1);
  // The pitch that puts the point at height `y`: the angle of `(y, -z)` less the offset that keeps `rise`, upright.
  // A point straight to the side takes the pitch of one just ahead of it.
  const reach = Math.sqrt(y * y + z * z);
  const planeY = reach > 0 ? y / reach : 0;
  const planeAhead = reach > 0 ? -z / reach : 1;
  const offsetCos = reach > 0 ? clamp(rise / reach, -1, 1) : Math.sign(rise);
  const offsetSin = Math.sqrt(1 - offsetCos * offsetCos);
  let pitchCos = planeY * offsetCos + planeAhead * offsetSin;
  let pitchSin = planeAhead * offsetCos - planeY * offsetSin;
  if (pitchCos < 0) {
    pitchCos = 0;
    pitchSin = Math.sign(pitchSin);
  }
  // The turn around `up` that puts it at `x`.
  const ahead = y * pitchSin + z * pitchCos;
  const side = Math.sqrt(x * x + ahead * ahead);
  quat.copy(out, lookAt);
  turn(out, 0, Math.sqrt(1 - rise * rise), -rise);
  if (side > 0) turn(out, 1, -ahead / side, x / side);
  return turn(out, 0, pitchCos, pitchSin);
}

/** Turns `out` around its own x (`axis` 0) or y (`axis` 1) axis by the angle with this cosine and sine. */
function turn(out: Quat, axis: 0 | 1, cos: number, sin: number): Quat {
  const halfCos = Math.sqrt(Math.max(0, (1 + cos) / 2));
  const halfSin = halfCos > 1e-6 ? sin / (2 * halfCos) : sin < 0 ? -1 : 1;
  quat.set(scratchTurn, 0, 0, 0, halfCos);
  scratchTurn[axis] = halfSin;
  return quat.multiply(out, out, scratchTurn);
}
