import { clamp, vec2, vec3, type Vec3 } from 'math';
import { box3, type Box3 } from 'math/shapes';

import * as basis from '../basis';
import * as cameraSpace from '../cameraSpace';
import * as targetExtent from '../targetExtent';
import type { CameraState } from '../cameraState';
import { dataSchema, selectSchema } from '../dataSchema';
import { definePiece, type PieceInput } from '../piece';
import type { TargetExtent } from '../targetExtent';

import * as damping from '../damping/damping';
import type { DamperState, DampingConstant } from '../damping/damping';

/** A group member. Set `resolved` to `false` to skip it, for example while it isn't loaded yet. */
export type GroupMember = { position: Vec3; extent: TargetExtent; weight: number; resolved: boolean };

export const createMember = (): GroupMember => ({
  position: [0, 0, 0],
  extent: targetExtent.create(),
  weight: 1,
  resolved: true,
});

export const memberSchema = /* @__PURE__ */ dataSchema(createMember, { extent: targetExtent.schema });

/** Strategy used to compute the group's position. */
export type GroupPositionMode = 'groupCenter' | 'groupAverage';

/** Fit mode controlling whether the extension can dolly the camera closer. */
export type GroupFramingFitMode = 'ceiling' | 'rigid';

/** Which screen dimensions the fit has to satisfy. */
export type GroupFramingMode = 'horizontal' | 'vertical' | 'horizontalAndVertical';

export type GroupFramingParams = {
  /** How the group's position, which the camera lines up with, is computed. */
  positionMode: GroupPositionMode;
  /** Margin kept clear around the group's members, in world units. */
  padding: number;
  /** Width divided by height of the part of the viewport the insets leave free. */
  aspect: number;
  /** Share of the viewport's height the insets leave free. */
  freeHeight: number;
  /** Whether the camera is orthographic, so the group is fitted by `orthographicSize` instead of distance. */
  orthographic: boolean;
  /** Response time for distance, orthographic size and screen composition. */
  damping: DampingConstant;
  /** Maximum damping speed, in world units/sec. */
  maxSpeed: number | null;
  /** Frustum offset used to compose the group on screen. */
  screenPosition: [number, number];
  /** `'ceiling'` never frames tighter than the Body and the lens do, `'rigid'` always fits the group exactly. */
  fitMode: GroupFramingFitMode;
  /** Minimum fit distance, for a perspective camera. */
  minDistance: number;
  /** Maximum fit distance, for a perspective camera. */
  maxDistance: number | null;
  /** Minimum fit `orthographicSize`, for an orthographic camera. */
  minOrthographicSize: number;
  /** Maximum fit `orthographicSize`, for an orthographic camera. */
  maxOrthographicSize: number | null;
  /** Which screen dimensions the fit has to satisfy. */
  framingMode: GroupFramingMode;
};

export type GroupFramingState = {
  distanceDamper: DamperState;
  orthographicSizeDamper: DamperState;
  screenPositionXDamper: DamperState;
  screenPositionYDamper: DamperState;
  currentDistance: number;
  currentOrthographicSize: number;
  currentScreenPosition: [number, number];
};

export type GroupFraming = GroupFramingParams & GroupFramingState;
type Input = PieceInput<GroupFramingParams, GroupFramingState>;
const piece = /* @__PURE__ */ definePiece<GroupFramingParams, GroupFramingState>(
  () => ({
    positionMode: 'groupCenter',
    padding: 0,
    aspect: 1,
    freeHeight: 1,
    orthographic: false,
    damping: 0,
    maxSpeed: null,
    screenPosition: [0, 0],
    fitMode: 'ceiling',
    minDistance: 0,
    maxDistance: null,
    minOrthographicSize: 0,
    maxOrthographicSize: null,
    framingMode: 'horizontalAndVertical',
  }),
  () => ({
    distanceDamper: damping.createState(),
    orthographicSizeDamper: damping.createState(),
    screenPositionXDamper: damping.createState(),
    screenPositionYDamper: damping.createState(),
    currentDistance: 0,
    currentOrthographicSize: 0,
    currentScreenPosition: [0, 0],
  }),
);
export const { create, createParams, createState, reset, start, stop } = piece;
export const schema = /* @__PURE__ */ dataSchema(
  create,
  {
    damping: 'damping',
    maxSpeed: 'nullableNumber',
    maxDistance: 'nullableNumber',
    maxOrthographicSize: 'nullableNumber',
  },
  {
    positionMode: ['groupCenter', 'groupAverage'],
    fitMode: ['ceiling', 'rigid'],
    framingMode: ['horizontal', 'vertical', 'horizontalAndVertical'],
  },
);
export const paramsSchema = /* @__PURE__ */ selectSchema(schema, createParams);
export const stateSchema = /* @__PURE__ */ selectSchema(schema, createState);

