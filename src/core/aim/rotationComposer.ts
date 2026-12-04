import { clamp, degreesToRadians, quat, vec3, vec4, type Quat, type Vec3 } from 'math';

import * as targetExtent from '../targetExtent';
import type { CameraState } from '../cameraState';
import { withDefaults } from '../params';
import type { TargetPose } from '../targetPose';

import * as damping from '../damping/damping';
import * as predictor from '../damping/predictor';
import type { DamperState, DampingConstant } from '../damping/damping';
import type { PredictorState } from '../damping/predictor';

import * as cameraSpace from './cameraSpace';
import { lookRotation } from './lookRotation';

export type RotationComposerParams = {
  /** Composes the aim's own `target`, or the point the Body tracks (`'body'`). */
  lookAt: 'target' | 'body';
  /** Where the target should land on screen: `[x, y]`, `0` = center, `±1` = edge. */
  screenPosition: [number, number];
  /** Width divided by height of the part of the viewport the insets leave free. */
  aspect: number;
  /** Share of the viewport's height the insets leave free. */
  freeHeight: number;
  /** Whether the camera is orthographic, so the screen spans `orthographicSize` at any distance. */
  orthographic: boolean;
  /** Allowed target drift from `screenPosition` before the camera reacts. */
  deadZone: [number, number];
  /** Response time when the target leaves the `deadZone`. */
  damping: DampingConstant;
  /** Maximum turn speed, in degrees/sec. */
  maxSpeed: number;
  /** Maximum allowed target drift, enforced immediately. */
  hardLimit: [number, number];
  /** Offset from the target, in the target's local space. */
  targetOffset: Vec3;
  /** Seconds to aim ahead of the target's current position. */
  lookaheadTime: number;
  /** Smoothing time for the lookahead velocity estimate. */
  lookaheadSmoothing: number;
  /** Whether lookahead ignores vertical movement. */
  lookaheadIgnoreY: boolean;
};

/** Every setting from `settings`, or its default. */
export const createParams = (settings?: Partial<RotationComposerParams>): RotationComposerParams =>
  withDefaults(
    {
      lookAt: 'target',
      screenPosition: [0, 0],
      aspect: 1,
      freeHeight: 1,
      orthographic: false,
      deadZone: [0, 0],
      damping: 0,
      maxSpeed: Infinity,
      hardLimit: [0, 0],
      targetOffset: [0, 0, 0],
      lookaheadTime: 0,
      lookaheadSmoothing: 1,
      lookaheadIgnoreY: false,
    },
    settings,
  );

export type RotationComposerState = {
  damper: DamperState;
  /** Damps the published look-at direction as a rotation to avoid degenerate intermediate points. */
  lookAtDirectionDamper: DamperState;
  lookAtDistanceDamper: DamperState;
  publishedLookRotation: Quat;
  publishedDistance: number;
  /** Last desired rotation, kept while the target stays inside the dead zone. */
  lastActiveDesiredRotation: Quat;
  hasActiveDesiredRotation: boolean;
  predictor: PredictorState;
  primed: boolean;
  /** Activation seen while the target was unresolved, applied on the first frame that has one. */
  activationPending: boolean;
  /** Whether that pending activation was primed. */
  activationPrimed: boolean;
};

export const createState = (): RotationComposerState => ({
  damper: damping.createState(),
  lookAtDirectionDamper: damping.createState(),
  lookAtDistanceDamper: damping.createState(),
  publishedLookRotation: [0, 0, 0, 1],
  publishedDistance: 0,
  lastActiveDesiredRotation: [0, 0, 0, 1],
  hasActiveDesiredRotation: false,
  predictor: predictor.create(),
  primed: false,
  activationPending: false,
  activationPrimed: false,
});

/** Only extents with a dead zone or hard limit are read, so callers can skip resolving them otherwise. */
export const needsExtent = (params: RotationComposerParams): boolean =>
  params.deadZone[0] > 0 || params.deadZone[1] > 0 || params.hardLimit[0] > 0 || params.hardLimit[1] > 0;

