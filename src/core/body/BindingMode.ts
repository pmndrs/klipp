import { quat, vec3, type Quat, type Vec3 } from 'math';

import * as basis from '../basis';
import type { TargetPose } from '../targetPose';

import type { TrackerState } from './tracker';

export const bindingModes = [
  'worldSpace',
  'lockToTarget',
  'lockToTargetWithWorldUp',
  'lockToTargetNoRoll',
  'lockToTargetOnAssign',
] as const;

/** Which rotation (if any) a Body applies to its offset before adding it to the target's world position. */
export type BindingMode = (typeof bindingModes)[number];

const origin: Vec3 = [0, 0, 0];
const scratchForward: Vec3 = [0, 0, 0];

/** Read the binding without assigning a target during an orbit inspection. */
export function inspectOrientation(
  out: Quat,
  state: Pick<TrackerState, 'assignedRotation' | 'assigned' | 'up'>,
  bindingMode: BindingMode,
  target: TargetPose,
): Quat {
  if (bindingMode === 'worldSpace') return basis.upFrame(out, state.up);
  if (bindingMode === 'lockToTargetOnAssign' && state.assigned) return quat.copy(out, state.assignedRotation);
  if (!target.hasRotation) return basis.upFrame(out, state.up);
  quat.copy(out, target.rotation);

  if (bindingMode === 'lockToTarget' || bindingMode === 'lockToTargetOnAssign') return out;

  vec3.transformQuat(scratchForward, basis.forward, out);
  if (bindingMode === 'lockToTargetWithWorldUp') {
    vec3.scaleAndAdd(scratchForward, scratchForward, state.up, -vec3.dot(scratchForward, state.up));
  }
  if (vec3.squaredLength(scratchForward) < 1e-10) return out; // degenerate (straight up/down): keep the full rotation
  vec3.normalize(scratchForward, scratchForward);
  return quat.targetTo(out, origin, scratchForward, state.up);
}
