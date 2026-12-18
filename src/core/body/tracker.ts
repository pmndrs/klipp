import { quat, vec3, type Quat, type Vec3 } from 'math';

import * as basis from '../basis';
import { dataSchema, objectSchema, standardSchema, dampingProperty } from '../dataSchema';
import type { TargetPose } from '../targetPose';

import * as damping from '../damping/damping';
import type { DamperState, DampingConstant, Vector3DamperState } from '../damping/damping';

import { bindingModes, type BindingMode } from './BindingMode';
import { safeFromToRotation } from './safeFromToRotation';

export type TrackerParams = {
  /** Rotation frame of the camera offset and the target offset. */
  bindingMode: BindingMode;
  /** Response time for following the target position. */
  damping: DampingConstant;
  /** Response time for turning with the target, for every `bindingMode` but `worldSpace`. */
  rotationDamping: DampingConstant;
  /** Maximum damping speed, in world units/sec. */
  maxSpeed: number | null;
};

export type TrackerState = {
  /** Damped target position, the point the camera offset is added to. */
  trackedPoint: Vec3;
  previousOffset: Vec3;
  hasPrevious: boolean;
  damper: Vector3DamperState;
  /** Damped `bindingMode` rotation, the frame of the offsets. */
  orientation: Quat;
  rotationDamper: DamperState;
  /** Target rotation captured on entering `lockToTargetOnAssign`, valid while `assigned`. */
  assignedRotation: Quat;
  assigned: boolean;
  /** The scene up at the last update: the up the binding frames and damping keep to. */
  up: Vec3;
};

export const createState = (): TrackerState => ({
  trackedPoint: [0, 0, 0],
  previousOffset: [0, 0, 0],
  hasPrevious: false,
  damper: damping.createVector3State(),
  orientation: [0, 0, 0, 1],
  rotationDamper: damping.createState(),
  assignedRotation: [0, 0, 0, 1],
  assigned: false,
  up: [0, 1, 0],
});

export const paramsSchema = /* @__PURE__ */ standardSchema<TrackerParams>(() =>
  objectSchema({
    bindingMode: { enum: bindingModes },
    damping: dampingProperty(),
    rotationDamping: dampingProperty(),
    maxSpeed: { type: ['number', 'null'] },
  }),
);
export const schema = /* @__PURE__ */ dataSchema(createState);

/** Makes the next `trackTarget` snap to the target. */
export function reset(state: TrackerState): void {
  state.hasPrevious = false;
  damping.resetVector3(state.damper);
  damping.reset(state.rotationDamper);
}

/** Makes the next `trackTarget` ease from `point` and `orientation` instead of snapping to the target. */
export function prime(state: TrackerState, point: Vec3, offset: Vec3, orientation: Quat): void {
  reset(state);
  vec3.copy(state.trackedPoint, point);
  vec3.copy(state.previousOffset, offset);
  quat.copy(state.orientation, orientation);
  state.hasPrevious = true;
  damping.startVector3(state.damper);
  damping.start(state.rotationDamper);
}

/** Whether `referenceOrientation` will read `target.rotation` this frame. */
export const needsTargetRotation = (state: Pick<TrackerState, 'assigned'>, bindingMode: BindingMode): boolean =>
  bindingMode !== 'worldSpace' && !(bindingMode === 'lockToTargetOnAssign' && state.assigned);

const origin: Vec3 = [0, 0, 0];
const scratchForward: Vec3 = [0, 0, 0];

/** The rotation `bindingMode` applies to offsets around `target`. Captures it on entering `lockToTargetOnAssign`. */
export function referenceOrientation(
  out: Quat,
  state: Pick<TrackerState, 'assignedRotation' | 'assigned' | 'up'>,
  bindingMode: BindingMode,
  target: TargetPose,
): Quat {
  inspectOrientation(out, state, bindingMode, target);
  const assign = bindingMode === 'lockToTargetOnAssign';
  if (assign && !state.assigned) quat.copy(state.assignedRotation, out);
  state.assigned = assign;
  return out;
}

