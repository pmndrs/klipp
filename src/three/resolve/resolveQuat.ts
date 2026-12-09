import { vec4, type Quat } from 'math';
import type { Quaternion } from 'three';

const isQuaternion = (value: Quaternion | Quat): value is Quaternion => (value as Quaternion).isQuaternion === true;

/** Resolve a `Quaternion` or an `[x, y, z, w]` tuple into the tuple `out`. */
export function resolveQuat(out: Quat, value: Quaternion | Quat): Quat {
  if (isQuaternion(value)) return vec4.set(out, value.x, value.y, value.z, value.w);
  return vec4.copy(out, value);
}
