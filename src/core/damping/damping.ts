import { clamp, quat, vec3, vec4, type Quat, type Vec3 } from 'math';
import { spring, type Spring } from 'math/time';

import { dampingProperty, dataSchema, standardSchema } from '../dataSchema';

/** Damping time, optionally asymmetric for widening and narrowing gaps. */
export type DampingConstant = number | { into: number; from: number };

export const constantSchema = /* @__PURE__ */ standardSchema<DampingConstant>(dampingProperty);

/** Damper memory: a math `Spring<number>` plus asymmetric damping and snap state. */
export type DamperState = Spring<number> & { previousDistance: number; hasUpdated: boolean };

export const createState = (value = 0): DamperState => ({
  value,
  velocity: 0,
  previousDistance: 0,
  hasUpdated: false,
});

export const stateSchema = /* @__PURE__ */ dataSchema(createState);

/** Whether `time` moves at once, with no damping. */
export const isInstant = (time: DampingConstant): boolean => typeof time === 'number' && time <= 0;

/** Gap below which `damp` snaps to its target. */
export const EPSILON = 1e-4;

/** Reset the state so the next call snaps to the target. */
export function reset(state: DamperState): void {
  state.velocity = 0;
  state.previousDistance = 0;
  state.hasUpdated = false;
}

/** Reset the state so the next call eases from `value` instead of snapping. */
export function start(state: DamperState): void {
  reset(state);
  state.hasUpdated = true;
}

/** Critically damped spring step with target snapping. Mutates and returns `state`. */
export function damp(
  state: DamperState,
  target: number,
  damping: DampingConstant,
  dt: number,
  maxSpeed: number | null = null,
  epsilon = EPSILON,
): DamperState {
  if (!state.hasUpdated) {
    state.hasUpdated = true;
    state.value = target;
    return state;
  }

  // A negative time step would amplify the response, and a NaN one would stick in the state.
  if (!(dt > 0)) dt = 0;

  const current = state.value;
  const distance = Math.abs(target - current);

  if (distance < epsilon) {
    state.velocity = 0;
    state.previousDistance = 0;
    state.value = target;
    return state;
  }

  const smoothTime =
    typeof damping === 'number' ? damping : distance > state.previousDistance ? damping.into : damping.from;
  state.previousDistance = distance;

  maxSpeed ??= Infinity;
  if (smoothTime <= 0 && dt > 0 && maxSpeed === Infinity) {
    state.value = target;
    state.velocity = 0;
    return state;
  }

  const time = Math.max(0.0001, smoothTime);

  const maxChange = maxSpeed * Math.max(time, dt);
  const change = clamp(current - target, -maxChange, maxChange);
  spring.damp(state, current - change, time, dt);

  // Snap instead of oscillating after an overshoot.
  if (target - current > 0 === state.value > target) {
    state.value = target;
    state.velocity = 0;
  }

  return state;
}

/** One damper per Cartesian component. */
export type Vector3DamperState = { x: DamperState; y: DamperState; z: DamperState };

export const createVector3State = (): Vector3DamperState => ({
  x: createState(),
  y: createState(),
  z: createState(),
});

export const vector3StateSchema = /* @__PURE__ */ dataSchema(createVector3State);

/** Reset all three component dampers. */
export function resetVector3(state: Vector3DamperState): void {
  reset(state.x);
  reset(state.y);
  reset(state.z);
}

/** Start all three component dampers. */
export function startVector3(state: Vector3DamperState): void {
  start(state.x);
  start(state.y);
  start(state.z);
}

const scratchGoal: Vec3 = [0, 0, 0];

/** Damps the components of `out` toward `target`, `maxSpeed` capping the length of the move. Mutates and returns `out`. */
export function dampVector3(
  out: Vec3,
  state: Vector3DamperState,
  target: Vec3,
  damping: DampingConstant,
  dt: number,
  maxSpeed: number | null = null,
): Vec3 {
  if (isInstant(damping)) return vec3.copy(out, target);

  let goal = target;
  maxSpeed ??= Infinity;
  if (maxSpeed !== Infinity && state.x.hasUpdated) {
    const time = Math.max(0.0001, typeof damping === 'number' ? damping : Math.min(damping.into, damping.from));
    const maxChange = maxSpeed * Math.max(time, dt);
    const gap = vec3.distance(out, target);
    if (gap > maxChange) goal = vec3.lerp(scratchGoal, out, target, maxChange / gap);
  }

  state.x.value = out[0];
  state.y.value = out[1];
  state.z.value = out[2];
  out[0] = damp(state.x, goal[0], damping, dt).value;
  out[1] = damp(state.y, goal[1], damping, dt).value;
  out[2] = damp(state.z, goal[2], damping, dt).value;
  return out;
}

const scratchOutInverse: Quat = [0, 0, 0, 1];
const scratchDelta: Quat = [0, 0, 0, 1];
const scratchAxis: Vec3 = [0, 0, 0];
const scratchStep: Quat = [0, 0, 0, 1];
/** The `w` of a rotation by 1e-5 rad, below which `dampQuaternion` snaps to its target. */
const convergedCos = Math.cos(5e-6);

/** Damps `out` toward `target` along the shortest angular delta, `maxSpeed` in radians/sec. Mutates and returns `out`. */
export function dampQuaternion(
  out: Quat,
  state: DamperState,
  target: Quat,
  damping: DampingConstant,
  dt: number,
  maxSpeed: number | null = null,
): Quat {
  if (isInstant(damping)) return vec4.copy(out, target);

  quat.conjugate(scratchOutInverse, out);
  quat.multiply(scratchDelta, target, scratchOutInverse);
  if (scratchDelta[3] < 0) vec4.negate(scratchDelta, scratchDelta);

  if (scratchDelta[3] > convergedCos) {
    state.value = 0;
    start(state);
    return vec4.copy(out, target);
  }

  const angle = quat.getAxisAngle(scratchAxis, scratchDelta);
  state.value = 0;
  const dampedAngle = damp(state, angle, damping, dt, maxSpeed).value;
  return quat.multiply(out, quat.setAxisAngle(scratchStep, scratchAxis, dampedAngle), out);
}
