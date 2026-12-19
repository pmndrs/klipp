import { vec3, type Vec3 } from 'math';

import type { CameraState } from '../cameraState';
import { withDefaults } from '../params';

import * as impulses from './impulses';
import type { ImpulseFieldState, ImpulseShape } from './impulses';

export type ImpulseListenerParams = {
  /** Only reacts to events where `(event.channel & channelMask) !== 0`. */
  channelMask: number;
  /** Multiplies the sampled offset. `0` mutes this listener entirely. */
  gain: number;
  /** Whether to apply the impulse direction in camera space. */
  cameraSpace: boolean;
};

/** Every setting from `settings`, or its default. */
export const createParams = (settings?: Partial<ImpulseListenerParams>): ImpulseListenerParams =>
  withDefaults({ channelMask: 1, gain: 1, cameraSpace: false }, settings);

const scratchOffset: Vec3 = [0, 0, 0];

/**
 * Apply the impulses felt at the camera and return their strength.
 * Pass `now` in seconds on the same clock used by `impulses.generate`.
 */
export function update(
  out: CameraState,
  params: ImpulseListenerParams,
  field: ImpulseFieldState,
  now: number,
  shapes?: readonly ImpulseShape[],
): number {
  const strength = impulses.sample(scratchOffset, field, out.position, params.channelMask, params.gain, now, shapes);
  if (params.cameraSpace) vec3.transformQuat(scratchOffset, scratchOffset, out.quaternion);
  vec3.add(out.position, out.position, scratchOffset);
  return strength;
}
