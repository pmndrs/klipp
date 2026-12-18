import { clamp, wrap } from 'math';

import { dampingProperty, dataSchema, objectSchema, selectSchema, standardSchema, vector } from '../dataSchema';
import { withDefaults } from '../params';

import * as damping from '../damping/damping';
import type { DamperState, DampingConstant } from '../damping/damping';

import { shortestWrappedDelta } from './shortestWrappedDelta';

export type InputAxisRecentering = {
  enabled: boolean;
  /** Seconds without input before recentering starts. */
  wait: number;
  /** Seconds to ease back to `center` once recentering starts. */
  time: number;
};

export type InputAxisAutoMove = {
  enabled: boolean;
  /** Change per second. Negative goes the other way. */
  speed: number;
  /** Seconds without input before it starts. */
  wait: number;
  /** Seconds to speed up to `speed`, and to slow to a stop at an end of `range`. */
  time: number;
};

/** An input axis's settings. */
export type InputAxisParams = {
  value: number;
  /** The value `recentering` returns to. */
  center: number;
  /** `[min, max]` limits, or `null` for none. */
  range: [number, number] | null;
  /** Loop around at the edges of `range` instead of stopping. */
  wrap: boolean;
  /** Return to `center` after a while without input. */
  recentering: InputAxisRecentering;
  /** Move on its own after a while without input, in place of `recentering`. */
  autoMove: InputAxisAutoMove;
  /** Response time to the input. */
  damping: DampingConstant;
  /** Maximum change per second. */
  maxSpeed: number;
  /** Whether to normalize a wrapped axis after it settles. */
  autoNormalize: boolean;
};

/** How a method moves a camera. */
export type EaseOptions = {
  /** `0` jumps there. Above it, the camera eases there with this response time, until input takes over. */
  damping?: DampingConstant;
};

/** Settings of an axis that starts at its `center`. `recentering` and `autoMove` fill in the fields left out. */
export type InputAxisSettings = Partial<Omit<InputAxisParams, 'value' | 'recentering' | 'autoMove'>> & {
  recentering?: Partial<InputAxisRecentering>;
  autoMove?: Partial<InputAxisAutoMove>;
};

/** Every setting from `settings`, or its default. */
export const createParams = ({
  recentering,
  autoMove,
  ...settings
}: InputAxisSettings & { value?: number } = {}): InputAxisParams => ({
  ...withDefaults<Omit<InputAxisParams, 'recentering' | 'autoMove'>>(
    { value: 0, center: 0, range: null, wrap: false, damping: 0, maxSpeed: Infinity, autoNormalize: false },
    settings,
  ),
  recentering: withDefaults({ enabled: false, wait: 1, time: 1 }, recentering),
  autoMove: withDefaults({ enabled: false, speed: 12, wait: 1, time: 1 }, autoMove),
});

/** An input axis as plain data: settings plus the state the functions below advance. */
export type InputAxisData = InputAxisParams & {
  /** Whether the input source is currently held. */
  held: boolean;
  /** Target the value eases toward. Internal. */
  rawValue: number;
  /** Seconds without input. Internal. */
  idleTime: number;
  /** Whether a delta arrived since the last update. Internal. */
  hadDelta: boolean;
  /** Input accumulated while waiting for an inherited value, before range clamping. Internal. */
  pendingDelta: number | null;
  /** Internal. */
  damper: DamperState;
  /** Whether a move from `easeTo` is under way. Internal. */
  easing: boolean;
  /** Where that move goes. Internal. */
  easeGoal: number;
  /** Damping of that move. Internal. */
  easeDamping: DampingConstant;
  /** Whether `triggerRecentering` started a recentering that hasn't finished. Internal. */
  recenterTriggered: boolean;
  /** Direction of `autoMove`, `1` or `-1`. Internal. */
  autoMoveDirection: number;
  /** How fast `autoMove` moves now, from `0` to `speed`. Internal. */
  autoMoveSpeed: number;
  /** Holds recentering and `autoMove` for the next update, like input but keeping `easeTo`. Internal. */
  holding: boolean;
};

