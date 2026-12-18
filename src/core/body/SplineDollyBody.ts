import type { Vec3 } from 'math';

import type { CameraState } from '../cameraState';
import { pieceState } from '../piece';
import type { Spline, SplinePositionUnits } from '../spline';
import type { TargetPose } from '../targetPose';
import type { BodyPiece } from '../VirtualCamera';

import type { DampingConstant } from '../damping/damping';

import * as splineDolly from './splineDolly';
import type { SplineAutomaticDolly, SplineDollyParams } from './splineDolly';

/** The path and distance that an Aim or Extension can read from a dolly. */
export type SplineDollyLike = {
  spline: Spline | null;
  positionUnits: SplinePositionUnits;
  splineOffset?: Vec3;
  state: { distance: number };
  readonly ready?: boolean;
};

export function isDollyReady(body: BodyPiece | null): body is BodyPiece & SplineDollyLike & { spline: Spline } {
  if (!body || body.enabled === false || !('spline' in body) || !body.spline) return false;
  // A nearest-point dolly can have a path but still be missing its target this frame.
  return (!('ready' in body) || body.ready !== false) && 'positionUnits' in body && 'state' in body;
}

export type SplineDollyOptions<T = TargetPose | null> = Partial<SplineDollyParams> & {
  /** The target a `nearestPointToTarget` dolly keeps up with. */
  target?: T;
};

/** Moves the camera along a path, to `position` or by itself. */
export class SplineDollyBody<T = TargetPose | null> implements SplineDollyParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;
  target: T;
  declare spline: Spline | null;
  declare position: number;
  declare positionUnits: SplinePositionUnits;
  declare splineOffset: Vec3;
  declare damping: DampingConstant;
  declare automaticDolly: SplineAutomaticDolly | null;

  readonly state = splineDolly.createState();
  readonly [pieceState] = this.state;

  constructor({ target, ...options }: SplineDollyOptions<T> = {}) {
    this.target = (target ?? null) as T;
    Object.assign(this, splineDolly.createParams(options));
  }

  get ready(): boolean {
    return this.state.hasPlacement;
  }

  start = (from: Readonly<Partial<CameraState>>): void => splineDolly.start(this.state, from);
  reset = (): void => splineDolly.reset(this.state);
  stop = (): void => splineDolly.stop(this.state);

  update = (out: CameraState, dt: number): boolean => {
    return splineDolly.update(out, this, this.readTarget()?.position ?? null, dt, out.referenceUp);
  };

  /** How far the damped camera still has to go to where it heads, in `positionUnits`; `0` once it's there. */
  remaining(): number {
    return splineDolly.remaining(this);
  }

  onCameraActivated = (): void => splineDolly.startOver(this);

  /** This frame's target pose, or `null` when there is none. */
  protected readTarget(): TargetPose | null {
    return this.target as TargetPose | null;
  }
}
