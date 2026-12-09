import { quat, vec3, type Quat, type Vec3 } from 'math';

import * as basis from '../basis';

const scratchDirection: Vec3 = [0, 0, 0];
const scratchCross: Vec3 = [0, 0, 0];
const scratchUp: Vec3 = [0, 0, 0];

const isParallel = (direction: Vec3, up: Vec3): boolean =>
  vec3.squaredLength(vec3.cross(scratchCross, direction, up)) < 1e-12 * vec3.squaredLength(direction);

/**
 * The rotation looking from `position` at `target` with `up` on top. Looking along `up`, the screen's top comes
 * from `previous`, so passing over the pole keeps the view steady. With `target` on `position`, it stays `previous`.
 */
export function lookRotation(out: Quat, position: Vec3, target: Vec3, up: Vec3, previous: Quat): Quat {
  vec3.subtract(scratchDirection, target, position);
  if (vec3.squaredLength(scratchDirection) < 1e-12) return quat.copy(out, previous);
  let screenUp = up;
  if (isParallel(scratchDirection, up)) {
    vec3.transformQuat(scratchUp, basis.up, previous);
    if (isParallel(scratchDirection, scratchUp)) vec3.transformQuat(scratchUp, basis.forward, previous);
    screenUp = scratchUp;
  }
  return quat.targetTo(out, position, target, screenUp);
}
