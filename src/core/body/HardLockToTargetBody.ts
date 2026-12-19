import type { CameraState } from '../cameraState';
import type { TargetPose } from '../targetPose';

import type { DampingConstant } from '../damping/damping';

import * as hardLockToTarget from './hardLockToTarget';
import type { HardLockToTargetParams } from './hardLockToTarget';

export type HardLockToTargetOptions = Partial<HardLockToTargetParams>;

/** Locks the camera position to a target. Layers override `readTarget` to read their own targets. */
export class HardLockToTargetBody<T = TargetPose | null> implements HardLockToTargetParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;
  target: T;

  /** The record `hardLockToTarget` works on: these settings and its history. */
  readonly store: hardLockToTarget.HardLockToTarget;

  constructor(target: T, options?: HardLockToTargetOptions) {
    this.target = target;
    this.store = hardLockToTarget.create(options);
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

  start = (from: Readonly<Partial<CameraState>>): void => hardLockToTarget.start(this.store, from);
  reset = (): void => hardLockToTarget.reset(this.store);
  stop = (): void => hardLockToTarget.stop(this.store);

  update = (out: CameraState, dt: number): void => {
    hardLockToTarget.update(out, this.store, this.readTarget()?.position ?? null, dt);
  };

  /** This frame's target pose, or `null` when there is none. */
  protected readTarget(): TargetPose | null {
    return this.target as TargetPose | null;
  }
}
