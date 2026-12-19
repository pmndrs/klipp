import type { CameraState } from '../cameraState';
import type { BodyPiece } from '../VirtualCamera';

import { isDollyOnPath } from '../body/SplineDollyBody';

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
  declare points: SplineRollPoint[];
  declare easing: number;
  readonly applyAfter = 'body';
  /** The camera's Body, kept up to date by the camera. */
  cameraBody: BodyPiece | null = null;

  constructor(options?: SplineRollOptions) {
    Object.assign(this, splineRoll.createParams(options));
  }

  update = (out: CameraState): void => {
    const dolly = this.cameraBody;
    if (!isDollyOnPath(dolly)) return;
    // A disabled dolly keeps the position it left, its offset already leaned.
    const splineOffset = dolly.enabled === false ? null : (dolly.splineOffset ?? null);
    splineRoll.update(out, this, dolly.spline, dolly.positionUnits, dolly.state.distance, splineOffset);
  };
}
