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
import { definePiece, positionStart, type PositionStart } from '../piece';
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

const recentersBehindTarget = (store: OrbitFollow): boolean =>
  store.recenteringTarget === 'trackingTarget' &&
  ((store.horizontal.recentering.enabled && !store.horizontal.autoMove.enabled) || store.horizontal.recenterTriggered);

/** Whether `update` will read `target.rotation` this frame. */
export function needsTargetRotation(store: OrbitFollow): boolean {
  return tracker.needsTargetRotation(store.tracker, store.bindingMode) || recentersBehindTarget(store);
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
function orbitOffset(out: Vec3, store: OrbitFollow, horizontal: number, vertical: number) {
  const scale = Math.exp(store.radial.value);
  if (store.orbitStyle === 'threeRing') {
    const range = store.vertical.range;
    const t = range && range[1] > range[0] ? remapClamp(vertical, range[0], range[1], 0, 1) : 0.5;
    threeRing.point(out, store.threeRing, store.orbits, store.splineCurvature, t);
    vec3.scale(out, out, scale);
    quat.setAxisAngle(scratchRotation, basis.up, -degreesToRadians(horizontal));
  } else {
    // At a pole the horizontal angle no longer moves the camera, so the view could not turn with it.
    scratchEuler[0] = -degreesToRadians(clamp(vertical, -poleLimit, poleLimit));
    scratchEuler[1] = -degreesToRadians(horizontal);
    quat.fromEuler(scratchRotation, scratchEuler);
    vec3.set(out, 0, 0, store.radiusDamper.value * scale);
  }
  return vec3.transformQuat(out, out, scratchRotation);
}

/** Where the camera would be at these axis values, around the tracked point and in the frame of the last `update`. */
export function point(out: Vec3, store: OrbitFollow, horizontal: number, vertical: number): Vec3 {
  orbitOffset(out, store, horizontal, vertical);
  vec3.transformQuat(out, out, store.orientation);
  return vec3.add(out, out, store.tracker.trackedPoint);
}

/** Camera forward from the axis values alone. `flatten` keeps it level with `referenceUp`. */
export function forward(out: Vec3, store: OrbitFollow, flatten = false): Vec3 {
  if (!flatten) orbitOffset(out, store, store.horizontal.value, store.vertical.value);
  if (!flatten && vec3.squaredLength(out) > 1e-12) vec3.normalize(out, vec3.negate(out, out));
  else {
    quat.setAxisAngle(scratchRotation, basis.up, -degreesToRadians(store.horizontal.value));
    vec3.transformQuat(out, basis.forward, scratchRotation);
  }
  return vec3.transformQuat(out, out, store.orientation);
}

/** The orbit's center for `target`: its position plus `targetOffset` in the binding frame. */
export function center(out: Vec3, store: OrbitFollow, target: TargetPose): Vec3 {
  inspectOrientation(scratchOrientation, store.tracker, store.bindingMode, target);
  return vec3.add(out, target.position, vec3.transformQuat(out, store.targetOffset, scratchOrientation));
}

function directionFrom(out: Vec3, store: OrbitFollow, target: TargetPose, position: Vec3) {
  return vec3.subtract(out, position, center(out, store, target));
}

/**
 * The `horizontal` and `vertical` values that put the camera along world `direction` from the orbit's center, or `null`
 * for a zero direction. The next call reuses the returned pair.
 */
export function axesAlong(store: OrbitFollow, target: TargetPose, direction: Vec3): [number, number] | null {
  inspectOrientation(scratchOrientation, store.tracker, store.bindingMode, target);
  vec3.transformQuat(scratchDirection, direction, quat.conjugate(scratchInverse, scratchOrientation));
  const x = scratchDirection[0];
  const y = scratchDirection[1];
  const z = scratchDirection[2];
  if (x * x + y * y + z * z < 1e-12) return null;
  scratchAxes[0] = radiansToDegrees(Math.atan2(-x, z));
  const elevation = Math.atan2(y, Math.hypot(x, z));
  const range = store.vertical.range;
  if (store.orbitStyle !== 'threeRing') scratchAxes[1] = radiansToDegrees(elevation);
  else if (range) scratchAxes[1] = range[0] + closestOrbitPoint(store, elevation) * (range[1] - range[0]);
  else scratchAxes[1] = store.vertical.value;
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
export function setFromPosition(
  store: OrbitFollow,
  target: TargetPose,
  position: Vec3,
  time: DampingConstant = 0,
): void {
  const direction = directionFrom(scratchWorld, store, target, position);
  easeAxesTo(store, axesAlong(store, target, direction), time);
}

/** Moves `horizontal` and `vertical` so the camera looks along `rotation`'s forward at the target. */
export function setFromRotation(
  store: OrbitFollow,
  target: TargetPose,
  rotation: Quat,
  time: DampingConstant = 0,
): void {
  easeAxesTo(store, axesAlong(store, target, vec3.transformQuat(scratchWorld, basis.back, rotation)), time);
}

function primeAxes(store: OrbitFollow, target: TargetPose, position: Vec3): void {
  const axes = axesAlong(store, target, directionFrom(scratchWorld, store, target, position));
  if (!axes) return;
  inputAxis.setValue(store.horizontal, axes[0]);
  inputAxis.setValue(store.vertical, axes[1]);
}

function elevationError(store: OrbitFollow, t: number, elevation: number): number {
  threeRing.point(scratchDirection, store.threeRing, store.orbits, store.splineCurvature, t);
  return Math.abs(Math.atan2(scratchDirection[1], scratchDirection[2]) - elevation);
}

/** Where between the bottom (`0`) and top (`1`) ring the direction from the target is closest to `elevation`. */
function closestOrbitPoint(store: OrbitFollow, elevation: number): number {
  const samples = 32;
  let best = 0;
  let bestError = Infinity;
  for (let i = 0; i <= samples; i++) {
    const error = elevationError(store, i / samples, elevation);
    if (error < bestError) {
      bestError = error;
      best = i / samples;
    }
  }
  for (let step = 0.5 / samples; step > 1e-7; step /= 2) {
    const below = clamp(best - step, 0, 1);
    const above = clamp(best + step, 0, 1);
    const belowError = elevationError(store, below, elevation);
    const aboveError = elevationError(store, above, elevation);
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

function updateBehind(store: OrbitFollow, target: TargetPose): void {
  if (!target.hasRotation) return;
  tracker.referenceOrientation(scratchOrientation, store.tracker, store.bindingMode, target);
  vec3.transformQuat(scratchDirection, basis.forward, target.rotation);
  vec3.transformQuat(scratchDirection, scratchDirection, quat.conjugate(scratchInverse, scratchOrientation));
  const x = scratchDirection[0];
  const z = scratchDirection[2];
  if (x * x + z * z < 1e-12) return;
  store.behind = radiansToDegrees(Math.atan2(x, -z));
}

const horizontalCenter = (store: OrbitFollow): number =>
  recentersBehindTarget(store) ? store.behind + store.horizontal.center : store.horizontal.center;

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
  store: OrbitFollow,
  target: TargetPose | null,
  dt: number,
  up: Vec3 = basis.up,
): boolean {
  quat.identity(out.rotationDampingBypass);
  vec3.normalize(store.tracker.up, up);
  if (target && recentersBehindTarget(store)) updateBehind(store, target);
  if (isActive(store.horizontal) || isActive(store.vertical) || isActive(store.radial)) {
    inputAxis.stopEasing(store.horizontal);
    inputAxis.stopEasing(store.vertical);
    inputAxis.stopEasing(store.radial);
  }
  syncRecentering(store);
  const horizontalMoving = inputAxis.update(store.horizontal, dt, horizontalCenter(store));
  const verticalMoving = inputAxis.update(store.vertical, dt);
  const radialMoving = inputAxis.update(store.radial, dt);
  // The camera stays put without a target, so its radius waits too.
  if (!target) {
    // `forward` needs a radius before the first target too.
    if (!store.radiusDamper.hasUpdated) store.radiusDamper.value = store.radius;
    return horizontalMoving || verticalMoving || radialMoving;
  }
  const radius = damping.damp(store.radiusDamper, store.radius, store.radial.damping, dt).value;
  const moving = horizontalMoving || verticalMoving || radialMoving || radius !== store.radius;
  const from = positionStart.take(store);
  if (from) primeAxes(store, target, from);

  orbitOffset(scratchOffset, store, store.horizontal.value, store.vertical.value);

  const turned = store.tracker.hasPrevious && !vec3.exactEquals(store.tracker.previousOffset, scratchOffset);
  vec3.copy(scratchPreviousOffset, store.tracker.previousOffset);
  tracker.trackTarget(
    out.target,
    store.orientation,
    store.tracker,
    store,
    target,
    scratchOffset,
    store.targetOffset,
    dt,
  );
  vec3.add(out.position, out.target, vec3.transformQuat(scratchOffset, scratchOffset, store.orientation));
  out.hasTarget = true;
  vec3.transformQuat(out.referenceUp, basis.up, store.orientation);
  if (turned) {
    vec3.transformQuat(scratchPreviousOffset, scratchPreviousOffset, store.orientation);
    safeFromToRotation(out.rotationDampingBypass, scratchPreviousOffset, scratchOffset, out.referenceUp);
  }
  return moving;
}