/** A new axis as plain data, resting at its `value`. */
export function create(settings?: InputAxisSettings & { value?: number }): InputAxisData {
  const params = createParams(settings);
  const damper = damping.createState();
  // An axis has a value from the start, so its first update eases from it and does not snap.
  damping.start(damper);
  return {
    ...params,
    held: false,
    rawValue: params.value,
    idleTime: 0,
    hadDelta: false,
    pendingDelta: null,
    damper,
    easing: false,
    easeGoal: 0,
    easeDamping: 0,
    recenterTriggered: false,
    autoMoveDirection: 1,
    autoMoveSpeed: 0,
    holding: false,
  };
}

export const recenteringSchema = /* @__PURE__ */ dataSchema(() => createParams().recentering);
export const autoMoveSchema = /* @__PURE__ */ dataSchema(() => createParams().autoMove);
export const easeOptionsSchema = /* @__PURE__ */ standardSchema<EaseOptions>(() =>
  objectSchema({ damping: dampingProperty() }, []),
);

export const schema = /* @__PURE__ */ dataSchema(create, {
  range: (options) => ({ anyOf: [vector(options, 2), { type: 'null' }] }),
  damping: 'damping',
  maxSpeed: 'number',
  pendingDelta: () => ({ type: ['number', 'null'] }),
  easeDamping: 'damping',
});
export const paramsSchema = /* @__PURE__ */ selectSchema(schema, createParams);

export const settingsSchema = /* @__PURE__ */ standardSchema<InputAxisSettings>((options) => {
  const params = paramsSchema['~standard'].jsonSchema.output(options);
  const fields = params.properties as Record<string, Record<string, unknown>>;
  delete fields.value;
  fields.recentering.required = [];
  fields.autoMove.required = [];
  return objectSchema(fields, []);
});

const clampToRange = (axis: InputAxisData, value: number): number =>
  axis.range ? clamp(value, axis.range[0], axis.range[1]) : value;

/** Add an input delta to the axis target. */
export function applyDelta(axis: InputAxisData, delta: number): void {
  if (delta === 0) return;
  if (axis.pendingDelta !== null) axis.pendingDelta += delta;
  axis.rawValue = axis.wrap ? axis.rawValue + delta : clampToRange(axis, axis.rawValue + delta);
  axis.idleTime = 0;
  axis.hadDelta = true;
}

/** Jump straight to `value`, without easing and without counting as input. Stops a move from `easeTo`. */
export function setValue(axis: InputAxisData, value: number): void {
  const next = axis.wrap ? value : clampToRange(axis, value);
  axis.pendingDelta = null;
  axis.value = next;
  axis.rawValue = next;
  axis.damper.velocity = 0;
  axis.damper.previousDistance = 0;
  axis.autoMoveSpeed = 0;
  stopEasing(axis);
}

/**
 * Moves to `value` with `time` as damping, the short way around when the axis wraps: `0` jumps there. Input stops
 * it where it is, and recentering waits until after it.
 */
export function easeTo(axis: InputAxisData, value: number, time: DampingConstant): void {
  const goal = axis.wrap && axis.range ? axis.value + shortestWrappedDelta(axis.value, value, axis.range) : value;
  axis.idleTime = 0;
  if (damping.isInstant(time)) {
    setValue(axis, goal);
    return;
  }
  axis.recenterTriggered = false;
  axis.easing = true;
  axis.easeGoal = goal;
  axis.easeDamping = time;
  damping.start(axis.damper);
}

/** Recenters now, over `recentering.time`, also while recentering is off. Input stops it where it is. */
export function triggerRecentering(axis: InputAxisData): void {
  axis.easing = false;
  axis.recenterTriggered = true;
  damping.start(axis.damper);
}

/** Stops a move from `easeTo` or `triggerRecentering` where it is. */
export function stopEasing(axis: InputAxisData): void {
  axis.easing = false;
  axis.recenterTriggered = false;
}

/** Wrap `value` and `rawValue` back into `range`, and the goal of a move from `easeTo` with them. */
export function normalize(axis: InputAxisData): void {
  if (!axis.wrap || !axis.range) return;
  const [min, max] = axis.range;
  const before = axis.value;
  axis.value = wrap(axis.value, min, max);
  axis.rawValue = wrap(axis.rawValue, min, max);
  axis.easeGoal += axis.value - before;
}

