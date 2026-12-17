import { clamp, lerp, repeat, vec3, type Quat, type Vec3 } from 'math';

import * as basis from '../basis';
import * as spline from '../spline';
import type { CameraState } from '../cameraState';
import { withDefaults } from '../params';
import type { Spline, SplinePositionUnits } from '../spline';

import * as damping from '../damping/damping';
import { BlendCurves, type Ease } from '../blend/BlendCurves';
import type { DampingConstant, DamperState } from '../damping/damping';

/** How a `duration` move repeats: not at all, from the start again, or back and forth. */
export type SplineDollyLoop = 'once' | 'loop' | 'pingPong';

/** Moves the camera along the path by itself, instead of by `position`. */
export type SplineAutomaticDolly =
  /** By `speed` positions per second, from `position` each time its camera becomes the active one. */
  | { method: 'fixedSpeed'; speed: number }
  /** From `from` to `to` in `duration` seconds, starting over each time its camera becomes the active one. */
  | { method: 'duration'; from: number; to: number; duration: number; curve?: Ease; loop?: SplineDollyLoop }
  /** To the point nearest the target, `positionOffset` further on. */
  | { method: 'nearestPointToTarget'; positionOffset?: number; searchResolution?: number; searchIteration?: number };

export type SplineDollyParams = {
  /** The path the camera rides, or `null` to leave the camera where it is. */
  spline: Spline | null;
  /**
   * Where on the path the camera heads, in `positionUnits`. Past the end of a closed path, it laps around. A
   * `fixedSpeed` dolly starts from it, and `duration` and `nearestPointToTarget` ignore it.
   */
  position: number;
  positionUnits: SplinePositionUnits;
  /** Offset from the path: x to the side, y up, z along it. */
  splineOffset: Vec3;
  /** Response time for travelling along the path. */
  damping: DampingConstant;
  /** Moves the camera by itself instead of by `position`, or `null` to leave it to `position`. */
  automaticDolly: SplineAutomaticDolly | null;
};

/** Every setting from `settings`, or its default. */
export const createParams = (settings?: Partial<SplineDollyParams>): SplineDollyParams =>
  withDefaults(
    {
      spline: null,
      position: 0,
      positionUnits: 'normalized',
      splineOffset: [0, 0, 0],
      damping: 0,
      automaticDolly: null,
    },
    settings,
  );

export type SplineDollyState = {
  /** Where on the path the camera heads this frame, in `positionUnits`: `position`, or the automatic dolly's. */
  position: number;
  /** Seconds since activation, and whole runs of a `duration` dolly since then. */
  elapsed: number;
  runs: number;
  /** Whether an automatic dolly starts over on the next update. */
  startOver: boolean;
  /** Distance along the path the camera stands at, after damping. */
  distance: number;
  damper: DamperState;
  primed: boolean;
};

export const createState = (): SplineDollyState => ({
  position: 0,
  elapsed: 0,
  runs: 0,
  startOver: false,
  distance: 0,
  damper: damping.createState(),
  primed: false,
});

const scratchLevel: Vec3 = [0, 0, 0];
const scratchForward: Vec3 = [0, 0, 0];
const scratchRight: Vec3 = [0, 0, 0];
const scratchPathUp: Vec3 = [0, 0, 0];
const scratchOffsetShift: Vec3 = [0, 0, 0];
const scratchFrame: Quat = [0, 0, 0, 1];

/**
 * Moves `out` along the path, damped, with the `y` of `splineOffset` toward `up`. Returns `true` while an automatic
 * dolly keeps moving it.
 */
