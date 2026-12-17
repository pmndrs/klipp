import { clamp, vec3, type Vec3 } from 'math';

import * as basis from '../basis';
import * as cameraSpace from '../cameraSpace';
import * as targetExtent from '../targetExtent';
import type { CameraState } from '../cameraState';
import { withDefaults } from '../params';
import type { TargetPose } from '../targetPose';

import * as damping from '../damping/damping';
import * as predictor from '../damping/predictor';
import type { DamperState, DampingConstant, Vector3DamperState } from '../damping/damping';
import type { PredictorState } from '../damping/predictor';

export type PositionComposerParams = {
  /** Desired distance from the camera to the target. */
  cameraDistance: number;
  /** Where the target should land on screen: `[x, y]`, `0` = center, `±1` = edge. */
  screenPosition: [number, number];
  /** Width divided by height of the part of the viewport the insets leave free. */
  aspect: number;
  /** Share of the viewport's height the insets leave free. */
  freeHeight: number;
  /** Whether the camera is orthographic, so the screen spans `orthographicSize` at any distance. */
  orthographic: boolean;
  /** Allowed target drift from `screenPosition` before the camera shifts laterally. */
  deadZone: [number, number];
  /** Response time for dolly and lateral composition. */
  damping: DampingConstant;
  /** Maximum allowed target drift, enforced immediately. */
  hardLimit: [number, number];
  /** Allowed target depth drift before the camera dollies. */
  depthDeadZone: number;
  /** Maximum damping speed for both stages, in world units/sec. */
  maxSpeed: number;
  /** Offset from the target, in the target's local space. */
  targetOffset: Vec3;
  /** Seconds to extrapolate the target's tracked position ahead by. */
  lookaheadTime: number;
  /** Smooth-time budget (seconds) for the velocity estimate driving `lookaheadTime`. */
  lookaheadSmoothing: number;
  /** Whether lookahead ignores vertical movement. */
  lookaheadIgnoreY: boolean;
};

/** Every setting from `settings`, or its default. */
export const createParams = (settings?: Partial<PositionComposerParams>): PositionComposerParams =>
  withDefaults(
    {
      cameraDistance: 10,
      screenPosition: [0, 0],
      aspect: 1,
      freeHeight: 1,
      orthographic: false,
      deadZone: [0, 0],
      damping: 0,
      hardLimit: [0, 0],
      depthDeadZone: 0,
      maxSpeed: Infinity,
      targetOffset: [0, 0, 0],
      lookaheadTime: 0,
      lookaheadSmoothing: 1,
      lookaheadIgnoreY: false,
    },
    settings,
  );

export type PositionComposerState = {
  damper: Vector3DamperState;
  depthDamper: DamperState;
  predictor: PredictorState;
  primed: boolean;
  /** An activation that waits for the first frame with a target. A new state starts with one. */
  activationPending: boolean;
  /** Whether that pending activation was primed. */
  activationPrimed: boolean;
  /** Last desired lateral position, kept while the target stays inside the dead zone. */
  lastActiveDesiredPosition: Vec3;
  hasActiveDesiredPosition: boolean;
};

export const createState = (): PositionComposerState => ({
  damper: damping.createVector3State(),
  depthDamper: damping.createState(),
  predictor: predictor.create(),
  primed: false,
  activationPending: true,
  activationPrimed: false,
  lastActiveDesiredPosition: [0, 0, 0],
  hasActiveDesiredPosition: false,
});

/** Only extents with a dead zone or hard limit are read, so callers can skip resolving them otherwise. */
export const needsExtent = (params: PositionComposerParams): boolean =>
  params.deadZone[0] > 0 || params.deadZone[1] > 0 || params.hardLimit[0] > 0 || params.hardLimit[1] > 0;

/** Only a non-zero `targetOffset` reads the target's rotation, so callers can skip resolving it otherwise. */
export const needsRotation = ({ targetOffset }: PositionComposerParams): boolean =>
  targetOffset[0] !== 0 || targetOffset[1] !== 0 || targetOffset[2] !== 0;

const scratchTarget: Vec3 = [0, 0, 0];
const scratchLookaheadDelta: Vec3 = [0, 0, 0];
const scratchOffset: Vec3 = [0, 0, 0];
const scratchForward: Vec3 = [0, 0, 0];
const scratchRight: Vec3 = [0, 0, 0];
const scratchUp: Vec3 = [0, 0, 0];
const scratchRelative: Vec3 = [0, 0, 0];
const scratchDesired: Vec3 = [0, 0, 0];
const scratchExtents: [number, number] = [0, 0];