/** Read the binding without assigning a target during an orbit inspection. */
export function inspectOrientation(
  out: Quat,
  state: Pick<TrackerState, 'assignedRotation' | 'assigned' | 'up'>,
  bindingMode: BindingMode,
  target: TargetPose,
): Quat {
  if (bindingMode === 'worldSpace') return basis.upFrame(out, state.up);
  if (bindingMode === 'lockToTargetOnAssign' && state.assigned) return quat.copy(out, state.assignedRotation);
  if (!target.hasRotation) return basis.upFrame(out, state.up);
  quat.copy(out, target.rotation);

  if (bindingMode === 'lockToTarget' || bindingMode === 'lockToTargetOnAssign') return out;

  vec3.transformQuat(scratchForward, basis.forward, out);
  if (bindingMode === 'lockToTargetWithWorldUp') {
    vec3.scaleAndAdd(scratchForward, scratchForward, state.up, -vec3.dot(scratchForward, state.up));
  }
  if (vec3.squaredLength(scratchForward) < 1e-10) return out; // degenerate (straight up/down): keep the full rotation
  vec3.normalize(scratchForward, scratchForward);
  return quat.targetTo(out, origin, scratchForward, state.up);
}

const scratchGoal: Vec3 = [0, 0, 0];
const scratchReference: Quat = [0, 0, 0, 1];
const scratchWorldOffset: Vec3 = [0, 0, 0];
const scratchPreviousOffset: Vec3 = [0, 0, 0];
const scratchRotation: Quat = [0, 0, 0, 1];
const scratchDelta: Vec3 = [0, 0, 0];
const scratchStep: Vec3 = [0, 0, 0];
const scratchFrame: Quat = [0, 0, 0, 1];
const scratchFrameInverse: Quat = [0, 0, 0, 1];

/**
 * Damps the tracked point toward the target position plus `targetOffset`, per axis of the camera `offset`'s frame.
 * When `offset` changes, the tracked point turns with it around the target, so moving the camera is never damped.
 */
export function trackTarget(
  out: Vec3,
  outOrientation: Quat,
  state: TrackerState,
  params: TrackerParams,
  target: TargetPose,
  offset: Vec3,
  targetOffset: Vec3,
  dt: number,
): Vec3 {
  referenceOrientation(scratchReference, state, params.bindingMode, target);
  if (state.hasPrevious) {
    damping.dampQuaternion(state.orientation, state.rotationDamper, scratchReference, params.rotationDamping, dt);
  } else {
    quat.copy(state.orientation, scratchReference);
    damping.start(state.rotationDamper);
  }
  quat.copy(outOrientation, state.orientation);
  vec3.add(scratchGoal, target.position, vec3.transformQuat(scratchGoal, targetOffset, outOrientation));
  vec3.transformQuat(scratchWorldOffset, offset, outOrientation);

  if (state.hasPrevious && !vec3.exactEquals(state.previousOffset, offset)) {
    vec3.transformQuat(scratchPreviousOffset, state.previousOffset, outOrientation);
    safeFromToRotation(scratchRotation, scratchPreviousOffset, scratchWorldOffset, state.up);
    vec3.subtract(scratchDelta, state.trackedPoint, scratchGoal);
    vec3.add(state.trackedPoint, scratchGoal, vec3.transformQuat(scratchDelta, scratchDelta, scratchRotation));
  }
  vec3.copy(state.previousOffset, offset);
  state.hasPrevious = true;
  if (damping.isInstant(params.damping)) {
    return vec3.copy(out, vec3.copy(state.trackedPoint, scratchGoal));
  }

  vec3.cross(scratchDelta, scratchWorldOffset, state.up);
  if (vec3.squaredLength(scratchDelta) < 1e-10) quat.copy(scratchFrame, outOrientation);
  else quat.targetTo(scratchFrame, origin, scratchWorldOffset, state.up);
  quat.conjugate(scratchFrameInverse, scratchFrame);

  vec3.subtract(scratchDelta, scratchGoal, state.trackedPoint);
  vec3.transformQuat(scratchDelta, scratchDelta, scratchFrameInverse);
  vec3.zero(scratchStep);
  damping.dampVector3(scratchStep, state.damper, scratchDelta, params.damping, dt, params.maxSpeed);
  vec3.add(state.trackedPoint, state.trackedPoint, vec3.transformQuat(scratchStep, scratchStep, scratchFrame));
  return vec3.copy(out, state.trackedPoint);
}
