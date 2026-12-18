import {
  clamp,
  degreesToRadians,
  EulerOrder,
  quat,
  radiansToDegrees,
  remapClamp,
  vec3,
  type Euler,
  type Quat,
  type Vec3,
} from 'math';

import * as basis from '../basis';
import type { CameraState } from '../cameraState';
import { dataSchema, selectSchema } from '../dataSchema';
import { definePiece, positionStart, type PositionStart, type PieceInput } from '../piece';
import type { TargetPose } from '../targetPose';

import * as damping from '../damping/damping';
import * as inputAxis from '../input/axis';
import type { DamperState, DampingConstant } from '../damping/damping';
import type { InputAxisData, InputAxisSettings } from '../input/axis';

import * as threeRing from './threeRing';
import * as tracker from './tracker';
import { bindingModes, inspectOrientation, type BindingMode } from './BindingMode';
import { safeFromToRotation } from './safeFromToRotation';
import type { Orbits, ThreeRingState } from './threeRing';
import type { TrackerState } from './tracker';

export type OrbitFollowParams = {
  /** Shape the camera moves on: a sphere of `radius`, or a surface through three `orbits`. */
  orbitStyle: OrbitStyle;
  /** Distance from the target while `radial` is `0`, for `sphere`. Changes ease in with `radial.damping`. */
  radius: number;
  /** Rings the `threeRing` surface passes through, from `vertical`'s minimum to its maximum. */
  orbits: Orbits;
  /** How strongly the `threeRing` surface curves between the rings, from `0` to `1`. */
  splineCurvature: number;
  /** Center of the orbit relative to the target, rotated according to `bindingMode`. */
  targetOffset: Vec3;
  /** Rotation frame the orbit is measured in. */
  bindingMode: BindingMode;
  /** Response time for following the target position. */
  damping: DampingConstant;
  /** Response time for turning with the target, for every `bindingMode` but `worldSpace`. */
  rotationDamping: DampingConstant;
  /** Maximum damping speed, in world units/sec. */
  maxSpeed: number | null;
  /** What `horizontal.center` is measured from: the binding frame, or the side behind the target's forward. */
  recenteringTarget: RecenteringTarget;
};

export type OrbitStyle = 'sphere' | 'threeRing';

export type RecenteringTarget = 'axisCenter' | 'trackingTarget';

/**
 * `horizontal` (around the target, wraps ±180°) and `vertical` (elevation, or from the bottom to the top ring) in
 * degrees, and `radial` as the natural log of the radius scale.
 */
export type OrbitFollowState = PositionStart & {
  horizontal: InputAxisData;
  vertical: InputAxisData;
  radial: InputAxisData;
  radiusDamper: DamperState;
  threeRing: ThreeRingState;
  tracker: TrackerState;
  /** Binding frame of the last `update`. */
  orientation: Quat;

  /** `horizontal` right behind the target, from the last update that saw its rotation. */
  behind: number;
};

/** Default settings of each axis. Every axis starts at its `center`. */
export const createAxisSettings = (): {
  horizontal: InputAxisSettings;
  vertical: InputAxisSettings;
  radial: InputAxisSettings;
} => ({
  horizontal: { center: 0, range: [-180, 180], wrap: true },
  vertical: { center: 0, range: [-90, 90] },
  radial: { center: 0, range: [Math.log(0.5), Math.log(2)] },
});
export const axisSettingsSchema = /* @__PURE__ */ dataSchema(createAxisSettings, {
  horizontal: inputAxis.settingsSchema,
  vertical: inputAxis.settingsSchema,
  radial: inputAxis.settingsSchema,
});

