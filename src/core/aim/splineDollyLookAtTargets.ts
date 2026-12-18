import { clamp, deltaAngle, lerp, quat, smoothstep, vec3, type Quat, type Vec3 } from 'math';

import * as spline from '../spline';
import type { CameraState } from '../cameraState';
import { dataSchema, list, objectSchema, selectSchema, standardSchema, vector } from '../dataSchema';
import { definePiece } from '../piece';
import type { Spline, SplinePositionUnits } from '../spline';

import { lookRotation } from './lookRotation';

/** A point to look at once the camera reaches `position` on the dolly's path, in the dolly's `positionUnits`. */
export type SplineDollyLookAtTarget<T = Vec3> = { position: number; lookAt: T };

export type SplineDollyLookAtTargetsParams<T = Vec3> = {
  /** Points to look at along the path. Without any, the camera looks the way the path runs. */
  targets: SplineDollyLookAtTarget<T>[];
  /**
   * How long the view stays on each target: `0` turns at an even pace, `1` holds it for the first and last third
   * of the way between targets.
   */
  easing: number;
};

/** Every setting from `settings`, or its default. */
export const createParams = <T = Vec3>(
  settings?: Partial<SplineDollyLookAtTargetsParams<NoInfer<T>>>,
): SplineDollyLookAtTargetsParams<T> => ({
  targets: settings?.targets ?? [],
  easing: settings?.easing ?? 0,
});

export type SplineDollyLookAtTargetsState = {
  /** The point looked at in the last update. */
  lookAt: Vec3;
  /** The targets the view last turned between, by index, and how far round it turned from one to the other. */
  behind: number;
  ahead: number;
  pan: number | null;
};

export type SplineDollyLookAtTargets = SplineDollyLookAtTargetsParams & SplineDollyLookAtTargetsState;
const piece = /* @__PURE__ */ definePiece<SplineDollyLookAtTargetsParams, SplineDollyLookAtTargetsState>(
  createParams,
  () => ({
    lookAt: [0, 0, 0],
    behind: -1,
    ahead: -1,
    pan: null,
  }),
);
export const { create, createState, reset, start, stop } = piece;
export const targetSchema = /* @__PURE__ */ standardSchema<SplineDollyLookAtTarget>((options) =>
  objectSchema({ position: { type: 'number' }, lookAt: vector(options, 3) }),
);
export const schema = /* @__PURE__ */ dataSchema(create, {
  pan: 'nullableNumber',
  targets: list(targetSchema),
});
export const paramsSchema = /* @__PURE__ */ selectSchema(schema, createParams);
export const stateSchema = /* @__PURE__ */ selectSchema(schema, createState);

const scratchTangent: Vec3 = [0, 0, 0];
const scratchFromDirection: Vec3 = [0, 0, 0];
const scratchToDirection: Vec3 = [0, 0, 0];
const scratchDirection: Vec3 = [0, 0, 0];
const scratchFlatFrom: Vec3 = [0, 0, 0];
const scratchFlatTo: Vec3 = [0, 0, 0];
const scratchPan: Quat = [0, 0, 0, 1];

/** The share of the way between two targets the view holds on each of them, at full `easing`. */
const holdShare = 1 / 3;

/** Rotates `out` toward the targets around `distance` along `path`, or along the path without any. */
export function update(
  out: CameraState,
  store: SplineDollyLookAtTargets,
  path: Spline,
  units: SplinePositionUnits,
  distance: number,
): void {
  if (path.knots.length === 0) return;
  if (store.targets.length === 0) {
    out.hasLookAtTarget = false;
    spline.tangentAt(scratchTangent, path, distance);
    if (vec3.squaredLength(scratchTangent) === 0) return;
    vec3.add(store.lookAt, out.position, scratchTangent);
    lookRotation(out.quaternion, out.position, store.lookAt, out.referenceUp, out.quaternion);
    return;
  }
  lookPoint(store, out, store, path, units, distance);
  lookRotation(out.quaternion, out.position, store.lookAt, out.referenceUp, out.quaternion);
  vec3.copy(out.lookAtTarget, store.lookAt);
  out.hasLookAtTarget = true;
}