/** Only a non-zero `targetOffset` reads the target's rotation, so callers can skip resolving it otherwise. */
export const needsRotation = ({ targetOffset }: RotationComposerParams): boolean =>
  targetOffset[0] !== 0 || targetOffset[1] !== 0 || targetOffset[2] !== 0;

/** Matches `damp`'s own `epsilon`: the gap at which it declares the distance arrived. */
const DISTANCE_EPSILON = 1e-4;

const forwardAxis: Vec3 = [0, 0, -1];
const rightAxis: Vec3 = [1, 0, 0];
const upAxis: Vec3 = [0, 1, 0];
const scratchTarget: Vec3 = [0, 0, 0];
const scratchTargetRotation: Quat = [0, 0, 0, 1];
const scratchLookaheadDelta: Vec3 = [0, 0, 0];
const scratchOffset: Vec3 = [0, 0, 0];
const scratchLookRotation: Quat = [0, 0, 0, 1];
const scratchDesiredRotation: Quat = [0, 0, 0, 1];
const scratchHardLimitRotation: Quat = [0, 0, 0, 1];
const scratchLocalDir: Vec3 = [0, 0, 0];
const scratchDesiredDir: Vec3 = [0, 0, 0];
const scratchRight: Vec3 = [0, 0, 0];
const scratchUp: Vec3 = [0, 0, 0];
const scratchExtents: [number, number] = [0, 0];
/**
 * `[x, y, depth, halfHeight]` of a world point in the camera's screen space, with the view's half height at that
 * depth. `depth <= 0` means behind the camera.
 */
const scratchScreenPoint: [number, number, number, number] = [0, 0, 0, 0];

function computeScreenPoint(
  camera: CameraState,
  worldPoint: Vec3,
  params: RotationComposerParams,
): readonly [number, number, number, number] {
  cameraSpace.fromWorld(scratchLocalDir, camera.position, camera.quaternion, worldPoint);
  const depth = -scratchLocalDir[2];
  const halfHeight = cameraSpace.halfHeightAt(camera, params.orthographic, depth) * params.freeHeight;
  scratchScreenPoint[0] = scratchLocalDir[0] / (halfHeight * params.aspect);
  scratchScreenPoint[1] = scratchLocalDir[1] / halfHeight;
  scratchScreenPoint[2] = depth;
  scratchScreenPoint[3] = halfHeight;
  return scratchScreenPoint;
}

/** Turns `lookAt`, which looks at the target `distance` away, to place it at screen point `(desiredX, desiredY)`. */
function composeRotationForScreenPoint(
  out: Quat,
  lookAt: Quat,
  desiredX: number,
  desiredY: number,
  camera: CameraState,
  params: RotationComposerParams,
  distance: number,
): void {
  if (desiredX === 0 && desiredY === 0) {
    quat.copy(out, lookAt);
    return;
  }
  const halfHeight = cameraSpace.halfHeightAt(camera, params.orthographic, 1) * params.freeHeight;
  if (params.orthographic) {
    vec3.set(scratchDesiredDir, desiredX * halfHeight * params.aspect, desiredY * halfHeight, 0);
    // Turning keeps the target `distance` away.
    cameraSpace.placeAtDistance(scratchDesiredDir, distance);
  } else {
    vec3.set(scratchDesiredDir, desiredX * halfHeight * params.aspect, desiredY * halfHeight, -1);
  }
  cameraSpace.rotateToDirection(out, lookAt, scratchDesiredDir);
}

/**
 * Rotates `out` to place the target at `screenPosition`. A `null` target or a lens with no view leaves `out` as is; a
 * target without rotation counts as identity for `targetOffset`.
 */
