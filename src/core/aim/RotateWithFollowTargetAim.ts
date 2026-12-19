import type { CameraState } from '../cameraState';
import type { TargetPose } from '../targetPose';

import type { DampingConstant } from '../damping/damping';

import * as rotateWithFollowTarget from './rotateWithFollowTarget';
import type { RotateWithFollowTargetParams } from './rotateWithFollowTarget';

export type RotateWithFollowTargetOptions = Partial<RotateWithFollowTargetParams>;

/** Follows the target's rotation. Layers override `readTarget` to read their own targets. */
export class RotateWithFollowTargetAim<T = TargetPose | null> implements RotateWithFollowTargetParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;
  target: T;

  /** The record `rotateWithFollowTarget` works on: these settings and its history. */
  readonly store: rotateWithFollowTarget.RotateWithFollowTarget;

  constructor(target: T, options?: RotateWithFollowTargetOptions) {
    this.target = target;
    this.store = rotateWithFollowTarget.create(options);
  }

  get damping(): DampingConstant {
    return this.store.damping;
  }
  set damping(value: DampingConstant) {
    this.store.damping = value;
  }

  get maxSpeed(): number | null {
    return this.store.maxSpeed;
  }
  set maxSpeed(value: number | null) {
    this.store.maxSpeed = value;
  }

  start = (from: Readonly<Partial<CameraState>>): void => rotateWithFollowTarget.start(this.store, from);
  reset = (): void => rotateWithFollowTarget.reset(this.store);
  stop = (): void => rotateWithFollowTarget.stop(this.store);

  update = (out: CameraState, dt: number): void => {
    const pose = this.readTarget();
    const rotation = pose?.hasRotation ? pose.rotation : null;
    rotateWithFollowTarget.update(out, this.store, rotation, dt);
  };

  /** This frame's target pose, or `null` when there is none. Only its rotation is read. */
  protected readTarget(): TargetPose | null {
    return this.target as TargetPose | null;
  }
}
