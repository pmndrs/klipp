import type { CameraState } from '../cameraState';
import { pieceState } from '../piece';
import type { TargetPose } from '../targetPose';

import type { DampingConstant } from '../damping/damping';

import * as followZoom from './followZoom';
import type { FollowZoomParams } from './followZoom';

export type FollowZoomOptions = Partial<FollowZoomParams>;

/** Keeps the target the same size on screen by changing the lens. Layers override `readTarget`. */
export class FollowZoomExtension<T = TargetPose | null> implements FollowZoomParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;
  declare width: number;
  declare damping: DampingConstant;
  declare fovRange: [number, number];
  declare aspect: number;
  declare freeHeight: number;
  declare orthographic: boolean;

  target: T;
  readonly state = followZoom.createState();
  readonly [pieceState] = this.state;
  readonly applyAfter = 'body';

  constructor(target: T, options?: FollowZoomOptions) {
    this.target = target;
    Object.assign(this, followZoom.createParams(options));
  }

  start = (from: Readonly<Partial<CameraState>>): void => followZoom.start(this.state, from);
  reset = (): void => followZoom.reset(this.state);
  stop = (): void => followZoom.stop(this.state);

  update = (out: CameraState, dt: number): void => {
    followZoom.update(out, this, this.readTarget()?.position ?? null, dt);
  };

  /** This frame's target pose, or `null` when there is none. */
  protected readTarget(): TargetPose | null {
    return this.target as TargetPose | null;
  }
}