const scratchBox: Box3 = box3.create();
const scratchCorner: Vec3 = [0, 0, 0];
const scratchAccumulator: Vec3 = [0, 0, 0];
const scratchGroupPosition: Vec3 = [0, 0, 0];
const scratchRight: Vec3 = [0, 0, 0];
const scratchUp: Vec3 = [0, 0, 0];
const scratchForward: Vec3 = [0, 0, 0];
const scratchOffset: Vec3 = [0, 0, 0];
const scratchAxisX: Vec3 = [0, 0, 0];
const scratchAxisY: Vec3 = [0, 0, 0];
const scratchAxisZ: Vec3 = [0, 0, 0];
const scratchBackward: Vec3 = [0, 0, 0];
const CORNER_SIGNS = [-1, 1] as const;
/** Keeps the fit finite and steady for a center on or past the edge, where no distance fits the group whole. */
const MIN_VIEW_SHARE = 0.01;

/** A member's enclosing radius: a box's half-diagonal, otherwise its sphere radius. */
const fallbackRadius = (member: GroupMember): number =>
  member.extent.hasSize ? vec3.length(member.extent.size) / 2 : member.extent.radius;

function computeCenterPosition(out: Vec3, members: readonly GroupMember[]): boolean {
  let any = false;
  box3.empty(scratchBox);
  for (const member of members) {
    if (!member.resolved) continue;
    const radius = fallbackRadius(member);
    box3.expandByPoint(scratchBox, scratchBox, vec3.subtractScalar(scratchCorner, member.position, radius));
    box3.expandByPoint(scratchBox, scratchBox, vec3.addScalar(scratchCorner, member.position, radius));
    any = true;
  }
  if (!any) return false;
  box3.center(out, scratchBox);
  return true;
}

function computeAveragePosition(out: Vec3, members: readonly GroupMember[]): boolean {
  let totalWeight = 0;
  vec3.set(scratchAccumulator, 0, 0, 0);
  for (const member of members) {
    if (member.weight <= 0 || !member.resolved) continue;
    vec3.scaleAndAdd(scratchAccumulator, scratchAccumulator, member.position, member.weight);
    totalWeight += member.weight;
  }
  if (totalWeight <= 0) return false;
  vec3.scale(out, scratchAccumulator, 1 / totalWeight);
  return true;
}

/**
 * Writes the group position to `outPosition` and returns a conservative enclosing radius, or -1 (leaving
 * `outPosition` untouched) when no member is resolved.
 */
export function computeBounds(outPosition: Vec3, members: readonly GroupMember[], mode: GroupPositionMode): number {
  const resolved =
    mode === 'groupAverage'
      ? computeAveragePosition(outPosition, members)
      : computeCenterPosition(outPosition, members);
  if (!resolved) return -1;

  let radius = 0;
  for (const member of members) {
    if (!member.resolved) continue;
    const reach = vec3.distance(member.position, outPosition) + fallbackRadius(member);
    if (reach > radius) radius = reach;
  }
  return radius;
}

/** Half the horizontal field of view, in radians, for a vertical half-FOV and aspect ratio. */
export const horizontalHalfFov = (verticalHalfFov: number, aspect: number): number =>
  Math.atan(Math.tan(verticalHalfFov) * aspect);

/** Share of a half-view left to the group when `viewOffset` moves its center by `offset`, up to the nearer edge. */
const viewShare = (offset: number): number => Math.max(1 - Math.abs(offset), MIN_VIEW_SHARE);

