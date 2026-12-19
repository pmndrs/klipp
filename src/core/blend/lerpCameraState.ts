import {
  clamp,
  deltaAngle,
  lerp as lerpNumber,
  quat,
  smoothstep,
  spherical,
  vec2,
  vec3,
  vec4,
  type Quat,
  type Spherical,
  type Vec3,
} from 'math';

import * as basis from '../basis';
import type { CameraState } from '../cameraState';
import { dataSchema } from '../dataSchema';

import { lookRotation } from '../aim/lookRotation';

import { BlendHints } from './BlendHints';

const scratchB: Quat = [0, 0, 0, 1];

const scratchOffsetA: Vec3 = [0, 0, 0];
const scratchOffsetB: Vec3 = [0, 0, 0];
const scratchTarget: Vec3 = [0, 0, 0];
const scratchSpherical: Spherical = [0, 0, 0];
const scratchLookAtCurrent: Quat = [0, 0, 0, 1];
const scratchLookA: Quat = [0, 0, 0, 1];
const scratchLookB: Quat = [0, 0, 0, 1];
const scratchLook: Quat = [0, 0, 0, 1];
const scratchAhead: Vec3 = [0, 0, 0];
const scratchRolled: Quat = [0, 0, 0, 1];
const scratchDirection: Vec3 = [0, 0, 0];
const scratchUp: Vec3 = [0, 0, 0];
const scratchDeltaA: Quat = [0, 0, 0, 1];
const scratchDeltaB: Quat = [0, 0, 0, 1];
const scratchTurn: Quat = [0, 0, 0, 1];
const scratchPitch: Quat = [0, 0, 0, 1];
/** The frame of the scene up the last arc turns around, and its inverse. */
const scratchArcUp: Quat = [0, 0, 0, 1];
const scratchArcUpInverse: Quat = [0, 0, 0, 1];
const scratchUpA: Vec3 = [0, 0, 0];
const scratchUpB: Vec3 = [0, 0, 0];
const scratchUpAxis: Vec3 = [0, 0, 0];
const scratchUpTurn: Quat = [0, 0, 0, 1];

/** Looking closer than this to `up`, a blend starts turning the top of the screen away from level. */
const poleZoneCos = Math.cos((20 * Math.PI) / 180);
/** The same for sides looking at points apart, where the blended look can sweep past `up` fast. */
const apartPoleZoneCos = Math.cos((45 * Math.PI) / 180);

/**
 * The points both sides look at count as apart from this share of the nearer distance they look from, fully at
 * `apartTo`. The blended look-at target is then a point between two subjects, not one to keep looking at.
 */
const apartFrom = 1;
const apartTo = 2;

/**
 * Closer to the camera than this share of the distance both sides look from, a look-at target between points apart
 * starts moving ahead, all the way at `aheadTo`.
 */
const aheadFrom = 0.8;
const aheadTo = 0.3;

/**
 * The rotation looking from `state` at its look-at target. Close to `up`, where a level top swings fast as the camera
 * moves, the top turns toward `blended`'s, from further out the more `apart` the sides look.
 */
function lookAtNearPole(out: Quat, state: CameraState, blended: Quat, apart: number): Quat {
  const { position, lookAtTarget, referenceUp } = state;
  lookRotation(out, position, lookAtTarget, referenceUp, blended);
  vec3.subtract(scratchDirection, lookAtTarget, position);
  const alongUp = Math.abs(vec3.dot(scratchDirection, referenceUp)) / vec3.length(scratchDirection);
  const weight = smoothstep(lerpNumber(poleZoneCos, apartPoleZoneCos, apart), 1, alongUp);
  if (!(weight > 0)) return out;
  vec3.transformQuat(scratchUp, basis.up, blended);
  lookRotation(scratchRolled, position, lookAtTarget, scratchUp, blended);
  return quat.slerp(out, out, scratchRolled, weight);
}

