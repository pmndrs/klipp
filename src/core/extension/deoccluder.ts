import { clamp, vec3, type Quat, type Vec3 } from 'math';

import type { CameraState } from '../cameraState';
import type { Obstacles } from '../Obstacles';
import { withDefaults } from '../params';

import * as cameraSpace from '../aim/cameraSpace';
import * as damping from '../damping/damping';
import { lookRotation } from '../aim/lookRotation';
import type { DamperState, DampingConstant } from '../damping/damping';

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

/** Every setting from `settings`, or its default. */
export const createParams = (settings?: Partial<DeoccluderParams>): DeoccluderParams =>
  withDefaults(
    {
      cameraRadius: 0.4,
      minimumDistanceFromTarget: 0.3,
      distanceLimit: 0,
      minimumOcclusionTime: 0,
      smoothingTime: 0,
      dampingWhenOccluded: 0.2,
      damping: 0.4,
    },
    settings,
  );

export type DeoccluderState = {
  /** Whether an obstacle stood between the target and the camera this frame. */
  occluded: boolean;
  /** Seconds obstacles have stood in the way, counting down from `minimumOcclusionTime` while the way is clear. */
  occludedTime: number;
  /** How far the camera was moved toward its target this frame. */
  displacement: number;
  /** Distance from the target to the camera this frame, once moved. */
  distance: number;
  /** The nearest distance obstacles moved the camera to within the last `smoothingTime`. */
  heldDistance: number;
  /** Seconds since `heldDistance` was set. */
  heldTime: number;
  damper: DamperState;
  hasPrevious: boolean;
};

export const createState = (): DeoccluderState => ({
  occluded: false,
  occludedTime: 0,
  displacement: 0,
  distance: 0,
  heldDistance: 0,
  heldTime: Infinity,
  damper: damping.createState(),
  hasPrevious: false,
});

/** Gap left before the surface the camera stops at, so the next cast doesn't start on it. */
const PRECISION = 1e-3;
/** Share of the shot quality left while an obstacle stands between the target and the camera. */
const OCCLUDED_SHOT_QUALITY = 0.8;

const direction: Vec3 = [0, 0, 0];
const from: Vec3 = [0, 0, 0];
const to: Vec3 = [0, 0, 0];
const local: Vec3 = [0, 0, 0];
const look: Quat = [0, 0, 0, 1];

/** The point the camera has to see: the Aim's target, or the Body's when the camera doesn't stand on it. */
function viewPoint(out: CameraState): Vec3 | null {
  if (out.hasLookAtTarget) return out.lookAtTarget;
  if (out.hasTarget && vec3.squaredDistance(out.target, out.position) > PRECISION * PRECISION) return out.target;
  return null;
}

const isInstant = (time: DampingConstant): boolean => typeof time === 'number' && time <= 0;

function forget(state: DeoccluderState): boolean {
  state.hasPrevious = false;
  state.occludedTime = 0;
  state.heldTime = Infinity;
  state.displacement = 0;
  damping.reset(state.damper);
  return false;
}

/**
 * Moves `out` toward its target until no obstacle stands between them, keeping the target where it was on screen, and
 * lowers its shot quality while an obstacle stands in the way. Without `obstacles` or a target it leaves `out` as is.
 * Returns `true` while the camera moves or a timer will move it.
 */
export function update(
  out: CameraState,
  state: DeoccluderState,
  params: DeoccluderParams,
  obstacles: Obstacles | null,
  dt: number,
  justActivated: boolean,
): boolean {
  if (justActivated) forget(state);
  state.occluded = false;
  const point = viewPoint(out);
  if (!obstacles || !point) return forget(state);
  const distance = vec3.length(vec3.subtract(direction, out.position, point));
  if (distance < PRECISION) return forget(state);
  vec3.scale(direction, direction, 1 / distance);

  const radius = Math.max(params.cameraRadius, 0);
  const nearest = Math.max(params.minimumDistanceFromTarget, 0) + radius + PRECISION;
  let goal = distance;
  if (distance > nearest) {
    const length = params.distanceLimit > 0 ? Math.min(distance - nearest, params.distanceLimit) : distance - nearest;
    vec3.scaleAndAdd(from, point, direction, nearest);
    vec3.scaleAndAdd(to, from, direction, length);
    let fraction = clamp(obstacles.cast(from, to, radius), 0, 1);
    let clearance = 0;
    if (fraction === 0 && radius > 0) {
      // A sphere that starts on something, like the floor under the target, can't move at all, so the line decides.
      fraction = clamp(obstacles.cast(from, to, 0), 0, 1);
      clearance = radius;
    }
    if (fraction < 1) {
      state.occluded = true;
      goal = Math.max(nearest, nearest + fraction * length - clearance - PRECISION);
    }
  }
  if (state.occluded) out.shotQuality *= OCCLUDED_SHOT_QUALITY;
  const waiting = state.occluded && state.hasPrevious && state.occludedTime < params.minimumOcclusionTime;
  if (waiting) goal = distance;
  state.occludedTime = state.occluded
    ? state.occludedTime + dt
    : Math.max(Math.min(state.occludedTime, params.minimumOcclusionTime) - dt, 0);
  if (goal < distance && (state.heldTime >= params.smoothingTime || goal < state.heldDistance)) {
    state.heldDistance = goal;
    state.heldTime = 0;
  }
  const holding = state.heldTime < params.smoothingTime && state.heldDistance < goal;
  if (holding) goal = state.heldDistance;
  state.heldTime += dt;

  const displacement = distance - goal;
  const time = displacement > state.displacement ? params.dampingWhenOccluded : params.damping;
  let next = goal;
  if (state.hasPrevious && (displacement > 0 || state.displacement > 0) && !isInstant(time)) {
    const { damper } = state;
    // From last frame's distance or the Body's less last frame's move, whichever is nearer the goal, so the
    // Body's own moves pass undamped.
    const kept = state.distance;
    const followed = distance - state.displacement;
    if (!damper.hasUpdated) damping.start(damper);
    damper.value = Math.abs(goal - kept) < Math.abs(goal - followed) ? kept : followed;
    // Speed gathered toward an earlier goal never carries the camera away from this one.
    if ((goal - damper.value) * damper.velocity < 0) damper.velocity = 0;
    next = Math.min(damping.damp(damper, goal, time, dt).value, distance);
  } else {
    damping.reset(state.damper);
  }

  state.displacement = distance - next;
  state.distance = next;
  state.hasPrevious = true;
  if (state.displacement > 0) {
    cameraSpace.fromWorld(local, out.position, out.quaternion, point);
    vec3.scaleAndAdd(out.position, point, direction, next);
    if (local[2] < 0) {
      lookRotation(look, out.position, point, out.referenceUp, out.quaternion);
      cameraSpace.rotateToDirection(out.quaternion, look, local);
    }
  }
  return next !== goal || waiting || holding;
}
