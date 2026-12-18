import type { Vec3 } from 'math';

import type { Spline, SplinePositionUnits } from '../spline';
import type { BodyPiece } from '../VirtualCamera';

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