/** Whether the axis still has to move: easing, recentering or `autoMove`. */
function isMoving(axis: InputAxisData, center: number): boolean {
  if (axis.easing || axis.recenterTriggered || axis.value !== axis.rawValue) return true;
  if (axis.held) return false;
  if (axis.autoMove.enabled) return axis.autoMove.speed !== 0;
  if (!axis.recentering.enabled) return false;
  const offCenter =
    axis.wrap && axis.range ? shortestWrappedDelta(axis.value, center, axis.range) : center - axis.value;
  return Math.abs(offCenter) > 1e-9;
}

/** Moves `rawValue` by `autoMove`, turning back at the ends of a range that doesn't wrap. */
function stepAutoMove(axis: InputAxisData, dt: number): void {
  const { speed, time } = axis.autoMove;
  const top = Math.abs(speed);
  if (top === 0) return;
  const range = axis.wrap ? null : axis.range;
  let raw = range ? clamp(axis.rawValue, range[0], range[1]) : axis.rawValue;
  let direction = axis.autoMoveDirection * Math.sign(speed);
  let ahead = range ? (direction > 0 ? range[1] - raw : raw - range[0]) : Infinity;
  if (range && ahead === 0) {
    axis.autoMoveDirection = -axis.autoMoveDirection;
    direction = -direction;
    ahead = range[1] - range[0];
  }
  // Speeds up over `time`, never faster than it can stop by the end.
  axis.autoMoveSpeed =
    time > 0 ? Math.min(axis.autoMoveSpeed + (top / time) * dt, top, Math.sqrt((2 * top * ahead) / time)) : top;
  const step = axis.autoMoveSpeed * dt;
  if (step > ahead) {
    axis.autoMoveDirection = -axis.autoMoveDirection;
    raw += direction * (2 * ahead - step);
  } else {
    raw += direction * step;
  }
  axis.rawValue = range ? clamp(raw, range[0], range[1]) : raw;
}

/** Advance the axis with damping, recentering toward `center` or `autoMove`. Returns `true` while it moves. */
export function update(axis: InputAxisData, dt: number, center = axis.center): boolean {
  const active = axis.held || axis.hadDelta;
  const holding = axis.holding;
  axis.hadDelta = false;
  axis.holding = false;
  if (active) stopEasing(axis);
  // A move holds recentering and autoMove, which wait again from where it ends.
  if (active || holding || axis.easing || axis.recenterTriggered) axis.idleTime = 0;
  else axis.idleTime += dt;
  const idle = !active && !holding && !axis.easing;
  // Recenter starts on the first idle frame, even when the wait is zero.
  const isRecentering =
    idle &&
    (axis.recenterTriggered ||
      (!axis.autoMove.enabled && axis.recentering.enabled && axis.idleTime >= axis.recentering.wait));
  if (idle && !isRecentering && axis.autoMove.enabled && axis.idleTime >= axis.autoMove.wait) {
    stepAutoMove(axis, dt);
  } else {
    axis.autoMoveSpeed = 0;
  }

  let dampTarget: number;
  let dampTime: DampingConstant;
  if (axis.easing) {
    dampTarget = axis.wrap ? axis.easeGoal : clampToRange(axis, axis.easeGoal);
    dampTime = axis.easeDamping;
  } else if (isRecentering) {
    dampTarget = axis.wrap && axis.range ? axis.value + shortestWrappedDelta(axis.value, center, axis.range) : center;
    dampTime = axis.recentering.time;
  } else {
    dampTarget = axis.rawValue;
    dampTime = axis.damping;
  }

  axis.damper.value = axis.value;
  const eased = damping.damp(axis.damper, dampTarget, dampTime, dt, axis.maxSpeed).value;
  axis.value = axis.wrap ? eased : clampToRange(axis, eased);

  if (axis.easing || isRecentering) axis.rawValue = axis.value;
  if (eased === dampTarget) stopEasing(axis);

  if (axis.autoNormalize && axis.value === axis.rawValue) normalize(axis);
  return isMoving(axis, center);
}

/** Reset damping so the next update snaps to the raw value. */
export function reset(axis: InputAxisData): void {
  damping.reset(axis.damper);
}
