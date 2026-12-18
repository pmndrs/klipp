import { vec3, type Vec3 } from 'math';

import type { CameraState } from '../cameraState';
import { dataSchema, selectSchema } from '../dataSchema';
import { definePiece, positionStart, type PositionStart, type PieceInput } from '../piece';

import * as damping from '../damping/damping';
import type { DampingConstant, Vector3DamperState } from '../damping/damping';

export type HardLockToTargetParams = {
  /** Response time for following the target position. */
  damping: DampingConstant;
  /** Maximum damping speed, in world units/sec. */
  maxSpeed: number | null;
};

export type HardLockToTargetState = PositionStart & { damper: Vector3DamperState };

export type HardLockToTarget = HardLockToTargetParams & HardLockToTargetState;
type Input = PieceInput<HardLockToTargetParams, HardLockToTargetState>;
const piece = /* @__PURE__ */ definePiece<HardLockToTargetParams, HardLockToTargetState>(
  () => ({ damping: 0, maxSpeed: null }),
  () => ({ ...positionStart.create(), damper: damping.createVector3State() }),
  positionStart,
);
export const { create, createParams, createState, reset, start, stop } = piece;
export const schema = /* @__PURE__ */ dataSchema(create, { damping: 'damping', maxSpeed: 'nullableNumber' });
export const paramsSchema = /* @__PURE__ */ selectSchema(schema, createParams);
export const stateSchema = /* @__PURE__ */ selectSchema(schema, createState);

/** Moves `out` onto `targetPosition`, optionally damped. A `null` target leaves `out` as is. */
export function update(out: CameraState, params: Input, targetPosition: Vec3 | null, dt: number): void {
  const state = piece.stateOf(params);
  if (!targetPosition) return;
  const from = positionStart.take(state);
  if (from) {
    vec3.copy(out.position, from);
    damping.startVector3(state.damper);
  }
  damping.dampVector3(out.position, state.damper, targetPosition, params.damping, dt, params.maxSpeed);
  vec3.copy(out.target, out.position);
  out.hasTarget = true;
}
