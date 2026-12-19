import type { CameraState } from '../cameraState';
import type { BodyPiece } from '../VirtualCamera';

import { isDollyReady } from '../body/SplineDollyBody';

import * as splineRoll from './splineRoll';
import type { SplineRollParams, SplineRollPoint } from './splineRoll';

export type SplineRollOptions = Partial<SplineRollParams>;

/**
 * Banks the path of the camera's Body, a `SplineDollyBody` or any `SplineDollyLike`: turns the camera's up around the
 * direction of travel, before the Aim frames with it.
 */
export class SplineRollExtension implements SplineRollParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;
  readonly applyAfter = 'body';
  /** The camera's Body, kept up to date by the camera. */
  cameraBody: BodyPiece | null = null;

  /** The record `splineRoll` works on. */
  readonly store: splineRoll.SplineRollParams;

  constructor(options?: SplineRollOptions) {
    this.store = splineRoll.create(options);
  }

  get points(): SplineRollPoint[] {
    return this.store.points;
  }
  set points(value: SplineRollPoint[]) {
    this.store.points = value;
  }

  get easing(): number {
    return this.store.easing;
  }
  set easing(value: number) {
    this.store.easing = value;
  }

  update = (out: CameraState): void => {
    const dolly = this.cameraBody;
    if (!isDollyReady(dolly)) return;
    splineRoll.update(
      out,
      this.store,
      dolly.spline,
      dolly.positionUnits,
      dolly.store.distance,
      dolly.splineOffset ?? null,
    );
  };
}
