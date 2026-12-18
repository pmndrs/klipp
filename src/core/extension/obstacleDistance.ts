import * as damping from '../damping/damping';
import type { DamperState, DampingConstant } from '../damping/damping';

/** The camera's distance from its target as obstacles shorten it, held and damped from frame to frame. */
export type ObstacleDistanceState = {
  /** How far the camera was moved toward its target this frame. */
  displacement: number;
  /** Distance from the target to the camera this frame, once moved. */
  distance: number;
  /** The nearest distance obstacles moved the camera to within the last `smoothingTime`. */
  heldDistance: number;
  /** Seconds since `heldDistance` was set, or `null` before the first hold. */
  heldTime: number | null;
  damper: DamperState;
  hasPrevious: boolean;
};

export const createState = (): ObstacleDistanceState => ({
  displacement: 0,
  distance: 0,
  heldDistance: 0,
  heldTime: null,
  damper: damping.createState(),
  hasPrevious: false,
});

/** Forgets the last frames, so the next one starts undamped. */
export function reset(state: ObstacleDistanceState): void {
  state.hasPrevious = false;
  state.heldTime = null;
  state.displacement = 0;
  damping.reset(state.damper);
}

/**
 * Moves `state.distance` from the Body's `distance` toward `goal`, holding the nearest goal for `smoothingTime`, with
 * `toward` while obstacles push the camera nearer and `back` on the way out. Returns `true` while it still moves.
 */
export function update(
  state: ObstacleDistanceState,
  distance: number,
  goal: number,
  smoothingTime: number,
  toward: DampingConstant,
  back: DampingConstant,
  dt: number,
): boolean {
  if (goal < distance && (state.heldTime === null || state.heldTime >= smoothingTime || goal < state.heldDistance)) {
    state.heldDistance = goal;
    state.heldTime = 0;
  }
  const holding = state.heldTime !== null && state.heldTime < smoothingTime && state.heldDistance < goal;
  if (holding) goal = state.heldDistance;
  if (state.heldTime !== null) state.heldTime += dt;

  const displacement = distance - goal;
  const time = displacement > state.displacement ? toward : back;
  let next = goal;
  if (state.hasPrevious && (displacement > 0 || state.displacement > 0) && !damping.isInstant(time)) {
    const { damper } = state;
    // From last frame's distance or the Body's less last frame's move, whichever is nearer the goal, so the
    // Body's own moves pass undamped.
    const kept = state.distance;
    const followed = distance - state.displacement;
    if (!damper.hasUpdated) damping.start(damper);
    damper.value = Math.abs(goal - kept) < Math.abs(goal - followed) ? kept : followed;
    // Speed gathered toward an earlier goal never carries the camera away from this one.
    if ((goal - damper.value) * damper.velocity < 0) damper.velocity = 0;
    next = Math.min(damping.damp(damper, goal, time, dt).value, distance);
  } else {
    damping.reset(state.damper);
  }

  state.displacement = distance - next;
  state.distance = next;
  state.hasPrevious = true;
  return next !== goal || holding;
}
