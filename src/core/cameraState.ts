import { vec2, vec3, vec4, type Quat, type Vec3 } from 'math';

import { dataSchema } from './dataSchema';

/** A reusable snapshot of camera transform, lens, targets, and view offset. */
export type CameraState = {
  position: Vec3;
  quaternion: Quat;
  fov: number;
  /** Half the view's height in world units, used instead of `fov` by an orthographic camera. */
  orthographicSize: number;
  near: number;
  far: number;
  /** Normalized frustum offset; `0` is centered. */
  viewOffset: [number, number];
  /** Body tracking position, valid when `hasTarget` is true. */
  target: Vec3;
  hasTarget: boolean;
  /** Aim look-at position, valid when `hasLookAtTarget` is true. */
  lookAtTarget: Vec3;
  hasLookAtTarget: boolean;
  /** Up direction used by look-at rotation. */
  referenceUp: Vec3;
  /** World rotation the Body turned the camera by this frame, which damped Aims follow without damping. */
  rotationDampingBypass: Quat;
  /** How good the shot is: each frame starts at `1`, and pieces that judge the shot scale it. */
  shotQuality: number;
};

export function create(): CameraState {
  return {
    position: [0, 0, 0],
    quaternion: [0, 0, 0, 1],
    fov: 50,
    orthographicSize: 1,
    near: 0.1,
    far: 1000,
    viewOffset: [0, 0],
    target: [0, 0, 0],
    hasTarget: false,
    lookAtTarget: [0, 0, 0],
    hasLookAtTarget: false,
    referenceUp: [0, 1, 0],
    rotationDampingBypass: [0, 0, 0, 1],
    shotQuality: 1,
  };
}

export const schema = /* @__PURE__ */ dataSchema(create);

/** Copy `source` into `out` without replacing nested objects. */
export function copy(out: CameraState, source: CameraState): CameraState {
  vec3.copy(out.position, source.position);
  vec4.copy(out.quaternion, source.quaternion);
  out.fov = source.fov;
  out.orthographicSize = source.orthographicSize;
  out.near = source.near;
  out.far = source.far;
  vec2.copy(out.viewOffset, source.viewOffset);
  vec3.copy(out.target, source.target);
  out.hasTarget = source.hasTarget;
  vec3.copy(out.lookAtTarget, source.lookAtTarget);
  out.hasLookAtTarget = source.hasLookAtTarget;
  vec3.copy(out.referenceUp, source.referenceUp);
  vec4.copy(out.rotationDampingBypass, source.rotationDampingBypass);
  out.shotQuality = source.shotQuality;
  return out;
}

/** Merge defined fields from `partial` into `out`. */
export function merge(out: CameraState, partial: Partial<CameraState>): CameraState {
  if (partial.position) vec3.copy(out.position, partial.position);
  if (partial.quaternion) vec4.copy(out.quaternion, partial.quaternion);
  if (partial.fov !== undefined) out.fov = partial.fov;
  if (partial.orthographicSize !== undefined) out.orthographicSize = partial.orthographicSize;
  if (partial.near !== undefined) out.near = partial.near;
  if (partial.far !== undefined) out.far = partial.far;
  if (partial.viewOffset) vec2.copy(out.viewOffset, partial.viewOffset);
  if (partial.target) vec3.copy(out.target, partial.target);
  if (partial.hasTarget !== undefined) out.hasTarget = partial.hasTarget;
  if (partial.lookAtTarget) vec3.copy(out.lookAtTarget, partial.lookAtTarget);
  if (partial.hasLookAtTarget !== undefined) out.hasLookAtTarget = partial.hasLookAtTarget;
  if (partial.referenceUp) vec3.copy(out.referenceUp, partial.referenceUp);
  if (partial.rotationDampingBypass) vec4.copy(out.rotationDampingBypass, partial.rotationDampingBypass);
  if (partial.shotQuality !== undefined) out.shotQuality = partial.shotQuality;
  return out;
}

/** Whether `a` and `b` have the same position and rotation. */
export const transformEquals = (a: CameraState, b: CameraState): boolean =>
  vec3.exactEquals(a.position, b.position) && vec4.exactEquals(a.quaternion, b.quaternion);

/** Whether `a` and `b` have the same lens, view offset included. */
export const lensEquals = (a: CameraState, b: CameraState): boolean =>
  a.fov === b.fov &&
  a.orthographicSize === b.orthographicSize &&
  a.near === b.near &&
  a.far === b.far &&
  vec2.exactEquals(a.viewOffset, b.viewOffset);
