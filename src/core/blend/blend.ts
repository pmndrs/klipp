import { clamp, vec4, type Vec3 } from 'math';

import * as cameraState from '../cameraState';
import type { CameraState } from '../cameraState';

import * as damping from '../damping/damping';
import type { DamperState } from '../damping/damping';

import { BlendCurves, type Ease } from './BlendCurves';
import type { BlendDefinition, CustomBlend } from './BlendDefinition';
import { BlendHints } from './BlendHints';
import { createAngleContinuity, lerpCameraState, resetAngleContinuity, type AngleContinuity } from './lerpCameraState';

/** A camera a transition blends from, with its share of what it blends from. */
export type BlendSource<Name> = {
  /** The camera, or `null` once it went away and `lastState` stands in for it. */
  name: Name | null;
  weight: number;
  /** How fast `weight` changes, per second, carried from the transitions cut short and easing off. */
  velocity: number;
  lastState: CameraState;
  /** This source mixed into the ones before it. */
  mixed: CameraState;
  /** The hints and way round the target of the transition that brought it into the mix. */
  hints: BlendHints;
  angle: AngleContinuity;
};

/** A transition in flight from the mix of `sources` toward the live `toName` camera. */
export type BlendTransition<Name> = {
  active: boolean;
  /** The output when the transition started, blended from when none of `sources` is left. */
  from: CameraState;
  /** The cameras blended from, in the first `sourceCount` slots, in the order they joined the mix. */
  sources: BlendSource<Name>[];
  sourceCount: number;
  toName: Name | null;
  curve: keyof typeof BlendCurves | null;
  time: number;
  damping: number | undefined;
  maxSpeed: number | undefined;
  elapsed: number;
  progress: number;
  /** Share of `toName` in the output after the last `tick`. */
  weight: number;
  /** How fast `weight` changed over the last `tick`, per second. */
  speed: number;
  damper: DamperState;
  hints: BlendHints;
  /** The way round the target this transition turns, kept from frame to frame. */
  angle: AngleContinuity;
};

export type BlendState<Name> = {
  /** Camera currently settled in the output. */
  liveName: Name | null;
  /** Whether a real output has been produced at least once. */
  hasEverActivated: boolean;
  transition: BlendTransition<Name>;
  /** Reusable output, returned by `tick`. */
  output: CameraState;
};

export const create = <Name>(): BlendState<Name> => ({
  liveName: null,
  hasEverActivated: false,
  transition: {
    active: false,
    from: cameraState.create(),
    sources: [],
    sourceCount: 0,
    toName: null,
    curve: null,
    time: 0,
    damping: undefined,
    maxSpeed: undefined,
    elapsed: 0,
    progress: 0,
    weight: 0,
    speed: 0,
    damper: damping.createState(),
    hints: BlendHints.none,
    angle: createAngleContinuity(),
  },
  output: cameraState.create(),
});

/** Destination of the active transition, or `liveName` when settled. */
export const targetName = <Name>(state: BlendState<Name>): Name | null =>
  state.transition.active ? state.transition.toName : state.liveName;

/** Whether the output follows `name`: the camera it heads to or settled on, or one it blends from with a share. */
export function holds<Name>(state: BlendState<Name>, name: Name): boolean {
  const transition = state.transition;
  if (name === targetName(state)) return true;
  for (let i = 0; i < transition.sourceCount; i++) {
    if (transition.sources[i].name === name && transition.sources[i].weight > 0) return true;
  }
  return false;
}

function curveName(curve: Ease): keyof typeof BlendCurves | null {
  for (const key in BlendCurves) {
    const name = key as keyof typeof BlendCurves;
    if (BlendCurves[name] === curve) return name;
  }
  return null;
}

/**
 * Start a transition to `toName`, from the current output. The very first target is taken over at once
 * from `toState`, since there is nothing to blend from yet.
 */