/**
 * Moves `out`'s look-at target ahead along `look` as it closes in on the camera, the more `apart` the sides look: a
 * point between two subjects passing by would swing the camera round.
 */
function keepLookAtAhead(out: CameraState, distance: number, apart: number, look: Quat): void {
  if (!(apart > 0)) return;
  const weight = apart * smoothstep(aheadFrom, aheadTo, vec3.distance(out.lookAtTarget, out.position) / distance);
  if (!(weight > 0)) return;
  vec3.scaleAndAdd(scratchAhead, out.position, vec3.transformQuat(scratchAhead, basis.forward, look), distance);
  vec3.lerp(out.lookAtTarget, out.lookAtTarget, scratchAhead, weight);
}

/**
 * Interpolates look-at rotation while preserving each state's additional aim offset. Moves `current`'s look-at target
 * ahead where it closes in on the camera between points apart.
 */
function lerpLookAtRotation(
  out: Quat,
  a: CameraState,
  b: CameraState,
  t: number,
  current: CameraState,
  continuity: AngleContinuity | undefined,
): void {
  lookRotation(scratchLookA, a.position, a.lookAtTarget, a.referenceUp, a.quaternion);
  lookRotation(scratchLookB, b.position, b.lookAtTarget, b.referenceUp, b.quaternion);
  quat.multiply(scratchDeltaA, quat.conjugate(scratchDeltaA, scratchLookA), a.quaternion);
  quat.multiply(scratchDeltaB, quat.conjugate(scratchDeltaB, scratchLookB), b.quaternion);
  slerpWithContinuity(scratchLook, scratchLookA, continueTurn(scratchLookB, scratchLookA, continuity), t);
  const distanceA = vec3.distance(a.lookAtTarget, a.position);
  const distanceB = vec3.distance(b.lookAtTarget, b.position);
  const separation = vec3.distance(a.lookAtTarget, b.lookAtTarget);
  const apart = separation > 0 ? smoothstep(apartFrom, apartTo, separation / Math.min(distanceA, distanceB)) : 0;
  keepLookAtAhead(current, lerpNumber(distanceA, distanceB, t), apart, scratchLook);
  lookAtNearPole(scratchLookAtCurrent, current, scratchLook, apart);
  quat.multiply(out, scratchLookAtCurrent, quat.slerp(out, scratchDeltaA, scratchDeltaB, t));
}

/** An angle of the arc at both ends of the blend and now. */
type ArcAngle = { start: number; end: number; now: number };

/** The bearing and polar angle of the last arc. */
const arcTheta: ArcAngle = { start: 0, end: 0, now: 0 };
const arcPhi: ArcAngle = { start: 0, end: 0, now: 0 };

/** The rotation of a camera at `theta` and `phi` around a point in the frame of the last arc, looking at it. */
function arcFrame(out: Quat, theta: number, phi: number): Quat {
  quat.multiply(out, scratchArcUp, quat.setAxisAngle(out, basis.up, theta));
  return quat.multiply(out, out, quat.setAxisAngle(scratchPitch, basis.right, phi - Math.PI / 2));
}

/** Flips `b` to turn from `a` the way closest to the last turn of `continuity`, or the shortest way without one. */
function continueTurn(b: Quat, a: Quat, continuity: AngleContinuity | undefined): Quat {
  const turn = quat.multiply(scratchTurn, quat.conjugate(scratchTurn, a), b);
  if ((continuity ? vec4.dot(continuity.turn, turn) : turn[3]) < 0) {
    vec4.negate(turn, turn);
    vec4.negate(b, b);
  }
  if (continuity) vec4.copy(continuity.turn, turn);
  return b;
}