export function update(
  out: CameraState,
  state: SplineDollyState,
  params: SplineDollyParams,
  targetPosition: Vec3 | null,
  dt: number,
  up: Vec3 = basis.up,
): boolean {
  const restart = state.startOver;
  if (restart) {
    state.elapsed = 0;
    state.runs = 0;
    state.startOver = false;
  } else {
    state.elapsed += dt;
  }
  const path = params.spline;
  if (!path || path.knots.length === 0) return false;

  const moving = advance(state, params, path, targetPosition, dt, restart);
  damping.damp(state.damper, travelDistance(path, state.position, params.positionUnits), params.damping, dt);
  state.distance = spline.standardize(path, state.damper.value, 'distance');

  spline.pointAt(out.position, path, state.distance);
  addOffset(out.position, path, state.distance, params.splineOffset, up);
  if (targetPosition) {
    vec3.copy(out.target, targetPosition);
    out.hasTarget = true;
  }
  return moving;
}

function advance(
  state: SplineDollyState,
  params: SplineDollyParams,
  path: Spline,
  targetPosition: Vec3 | null,
  dt: number,
  restart: boolean,
): boolean {
  const { automaticDolly: dolly, positionUnits: units } = params;
  if (dolly?.method === 'duration') {
    const { from, to, duration, curve = BlendCurves.linear, loop = 'once' } = dolly;
    if (!(duration > 0)) {
      state.position = to;
      return false;
    }
    const runs = state.elapsed / duration;
    const progress =
      loop === 'once' ? Math.min(runs, 1) : loop === 'loop' ? repeat(runs, 1) : 1 - Math.abs((runs % 2) - 1);
    // Starting a run over jumps back to `from`: the damped camera jumps with it instead of travelling back.
    if (loop === 'loop' && Math.floor(runs) > state.runs) {
      shift(
        state,
        (Math.floor(runs) - state.runs) * (travelDistance(path, from, units) - travelDistance(path, to, units)),
      );
    }
    state.runs = Math.floor(runs);
    state.position = lerp(from, to, curve(progress));
    return loop !== 'once' || runs < 1;
  }
  const max = spline.maxPosition(path, units);
  if (dolly?.method === 'nearestPointToTarget') {
    if (!targetPosition) return false;
    const { positionOffset = 0, searchResolution = 4, searchIteration = 2 } = dolly;
    const nearest = spline.nearest(path, targetPosition, searchResolution, searchIteration);
    const position = spline.fromDistance(path, nearest, units) + positionOffset;
    // The lap nearest to where the camera heads, so the target crossing the seam doesn't send it the long way round.
    state.position = path.closed && max > 0 ? position + Math.round((state.position - position) / max) * max : position;
    wrapAround(state, path, max);
    return false;
  }
  if (!dolly || restart) {
    state.position = params.position;
    return dolly !== null && dolly.speed !== 0;
  }

  state.position += dolly.speed * dt;
  if (path.closed) {
    wrapAround(state, path, max);
    return dolly.speed !== 0;
  }
  state.position = clamp(state.position, 0, max);
  return dolly.speed > 0 ? state.position < max : dolly.speed < 0 && state.position > 0;
}

/** Brings `state.position` back within one lap of a closed path, moving the damped camera along with it. */
function wrapAround(state: SplineDollyState, path: Spline, max: number): void {
  if (!path.closed || !(max > 0) || (state.position >= 0 && state.position < max)) return;
  const laps = Math.floor(state.position / max);
  state.position -= laps * max;
  shift(state, -laps * path.length);
}

/** Moves the damped camera by `distance` along with its target, so it keeps its lag. */
function shift(state: SplineDollyState, distance: number): void {
  if (state.damper.hasUpdated) state.damper.value += distance;
}

/** Distance to `position` without wrapping, so a closed path is travelled the way `position` changes. */
function travelDistance(path: Spline, position: number, units: SplinePositionUnits): number {
  if (!path.closed) return spline.toDistance(path, position, units);
  const max = spline.maxPosition(path, units);
  if (!(max > 0)) return 0;
  const laps = Math.floor(position / max);
  return spline.toDistance(path, position - laps * max, units) + laps * path.length;
}