export function setTarget<Name>(
  state: BlendState<Name>,
  toName: Name,
  toState: CameraState,
  definition: BlendDefinition,
  hints: BlendHints = BlendHints.none,
): void {
  if (toName === targetName(state)) return;

  if (!state.hasEverActivated) {
    state.hasEverActivated = true;
    state.liveName = toName;
    cameraState.copy(state.output, toState);
    return;
  }

  const transition = state.transition;
  mixSources(state);
  cameraState.copy(transition.from, state.output);
  transition.active = true;
  transition.toName = toName;
  transition.curve = definition.curve ? curveName(definition.curve) : null;
  transition.time = definition.time ?? 0;
  transition.damping = definition.damping;
  transition.maxSpeed = definition.maxSpeed;
  transition.elapsed = 0;
  transition.progress = 0;
  transition.weight = 0;
  transition.speed = 0;
  transition.hints = hints;
  resetAngleContinuity(transition.angle);
  if (definition.damping !== undefined) damping.start(transition.damper);
}

/** Makes the current output's mix of cameras the sources of the next transition. */
function mixSources<Name>(state: BlendState<Name>): void {
  const transition = state.transition;
  if (!transition.active) {
    // The blend target went away: its sources still make up the output.
    if (state.liveName === null) return;
    transition.sourceCount = 0;
    addSource(transition, state.liveName, 1, 0, BlendHints.none, null);
    return;
  }
  if (transition.sourceCount === 0) addSource(transition, null, 1, 0, BlendHints.none, null, transition.from);
  const t = transition.weight;
  const speed = transition.speed;
  let total = 0;
  for (let i = 0; i < transition.sourceCount; i++) total += transition.sources[i].weight;
  const scale = total > 0 ? 1 / total : 0;
  // Each share goes on changing as fast as it did in the output, so the shot keeps moving where it was going.
  for (let i = 0; i < transition.sourceCount; i++) {
    const source = transition.sources[i];
    const share = source.weight * scale;
    source.velocity = source.velocity * scale * (1 - t) - speed * share;
    source.weight = share * (1 - t);
  }
  if (transition.toName !== null) {
    addSource(transition, transition.toName, t, speed, transition.hints, transition.angle);
  }
}

/** Adds a last source of `name` with the transition it comes from, so the mix goes on blending it the way it was. */
function addSource<Name>(
  transition: BlendTransition<Name>,
  name: Name | null,
  weight: number,
  velocity: number,
  hints: BlendHints,
  angle: AngleContinuity | null,
  lastState?: CameraState,
): void {
  const sources = transition.sources;
  // Grows only past the most sources ever mixed at once; later transitions reuse the slots.
  if (transition.sourceCount === sources.length) sources.push(createSource());
  const source = sources[transition.sourceCount++];
  source.name = name;
  source.weight = weight;
  source.velocity = velocity;
  source.hints = hints;
  if (lastState) cameraState.copy(source.lastState, lastState);
  if (angle) {
    source.angle.delta = angle.delta;
    vec4.copy(source.angle.turn, angle.turn);
  } else {
    resetAngleContinuity(source.angle);
  }
}

const createSource = <Name>(): BlendSource<Name> => ({
  name: null,
  weight: 0,
  velocity: 0,
  lastState: cameraState.create(),
  mixed: cameraState.create(),
  hints: BlendHints.none,
  angle: createAngleContinuity(),
});

/** Removes the source at `index`, keeping the order of the others and the slot for later. */
function removeSource<Name>(transition: BlendTransition<Name>, index: number): void {
  const sources = transition.sources;
  const removed = sources[index];
  const last = --transition.sourceCount;
  for (let i = index; i < last; i++) sources[i] = sources[i + 1];
  sources[last] = removed;
}

/** Share of `name` in the output, from `0` to `1`. */
export function weightOf<Name>(state: BlendState<Name>, name: Name): number {
  const transition = state.transition;
  if (!transition.active && state.liveName === name) return 1;
  // Once the blend target went away, its sources make up the whole output.
  const t = transition.active ? transition.weight : 0;
  let weight = transition.toName === name ? t : 0;
  for (let i = 0; i < transition.sourceCount; i++) {
    if (transition.sources[i].name === name) weight += transition.sources[i].weight * (1 - t);
  }
  return weight;
}

