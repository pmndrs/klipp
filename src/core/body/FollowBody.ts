import type { Vec3 } from 'math';

import type { CameraState } from '../cameraState';
import { pieceState } from '../piece';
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
  declare maxSpeed: number | null;

  readonly state = follow.createState();
  readonly [pieceState] = this.state;
  private lastTarget: T | undefined = undefined;

  constructor(target: T, options?: FollowOptions) {
    this.target = target;
    Object.assign(this, follow.createParams(options));
  }

  start = (from: Readonly<Partial<CameraState>>): void => follow.start(this.state, from);
  reset = (): void => follow.reset(this.state);
  stop = (): void => follow.stop(this.state);

  update = (out: CameraState, dt: number): void => {
    if (this.target !== this.lastTarget) {
      this.lastTarget = this.target;
      follow.retarget(this.state);
    }
    follow.update(out, this, this.readTarget(), dt, out.referenceUp);
  };

  /** This frame's target pose, or `null` when there is none. */
  protected readTarget(): TargetPose | null {
    return this.target as TargetPose | null;
  }
}