/** Interpolates rotation along the last arc while preserving each state's rotation beyond looking at its center. */
function lerpArcRotation(
  out: Quat,
  a: CameraState,
  b: CameraState,
  t: number,
  continuity: AngleContinuity | undefined,
): void {
  arcFrame(scratchDeltaA, arcTheta.start, arcPhi.start);
  quat.multiply(scratchDeltaA, quat.conjugate(scratchDeltaA, scratchDeltaA), a.quaternion);
  arcFrame(scratchDeltaB, arcTheta.end, arcPhi.end);
  quat.multiply(scratchDeltaB, quat.conjugate(scratchDeltaB, scratchDeltaB), b.quaternion);
  slerpWithContinuity(out, scratchDeltaA, continueTurn(scratchDeltaB, scratchDeltaA, continuity), t);
  arcFrame(scratchLookAtCurrent, arcTheta.now, arcPhi.now);
  quat.multiply(out, scratchLookAtCurrent, out);
}

/** Below this radius, angular values are not meaningful. */
const RADIUS_EPSILON = 1e-4;

/** The way the last frame of a blend turned, carried to the next frame. */
export type AngleContinuity = {
  /** How far round the target it turned; `null` before the first frame. */
  delta: number | null;
  /** The turn from one side's rotation to the other's; the identity before the first frame, for the shortest way. */
  turn: Quat;
};

export const createAngleContinuity = (): AngleContinuity => ({ delta: null, turn: quat.create() });
export const angleContinuitySchema = /* @__PURE__ */ dataSchema(createAngleContinuity, { delta: 'nullableNumber' });

/** Starts `continuity` over, as before the first frame. */
export function resetAngleContinuity(continuity: AngleContinuity): void {
  continuity.delta = null;
  quat.identity(continuity.turn);
}

/**
 * Keeps the valid side's angle when the other radius is too small. With `continuity`, keeps turning the way the last
 * frame did, past half a turn too, instead of flipping round to the other side.
 */
function blendAngle(
  out: ArcAngle,
  angleA: number,
  radiusA: number,
  angleB: number,
  radiusB: number,
  t: number,
  continuity?: AngleContinuity,
): number {
  const validA = radiusA >= RADIUS_EPSILON;
  const validB = radiusB >= RADIUS_EPSILON;
  if (!validA || !validB) {
    if (continuity) continuity.delta = null;
    out.start = out.end = out.now = validA ? angleA : angleB;
    return out.now;
  }
  const shortest = deltaAngle(angleA, angleB);
  const last = continuity?.delta ?? NaN;
  const delta = Number.isNaN(last) ? shortest : last + deltaAngle(last, shortest);
  if (continuity) continuity.delta = delta;
  out.start = angleA;
  out.end = angleA + delta;
  out.now = angleA + delta * t;
  return out.now;
}

/** Whether `position` is far enough from `pivot` to arc around it. */
const isAround = (position: Vec3, pivot: Vec3): boolean =>
  vec3.squaredDistance(position, pivot) >= RADIUS_EPSILON * RADIUS_EPSILON;

