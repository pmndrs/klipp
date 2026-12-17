import type { Vec3 } from 'math';

import type { CameraState } from '../cameraState';
import type { TargetPose } from '../targetPose';

import type { DampingConstant } from '../damping/damping';

import * as follow from './follow';
import type { BindingMode } from './BindingMode';
import type { FollowParams } from './follow';

export type FollowOptions = Partial<FollowParams>;

/** Follows a target with an offset rotated according to `bindingMode`. Layers override `readTarget`. */
export class FollowBody<T = TargetPose | null> implements FollowParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;
  target: T;
  declare offset: Vec3;
  declare damping: DampingConstant;
  declare rotationDamping: DampingConstant;
  declare bindingMode: BindingMode;
  declare maxSpeed: number;

  readonly state = follow.createState();
  private lastTarget: T | undefined = undefined;

  constructor(target: T, options?: FollowOptions) {
    this.target = target;
    Object.assign(this, follow.createParams(options));
  }

  update = (out: CameraState, dt: number, justActivated: boolean): void => {
    if (justActivated || this.target !== this.lastTarget) {
      this.lastTarget = this.target;
      follow.retarget(this.state);
    }
    if (justActivated) follow.activate(this.state);
    follow.update(out, this.state, this, this.readTarget(), dt, out.referenceUp);
  };

  primeFrom = (position: Vec3): void => follow.prime(this.state, position);

  /** This frame's target pose, or `null` when there is none. */
  protected readTarget(): TargetPose | null {
    return this.target as TargetPose | null;
  }
}