export function update(
  out: CameraState,
  state: RotationComposerState,
  params: RotationComposerParams,
  targetPose: TargetPose | null,
  dt: number,
  justActivated: boolean,
): void {
  // An activation without a target waits for the first frame that has one.
  if (justActivated) {
    state.activationPending = true;
    state.activationPrimed = state.primed;
    state.primed = false;
  }
  if (!targetPose || !cameraSpace.hasView(out, params.orthographic)) return;
  const activating = state.activationPending;
  const skipReset = activating && state.activationPrimed;
  state.activationPending = false;

  const { extent } = targetPose;
  const target = vec3.copy(scratchTarget, targetPose.position);
  if (activating || params.lookaheadTime <= 0) predictor.reset(state.predictor);
  if (params.lookaheadTime > 0) {
    predictor.addPosition(state.predictor, target, dt, params.lookaheadSmoothing);
    predictor.predictDelta(scratchLookaheadDelta, state.predictor, params.lookaheadTime);
    if (params.lookaheadIgnoreY) scratchLookaheadDelta[1] = 0;
    vec3.add(target, target, scratchLookaheadDelta);
  }

  if (targetPose.hasRotation) quat.copy(scratchTargetRotation, targetPose.rotation);
  else quat.identity(scratchTargetRotation);
  vec3.add(target, target, vec3.transformQuat(scratchOffset, params.targetOffset, scratchTargetRotation));

  const { position, referenceUp, quaternion: rotation, rotationDampingBypass: bypass } = out;
  if (!activating && bypass[3] !== 1) {
    quat.normalize(rotation, quat.multiply(rotation, bypass, rotation));
    quat.normalize(
      state.publishedLookRotation,
      quat.multiply(state.publishedLookRotation, bypass, state.publishedLookRotation),
    );
    quat.normalize(
      state.lastActiveDesiredRotation,
      quat.multiply(state.lastActiveDesiredRotation, bypass, state.lastActiveDesiredRotation),
    );
  }

  // Publish the damped look-at point so blends do not jump to the raw target position.
  if (activating) {
    damping.reset(state.lookAtDirectionDamper);
    damping.reset(state.lookAtDistanceDamper);
  }
  lookRotation(scratchLookRotation, position, target, referenceUp, rotation);
  damping.dampQuaternion(
    state.publishedLookRotation,
    state.lookAtDirectionDamper,
    scratchLookRotation,
    params.damping,
    dt,
    degreesToRadians(params.maxSpeed),
  );
  const targetDistance = vec3.distance(position, target);
  state.lookAtDistanceDamper.value = state.publishedDistance;
  state.publishedDistance = damping.damp(state.lookAtDistanceDamper, targetDistance, params.damping, dt).value;
  // Publish the exact target only after both direction and distance have settled.
  if (
    vec4.exactEquals(state.publishedLookRotation, scratchLookRotation) &&
    Math.abs(state.publishedDistance - targetDistance) < DISTANCE_EPSILON
  ) {
    vec3.copy(out.lookAtTarget, target);
  } else {
    vec3.transformQuat(out.lookAtTarget, forwardAxis, state.publishedLookRotation);
    vec3.scaleAndAdd(out.lookAtTarget, position, out.lookAtTarget, state.publishedDistance);
  }
  out.hasLookAtTarget = true;

  const { screenPosition, deadZone, hardLimit, aspect } = params;

  let desiredX = screenPosition[0];
  let desiredY = screenPosition[1];
  let insideDeadZone = false;

  // A fresh activation has no meaningful previous orientation for a dead-zone check.
  if (!activating && (deadZone[0] > 0 || deadZone[1] > 0)) {
    // Measure the target using the orientation from before this update.
    const screenPoint = computeScreenPoint(out, target, params);
    const depth = screenPoint[2];

    if (depth > 1e-6) {
      const viewHalfHeight = screenPoint[3];
      const halfWidth = deadZone[0];
      const halfHeight = deadZone[1];
      vec3.transformQuat(scratchRight, rightAxis, rotation);
      vec3.transformQuat(scratchUp, upAxis, rotation);
      targetExtent.project(scratchExtents, extent, scratchRight, scratchUp);
      // Cap the extent to prevent an oversized target from overshooting the zone.
      const extentX = Math.min(scratchExtents[0] / (viewHalfHeight * aspect), halfWidth);
      const extentY = Math.min(scratchExtents[1] / viewHalfHeight, halfHeight);

      const errorX = screenPoint[0] - screenPosition[0];
      const errorY = screenPoint[1] - screenPosition[1];
      // Check the target's leading edge, not only its center.
      const edgeErrorX = errorX + Math.sign(errorX) * extentX;
      const edgeErrorY = errorY + Math.sign(errorY) * extentY;
      insideDeadZone = Math.abs(edgeErrorX) <= halfWidth && Math.abs(edgeErrorY) <= halfHeight;

      if (!insideDeadZone) {
        desiredX = screenPosition[0] + clamp(edgeErrorX, -halfWidth, halfWidth) - Math.sign(errorX) * extentX;
        desiredY = screenPosition[1] + clamp(edgeErrorY, -halfHeight, halfHeight) - Math.sign(errorY) * extentY;
      }
    }
    // A target behind the camera is corrected directly toward screenPosition.
  }

  // hardLimit is enforced independently of the dead zone.
  if (!insideDeadZone) {
    composeRotationForScreenPoint(
      scratchDesiredRotation,
      scratchLookRotation,
      desiredX,
      desiredY,
      out,
      params,
      targetDistance,
    );
    quat.copy(state.lastActiveDesiredRotation, scratchDesiredRotation);
    state.hasActiveDesiredRotation = true;
  } else if (state.hasActiveDesiredRotation) {
    // Keep damping toward the last active target instead of the current camera rotation.
    quat.copy(scratchDesiredRotation, state.lastActiveDesiredRotation);
  } else {
    quat.copy(scratchDesiredRotation, rotation); // No previous target means no correction.
  }

  if (activating && !skipReset) damping.reset(state.damper);
  damping.dampQuaternion(
    rotation,
    state.damper,
    scratchDesiredRotation,
    params.damping,
    dt,
    degreesToRadians(params.maxSpeed),
  );

  if (hardLimit[0] <= 0 && hardLimit[1] <= 0) return;

  const screenPoint = computeScreenPoint(out, target, params);
  const depth = screenPoint[2];
  if (depth <= 1e-6) return;

  const viewHalfHeight = screenPoint[3];
  const halfLimitWidth = hardLimit[0];
  const halfLimitHeight = hardLimit[1];
  vec3.transformQuat(scratchRight, rightAxis, rotation);
  vec3.transformQuat(scratchUp, upAxis, rotation);
  targetExtent.project(scratchExtents, extent, scratchRight, scratchUp);
  // Cap the extent to prevent an oversized target from overshooting the limit.
  const limitExtentX = Math.min(scratchExtents[0] / (viewHalfHeight * aspect), halfLimitWidth);
  const limitExtentY = Math.min(scratchExtents[1] / viewHalfHeight, halfLimitHeight);

  const errorX = screenPoint[0] - screenPosition[0];
  const errorY = screenPoint[1] - screenPosition[1];
  const edgeErrorX = errorX + Math.sign(errorX) * limitExtentX;
  const edgeErrorY = errorY + Math.sign(errorY) * limitExtentY;
  if (Math.abs(edgeErrorX) <= halfLimitWidth && Math.abs(edgeErrorY) <= halfLimitHeight) return;

  const clampedX =
    screenPosition[0] + clamp(edgeErrorX, -halfLimitWidth, halfLimitWidth) - Math.sign(errorX) * limitExtentX;
  const clampedY =
    screenPosition[1] + clamp(edgeErrorY, -halfLimitHeight, halfLimitHeight) - Math.sign(errorY) * limitExtentY;
  composeRotationForScreenPoint(
    scratchHardLimitRotation,
    scratchLookRotation,
    clampedX,
    clampedY,
    out,
    params,
    targetDistance,
  );
  quat.copy(rotation, scratchHardLimitRotation);
}

/** Restart the lookahead history, for when the target switches to a different object. */
export function retarget(state: RotationComposerState): void {
  predictor.reset(state.predictor);
}

/** Start the next activation from the camera's rotation instead of snapping to the target. */
export function prime(state: RotationComposerState): void {
  damping.start(state.damper);
  state.primed = true;
}