function dampFit(damper: DamperState, current: number, target: number, params: GroupFramingParams, dt: number): number {
  if (damping.isInstant(params.damping)) return target;
  damper.value = current;
  return damping.damp(damper, target, params.damping, dt, params.maxSpeed).value;
}

/**
 * Keeps the group in the frame by moving `out` along its view axis, or by its `orthographicSize` for an orthographic
 * camera, easing `viewOffset` to `screenPosition`. A lens with no view leaves `out` as is. Returns true while moving.
 */
export function update(out: CameraState, params: Input, members: readonly GroupMember[], dt: number): boolean {
  const state = piece.stateOf(params);
  const boundsRadius = computeBounds(scratchGroupPosition, members, params.positionMode);
  if (boundsRadius < 0 || (boundsRadius === 0 && params.padding <= 0)) return false;
  if (!cameraSpace.hasView(out, params.orthographic)) return false;

  const verticalShare = viewShare(params.screenPosition[1]);
  const horizontalShare = viewShare(params.screenPosition[0]);
  const freeTan = Math.tan(cameraSpace.freeHalfFov(out.fov, params.freeHeight));
  const tanVertical = freeTan * verticalShare;
  const tanHorizontal = freeTan * params.aspect * horizontalShare;
  const verticalHalfFov = Math.atan(tanVertical);
  const horizontalHalf = Math.atan(tanHorizontal);

  vec3.transformQuat(scratchRight, basis.right, out.quaternion);
  vec3.transformQuat(scratchUp, basis.up, out.quaternion);
  vec3.transformQuat(scratchForward, basis.forward, out.quaternion);

  const includeVertical = params.framingMode !== 'horizontal';
  const includeHorizontal = params.framingMode !== 'vertical';
  const padding = Math.max(0, params.padding);
  const sinVertical = Math.sin(verticalHalfFov);
  const sinHorizontal = Math.sin(horizontalHalf);
  const cosVertical = Math.cos(verticalHalfFov);
  const cosHorizontal = Math.cos(horizontalHalf);

  let requiredDistance = 0;
  let requiredSize = 0;
  let nearestDistance = 0;

  for (const member of members) {
    if (!member.resolved) continue;
    vec3.subtract(scratchOffset, member.position, scratchGroupPosition);
    const offsetUp = vec3.dot(scratchOffset, scratchUp);
    const offsetRight = vec3.dot(scratchOffset, scratchRight);
    const offsetForward = vec3.dot(scratchOffset, scratchForward);
    const { extent } = member;

    if (extent.hasSize) {
      const { size, rotation } = extent;
      vec3.transformQuat(scratchAxisX, vec3.set(scratchAxisX, size[0] * 0.5, 0, 0), rotation);
      vec3.transformQuat(scratchAxisY, vec3.set(scratchAxisY, 0, size[1] * 0.5, 0), rotation);
      vec3.transformQuat(scratchAxisZ, vec3.set(scratchAxisZ, 0, 0, size[2] * 0.5), rotation);

      const axisXUp = vec3.dot(scratchAxisX, scratchUp);
      const axisYUp = vec3.dot(scratchAxisY, scratchUp);
      const axisZUp = vec3.dot(scratchAxisZ, scratchUp);
      const axisXRight = vec3.dot(scratchAxisX, scratchRight);
      const axisYRight = vec3.dot(scratchAxisY, scratchRight);
      const axisZRight = vec3.dot(scratchAxisZ, scratchRight);
      const axisXForward = vec3.dot(scratchAxisX, scratchForward);
      const axisYForward = vec3.dot(scratchAxisY, scratchForward);
      const axisZForward = vec3.dot(scratchAxisZ, scratchForward);

      // A corner's own depth affects how close it can get before clipping, so height/width and depth
      // aren't independent worst cases - check all 8 corners directly and take the true max.
      for (const sx of CORNER_SIGNS) {
        for (const sy of CORNER_SIGNS) {
          for (const sz of CORNER_SIGNS) {
            const cornerUp = offsetUp + sx * axisXUp + sy * axisYUp + sz * axisZUp;
            const cornerRight = offsetRight + sx * axisXRight + sy * axisYRight + sz * axisZRight;
            const cornerForward = offsetForward + sx * axisXForward + sy * axisYForward + sz * axisZForward;
            nearestDistance = Math.max(nearestDistance, out.near - cornerForward);
            if (includeVertical) {
              requiredDistance = Math.max(
                requiredDistance,
                (Math.abs(cornerUp) + padding) / tanVertical - cornerForward,
              );
              requiredSize = Math.max(requiredSize, (Math.abs(cornerUp) + padding) / verticalShare);
            }
            if (includeHorizontal) {
              requiredDistance = Math.max(
                requiredDistance,
                (Math.abs(cornerRight) + padding) / tanHorizontal - cornerForward,
              );
              requiredSize = Math.max(
                requiredSize,
                (Math.abs(cornerRight) + padding) / (params.aspect * horizontalShare),
              );
            }
          }
        }
      }
    } else {
      // exact per-axis sphere/frustum-plane distance, not an isotropic offset.length() - an offset
      // mostly along the WIDER axis shouldn't be penalized as if it could be along the narrower one.
      const effectiveRadius = extent.radius + padding;
      nearestDistance = Math.max(nearestDistance, out.near + extent.radius - offsetForward);
      if (includeVertical) {
        const vertical = (effectiveRadius + Math.abs(offsetUp) * cosVertical) / sinVertical - offsetForward;
        requiredDistance = Math.max(requiredDistance, vertical);
        requiredSize = Math.max(requiredSize, (Math.abs(offsetUp) + effectiveRadius) / verticalShare);
      }
      if (includeHorizontal) {
        const horizontal = (effectiveRadius + Math.abs(offsetRight) * cosHorizontal) / sinHorizontal - offsetForward;
        requiredDistance = Math.max(requiredDistance, horizontal);
        requiredSize = Math.max(
          requiredSize,
          (Math.abs(offsetRight) + effectiveRadius) / (params.aspect * horizontalShare),
        );
      }
    }
  }

  const instant = damping.isInstant(params.damping);
  const bodyDistance = vec3.distance(out.position, scratchGroupPosition);
  let fitted: boolean;
  if (params.orthographic) {
    const fitSize = clamp(
      requiredSize / params.freeHeight,
      params.minOrthographicSize,
      params.maxOrthographicSize ?? Infinity,
    );
    const size = params.fitMode === 'rigid' ? fitSize : Math.max(out.orthographicSize, fitSize);
    state.currentOrthographicSize = dampFit(
      state.orthographicSizeDamper,
      state.currentOrthographicSize,
      size,
      params,
      dt,
    );
    out.orthographicSize = state.currentOrthographicSize;
    // Distance doesn't change an orthographic view, so it only has to keep every member past the near plane.
    state.currentDistance = Math.max(bodyDistance, nearestDistance);
    fitted = state.currentOrthographicSize === size;
  } else {
    const fitDistance = clamp(requiredDistance, params.minDistance, params.maxDistance ?? Infinity);
    const distance = params.fitMode === 'rigid' ? fitDistance : Math.max(bodyDistance, fitDistance);
    state.currentDistance = dampFit(state.distanceDamper, state.currentDistance, distance, params, dt);
    fitted = state.currentDistance === distance;
  }

  vec3.transformQuat(scratchBackward, basis.back, out.quaternion);
  vec3.scaleAndAdd(out.position, scratchGroupPosition, scratchBackward, state.currentDistance);

  const current = state.currentScreenPosition;
  if (instant) {
    vec2.copy(current, params.screenPosition);
  } else {
    state.screenPositionXDamper.value = current[0];
    current[0] = damping.damp(state.screenPositionXDamper, params.screenPosition[0], params.damping, dt).value;
    state.screenPositionYDamper.value = current[1];
    current[1] = damping.damp(state.screenPositionYDamper, params.screenPosition[1], params.damping, dt).value;
  }

  vec2.copy(out.viewOffset, current);

  return !fitted || !vec2.exactEquals(current, params.screenPosition);
}
