import { degreesToRadians, type Quat } from 'math';

import type { CameraState } from '../cameraState';
import { withDefaults } from '../params';

import * as damping from '../damping/damping';
import type { DamperState, DampingConstant } from '../damping/damping';

export type RotateWithFollowTargetParams = {
  /** Spring response time to the target's rotation (or `{into, from}` for asymmetric damping). */
  damping: DampingConstant;
  /** Caps how fast `damping` can close the gap, in degrees/sec. */
  maxSpeed: number;
};

/** Every setting from `settings`, or its default. */
export const createParams = (settings?: Partial<RotateWithFollowTargetParams>): RotateWithFollowTargetParams =>
  withDefaults({ damping: 0, maxSpeed: Infinity }, settings);

export type RotateWithFollowTargetState = { damper: DamperState; primed: boolean };

export const createState = (): RotateWithFollowTargetState => ({
  damper: damping.createState(),
  primed: false,
});

/** Turns `out` toward `targetRotation`, optionally damped. A `null` rotation leaves `out` as is. */
export function update(
  out: CameraState,
  state: RotateWithFollowTargetState,
  params: RotateWithFollowTargetParams,
  targetRotation: Quat | null,
  dt: number,
): void {
  if (!targetRotation) return;
  damping.dampQuaternion(
    out.quaternion,
    state.damper,
    targetRotation,
    params.damping,
    dt,
    degreesToRadians(params.maxSpeed),
  );
}

/** Begin a new activation: the next `update` snaps to the target's rotation, unless `prime` came first. */
export function activate(state: RotateWithFollowTargetState): void {
  if (state.primed) state.primed = false;
  else damping.reset(state.damper);
}

/** Start the next activation from the camera's rotation instead of snapping to the target. */
export function prime(state: RotateWithFollowTargetState): void {
  damping.start(state.damper);
  state.primed = true;
}