/** Writes the point to look at between the targets just behind and just ahead of `distance`, eased by `easing`. */
function lookPoint(
  state: SplineDollyLookAtTargetsState,
  camera: CameraState,
  { targets, easing }: SplineDollyLookAtTargetsParams,
  path: Spline,
  units: SplinePositionUnits,
  distance: number,
): void {
  let behind = -1;
  let ahead = -1;
  let first = 0;
  let last = 0;
  let behindDistance = -Infinity;
  let aheadDistance = Infinity;
  let firstDistance = Infinity;
  let lastDistance = -Infinity;
  for (let i = 0; i < targets.length; i++) {
    const at = spline.toDistance(path, targets[i].position, units);
    if (at <= distance && at > behindDistance) {
      behind = i;
      behindDistance = at;
    }
    if (at > distance && at < aheadDistance) {
      ahead = i;
      aheadDistance = at;
    }
    if (at < firstDistance) {
      first = i;
      firstDistance = at;
    }
    if (at > lastDistance) {
      last = i;
      lastDistance = at;
    }
  }
  // On a closed path the targets go round: before the first one comes the last, after the last one the first.
  if (path.closed) {
    if (behind < 0) {
      behind = last;
      behindDistance = lastDistance - path.length;
    }
    if (ahead < 0) {
      ahead = first;
      aheadDistance = firstDistance + path.length;
    }
  }
  // Turning between another pair of targets starts the way round over.
  if (behind !== state.behind || ahead !== state.ahead) {
    state.behind = behind;
    state.ahead = ahead;
    state.pan = null;
  }
  if (behind < 0 || ahead < 0 || behind === ahead) {
    vec3.copy(state.lookAt, targets[behind < 0 ? ahead : behind].lookAt);
    return;
  }
  const t = (distance - behindDistance) / (aheadDistance - behindDistance);
  const amount = clamp(easing, 0, 1);
  const eased = lerp(t, smoothstep(amount * holdShare, 1 - amount * holdShare, t), amount);
  turnBetween(state, camera, targets[behind].lookAt, targets[ahead].lookAt, eased);
}

/**
 * Writes the point `t` of the way from `from` to `to` as seen from the camera, panning round `referenceUp` the same way
 * from frame to frame and tilting separately, so the view never dips between them.
 */
function turnBetween(state: SplineDollyLookAtTargetsState, camera: CameraState, from: Vec3, to: Vec3, t: number): void {
  const out = state.lookAt;
  const up = camera.referenceUp;
  const fromLength = vec3.length(vec3.subtract(scratchFromDirection, from, camera.position));
  const toLength = vec3.length(vec3.subtract(scratchToDirection, to, camera.position));
  if (fromLength === 0 || toLength === 0) {
    state.pan = null;
    vec3.lerp(out, from, to, t);
    return;
  }
  const fromTilt = Math.asin(clamp(vec3.dot(scratchFromDirection, up) / fromLength, -1, 1));
  const toTilt = Math.asin(clamp(vec3.dot(scratchToDirection, up) / toLength, -1, 1));
  vec3.scaleAndAdd(scratchFlatFrom, scratchFromDirection, up, -vec3.dot(scratchFromDirection, up));
  vec3.scaleAndAdd(scratchFlatTo, scratchToDirection, up, -vec3.dot(scratchToDirection, up));
  if (vec3.squaredLength(scratchFlatFrom) < 1e-12 || vec3.squaredLength(scratchFlatTo) < 1e-12) {
    state.pan = null;
    vec3.lerp(out, from, to, t);
    return;
  }
  vec3.normalize(scratchFlatFrom, scratchFlatFrom);
  vec3.normalize(scratchFlatTo, scratchFlatTo);
  const shortest = vec3.signedAngle(scratchFlatFrom, scratchFlatTo, up);
  const last = state.pan ?? NaN;
  const kept = Number.isNaN(last) ? shortest : last + deltaAngle(last, shortest);
  // Going the short way instead jumps the view by the difference times `t`; it's worth it only if it still turns less.
  const switchTurn = Math.abs(kept - shortest) * t + Math.abs(shortest) * (1 - t);
  state.pan = switchTurn < Math.abs(kept) * (1 - t) ? shortest : kept;
  quat.setAxisAngle(scratchPan, up, state.pan * t);
  vec3.transformQuat(scratchDirection, scratchFlatFrom, scratchPan);
  const tilt = lerp(fromTilt, toTilt, t);
  vec3.scale(scratchDirection, scratchDirection, Math.cos(tilt));
  vec3.scaleAndAdd(scratchDirection, scratchDirection, up, Math.sin(tilt));
  vec3.scaleAndAdd(out, camera.position, scratchDirection, lerp(fromLength, toLength, t));
}
