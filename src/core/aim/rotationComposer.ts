import {
  clamp,
  degreesToRadians,
  deltaAngle,
  euler,
  EulerOrder,
  quat,
  vec3,
  vec4,
  type Euler,
  type Quat,
  type Vec3,
} from 'math';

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
  /** Damps the camera's pitch, yaw and roll around `referenceUp`. */
  damper: Vector3DamperState;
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
  /** An activation that waits for the first frame with a target. A new state starts with one. */
  activationPending: boolean;
  /** Whether that pending activation was primed. */
  activationPrimed: boolean;
};

export const createState = (): RotationComposerState => ({
  damper: damping.createVector3State(),
  lookAtDirectionDamper: damping.createState(),
  lookAtDistanceDamper: damping.createState(),
  publishedLookRotation: [0, 0, 0, 1],
  publishedDistance: 0,
  lastActiveDesiredRotation: [0, 0, 0, 1],
  hasActiveDesiredRotation: false,
  predictor: predictor.create(),
  primed: false,
  activationPending: true,
  activationPrimed: false,
});

/** Only extents with a dead zone or hard limit are read, so callers can skip resolving them otherwise. */
export const needsExtent = (params: RotationComposerParams): boolean =>
  params.deadZone[0] > 0 || params.deadZone[1] > 0 || params.hardLimit[0] > 0 || params.hardLimit[1] > 0;

/** Only a non-zero `targetOffset` reads the target's rotation, so callers can skip resolving it otherwise. */
export const needsRotation = ({ targetOffset }: RotationComposerParams): boolean =>
  targetOffset[0] !== 0 || targetOffset[1] !== 0 || targetOffset[2] !== 0;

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
const scratchFrame: Quat = [0, 0, 0, 1];
const scratchFrameInverse: Quat = [0, 0, 0, 1];
const scratchLocalRotation: Quat = [0, 0, 0, 1];
const scratchEuler: Euler = [0, 0, 0, EulerOrder.YXZ];
const scratchAngles: Vec3 = [0, 0, 0];
const scratchGoalAngles: Vec3 = [0, 0, 0];
const scratchToTarget: Vec3 = [0, 0, 0];
const scratchLevel: Quat = [0, 0, 0, 1];
const scratchInverse: Quat = [0, 0, 0, 1];
const scratchOrbitLook: Quat = [0, 0, 0, 1];
/** How close the quaternions of rotations 1e-5 rad apart are, past which the camera rests on its goal. */
const restingDot = Math.cos(5e-6);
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
  cameraSpace.rotateToDirection(out, lookAt, scratchDesiredDir, camera.referenceUp);
}

/** Writes `[pitch, yaw, roll]` of `rotation` in radians, measured in the frame `frameInverse` undoes. */
function anglesOf(out: Vec3, rotation: Quat, frameInverse: Quat): Vec3 {
  quat.multiply(scratchLocalRotation, frameInverse, rotation);
  euler.fromQuat(scratchEuler, scratchLocalRotation, EulerOrder.YXZ);
  return vec3.set(out, scratchEuler[0], scratchEuler[1], scratchEuler[2]);
}

/** Turns `rotation` with the orbit's `bypass`, keeping the target where it was on screen and its roll. */
function turnWithOrbit(rotation: Quat, bypass: Quat, position: Vec3, target: Vec3, up: Vec3): void {
  quat.conjugate(scratchFrameInverse, basis.upFrame(scratchFrame, up));
  const angles = anglesOf(scratchAngles, rotation, scratchFrameInverse);
  const roll = angles[2];
  scratchEuler[0] = angles[0];
  scratchEuler[1] = angles[1];
  scratchEuler[2] = 0;
  quat.multiply(scratchLevel, scratchFrame, quat.fromEuler(scratchLocalRotation, scratchEuler));
  // Where the target was in the level camera's space before the orbit turned.
  vec3.subtract(scratchToTarget, target, position);
  vec3.transformQuat(scratchToTarget, scratchToTarget, quat.conjugate(scratchInverse, bypass));
  vec3.transformQuat(scratchToTarget, scratchToTarget, quat.conjugate(scratchInverse, scratchLevel));
  if (scratchToTarget[2] >= 0) {
    // A target behind the camera has no place on screen to keep.
    quat.normalize(rotation, quat.multiply(rotation, bypass, rotation));
    return;
  }
  lookRotation(scratchOrbitLook, position, target, up, rotation);
  cameraSpace.rotateToDirection(rotation, scratchOrbitLook, scratchToTarget, up);
  quat.multiply(rotation, rotation, quat.setAxisAngle(scratchLocalRotation, basis.back, roll));
}

