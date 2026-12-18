import type { CameraState } from '../cameraState';
import { pieceState } from '../piece';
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
  declare damping: DampingConstant;
  declare maxSpeed: number | null;

  readonly state = rotateWithFollowTarget.createState();
  readonly [pieceState] = this.state;

  constructor(target: T, options?: RotateWithFollowTargetOptions) {
    this.target = target;
    Object.assign(this, rotateWithFollowTarget.createParams(options));
  }

  start = (from: Readonly<Partial<CameraState>>): void => rotateWithFollowTarget.start(this.state, from);
  reset = (): void => rotateWithFollowTarget.reset(this.state);
  stop = (): void => rotateWithFollowTarget.stop(this.state);

  update = (out: CameraState, dt: number): void => {
    const pose = this.readTarget();
    const rotation = pose?.hasRotation ? pose.rotation : null;
    rotateWithFollowTarget.update(out, this, rotation, dt);
  };

  /** This frame's target pose, or `null` when there is none. Only its rotation is read. */
  protected readTarget(): TargetPose | null {
    return this.target as TargetPose | null;
  }
}
