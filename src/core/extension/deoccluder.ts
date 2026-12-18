import { vec3, type Quat, type Vec3 } from 'math';

import * as cameraSpace from '../cameraSpace';
import type { CameraState } from '../cameraState';
import { dataSchema, selectSchema } from '../dataSchema';
import type { Obstacles } from '../Obstacles';
import { definePiece, type PieceInput } from '../piece';

import { lookRotation } from '../aim/lookRotation';
import type { DampingConstant } from '../damping/damping';

import * as lineOfSight from './lineOfSight';
import * as obstacleDistance from './obstacleDistance';
import type { ObstacleDistanceState } from './obstacleDistance';

export type DeoccluderParams = {
  /** Distance the camera keeps from obstacles, in world units. */
  cameraRadius: number;
  /** Obstacles closer to the target than this don't count, and the camera never moves closer to it. */
  minimumDistanceFromTarget: number;
  /** How far to look for obstacles past `minimumDistanceFromTarget`, in world units. `0` looks up to the camera. */
  distanceLimit: number;
  /** Seconds an obstacle has to stand in the way before the camera moves for it. Until then the way counts as clear. */
  minimumOcclusionTime: number;
  /** Seconds the camera stays at least as near as obstacles last moved it, so obstacles in a row don't bounce it. */
  smoothingTime: number;
  /** Response time for moving in front of an obstacle. */
  dampingWhenOccluded: DampingConstant;
  /** Response time for moving back once the way is clear. */
  damping: DampingConstant;
};

export type DeoccluderState = ObstacleDistanceState & {
  /** Whether an obstacle stood between the target and the camera this frame. */
  occluded: boolean;
  /** Seconds obstacles have stood in the way, counting down from `minimumOcclusionTime` while the way is clear. */
  occludedTime: number;
};

export type Deoccluder = DeoccluderParams & DeoccluderState;
type Input = PieceInput<DeoccluderParams, DeoccluderState>;
const piece = /* @__PURE__ */ definePiece<DeoccluderParams, DeoccluderState>(
  () => ({
    cameraRadius: 0.4,
    minimumDistanceFromTarget: 0.3,
    distanceLimit: 0,
    minimumOcclusionTime: 0,
    smoothingTime: 0,
    dampingWhenOccluded: 0.2,
    damping: 0.4,
  }),
  () => ({
    ...obstacleDistance.createState(),
    occluded: false,
    occludedTime: 0,
  }),
);
export const { create, createParams, createState, reset, start, stop } = piece;
export const schema = /* @__PURE__ */ dataSchema(create, {
  dampingWhenOccluded: 'damping',
  damping: 'damping',
  heldTime: 'nullableNumber',
});
export const paramsSchema = /* @__PURE__ */ selectSchema(schema, createParams);
export const stateSchema = /* @__PURE__ */ selectSchema(schema, createState);

/** Share of the shot quality left while an obstacle stands between the target and the camera. */
const OCCLUDED_SHOT_QUALITY = 0.8;

const scratchDirection: Vec3 = [0, 0, 0];
const scratchFrom: Vec3 = [0, 0, 0];
const scratchTo: Vec3 = [0, 0, 0];
const scratchLocal: Vec3 = [0, 0, 0];
const scratchLook: Quat = [0, 0, 0, 1];

function forget(state: DeoccluderState): boolean {
  obstacleDistance.reset(state);
  state.occludedTime = 0;
  return false;
}

/**
 * Moves `out` toward its target until no obstacle stands between them, keeping the target where it was on screen, and
 * lowers its shot quality while an obstacle stands in the way. Without `obstacles` or a target it leaves `out` as is.
 * Returns `true` while the camera moves or a timer will move it.
 */
export function update(out: CameraState, params: Input, obstacles: Obstacles | null, dt: number): boolean {
  const state = piece.stateOf(params);
  state.occluded = false;
  const point = lineOfSight.target(out);
  if (!obstacles || !point) return forget(state);
  const distance = vec3.length(vec3.subtract(scratchDirection, out.position, point));
  if (distance < lineOfSight.ON_TARGET) return forget(state);
  vec3.scale(scratchDirection, scratchDirection, 1 / distance);

  const radius = Math.max(params.cameraRadius, 0);
  const nearest = Math.max(params.minimumDistanceFromTarget, 0) + radius + lineOfSight.PRECISION;
  let goal = distance;
  if (distance > nearest) {
    const length = params.distanceLimit > 0 ? Math.min(distance - nearest, params.distanceLimit) : distance - nearest;
    vec3.scaleAndAdd(scratchFrom, point, scratchDirection, nearest);
    vec3.scaleAndAdd(scratchTo, scratchFrom, scratchDirection, length);
    const fraction = lineOfSight.cast(obstacles, scratchFrom, scratchTo, radius);
    if (fraction < 1) {
      state.occluded = true;
      goal = Math.max(nearest, nearest + fraction * length - lineOfSight.PRECISION);
    }
  }
  if (state.occluded) out.shotQuality *= OCCLUDED_SHOT_QUALITY;
  const waiting = state.occluded && state.hasPrevious && state.occludedTime < params.minimumOcclusionTime;
  if (waiting) goal = distance;
  state.occludedTime = state.occluded
    ? state.occludedTime + dt
    : Math.max(Math.min(state.occludedTime, params.minimumOcclusionTime) - dt, 0);
  const moving = obstacleDistance.update(
    state,
    distance,
    goal,
    params.smoothingTime,
    params.dampingWhenOccluded,
    params.damping,
    dt,
  );
  if (state.displacement > 0) {
    cameraSpace.fromWorld(scratchLocal, out.position, out.quaternion, point);
    vec3.scaleAndAdd(out.position, point, scratchDirection, state.distance);
    if (scratchLocal[2] < 0) {
      lookRotation(scratchLook, out.position, point, out.referenceUp, out.quaternion);
      cameraSpace.rotateToDirection(out.quaternion, scratchLook, scratchLocal, out.referenceUp);
    }
  }
  return moving || waiting;
}