export type OrbitFollow = OrbitFollowParams & OrbitFollowState;
type Input = PieceInput<OrbitFollowParams, OrbitFollowState>;
const piece = /* @__PURE__ */ definePiece<OrbitFollowParams, OrbitFollowState>(
  () => ({
    orbitStyle: 'sphere',
    radius: 10,
    orbits: {
      top: { height: 10, radius: 10 },
      center: { height: 0, radius: 10 },
      bottom: { height: -10, radius: 10 },
    },
    splineCurvature: 0,
    targetOffset: [0, 0, 0],
    bindingMode: 'worldSpace',
    damping: 0,
    rotationDamping: 0,
    maxSpeed: null,
    recenteringTarget: 'trackingTarget',
  }),
  () => {
    const { horizontal, vertical, radial } = createAxisSettings();
    return {
      ...positionStart.create(),
      horizontal: inputAxis.create({ ...horizontal, value: horizontal.center }),
      vertical: inputAxis.create({ ...vertical, value: vertical.center }),
      radial: inputAxis.create({ ...radial, value: radial.center }),
      radiusDamper: damping.createState(),
      threeRing: threeRing.createState(),
      tracker: tracker.createState(),
      orientation: [0, 0, 0, 1],
      behind: 0,
    };
  },
  {
    capture: positionStart.capture,
    keep: [...positionStart.keep, 'horizontal', 'vertical', 'radial'],
    onReset(state) {
      state.horizontal.idleTime = 0;
      state.vertical.idleTime = 0;
      state.radial.idleTime = 0;
    },
  },
);
export const { create, createParams, createState, reset, start, stop } = piece;
export const schema = /* @__PURE__ */ dataSchema(
  create,
  {
    damping: 'damping',
    rotationDamping: 'damping',
    maxSpeed: 'nullableNumber',
    horizontal: inputAxis.schema,
    vertical: inputAxis.schema,
    radial: inputAxis.schema,
    orbits: threeRing.orbitsSchema,
  },
  {
    bindingMode: bindingModes,
    orbitStyle: ['sphere', 'threeRing'],
    recenteringTarget: ['axisCenter', 'trackingTarget'],
  },
);
export const paramsSchema = /* @__PURE__ */ selectSchema(schema, createParams);
export const stateSchema = /* @__PURE__ */ selectSchema(schema, createState);

const recentersBehindTarget = (state: OrbitFollowState, params: OrbitFollowParams): boolean =>
  params.recenteringTarget === 'trackingTarget' &&
  ((state.horizontal.recentering.enabled && !state.horizontal.autoMove.enabled) || state.horizontal.recenterTriggered);

/** Whether `update` will read `target.rotation` this frame. */
export function needsTargetRotation(params: Input): boolean {
  const state = piece.stateOf(params);
  return tracker.needsTargetRotation(state.tracker, params.bindingMode) || recentersBehindTarget(state, params);
}

const poleLimit = 90 - 1e-3;
const scratchEuler: Euler = [0, 0, 0, EulerOrder.YXZ];
const scratchRotation: Quat = [0, 0, 0, 1];
const scratchOffset: Vec3 = [0, 0, 0];
const scratchOrientation: Quat = [0, 0, 0, 1];
const scratchInverse: Quat = [0, 0, 0, 1];
const scratchDirection: Vec3 = [0, 0, 0];
const scratchWorld: Vec3 = [0, 0, 0];
const scratchAxes: [number, number] = [0, 0];
const scratchPreviousOffset: Vec3 = [0, 0, 0];

/** The camera's offset from the tracked point at these axis values, in the binding frame. */
function orbitOffset(
  out: Vec3,
  state: OrbitFollowState,
  params: OrbitFollowParams,
  horizontal: number,
  vertical: number,
) {
  const scale = Math.exp(state.radial.value);
  if (params.orbitStyle === 'threeRing') {
    const range = state.vertical.range;
    const t = range && range[1] > range[0] ? remapClamp(vertical, range[0], range[1], 0, 1) : 0.5;
    threeRing.point(out, state.threeRing, params.orbits, params.splineCurvature, t);
    vec3.scale(out, out, scale);
    quat.setAxisAngle(scratchRotation, basis.up, -degreesToRadians(horizontal));
  } else {
    // At a pole the horizontal angle no longer moves the camera, so the view could not turn with it.
    scratchEuler[0] = -degreesToRadians(clamp(vertical, -poleLimit, poleLimit));
    scratchEuler[1] = -degreesToRadians(horizontal);
    quat.fromEuler(scratchRotation, scratchEuler);
    vec3.set(out, 0, 0, state.radiusDamper.value * scale);
  }
  return vec3.transformQuat(out, out, scratchRotation);
}

/** Where the camera would be at these axis values, around the tracked point and in the frame of the last `update`. */
export function point(out: Vec3, params: Input, horizontal: number, vertical: number): Vec3 {
  const state = piece.stateOf(params);
  orbitOffset(out, state, params, horizontal, vertical);
  vec3.transformQuat(out, out, state.orientation);
  return vec3.add(out, out, state.tracker.trackedPoint);
}

/** Camera forward from the axis values alone. `flatten` keeps it level with `referenceUp`. */
export function forward(out: Vec3, params: Input, flatten = false): Vec3 {
  const state = piece.stateOf(params);
  if (!flatten) orbitOffset(out, state, params, state.horizontal.value, state.vertical.value);
  if (!flatten && vec3.squaredLength(out) > 1e-12) vec3.normalize(out, vec3.negate(out, out));
  else {
    quat.setAxisAngle(scratchRotation, basis.up, -degreesToRadians(state.horizontal.value));
    vec3.transformQuat(out, basis.forward, scratchRotation);
  }
  return vec3.transformQuat(out, out, state.orientation);
}