/** Interpolates the camera offset around `pivotA` and `pivotB` in spherical or cylindrical coordinates. */
function lerpPositionAroundTarget(
  out: Vec3,
  a: CameraState,
  b: CameraState,
  pivotA: Vec3,
  pivotB: Vec3,
  t: number,
  cylindrical: boolean,
  continuity: AngleContinuity | undefined,
): void {
  vec3.subtract(scratchOffsetA, a.position, pivotA);
  vec3.subtract(scratchOffsetB, b.position, pivotB);
  vec3.transformQuat(scratchOffsetA, scratchOffsetA, scratchArcUpInverse);
  vec3.transformQuat(scratchOffsetB, scratchOffsetB, scratchArcUpInverse);
  // A camera right above or below its pivot has no bearing of its own and takes the other's.
  const flatA = Math.sqrt(scratchOffsetA[0] * scratchOffsetA[0] + scratchOffsetA[2] * scratchOffsetA[2]);
  const flatB = Math.sqrt(scratchOffsetB[0] * scratchOffsetB[0] + scratchOffsetB[2] * scratchOffsetB[2]);
  const theta = blendAngle(
    arcTheta,
    Math.atan2(scratchOffsetA[0], scratchOffsetA[2]),
    flatA,
    Math.atan2(scratchOffsetB[0], scratchOffsetB[2]),
    flatB,
    t,
    continuity,
  );

  if (cylindrical) {
    arcPhi.start = arcPhi.end = arcPhi.now = Math.PI / 2;
    const radius = lerpNumber(flatA, flatB, t);
    vec3.set(
      out,
      radius * Math.sin(theta),
      lerpNumber(scratchOffsetA[1], scratchOffsetB[1], t),
      radius * Math.cos(theta),
    );
  } else {
    const radiusA = vec3.length(scratchOffsetA);
    const radiusB = vec3.length(scratchOffsetB);
    const phi = blendAngle(
      arcPhi,
      Math.atan2(flatA, scratchOffsetA[1]),
      radiusA,
      Math.atan2(flatB, scratchOffsetB[1]),
      radiusB,
      t,
    );
    spherical.toVec3(out, spherical.set(scratchSpherical, lerpNumber(radiusA, radiusB, t), theta, phi));
  }

  vec3.add(out, vec3.transformQuat(out, out, scratchArcUp), vec3.lerp(scratchTarget, pivotA, pivotB, t));
}

/** Interpolates the position, around a target and `up` when `hints` ask for an arc. Returns whether it arced. */
function lerpPosition(
  out: Vec3,
  a: CameraState,
  b: CameraState,
  t: number,
  hints: BlendHints,
  continuity: AngleContinuity | undefined,
  up: Vec3,
): boolean {
  if ((hints & (BlendHints.sphericalPosition | BlendHints.cylindricalPosition)) !== 0) {
    // Only a target away from its camera gives an arc; a camera without one, or standing on it, arcs around the other's.
    const aroundA = a.hasTarget && isAround(a.position, a.target);
    const aroundB = b.hasTarget && isAround(b.position, b.target);
    if (aroundA || aroundB) {
      const cylindrical = (hints & BlendHints.sphericalPosition) === 0;
      const pivotA = aroundA ? a.target : b.target;
      const pivotB = aroundB ? b.target : a.target;
      quat.conjugate(scratchArcUpInverse, basis.upFrame(scratchArcUp, up));
      lerpPositionAroundTarget(out, a, b, pivotA, pivotB, t, cylindrical, continuity);
      return true;
    }
  }
  vec3.lerp(out, a.position, b.position, t);
  return false;
}

function lerpTarget(out: Vec3, a: Vec3, hasA: boolean, b: Vec3, hasB: boolean, t: number): void {
  if (hasA && hasB) vec3.lerp(out, a, b, t);
  else if (hasA) vec3.copy(out, a);
  else if (hasB) vec3.copy(out, b);
}

/** Slerps quaternions without changing the caller-selected sign of `to`. */
function slerpWithContinuity(out: Quat, from: Quat, to: Quat, t: number): void {
  const toX = to[0],
    toY = to[1],
    toZ = to[2],
    toW = to[3];

  const dot = clamp(from[0] * toX + from[1] * toY + from[2] * toZ + from[3] * toW, -1, 1);
  const fromX = from[0],
    fromY = from[1],
    fromZ = from[2],
    fromW = from[3];

  if (Math.abs(dot) < 0.9995) {
    const theta = Math.acos(dot);
    const sin = Math.sin(theta);
    const s = Math.sin((1 - t) * theta) / sin;
    const u = Math.sin(t * theta) / sin;
    vec4.set(out, fromX * s + toX * u, fromY * s + toY * u, fromZ * s + toZ * u, fromW * s + toW * u);
  } else {
    const s = 1 - t;
    vec4.set(out, fromX * s + toX * t, fromY * s + toY * t, fromZ * s + toZ * t, fromW * s + toW * t);
    // Opposite endpoints can cancel out.
    if (vec4.squaredLength(out) === 0) quat.identity(out);
    else quat.normalize(out, out);
  }
}

