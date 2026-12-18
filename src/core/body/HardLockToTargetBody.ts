import type { CameraState } from '../cameraState';
import { pieceState } from '../piece';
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
  declare damping: DampingConstant;
  declare maxSpeed: number | null;

  readonly state = hardLockToTarget.createState();
  readonly [pieceState] = this.state;

  constructor(target: T, options?: HardLockToTargetOptions) {
    this.target = target;
    Object.assign(this, hardLockToTarget.createParams(options));
  }

  start = (from: Readonly<Partial<CameraState>>): void => hardLockToTarget.start(this.state, from);
  reset = (): void => hardLockToTarget.reset(this.state);
  stop = (): void => hardLockToTarget.stop(this.state);

  update = (out: CameraState, dt: number): void => {
    hardLockToTarget.update(out, this, this.readTarget()?.position ?? null, dt);
  };

  /** This frame's target pose, or `null` when there is none. */
  protected readTarget(): TargetPose | null {
    return this.target as TargetPose | null;
  }
}
