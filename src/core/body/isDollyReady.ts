import type { Vec3 } from 'math';

import type { CameraState } from '../cameraState';
import type { Spline, SplinePositionUnits } from '../spline';
import type { BodyPiece } from '../VirtualCamera';

import type { SplineDollyParams } from './splineDolly';

/** The path and distance that an Aim or Extension can read from a dolly. */
export type SplineDollyLike = {
  spline: Spline | null;
  positionUnits: SplinePositionUnits;
  state: { distance: number };
};

export function isDollyReady(
  body: (BodyPiece & Partial<SplineDollyParams>) | null,
  shot: CameraState,
): body is BodyPiece & SplineDollyLike & { spline: Spline; splineOffset?: Vec3 } {
  if (!body || body.enabled === false || !('positionUnits' in body) || !('state' in body)) return false;
  if (!body.spline?.knots.length) return false;
  return body.automaticDolly?.method !== 'nearestPointToTarget' || shot.hasTarget;
}