/** `a`'s up turned toward `b`'s at an even pace. */
function lerpUp(out: Vec3, a: CameraState, b: CameraState, t: number): Vec3 {
  if (vec3.exactEquals(a.referenceUp, b.referenceUp)) return vec3.normalize(out, a.referenceUp);
  vec3.normalize(scratchUpA, a.referenceUp);
  vec3.normalize(scratchUpB, b.referenceUp);
  vec3.cross(scratchUpAxis, scratchUpA, scratchUpB);
  if (vec3.squaredLength(scratchUpAxis) < 1e-12) {
    if (vec3.dot(scratchUpA, scratchUpB) > 0) return vec3.normalize(out, vec3.lerp(out, scratchUpA, scratchUpB, t));
    // Opposite ups turn around the level direction of the view.
    vec3.cross(scratchUpAxis, vec3.transformQuat(scratchUpAxis, basis.right, a.quaternion), scratchUpA);
    if (vec3.squaredLength(scratchUpAxis) < 1e-12) {
      vec3.cross(scratchUpAxis, vec3.transformQuat(scratchUpAxis, basis.forward, a.quaternion), scratchUpA);
    }
  }
  const angle = Math.acos(clamp(vec3.dot(scratchUpA, scratchUpB), -1, 1));
  quat.setAxisAngle(scratchUpTurn, vec3.normalize(scratchUpAxis, scratchUpAxis), angle * t);
  return vec3.transformQuat(out, scratchUpA, scratchUpTurn);
}

/**
 * Interpolates a camera state while preserving blend hints and rotation continuity, with hint arcs around `up`. Called
 * every frame of one blend, `continuity` keeps the way it turns from flipping as `b` turns.
 */
export function lerpCameraState(
  out: CameraState,
  a: CameraState,
  b: CameraState,
  t: number,
  hints: BlendHints = BlendHints.none,
  continuity?: AngleContinuity,
  up: Vec3 = basis.up,
): CameraState {
  const clamped = clamp(t, 0, 1);
  const arc = lerpPosition(out.position, a, b, clamped, hints, continuity, up);

  // A target from one side carries over, so a blend that starts from this mix still knows what it moves around.
  lerpTarget(out.target, a.target, a.hasTarget, b.target, b.hasTarget, clamped);
  out.hasTarget = a.hasTarget || b.hasTarget;
  vec3.lerp(out.lookAtTarget, a.lookAtTarget, b.lookAtTarget, clamped);
  out.hasLookAtTarget = a.hasLookAtTarget && b.hasLookAtTarget;
  lerpUp(out.referenceUp, a, b, clamped);
  quat.identity(out.rotationDampingBypass);

  const ignoreTarget = (hints & BlendHints.ignoreTarget) !== 0;
  if (a.hasLookAtTarget && b.hasLookAtTarget && !ignoreTarget) {
    lerpLookAtRotation(out.quaternion, a, b, clamped, out, continuity);
  } else if (arc && !ignoreTarget) {
    lerpArcRotation(out.quaternion, a, b, clamped, continuity);
  } else {
    const bQuaternion = continueTurn(vec4.copy(scratchB, b.quaternion), a.quaternion, continuity);
    slerpWithContinuity(out.quaternion, a.quaternion, bQuaternion, clamped);
  }

  out.fov = lerpNumber(a.fov, b.fov, clamped);
  out.orthographicSize = lerpNumber(a.orthographicSize, b.orthographicSize, clamped);
  out.near = lerpNumber(a.near, b.near, clamped);
  out.far = lerpNumber(a.far, b.far, clamped);
  vec2.lerp(out.viewOffset, a.viewOffset, b.viewOffset, clamped);
  out.shotQuality = lerpNumber(a.shotQuality, b.shotQuality, clamped);
  return out;
}
