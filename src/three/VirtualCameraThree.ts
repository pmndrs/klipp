import { quat, type Quat } from 'math';
import { Vector3, type Quaternion } from 'three';

import type { CameraState } from '../core/cameraState';
import { VirtualCamera } from '../core/VirtualCamera';
import type { VirtualCameraOptions } from '../core/VirtualCameraBase';

import { resolveQuat } from './resolve/resolveQuat';
import { resolveVector3, type Vector3Like } from './resolve/resolveVector3';

/** A starting pose and lens, with three.js vector shorthand. */
export type InitialCameraState = Partial<
  Omit<CameraState, 'position' | 'quaternion' | 'target' | 'lookAtTarget' | 'referenceUp'>
> & {
  position?: Vector3Like;
  quaternion?: Quaternion | Quat;
  target?: Vector3Like;
  lookAtTarget?: Vector3Like;
  referenceUp?: Vector3Like;
};

export type VirtualCameraThreeOptions = Omit<VirtualCameraOptions, 'initialState'> & {
  /** Starting pose, applied on creation. Defaults to the real camera's pose. */
  initialState?: InitialCameraState;
};

const scratch = new Vector3();

/** `VirtualCamera` whose `initialState` takes three.js vectors. */
export class VirtualCameraThree extends VirtualCamera {
  constructor(name: string, options: VirtualCameraThreeOptions = {}) {
    super(name, { ...options, initialState: options.initialState && resolveInitialState(options.initialState) });
  }
}

/** `initialState` with every vector shorthand resolved to tuples. */
export function resolveInitialState(initialState: InitialCameraState): Partial<CameraState> {
  const { position, quaternion, target, lookAtTarget, referenceUp, ...rest } = initialState;
  const resolved: Partial<CameraState> = { ...rest };
  if (position !== undefined) resolved.position = resolveVector3(scratch, position).toArray();
  if (quaternion) resolved.quaternion = resolveQuat(quat.create(), quaternion);
  if (target !== undefined) resolved.target = resolveVector3(scratch, target).toArray();
  if (lookAtTarget !== undefined) resolved.lookAtTarget = resolveVector3(scratch, lookAtTarget).toArray();
  if (referenceUp !== undefined) resolved.referenceUp = resolveVector3(scratch, referenceUp).toArray();
  return resolved;
}
