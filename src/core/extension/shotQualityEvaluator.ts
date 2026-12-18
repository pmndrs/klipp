import { clamp, vec3, type Vec3 } from 'math';

import * as cameraSpace from '../cameraSpace';
import type { CameraState } from '../cameraState';
import { dataSchema, selectSchema } from '../dataSchema';
import type { Obstacles } from '../Obstacles';
import { definePiece, type PieceInput } from '../piece';

import * as lineOfSight from './lineOfSight';

export type ShotQualityEvaluatorParams = {
  /** Obstacles closer to the target than this don't count. */
  minimumDistanceFromTarget: number;
  /** Radius of the sphere cast from the target to the camera, in world units. `0` casts a ray. */
  cameraRadius: number;
  /** Distance from the target that gets the whole `maxQualityBoost`. `0` boosts no distance. */
  optimalDistance: number;
  /** Distance from the target under which the shot gets no boost. */
  nearLimit: number;
  /** Distance from the target past which the shot gets no boost. */
  farLimit: number;
  /** Share the shot quality grows by at `optimalDistance`. */
  maxQualityBoost: number;
  /** Width divided by height of the part of the viewport the insets leave free. */
  aspect: number;
  /** Share of the viewport's height the insets leave free. */
  freeHeight: number;
  /** Whether the camera is orthographic. */
  orthographic: boolean;
};

export type ShotQualityEvaluatorState = {
  /** Whether an obstacle hid the target in view this frame. */
  occluded: boolean;
  /** Whether the target was out of view this frame. */
  offScreen: boolean;
};

export type ShotQualityEvaluator = ShotQualityEvaluatorParams & ShotQualityEvaluatorState;
type Input = PieceInput<ShotQualityEvaluatorParams, ShotQualityEvaluatorState>;
const piece = /* @__PURE__ */ definePiece<ShotQualityEvaluatorParams, ShotQualityEvaluatorState>(
  () => ({
    minimumDistanceFromTarget: 0.2,
    cameraRadius: 0,
    optimalDistance: 0,
    nearLimit: 5,
    farLimit: 30,
    maxQualityBoost: 0.2,
    aspect: 1,
    freeHeight: 1,
    orthographic: false,
  }),
  () => ({ occluded: false, offScreen: false }),
);
export const { create, createParams, createState, reset, start, stop } = piece;
export const schema = /* @__PURE__ */ dataSchema(create);
export const paramsSchema = /* @__PURE__ */ selectSchema(schema, createParams);
export const stateSchema = /* @__PURE__ */ selectSchema(schema, createState);

/** Share of the shot quality left when the camera doesn't see its target. */
const UNSEEN_SHOT_QUALITY = 0.2;

const scratchDirection: Vec3 = [0, 0, 0];
const scratchFrom: Vec3 = [0, 0, 0];
const scratchLocal: Vec3 = [0, 0, 0];

/** Where `value` lies from `start` to `end`, from `0` to `1`. */
const share = (start: number, end: number, value: number): number =>
  end > start ? clamp((value - start) / (end - start), 0, 1) : value >= end ? 1 : 0;

function inView(out: CameraState, point: Vec3, params: ShotQualityEvaluatorParams): boolean {
  cameraSpace.fromWorld(scratchLocal, out.position, out.quaternion, point);
  const depth = -scratchLocal[2];
  const halfHeight = cameraSpace.halfHeightAt(out, params.orthographic, depth) * params.freeHeight;
  if (!(depth > 0 && halfHeight > 0)) return false;
  const x = scratchLocal[0] / (halfHeight * params.aspect) + out.viewOffset[0];
  const y = scratchLocal[1] / halfHeight + out.viewOffset[1];
  return Math.abs(x) <= 1 && Math.abs(y) <= 1;
}

/**
 * Scales the shot quality of `out` down when the camera doesn't see its target, behind `obstacles` or out of view, and
 * up near `optimalDistance`. Without a target it leaves `out` as is.
 */
export function update(out: CameraState, params: Input, obstacles: Obstacles | null): void {
  const state = piece.stateOf(params);
  state.occluded = false;
  state.offScreen = false;
  const point = lineOfSight.target(out);
  if (!point) return;
  const distance = vec3.length(vec3.subtract(scratchDirection, out.position, point));
  state.offScreen = !inView(out, point, params);
  const nearest = Math.max(params.minimumDistanceFromTarget, 0);
  if (!state.offScreen && obstacles && distance > nearest) {
    vec3.scaleAndAdd(scratchFrom, point, scratchDirection, nearest / distance);
    state.occluded = lineOfSight.blocked(obstacles, scratchFrom, out.position, Math.max(params.cameraRadius, 0));
  }
  if (state.occluded || state.offScreen) out.shotQuality *= UNSEEN_SHOT_QUALITY;

  const { optimalDistance, nearLimit, farLimit, maxQualityBoost } = params;
  if (optimalDistance > 0) {
    const nearness =
      distance <= optimalDistance
        ? share(nearLimit, optimalDistance, distance)
        : 1 - share(optimalDistance, farLimit, distance);
    out.shotQuality *= 1 + maxQualityBoost * nearness;
  }
}
