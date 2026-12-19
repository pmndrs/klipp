import type { CameraState } from '../cameraState';
import type { TargetPose } from '../targetPose';

import * as hardLookAt from './hardLookAt';
import type { HardLookAtParams } from './hardLookAt';

export type HardLookAtOptions = Partial<HardLookAtParams>;

/** Rotates so the target is dead-center. Layers override `readTarget` to read their own targets. */
export class HardLookAtAim<T = TargetPose | null> implements HardLookAtParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;
  target: T;

  /** The record `hardLookAt` works on. */
  readonly store: hardLookAt.HardLookAtParams;

  constructor(target: T, options?: HardLookAtOptions) {
    this.target = target;
    this.store = hardLookAt.create(options);
  }

  get lookAt(): 'target' | 'body' {
    return this.store.lookAt;
  }
  set lookAt(value: 'target' | 'body') {
    this.store.lookAt = value;
  }

  update = (out: CameraState): void => {
    if (this.lookAt === 'body') {
      if (out.hasTarget) hardLookAt.update(out, out.target);
      return;
    }
    const pose = this.readTarget();
    if (pose) hardLookAt.update(out, pose.position);
  };

  /** This frame's target pose, or `null` when there is none. */
  protected readTarget(): TargetPose | null {
    return this.target as TargetPose | null;
  }
}
