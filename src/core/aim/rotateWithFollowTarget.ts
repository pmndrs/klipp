import { degreesToRadians, quat, type Quat } from 'math';

import type { CameraState } from '../cameraState';
import { dataSchema, selectSchema } from '../dataSchema';
import { definePiece, rotationStart, type RotationStart, type PieceInput } from '../piece';

import * as damping from '../damping/damping';
import type { DamperState, DampingConstant } from '../damping/damping';

export type RotateWithFollowTargetParams = {
  /** Spring response time to the target's rotation (or `{into, from}` for asymmetric damping). */
  damping: DampingConstant;
  /** Caps how fast `damping` can close the gap, in degrees/sec. */
  maxSpeed: number | null;
};

export type RotateWithFollowTargetState = RotationStart & { damper: DamperState };

export type RotateWithFollowTarget = RotateWithFollowTargetParams & RotateWithFollowTargetState;
type Input = PieceInput<RotateWithFollowTargetParams, RotateWithFollowTargetState>;
const piece = /* @__PURE__ */ definePiece<RotateWithFollowTargetParams, RotateWithFollowTargetState>(
  () => ({ damping: 0, maxSpeed: null }),
  () => ({ ...rotationStart.create(), damper: damping.createState() }),
  rotationStart,
);
export const { create, createParams, createState, reset, start, stop } = piece;
export const schema = /* @__PURE__ */ dataSchema(create, { damping: 'damping', maxSpeed: 'nullableNumber' });
export const paramsSchema = /* @__PURE__ */ selectSchema(schema, createParams);
export const stateSchema = /* @__PURE__ */ selectSchema(schema, createState);

/** Turns `out` toward `targetRotation`, optionally damped. A `null` rotation leaves `out` as is. */
export function update(out: CameraState, params: Input, targetRotation: Quat | null, dt: number): void {
  const state = piece.stateOf(params);
  if (!targetRotation) return;
  const from = rotationStart.take(state);
  if (from) {
    quat.copy(out.quaternion, from);
    damping.start(state.damper);
  }
  damping.dampQuaternion(
    out.quaternion,
    state.damper,
    targetRotation,
    params.damping,
    dt,
    degreesToRadians(params.maxSpeed ?? Infinity),
  );
}
