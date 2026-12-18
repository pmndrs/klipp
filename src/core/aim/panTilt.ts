import {
  clamp,
  degreesToRadians,
  EulerOrder,
  quat,
  radiansToDegrees,
  vec3,
  type Euler,
  type Quat,
  type Vec3,
} from 'math';

import * as basis from '../basis';
import type { CameraState } from '../cameraState';
import { dataSchema } from '../dataSchema';
import { definePiece, rotationStart, type RotationStart } from '../piece';

import * as inputAxis from '../input/axis';
import type { DampingConstant } from '../damping/damping';
import type { InputAxisData, InputAxisSettings } from '../input/axis';

/** `pan` (yaw, wraps ±180°) and `tilt` (pitch, clamped) in degrees, and the `referenceUp` and frame of the last update. */
export type PanTiltState = RotationStart & {
  initialUp: Vec3;
  pan: InputAxisData;
  tilt: InputAxisData;
  referenceUp: Vec3;
  frame: Quat;
};

/** Default settings of each axis. Every axis starts at its `center`. */
export const createAxisSettings = (): { pan: InputAxisSettings; tilt: InputAxisSettings } => ({
  pan: { center: 0, range: [-180, 180], wrap: true },
  tilt: { center: 0, range: [-90, 90] },
});

const piece = /* @__PURE__ */ definePiece<Record<never, never>, PanTiltState>(
  () => ({}),
  () => {
    const { pan, tilt } = createAxisSettings();
    return {
      ...rotationStart.create(),
      initialUp: [0, 1, 0],
      pan: inputAxis.create({ ...pan, value: pan.center }),
      tilt: inputAxis.create({ ...tilt, value: tilt.center }),
      referenceUp: [0, 1, 0],
      frame: [0, 0, 0, 1],
    };
  },
  {
    keep: [...rotationStart.keep, 'initialUp', 'pan', 'tilt'],
    capture(state, from) {
      rotationStart.capture(state, from, state.initialUp);
    },
  },
);
export const { create, createState, activate } = piece;
export const schema = /* @__PURE__ */ dataSchema(create);

const epsilon = 1e-6;

const scratchFrame: Quat = [0, 0, 0, 1];
const scratchRotation: Quat = [0, 0, 0, 1];
const scratchEuler: Euler = [0, 0, 0, EulerOrder.YXZ];
const scratchTargetForward: Vec3 = [0, 0, 0];
const scratchLocal: Vec3 = [0, 0, 0];

/** The frame pan and tilt are measured in: the target's rotation, or `referenceUp` alone. */
function referenceFrame(out: Quat, targetRotation: Quat | null, referenceUp: Vec3): Quat {
  return targetRotation ? quat.copy(out, targetRotation) : quat.rotationTo(out, basis.up, referenceUp);
}

/** Advances both axes and writes the resulting rotation to `out`. Returns `true` while an axis still has to move. */
export function update(out: CameraState, state: PanTiltState, targetRotation: Quat | null, dt: number): boolean {
  const from = rotationStart.take(state);
  if (from) setFromRotation(state, targetRotation, from, state.initialUp);
  const { pan, tilt } = state;
  if (pan.held || pan.hadDelta || tilt.held || tilt.hadDelta) {
    inputAxis.stopEasing(pan);
    inputAxis.stopEasing(tilt);
  }
  const panMoving = inputAxis.update(pan, dt);
  const tiltMoving = inputAxis.update(tilt, dt);

  vec3.copy(state.referenceUp, out.referenceUp);
  referenceFrame(state.frame, targetRotation, out.referenceUp);
  scratchEuler[0] = -degreesToRadians(tilt.value);
  scratchEuler[1] = -degreesToRadians(pan.value);
  quat.multiply(out.quaternion, state.frame, quat.fromEuler(scratchRotation, scratchEuler));
  return panMoving || tiltMoving;
}

/** Camera forward from the axis values alone. `flatten` drops `tilt`, keeping it level. */
export function forward(out: Vec3, state: PanTiltState, flatten = false): Vec3 {
  scratchEuler[0] = flatten ? 0 : -degreesToRadians(state.tilt.value);
  scratchEuler[1] = -degreesToRadians(state.pan.value);
  vec3.transformQuat(out, basis.forward, quat.fromEuler(scratchRotation, scratchEuler));
  return vec3.transformQuat(out, out, state.frame);
}

/** Moves `pan` and `tilt` toward `rotation`'s forward direction, right away or eased with `time`. */
export function setFromRotation(
  state: PanTiltState,
  targetRotation: Quat | null,
  rotation: Quat,
  referenceUp: Vec3,
  time: DampingConstant = 0,
): void {
  vec3.transformQuat(scratchTargetForward, basis.forward, rotation);
  easeToward(state, targetRotation, scratchTargetForward, referenceUp, time);
}

/** Moves `pan` and `tilt` so a camera at `position` looks at `point`, right away or eased with `time`. */
export function lookAt(
  state: PanTiltState,
  targetRotation: Quat | null,
  position: Vec3,
  point: Vec3,
  referenceUp: Vec3,
  time: DampingConstant = 0,
): void {
  vec3.subtract(scratchTargetForward, point, position);
  if (vec3.squaredLength(scratchTargetForward) < epsilon) return;
  vec3.normalize(scratchTargetForward, scratchTargetForward);
  easeToward(state, targetRotation, scratchTargetForward, referenceUp, time);
}

/** Moves `pan` and `tilt` until the camera looks along the unit `direction`, inverting the rotation `update` builds. */
function easeToward(
  state: PanTiltState,
  targetRotation: Quat | null,
  direction: Vec3,
  referenceUp: Vec3,
  time: DampingConstant,
): void {
  referenceFrame(scratchFrame, targetRotation, referenceUp);
  const local = vec3.transformQuat(scratchLocal, direction, quat.conjugate(scratchFrame, scratchFrame));
  const pan = Math.hypot(local[0], local[2]) > epsilon ? Math.atan2(local[0], -local[2]) : 0;
  const tilt = -Math.asin(clamp(local[1], -1, 1));
  inputAxis.easeTo(state.pan, radiansToDegrees(pan), time);
  inputAxis.easeTo(state.tilt, radiansToDegrees(tilt), time);
}