/** Damps `rotation` toward the level `desired` by pitch and yaw around `up`, easing out any roll. */
function turnToward(
  rotation: Quat,
  damper: Vector3DamperState,
  desired: Quat,
  up: Vec3,
  params: RotationComposerParams,
  dt: number,
): void {
  if (damping.isInstant(params.damping)) {
    quat.copy(rotation, desired);
    return;
  }
  if (Math.abs(quat.dot(rotation, desired)) > restingDot) {
    quat.copy(rotation, desired);
    damping.startVector3(damper);
    return;
  }
  quat.conjugate(scratchFrameInverse, basis.upFrame(scratchFrame, up));
  const angles = anglesOf(scratchAngles, rotation, scratchFrameInverse);
  const goal = anglesOf(scratchGoalAngles, desired, scratchFrameInverse);
  goal[1] = angles[1] + deltaAngle(angles[1], goal[1]);
  goal[2] = 0;
  damping.dampVector3(angles, damper, goal, params.damping, dt, degreesToRadians(params.maxSpeed));
  scratchEuler[0] = angles[0];
  scratchEuler[1] = angles[1];
  scratchEuler[2] = angles[2];
  quat.multiply(rotation, scratchFrame, quat.fromEuler(scratchLocalRotation, scratchEuler));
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

  if (targetPose.hasRotation) quat.copy(scratchTargetRotation, targetPose.rotation);
  else quat.identity(scratchTargetRotation);
  vec3.add(target, target, vec3.transformQuat(scratchOffset, params.targetOffset, scratchTargetRotation));

  const { position, referenceUp, quaternion: rotation, rotationDampingBypass: bypass } = out;
  if (!activating && bypass[3] !== 1) {
    turnWithOrbit(rotation, bypass, position, target, referenceUp);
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
    Math.abs(state.publishedDistance - targetDistance) < damping.EPSILON
  ) {
    vec3.copy(out.lookAtTarget, target);
  } else {
    vec3.transformQuat(out.lookAtTarget, basis.forward, state.publishedLookRotation);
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
      vec3.transformQuat(scratchRight, basis.right, rotation);
      vec3.transformQuat(scratchUp, basis.up, rotation);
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

  if (activating && !skipReset) damping.resetVector3(state.damper);
  turnToward(rotation, state.damper, scratchDesiredRotation, referenceUp, params, dt);

  if (hardLimit[0] <= 0 && hardLimit[1] <= 0) return;

  const screenPoint = computeScreenPoint(out, target, params);
  const depth = screenPoint[2];
  if (depth <= 1e-6) return;

  const viewHalfHeight = screenPoint[3];
  const halfLimitWidth = hardLimit[0];
  const halfLimitHeight = hardLimit[1];
  vec3.transformQuat(scratchRight, basis.right, rotation);
  vec3.transformQuat(scratchUp, basis.up, rotation);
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

/**
 * Begin a new activation: the next `update` that has a target snaps to it, unless `prime` came first. An activation
 * without a target waits for the first frame that has one.
 */
export function activate(state: RotationComposerState): void {
  state.activationPending = true;
  state.activationPrimed = state.primed;
  state.primed = false;
}

/** Restart the lookahead history, for when the target switches to a different object. */
export function retarget(state: RotationComposerState): void {
  predictor.reset(state.predictor);
}

/** Start the next activation from the camera's rotation instead of snapping to the target. */
export function prime(state: RotationComposerState): void {
  damping.startVector3(state.damper);
  state.primed = true;
}
