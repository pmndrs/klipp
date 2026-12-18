import type { Vec3 } from 'math';

import type { CameraState } from '../cameraState';
import { pieceState } from '../piece';
import type { TargetPose } from '../targetPose';

import type { DampingConstant } from '../damping/damping';

import * as positionComposer from './positionComposer';
import type { PositionComposerParams } from './positionComposer';

export type PositionComposerOptions = Partial<PositionComposerParams>;

/** Positions the camera using depth and screen-space composition. Layers override `readTarget`. */
export class PositionComposerBody<T = TargetPose | null> implements PositionComposerParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;
  target: T;
  declare cameraDistance: number;
  declare screenPosition: [number, number];
  declare aspect: number;
  declare freeHeight: number;
  declare orthographic: boolean;
  declare deadZone: [number, number];
  declare damping: DampingConstant;
  declare hardLimit: [number, number];
  declare depthDeadZone: number;
  declare maxSpeed: number | null;
  declare targetOffset: Vec3;
  declare lookaheadTime: number;
  declare lookaheadSmoothing: number;
  declare lookaheadIgnoreY: boolean;

  readonly state = positionComposer.createState();
  readonly [pieceState] = this.state;
  private lastTarget: T | undefined = undefined;

  constructor(target: T, options?: PositionComposerOptions) {
    this.target = target;
    Object.assign(this, positionComposer.createParams(options));
  }

  start = (from: Readonly<Partial<CameraState>>): void => positionComposer.start(this.state, from);
  reset = (): void => positionComposer.reset(this.state);
  stop = (): void => positionComposer.stop(this.state);

  update = (out: CameraState, dt: number): void => {
    const pose = this.readTarget();
    if (pose) {
      if (this.target !== this.lastTarget) positionComposer.retarget(this.state);
      this.lastTarget = this.target;
    }
    positionComposer.update(out, this, pose, dt);
  };

  /** This frame's target pose with its extent, or `null` when there is none. */
  protected readTarget(): TargetPose | null {
    return this.target as TargetPose | null;
  }
}