/** Position in `units` at a distance from `travelDistance`, counting whole laps of a closed path. */
function travelPosition(path: Spline, distance: number, units: SplinePositionUnits): number {
  if (!path.closed || !(path.length > 0)) return spline.fromDistance(path, distance, units);
  const laps = Math.floor(distance / path.length);
  return spline.fromDistance(path, distance - laps * path.length, units) + laps * spline.maxPosition(path, units);
}

function addOffset(out: Vec3, path: Spline, distance: number, offset: Vec3, up: Vec3): void {
  if (offset[0] === 0 && offset[1] === 0 && offset[2] === 0) return;
  vec3.add(out, out, offsetAt(scratchOffsetShift, path, distance, offset, up));
}

/** A direction across `up`, for a path without a direction of its own or running along `up`. */
const across = (up: Vec3): Vec3 => vec3.transformQuat(scratchLevel, basis.back, basis.upFrame(scratchFrame, up));

/** `offset` at `distance` along `path` in world space: `x` to the side, `y` toward `up`, `z` along the path. */
export function offsetAt(out: Vec3, path: Spline, distance: number, offset: Vec3, up: Vec3): Vec3 {
  spline.tangentAt(scratchForward, path, distance);
  if (vec3.squaredLength(scratchForward) === 0) vec3.copy(scratchForward, across(up));
  vec3.cross(scratchRight, scratchForward, up);
  if (vec3.squaredLength(scratchRight) < 1e-12) vec3.cross(scratchRight, scratchForward, across(up));
  vec3.normalize(scratchRight, scratchRight);
  vec3.cross(scratchPathUp, scratchRight, scratchForward);
  vec3.scale(out, scratchRight, offset[0]);
  vec3.scaleAndAdd(out, out, scratchPathUp, offset[1]);
  return vec3.scaleAndAdd(out, out, scratchForward, offset[2]);
}

/** How far the damped camera still has to go to where it heads, in `positionUnits`; `0` once it's there. */
export function remaining(state: SplineDollyState, params: SplineDollyParams): number {
  const path = params.spline;
  if (!path || path.knots.length === 0 || !state.damper.hasUpdated) return 0;
  const units = params.positionUnits;
  const heading = travelPosition(path, travelDistance(path, state.position, units), units);
  return Math.abs(heading - travelPosition(path, state.damper.value, units));
}

/** Starts a `fixedSpeed` or `duration` dolly over, as it does each time its camera becomes the active one. */
export function startOver(state: SplineDollyState, params: SplineDollyParams): void {
  const method = params.automaticDolly?.method;
  if (method !== 'fixedSpeed' && method !== 'duration') return;
  state.startOver = true;
  if (!state.primed) damping.reset(state.damper);
}

/** Begin a new activation: the next `update` snaps onto the path and an automatic dolly starts over, unless `prime` came first. */
export function activate(state: SplineDollyState): void {
  if (state.primed) state.primed = false;
  else damping.reset(state.damper);
  state.startOver = true;
}

/** Start the next activation from the point of the path nearest to `position` instead of snapping. */
export function prime(state: SplineDollyState, params: SplineDollyParams, position: Vec3): void {
  const path = params.spline;
  if (!path) return;
  damping.start(state.damper);
  state.damper.value = state.distance = spline.nearest(path, position);
  // On a closed path the first glide goes the short way round to where the camera heads.
  const heading = startPosition(params);
  if (path.closed && heading !== null && path.length > 0) {
    const toward = travelDistance(path, heading, params.positionUnits);
    state.damper.value += Math.round((toward - state.damper.value) / path.length) * path.length;
  }
  state.primed = true;
}

/** Where the camera heads on its first frame, or `null` when that depends on its target. */
function startPosition({ automaticDolly, position }: SplineDollyParams): number | null {
  if (automaticDolly?.method === 'duration') return automaticDolly.from;
  if (automaticDolly?.method === 'nearestPointToTarget') return null;
  return position;
}
