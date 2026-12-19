import { vec3, type Quat, type Vec3 } from 'math';

import * as basis from '../basis';
import type { CameraState } from '../cameraState';
import { dataSchema, selectSchema } from '../dataSchema';
import { definePiece, positionStart, type PositionStart } from '../piece';
import type { TargetPose } from '../targetPose';

import type { DampingConstant } from '../damping/damping';

import * as tracker from './tracker';
import { bindingModes, type BindingMode } from './BindingMode';
import type { TrackerState } from './tracker';

export type FollowParams = {
  /** Offset from the target, rotated according to `bindingMode`. */
  offset: Vec3;
  /** Response time for following the target position. */
  damping: DampingConstant;
  /** Response time for turning with the target, for every `bindingMode` but `worldSpace`. */
  rotationDamping: DampingConstant;
  /** Rotation frame used to interpret `offset`. */
  bindingMode: BindingMode;
  /** Maximum damping speed, in world units/sec. */
  maxSpeed: number | null;
};

export type FollowState = PositionStart & { tracker: TrackerState };
export type Follow = FollowParams & FollowState;

const piece = /* @__PURE__ */ definePiece<FollowParams, FollowState>(
  () => ({
    offset: [0, 0, 10],
    damping: 0,
    rotationDamping: 0,
    bindingMode: 'lockToTarget',
    maxSpeed: null,
  }),
  () => ({ ...positionStart.create(), tracker: tracker.createState() }),
  positionStart,
);
export const { create, createParams, createState, reset, start, stop } = piece;
export const schema = /* @__PURE__ */ dataSchema(
  create,
  { damping: 'damping', rotationDamping: 'damping', maxSpeed: 'nullableNumber' },
  { bindingMode: bindingModes },
);
export const paramsSchema = /* @__PURE__ */ selectSchema(schema, createParams);
export const stateSchema = /* @__PURE__ */ selectSchema(schema, createState);

/** Whether `update` will read `target.rotation` this frame. */
export function needsTargetRotation(store: Follow): boolean {
  return tracker.needsTargetRotation(store.tracker, store.bindingMode);
}

const noOffset: Vec3 = [0, 0, 0];
const scratchRotation: Quat = [0, 0, 0, 1];
const scratchRotatedOffset: Vec3 = [0, 0, 0];

/** Move to the target plus the rotated offset. A missing target leaves the shot untouched. */
export function update(
  out: CameraState,
  store: Follow,
  target: TargetPose | null,
  dt: number,
  up: Vec3 = basis.up,
): void {
  if (!target) return;
  const from = positionStart.take(store);
  vec3.normalize(store.tracker.up, up);
  if (from) {
    tracker.referenceOrientation(scratchRotation, store.tracker, store.bindingMode, target);
    vec3.transformQuat(scratchRotatedOffset, store.offset, scratchRotation);
    vec3.subtract(scratchRotatedOffset, from, scratchRotatedOffset);
    tracker.prime(store.tracker, scratchRotatedOffset, store.offset, scratchRotation);
  }
  tracker.trackTarget(out.target, scratchRotation, store.tracker, store, target, store.offset, noOffset, dt);
  vec3.add(out.position, out.target, vec3.transformQuat(scratchRotatedOffset, store.offset, scratchRotation));
  out.hasTarget = true;
  vec3.transformQuat(out.referenceUp, basis.up, scratchRotation);
}

/** Recapture the binding on a target change without losing damping history. */
export function retarget(state: FollowState): void {
  state.tracker.assigned = false;
}