/**
 * Drop a camera that went away, keeping the current output. A blend from it finishes from `lastState`, its state, and
 * so does a blend to it when a new target is set before the next `tick`.
 */
export function forget<Name>(state: BlendState<Name>, name: Name, lastState?: CameraState): void {
  const transition = state.transition;
  for (let i = transition.sourceCount - 1; i >= 0; i--) {
    const source = transition.sources[i];
    if (source.name !== name) continue;
    if (lastState) {
      source.name = null;
      cameraState.copy(source.lastState, lastState);
    } else {
      removeSource(transition, i);
    }
  }
  if (transition.active && transition.toName === name) {
    if (lastState) {
      mixSources(state);
      const source = transition.sources[transition.sourceCount - 1];
      source.name = null;
      cameraState.copy(source.lastState, lastState);
    } else {
      transition.sourceCount = 0;
    }
    transition.active = false;
    transition.toName = null;
    state.liveName = null;
  } else if (state.liveName === name) {
    state.liveName = null;
  }
}

type Cameras<Name> = ((name: Name) => CameraState | undefined) | ReadonlyMap<Name, { state: CameraState }>;

const stateOf = <Name>(cameras: Cameras<Name>, name: Name) =>
  typeof cameras === 'function' ? cameras(name) : cameras.get(name)?.state;

/** Share of the target at `t` of the blend's time, up from its share at `lastT`. */
function easedShare<Name>(transition: BlendTransition<Name>, lastT: number, t: number, customCurve?: Ease): number {
  const { curve, weight } = transition;
  if (curve !== null) return BlendCurves[curve](t);
  if (customCurve && (lastT === 0 || Math.abs(customCurve(lastT) - weight) < 1e-4)) return customCurve(t);
  // Without the curve it started with, the blend covers what is left along `easeInOut`.
  const left = (1 - t) / (1 - lastT);
  return 1 - (1 - weight) * left * left * ((1 + 2 * t) / (1 + 2 * lastT));
}

/** Advance the transition. Pass the same custom curve on each tick. Blend hints arc around `up`. */
export function tick<Name>(
  state: BlendState<Name>,
  dt: number,
  cameras: Cameras<Name>,
  up?: Vec3,
  customCurve?: Ease,
): CameraState {
  const transition = state.transition;
  const target = targetName(state);
  const targetState = target !== null ? stateOf(cameras, target) : undefined;
  if (transition.active && targetState) {
    easeSources(transition, dt);
    freezeOldest(transition, cameras, up);
    const from = mixedSources(transition, cameras, up);
    let t: number;
    let done: boolean;
    if (transition.damping !== undefined) {
      transition.damper.value = transition.progress;
      transition.progress = damping.damp(transition.damper, 1, transition.damping, dt, transition.maxSpeed).value;
      t = transition.progress;
      done = t >= 1;
    } else {
      const lastT = transition.elapsed / transition.time;
      transition.elapsed += dt;
      const rawT = transition.time <= 0 ? 1 : clamp(transition.elapsed / transition.time, 0, 1);
      done = rawT >= 1;
      t = done ? 1 : easedShare(transition, lastT, rawT, customCurve);
    }

    if (dt > 0) transition.speed = (t - transition.weight) / dt;
    transition.weight = t;
    lerpCameraState(state.output, from, targetState, t, transition.hints, transition.angle, up);

    if (done) {
      state.liveName = transition.toName;
      transition.active = false;
      transition.toName = null;
      transition.sourceCount = 0;
    }
  } else if (!transition.active) {
    // The sources may move on while the output stands still, so the next blend starts from the output.
    transition.sourceCount = 0;
    if (state.liveName !== null && targetState) cameraState.copy(state.output, targetState);
  }

  return state.output;
}

/**
 * The state `transition` blends from: each source mixed into the ones before it by its share, the way the
 * transition that brought it in blended, so a transition cut short goes on as it was.
 */