/** The orbit's center for `target`: its position plus `targetOffset` in the binding frame. */
export function center(out: Vec3, params: Input, target: TargetPose): Vec3 {
  const state = piece.stateOf(params);
  inspectOrientation(scratchOrientation, state.tracker, params.bindingMode, target);
  return vec3.add(out, target.position, vec3.transformQuat(out, params.targetOffset, scratchOrientation));
}

function directionFrom(out: Vec3, params: Input, target: TargetPose, position: Vec3) {
  return vec3.subtract(out, position, center(out, params, target));
}

/**
 * The `horizontal` and `vertical` values that put the camera along world `direction` from the orbit's center, or `null`
 * for a zero direction. The next call reuses the returned pair.
 */
export function axesAlong(params: Input, target: TargetPose, direction: Vec3): [number, number] | null {
  const state = piece.stateOf(params);
  inspectOrientation(scratchOrientation, state.tracker, params.bindingMode, target);
  vec3.transformQuat(scratchDirection, direction, quat.conjugate(scratchInverse, scratchOrientation));
  const x = scratchDirection[0];
  const y = scratchDirection[1];
  const z = scratchDirection[2];
  if (x * x + y * y + z * z < 1e-12) return null;
  scratchAxes[0] = radiansToDegrees(Math.atan2(-x, z));
  const elevation = Math.atan2(y, Math.hypot(x, z));
  const range = state.vertical.range;
  if (params.orbitStyle !== 'threeRing') scratchAxes[1] = radiansToDegrees(elevation);
  else if (range) scratchAxes[1] = range[0] + closestOrbitPoint(state, params, elevation) * (range[1] - range[0]);
  else scratchAxes[1] = state.vertical.value;
  return scratchAxes;
}

function easeAxesTo(state: OrbitFollowState, axes: [number, number] | null, time: DampingConstant): void {
  if (!axes) return;
  inputAxis.easeTo(state.horizontal, axes[0], time);
  inputAxis.easeTo(state.vertical, axes[1], time);
}

/**
 * Moves `horizontal` and `vertical` toward `position`'s direction around the target, right away or eased with `time`.
 * `radial` keeps its value.
 */
export function setFromPosition(params: Input, target: TargetPose, position: Vec3, time: DampingConstant = 0): void {
  const state = piece.stateOf(params);
  const direction = directionFrom(scratchWorld, params, target, position);
  easeAxesTo(state, axesAlong(params, target, direction), time);
}

/** Moves `horizontal` and `vertical` so the camera looks along `rotation`'s forward at the target. */
export function setFromRotation(params: Input, target: TargetPose, rotation: Quat, time: DampingConstant = 0): void {
  const state = piece.stateOf(params);
  easeAxesTo(state, axesAlong(params, target, vec3.transformQuat(scratchWorld, basis.back, rotation)), time);
}

function primeAxes(state: OrbitFollowState, params: Input, target: TargetPose, position: Vec3): void {
  const axes = axesAlong(params, target, directionFrom(scratchWorld, params, target, position));
  if (!axes) return;
  inputAxis.setValue(state.horizontal, axes[0]);
  inputAxis.setValue(state.vertical, axes[1]);
}

function elevationError(state: OrbitFollowState, params: OrbitFollowParams, t: number, elevation: number): number {
  threeRing.point(scratchDirection, state.threeRing, params.orbits, params.splineCurvature, t);
  return Math.abs(Math.atan2(scratchDirection[1], scratchDirection[2]) - elevation);
}

/** Where between the bottom (`0`) and top (`1`) ring the direction from the target is closest to `elevation`. */
function closestOrbitPoint(state: OrbitFollowState, params: OrbitFollowParams, elevation: number): number {
  const samples = 32;
  let best = 0;
  let bestError = Infinity;
  for (let i = 0; i <= samples; i++) {
    const error = elevationError(state, params, i / samples, elevation);
    if (error < bestError) {
      bestError = error;
      best = i / samples;
    }
  }
  for (let step = 0.5 / samples; step > 1e-7; step /= 2) {
    const below = clamp(best - step, 0, 1);
    const above = clamp(best + step, 0, 1);
    const belowError = elevationError(state, params, below, elevation);
    const aboveError = elevationError(state, params, above, elevation);
    if (belowError < bestError && belowError <= aboveError) {
      best = below;
      bestError = belowError;
    } else if (aboveError < bestError) {
      best = above;
      bestError = aboveError;
    }
  }
  return best;
}

