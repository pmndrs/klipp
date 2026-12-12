import { clamp, type Vec3 } from 'math';

import * as cameraState from '../cameraState';
import type { CameraState } from '../cameraState';

import * as damping from '../damping/damping';
import type { DamperState } from '../damping/damping';

import type { BlendDefinition, CustomBlend } from './BlendDefinition';
import { BlendHints } from './BlendHints';
import type { AngleContinuity } from './lerpCameraState';

/** A camera a transition blends from, with its share of what it blends from. */
export type BlendSource<Name> = {
  /** The camera, or `null` once it went away and `lastState` stands in for it. */
  name: Name | null;
  weight: number;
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
  definition: BlendDefinition | null;
  elapsed: number;
  progress: number;
  /** Share of `toName` in the output after the last `tick`. */
  weight: number;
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
    definition: null,
    elapsed: 0,
    progress: 0,
    weight: 0,
    damper: damping.createState(),
    hints: BlendHints.none,
    angle: { delta: NaN },
  },
  output: cameraState.create(),
});

/** Destination of the active transition, or `liveName` when settled. */
export const targetName = <Name>(state: BlendState<Name>): Name | null =>
  state.transition.active ? state.transition.toName : state.liveName;

/** Whether the output follows `name`: the camera it heads to or settled on, or one it blends from. */
export function holds<Name>(state: BlendState<Name>, name: Name): boolean {
  const transition = state.transition;
  if (!transition.active) return name === state.liveName;
  if (name === transition.toName) return true;
  for (let i = 0; i < transition.sourceCount; i++) {
    if (transition.sources[i].name === name) return true;
  }
  return false;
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
  cameraState.copy(transition.from, state.output);
  mixSources(state);
  transition.active = true;
  transition.toName = toName;
  transition.definition = definition;
  transition.elapsed = 0;
  transition.progress = 0;
  transition.weight = 0;
  transition.hints = hints;
  transition.angle.delta = NaN;
  if (definition.damping !== undefined) damping.start(transition.damper);
}

const negligibleWeight = 1e-4;

/** Makes the current output's mix of cameras the sources of the next transition. */
function mixSources<Name>(state: BlendState<Name>): void {
  const transition = state.transition;
  if (!transition.active) {
    transition.sourceCount = 0;
    if (state.liveName !== null) addSource(transition, state.liveName, 1, BlendHints.none, NaN);
    return;
  }
  const t = transition.weight;
  for (let i = 0; i < transition.sourceCount; i++) transition.sources[i].weight *= 1 - t;
  if (transition.toName !== null) {
    addSource(transition, transition.toName, t, transition.hints, transition.angle.delta);
  }
  for (let i = transition.sourceCount - 1; i >= 0; i--) {
    if (transition.sources[i].weight < negligibleWeight) removeSource(transition, i);
  }
}

/** Adds `weight` to the source of `name`, or a new last source with the transition it comes from. */
function addSource<Name>(
  transition: BlendTransition<Name>,
  name: Name,
  weight: number,
  hints: BlendHints,
  angle: number,
): void {
  const sources = transition.sources;
  for (let i = 0; i < transition.sourceCount; i++) {
    if (sources[i].name === name) {
      sources[i].weight += weight;
      return;
    }
  }
  // Grows only past the most cameras ever mixed at once; later transitions reuse the slots.
  if (transition.sourceCount === sources.length) sources.push(createSource());
  const source = sources[transition.sourceCount++];
  source.name = name;
  source.weight = weight;
  source.hints = hints;
  source.angle.delta = angle;
}

const createSource = <Name>(): BlendSource<Name> => ({
  name: null,
  weight: 0,
  lastState: cameraState.create(),
  mixed: cameraState.create(),
  hints: BlendHints.none,
  angle: { delta: NaN },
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
  if (!transition.active) return state.liveName === name ? 1 : 0;
  const t = transition.weight;
  let weight = transition.toName === name ? t : 0;
  for (let i = 0; i < transition.sourceCount; i++) {
    if (transition.sources[i].name === name) weight += transition.sources[i].weight * (1 - t);
  }
  return weight;
}

/** Drop a camera that went away, keeping the current output. A blend from it finishes from `lastState`, its state. */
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
    transition.active = false;
    transition.toName = null;
    state.liveName = null;
  } else if (state.liveName === name) {
    state.liveName = null;
  }
}