function mixedSources<Name>(
  transition: BlendTransition<Name>,
  cameras: Cameras<Name>,
  up: Vec3 | undefined,
): CameraState {
  let mixed: CameraState | undefined;
  let total = 0;
  for (let i = 0; i < transition.sourceCount; i++) {
    const source = transition.sources[i];
    const sourceState = stateOfSource(source, cameras);
    if (!sourceState) continue;
    total += source.weight;
    if (!mixed) {
      mixed = sourceState;
      continue;
    }
    const share = total > 0 ? source.weight / total : 0;
    mixed = lerpCameraState(source.mixed, mixed, sourceState, share, source.hints, source.angle, up);
  }
  return mixed ?? transition.from;
}

const stateOfSource = <Name>(source: BlendSource<Name>, cameras: Cameras<Name>) =>
  source.name !== null ? stateOf(cameras, source.name) : source.lastState;

/**
 * Moves the shares of the sources on as fast as they changed, easing off. A source keeps its place at no share, so the
 * mix goes on blending the others the way it was.
 */
function easeSources<Name>(transition: BlendTransition<Name>, dt: number): void {
  // As the spring of a damped blend slows down; a timed blend settles like one damped by half its time.
  const easeTime = transition.damping !== undefined ? transition.damping / 2 : transition.time / 4;
  const decay = easeTime > 0 ? Math.exp(-dt / easeTime) : 0;
  let total = 0;
  for (let i = 0; i < transition.sourceCount; i++) {
    const source = transition.sources[i];
    if (source.velocity !== 0) {
      source.weight += source.velocity * easeTime * (1 - decay);
      source.velocity *= decay;
      if (source.weight < 0) source.weight = source.velocity = 0;
    }
    total += source.weight;
  }
  if (total > 0) for (let i = 0; i < transition.sourceCount; i++) transition.sources[i].weight /= total;
}

/** The most sources mixed live each frame, which bounds the cost of a long chain of blends cut short. */
const liveSourceLimit = 4;

/** Below this share together, the oldest sources add next to nothing to the shot. */
const negligibleShare = 1e-3;

/** Whether the two oldest sources add next to nothing to the shot, and only less from now on. */
function easedOut<Name>(transition: BlendTransition<Name>): boolean {
  const first = transition.sources[0];
  const second = transition.sources[1];
  return first.weight + second.weight < negligibleShare && first.velocity <= 0 && second.velocity <= 0;
}

/**
 * Freezes the oldest sources together, as they look now, while there are more than `liveSourceLimit` or they ease
 * out. The frozen sources mix into the shot as they did, so it stays in place.
 */
function freezeOldest<Name>(transition: BlendTransition<Name>, cameras: Cameras<Name>, up: Vec3 | undefined): void {
  const sources = transition.sources;
  while (transition.sourceCount > liveSourceLimit || (transition.sourceCount > 2 && easedOut(transition))) {
    const first = sources[0];
    const second = sources[1];
    const firstState = stateOfSource(first, cameras);
    const secondState = stateOfSource(second, cameras);
    if (!firstState || !secondState) {
      removeSource(transition, firstState ? 1 : 0);
      continue;
    }
    const total = first.weight + second.weight;
    const weight = total > 0 ? second.weight / total : 1;
    lerpCameraState(second.mixed, firstState, secondState, weight, second.hints, second.angle, up);
    cameraState.copy(second.lastState, second.mixed);
    second.name = null;
    second.weight += first.weight;
    second.velocity += first.velocity;
    removeSource(transition, 0);
  }
}

/** Whether `definition` switches at once. */
export const isCut = (definition: BlendDefinition): boolean =>
  definition.damping === undefined && !(definition.time > 0);

/** Resolves the most specific custom blend for a transition. */
export function resolveDefinition(
  customBlends: CustomBlend[],
  from: string | null,
  to: string,
  defaultBlend: BlendDefinition,
): BlendDefinition {
  let best: CustomBlend | null = null;
  let bestSpecificity = -1;

  for (const entry of customBlends) {
    if (entry.to !== undefined && entry.to !== to) continue;
    if (entry.from !== undefined && entry.from !== from) continue;

    const specificity = (entry.to !== undefined ? 2 : 0) + (entry.from !== undefined ? 1 : 0);
    if (specificity > bestSpecificity) {
      best = entry;
      bestSpecificity = specificity;
    }
  }

  return best ? best.blend : defaultBlend;
}