function updateBehind(state: OrbitFollowState, params: OrbitFollowParams, target: TargetPose): void {
  if (!target.hasRotation) return;
  tracker.referenceOrientation(scratchOrientation, state.tracker, params.bindingMode, target);
  vec3.transformQuat(scratchDirection, basis.forward, target.rotation);
  vec3.transformQuat(scratchDirection, scratchDirection, quat.conjugate(scratchInverse, scratchOrientation));
  const x = scratchDirection[0];
  const z = scratchDirection[2];
  if (x * x + z * z < 1e-12) return;
  state.behind = radiansToDegrees(Math.atan2(x, -z));
}

const horizontalCenter = (state: OrbitFollowState, params: OrbitFollowParams): number =>
  recentersBehindTarget(state, params) ? state.behind + state.horizontal.center : state.horizontal.center;

const isActive = (axis: InputAxisData): boolean => axis.held || axis.hadDelta;

// Counting as input restarts the axis' recentering wait.
function shareInput(axis: InputAxisData, other: InputAxisData, otherActive: boolean): void {
  if (otherActive && other.recentering.time === axis.recentering.time) axis.hadDelta = true;
}

/** Input on one axis restarts the recentering wait of every axis with the same `recentering.time`. */
function syncRecentering({ horizontal, vertical, radial }: OrbitFollowState): void {
  const h = isActive(horizontal);
  const v = isActive(vertical);
  const r = isActive(radial);
  shareInput(horizontal, vertical, v);
  shareInput(horizontal, radial, r);
  shareInput(vertical, horizontal, h);
  shareInput(vertical, radial, r);
  shareInput(radial, horizontal, h);
  shareInput(radial, vertical, v);
}

/** Take the rotation `lockToTargetOnAssign` holds from the target again, for when it switches to a different object. */
export function retarget(state: OrbitFollowState): void {
  state.tracker.assigned = false;
}

/**
 * Advances the axes and places `out` on the orbit around the target, in a scene whose up is `up`. A `null` target
 * leaves `out` as is. Returns `true` while an axis still has to move.
 */
export function update(
  out: CameraState,
  params: Input,
  target: TargetPose | null,
  dt: number,
  up: Vec3 = basis.up,
): boolean {
  const state = piece.stateOf(params);
  quat.identity(out.rotationDampingBypass);
  vec3.normalize(state.tracker.up, up);
  if (target && recentersBehindTarget(state, params)) updateBehind(state, params, target);
  if (isActive(state.horizontal) || isActive(state.vertical) || isActive(state.radial)) {
    inputAxis.stopEasing(state.horizontal);
    inputAxis.stopEasing(state.vertical);
    inputAxis.stopEasing(state.radial);
  }
  syncRecentering(state);
  const horizontalMoving = inputAxis.update(state.horizontal, dt, horizontalCenter(state, params));
  const verticalMoving = inputAxis.update(state.vertical, dt);
  const radialMoving = inputAxis.update(state.radial, dt);
  // The camera stays put without a target, so its radius waits too.
  if (!target) {
    // `forward` needs a radius before the first target too.
    if (!state.radiusDamper.hasUpdated) state.radiusDamper.value = params.radius;
    return horizontalMoving || verticalMoving || radialMoving;
  }
  const radius = damping.damp(state.radiusDamper, params.radius, state.radial.damping, dt).value;
  const moving = horizontalMoving || verticalMoving || radialMoving || radius !== params.radius;
  const from = positionStart.take(state);
  if (from) primeAxes(state, params, target, from);

  orbitOffset(scratchOffset, state, params, state.horizontal.value, state.vertical.value);

  const turned = state.tracker.hasPrevious && !vec3.exactEquals(state.tracker.previousOffset, scratchOffset);
  vec3.copy(scratchPreviousOffset, state.tracker.previousOffset);
  tracker.trackTarget(
    out.target,
    state.orientation,
    state.tracker,
    params,
    target,
    scratchOffset,
    params.targetOffset,
    dt,
  );
  vec3.add(out.position, out.target, vec3.transformQuat(scratchOffset, scratchOffset, state.orientation));
  out.hasTarget = true;
  vec3.transformQuat(out.referenceUp, basis.up, state.orientation);
  if (turned) {
    vec3.transformQuat(scratchPreviousOffset, scratchPreviousOffset, state.orientation);
    safeFromToRotation(out.rotationDampingBypass, scratchPreviousOffset, scratchOffset, out.referenceUp);
  }
  return moving;
}
