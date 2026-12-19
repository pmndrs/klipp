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

  /** The record `follow` works on: these settings and its history. */
  readonly store: follow.Follow;
  private lastTarget: T | undefined = undefined;

  constructor(target: T, options?: FollowOptions) {
    this.target = target;
    this.store = follow.create(options);
  }

  get offset(): Vec3 {
    return this.store.offset;
  }
  set offset(value: Vec3) {
    this.store.offset = value;
  }

  get damping(): DampingConstant {
    return this.store.damping;
  }
  set damping(value: DampingConstant) {
    this.store.damping = value;
  }

  get rotationDamping(): DampingConstant {
    return this.store.rotationDamping;
  }
  set rotationDamping(value: DampingConstant) {
    this.store.rotationDamping = value;
  }

  get bindingMode(): BindingMode {
    return this.store.bindingMode;
  }
  set bindingMode(value: BindingMode) {
    this.store.bindingMode = value;
  }

  get maxSpeed(): number | null {
    return this.store.maxSpeed;
  }
  set maxSpeed(value: number | null) {
    this.store.maxSpeed = value;
  }

  start = (from: Readonly<Partial<CameraState>>): void => follow.start(this.store, from);
  reset = (): void => follow.reset(this.store);
  stop = (): void => follow.stop(this.store);

  update = (out: CameraState, dt: number): void => {
    if (this.target !== this.lastTarget) {
      this.lastTarget = this.target;
      follow.retarget(this.store);
    }
    follow.update(out, this.store, this.readTarget(), dt, out.referenceUp);
  };

  /** This frame's target pose, or `null` when there is none. */
  protected readTarget(): TargetPose | null {
    return this.target as TargetPose | null;
  }
}