/**
 * Positions `out` using depth and screen-space composition around the target and its `extent`. A `null` target or a
 * lens with no view leaves `out` as is; a target without rotation counts as identity for `targetOffset`.
 */
export function update(
  out: CameraState,
  state: PositionComposerState,
  params: PositionComposerParams,
  targetPose: TargetPose | null,
  dt: number,
): void {
  if (!targetPose || !cameraSpace.hasView(out, params.orthographic)) return;
  const activating = state.activationPending;
  // A new state is pending without `activate`, so `prime` may have come with no `activate` after it.
  const skipReset = activating && (state.activationPrimed || state.primed);
  if (activating) {
    state.activationPending = false;
    state.activationPrimed = false;
    state.primed = false;
  }

  const { extent } = targetPose;
  const target = vec3.copy(scratchTarget, targetPose.position);
  if (activating || params.lookaheadTime <= 0) predictor.reset(state.predictor);
  if (params.lookaheadTime > 0) {
    predictor.addPosition(state.predictor, target, dt, params.lookaheadSmoothing);
    predictor.predictDelta(scratchLookaheadDelta, state.predictor, params.lookaheadTime);
    if (params.lookaheadIgnoreY) scratchLookaheadDelta[1] = 0;
    vec3.add(target, target, scratchLookaheadDelta);
  }

  if (targetPose.hasRotation) {
    vec3.add(target, target, vec3.transformQuat(scratchOffset, params.targetOffset, targetPose.rotation));
  } else {
    vec3.add(target, target, params.targetOffset);
  }

  vec3.copy(out.target, target);
  out.hasTarget = true;

  const position = out.position;
  vec3.transformQuat(scratchForward, basis.forward, out.quaternion);
  vec3.transformQuat(scratchRight, basis.right, out.quaternion);
  vec3.transformQuat(scratchUp, basis.up, out.quaternion);

  vec3.subtract(scratchRelative, target, position);
  const currentDepth = vec3.dot(scratchRelative, scratchForward);

  let desiredDepth = params.cameraDistance;
  let insideDepthDeadZone = false;

  // A fresh activation has no meaningful previous camera position for this check.
  if (!activating && params.depthDeadZone > 0) {
    const depthError = currentDepth - params.cameraDistance;
    insideDepthDeadZone = Math.abs(depthError) <= params.depthDeadZone;
    if (!insideDepthDeadZone) {
      desiredDepth = params.cameraDistance + clamp(depthError, -params.depthDeadZone, params.depthDeadZone);
    }
  }

  // Recompute the desired depth so target motion remains visible inside the dead zone.
  if (!insideDepthDeadZone) {
    if (activating && !skipReset) damping.reset(state.depthDamper);
    const instant = damping.isInstant(params.damping);
    state.depthDamper.value = currentDepth;
    const dampedDepth = instant
      ? desiredDepth
      : damping.damp(state.depthDamper, desiredDepth, params.damping, dt, params.maxSpeed).value;
    vec3.scaleAndAdd(position, position, scratchForward, currentDepth - dampedDepth);
  }

  vec3.subtract(scratchRelative, target, position);
  const depth = vec3.dot(scratchRelative, scratchForward);
  const framedDepth = depth > 0 ? depth : params.cameraDistance;
  const halfHeight = cameraSpace.halfHeightAt(out, params.orthographic, framedDepth) * params.freeHeight;
  const halfWidth = halfHeight * params.aspect;

  targetExtent.project(scratchExtents, extent, scratchRight, scratchUp);
  const extentX = scratchExtents[0] / halfWidth;
  const extentY = scratchExtents[1] / halfHeight;

  const currentRight = vec3.dot(scratchRelative, scratchRight);
  const currentUp = vec3.dot(scratchRelative, scratchUp);

  let desiredScreenX = params.screenPosition[0];
  let desiredScreenY = params.screenPosition[1];
  let insideDeadZone = false;

  // A fresh activation has no meaningful previous camera position for this check.
  if (!activating && (params.deadZone[0] > 0 || params.deadZone[1] > 0)) {
    const halfDeadWidth = params.deadZone[0];
    const halfDeadHeight = params.deadZone[1];
    // Cap the extent to prevent an oversized target from overshooting the zone.
    const deadExtentX = Math.min(extentX, halfDeadWidth);
    const deadExtentY = Math.min(extentY, halfDeadHeight);

    const errorX = currentRight / halfWidth - params.screenPosition[0];
    const errorY = currentUp / halfHeight - params.screenPosition[1];
    // Check the target's leading edge, not only its center.
    const edgeErrorX = errorX + Math.sign(errorX) * deadExtentX;
    const edgeErrorY = errorY + Math.sign(errorY) * deadExtentY;
    insideDeadZone = Math.abs(edgeErrorX) <= halfDeadWidth && Math.abs(edgeErrorY) <= halfDeadHeight;

    if (!insideDeadZone) {
      desiredScreenX =
        params.screenPosition[0] + clamp(edgeErrorX, -halfDeadWidth, halfDeadWidth) - Math.sign(errorX) * deadExtentX;
      desiredScreenY =
        params.screenPosition[1] + clamp(edgeErrorY, -halfDeadHeight, halfDeadHeight) - Math.sign(errorY) * deadExtentY;
    }
  }

  // Enforce hardLimit independently of the dead zone.
  if (!insideDeadZone) {
    vec3.scaleAndAdd(scratchDesired, position, scratchRight, currentRight - desiredScreenX * halfWidth);
    vec3.scaleAndAdd(scratchDesired, scratchDesired, scratchUp, currentUp - desiredScreenY * halfHeight);
    vec3.copy(state.lastActiveDesiredPosition, scratchDesired);
    state.hasActiveDesiredPosition = true;
  } else if (state.hasActiveDesiredPosition) {
    // Keep damping sideways toward the last active target, at the depth the dolly step left.
    vec3.subtract(scratchDesired, state.lastActiveDesiredPosition, position);
    const right = vec3.dot(scratchDesired, scratchRight);
    const up = vec3.dot(scratchDesired, scratchUp);
    vec3.scaleAndAdd(scratchDesired, position, scratchRight, right);
    vec3.scaleAndAdd(scratchDesired, scratchDesired, scratchUp, up);
  } else {
    vec3.copy(scratchDesired, position); // No previous target means no correction.
  }

  if (activating && !skipReset) damping.resetVector3(state.damper);
  damping.dampVector3(position, state.damper, scratchDesired, params.damping, dt, params.maxSpeed);

  if (params.hardLimit[0] <= 0 && params.hardLimit[1] <= 0) return;

  // Undamped pass: the same screen-space math, clamped to hardLimit instead of the dead zone edge.
  vec3.subtract(scratchRelative, target, position);
  const afterRight = vec3.dot(scratchRelative, scratchRight);
  const afterUp = vec3.dot(scratchRelative, scratchUp);

  const halfLimitWidth = params.hardLimit[0];
  const halfLimitHeight = params.hardLimit[1];
  // Same overshoot cap as the dead zone pass, against this box's own half-size.
  const limitExtentX = Math.min(extentX, halfLimitWidth);
  const limitExtentY = Math.min(extentY, halfLimitHeight);

  const limitErrorX = afterRight / halfWidth - params.screenPosition[0];
  const limitErrorY = afterUp / halfHeight - params.screenPosition[1];
  const limitEdgeErrorX = limitErrorX + Math.sign(limitErrorX) * limitExtentX;
  const limitEdgeErrorY = limitErrorY + Math.sign(limitErrorY) * limitExtentY;
  if (Math.abs(limitEdgeErrorX) <= halfLimitWidth && Math.abs(limitEdgeErrorY) <= halfLimitHeight) return;

  const clampedX =
    params.screenPosition[0] +
    clamp(limitEdgeErrorX, -halfLimitWidth, halfLimitWidth) -
    Math.sign(limitErrorX) * limitExtentX;
  const clampedY =
    params.screenPosition[1] +
    clamp(limitEdgeErrorY, -halfLimitHeight, halfLimitHeight) -
    Math.sign(limitErrorY) * limitExtentY;
  vec3.scaleAndAdd(position, position, scratchRight, afterRight - clampedX * halfWidth);
  vec3.scaleAndAdd(position, position, scratchUp, afterUp - clampedY * halfHeight);
}

/**
 * Begin a new activation: the next `update` that has a target snaps to it, unless `prime` came first. An activation
 * without a target waits for the first frame that has one.
 */
export function activate(state: PositionComposerState): void {
  state.activationPending = true;
  state.activationPrimed = state.primed;
  state.primed = false;
}

/** Restart the lookahead history, for when the target switches to a different object. */
export function retarget(state: PositionComposerState): void {
  predictor.reset(state.predictor);
}

/** Start the next activation from the camera's position instead of snapping to the target. */
export function prime(state: PositionComposerState): void {
  damping.startVector3(state.damper);
  damping.start(state.depthDamper);
  state.primed = true;
}