/** Advance the transition and composite the output from each camera's state, by name. Blend hints arc around `up`. */
export function tick<Name>(
  state: BlendState<Name>,
  dt: number,
  stateOf: (name: Name) => CameraState | undefined,
  up?: Vec3,
): CameraState {
  const transition = state.transition;
  const target = targetName(state);
  const targetState = target !== null ? stateOf(target) : undefined;
  if (transition.active && targetState) {
    if (transition.sourceCount > liveSourceLimit) freezeOldest(transition, stateOf, up);
    const from = mixedSources(transition, stateOf, up);
    const definition = transition.definition!;
    let t: number;
    let done: boolean;
    if (definition.damping !== undefined) {
      transition.damper.value = transition.progress;
      transition.progress = damping.damp(transition.damper, 1, definition.damping, dt, definition.maxSpeed).value;
      t = transition.progress;
      done = t >= 1;
    } else {
      transition.elapsed += dt;
      const rawT = definition.time <= 0 ? 1 : clamp(transition.elapsed / definition.time, 0, 1);
      done = rawT >= 1;
      t = done ? 1 : definition.curve(rawT);
    }

    transition.weight = t;
    cameraState.lerp(state.output, from, targetState, t, transition.hints, transition.angle, up);

    if (done) {
      state.liveName = transition.toName;
      transition.active = false;
      transition.toName = null;
      transition.sourceCount = 0;
    }
  } else if (state.liveName !== null && targetState) {
    cameraState.copy(state.output, targetState);
  }

  return state.output;
}

/**
 * The state `transition` blends from: each source mixed into the ones before it by its share, the way the
 * transition that brought it in blended, so a transition cut short goes on as it was.
 */
function mixedSources<Name>(
  transition: BlendTransition<Name>,
  stateOf: (name: Name) => CameraState | undefined,
  up: Vec3 | undefined,
): CameraState {
  let mixed: CameraState | undefined;
  let total = 0;
  for (let i = 0; i < transition.sourceCount; i++) {
    const source = transition.sources[i];
    const sourceState = stateOfSource(source, stateOf);
    if (!sourceState) continue;
    total += source.weight;
    if (!mixed) {
      mixed = sourceState;
      continue;
    }
    mixed = cameraState.lerp(source.mixed, mixed, sourceState, source.weight / total, source.hints, source.angle, up);
  }
  return mixed ?? transition.from;
}

const stateOfSource = <Name>(source: BlendSource<Name>, stateOf: (name: Name) => CameraState | undefined) =>
  source.name !== null ? stateOf(source.name) : source.lastState;

/** The most sources mixed live each frame, which bounds the cost of a long chain of blends cut short. */
const liveSourceLimit = 3;

/** Freezes the oldest sources together, as they look now, until no more than `liveSourceLimit` are left. */
function freezeOldest<Name>(
  transition: BlendTransition<Name>,
  stateOf: (name: Name) => CameraState | undefined,
  up: Vec3 | undefined,
): void {
  const sources = transition.sources;
  while (transition.sourceCount > liveSourceLimit) {
    const first = sources[0];
    const second = sources[1];
    const firstState = stateOfSource(first, stateOf);
    const secondState = stateOfSource(second, stateOf);
    if (!firstState || !secondState) {
      removeSource(transition, firstState ? 1 : 0);
      continue;
    }
    const weight = second.weight / (first.weight + second.weight);
    cameraState.lerp(second.mixed, firstState, secondState, weight, second.hints, second.angle, up);
    cameraState.copy(second.lastState, second.mixed);
    second.name = null;
    second.weight += first.weight;
    removeSource(transition, 0);
  }
}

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
