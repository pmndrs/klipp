import type { Vec3 } from 'math';

import type { CameraState } from '../cameraState';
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
  store: { distance: number };
  readonly ready?: boolean;
};

export function isDollyReady(body: BodyPiece | null): body is BodyPiece & SplineDollyLike & { spline: Spline } {
  if (!body || body.enabled === false || !('spline' in body) || !body.spline) return false;
  // A nearest-point dolly can have a path but still be missing its target this frame.
  return (!('ready' in body) || body.ready !== false) && 'positionUnits' in body && 'store' in body;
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

  /** The record `splineDolly` works on: these settings and its history. */
  readonly store: splineDolly.SplineDolly;

  constructor({ target, ...options }: SplineDollyOptions<T> = {}) {
    this.target = (target ?? null) as T;
    this.store = splineDolly.create(options);
  }

  get spline(): Spline | null {
    return this.store.spline;
  }
  set spline(value: Spline | null) {
    this.store.spline = value;
  }

  get position(): number {
    return this.store.position;
  }
  set position(value: number) {
    this.store.position = value;
  }

  get positionUnits(): SplinePositionUnits {
    return this.store.positionUnits;
  }
  set positionUnits(value: SplinePositionUnits) {
    this.store.positionUnits = value;
  }

  get splineOffset(): Vec3 {
    return this.store.splineOffset;
  }
  set splineOffset(value: Vec3) {
    this.store.splineOffset = value;
  }

  get damping(): DampingConstant {
    return this.store.damping;
  }
  set damping(value: DampingConstant) {
    this.store.damping = value;
  }

  get automaticDolly(): SplineAutomaticDolly | null {
    return this.store.automaticDolly;
  }
  set automaticDolly(value: SplineAutomaticDolly | null) {
    this.store.automaticDolly = value;
  }

  get ready(): boolean {
    return this.store.hasPlacement;
  }

  start = (from: Readonly<Partial<CameraState>>): void => splineDolly.start(this.store, from);
  reset = (): void => splineDolly.reset(this.store);
  stop = (): void => splineDolly.stop(this.store);

  update = (out: CameraState, dt: number): boolean => {
    return splineDolly.update(out, this.store, this.readTarget()?.position ?? null, dt, out.referenceUp);
  };

  /** How far the damped camera still has to go to where it heads, in `positionUnits`; `0` once it's there. */
  remaining(): number {
    return splineDolly.remaining(this.store);
  }

  onCameraActivated = (): void => splineDolly.startOver(this.store);

  /** This frame's target pose, or `null` when there is none. */
  protected readTarget(): TargetPose | null {
    return this.target as TargetPose | null;
  }
}
