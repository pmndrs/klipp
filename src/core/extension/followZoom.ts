import { clamp, degreesToRadians, radiansToDegrees, vec3, type Vec3 } from 'math';

import type { CameraState } from '../cameraState';
import { dataSchema, selectSchema } from '../dataSchema';
import { definePiece, type PieceInput } from '../piece';

import * as damping from '../damping/damping';
import type { DamperState, DampingConstant } from '../damping/damping';

export type FollowZoomParams = {
  /** How wide the shot is at the target's distance, in world units. */
  width: number;
  /** Seconds to settle on a new field of view or orthographic size. `0` is instant. */
  damping: DampingConstant;
  /** Lowest and highest field of view it sets, in degrees, within `[1, 179]`. */
  fovRange: [number, number];
  /** Width divided by height of the part of the viewport the insets leave free. */
  aspect: number;
  /** Share of the viewport's height the insets leave free. */
  freeHeight: number;
  /** Whether the camera is orthographic, so `width` sets `orthographicSize` at any distance. */
  orthographic: boolean;
};

export type FollowZoomState = {
  damper: DamperState;
  /** The field of view it set last frame. */
  fov: number;
};

export type FollowZoom = FollowZoomParams & FollowZoomState;
type Input = PieceInput<FollowZoomParams, FollowZoomState>;
const piece = /* @__PURE__ */ definePiece<FollowZoomParams, FollowZoomState>(
  () => ({ width: 2, damping: 1, fovRange: [3, 60], aspect: 1, freeHeight: 1, orthographic: false }),
  () => ({ damper: damping.createState(), fov: 0 }),
);
export const { create, createParams, createState, reset, start, stop } = piece;
export const schema = /* @__PURE__ */ dataSchema(create, { damping: 'damping' });
export const paramsSchema = /* @__PURE__ */ selectSchema(schema, createParams);
export const stateSchema = /* @__PURE__ */ selectSchema(schema, createState);

const MIN_DISTANCE = 1e-4;

/** How wide a `fov` (vertical, in degrees) sees at `distance`, `widthPerHeight` times its height. */
const widthAt = (distance: number, fov: number, widthPerHeight: number): number =>
  2 * distance * Math.tan(degreesToRadians(fov) / 2) * widthPerHeight;

/**
 * Sets `out.fov` so the shot is `params.width` wide at `target`, or `out.orthographicSize` for an orthographic
 * camera. A `null` target leaves it as is.
 */
export function update(out: CameraState, params: Input, target: Vec3 | null, dt: number): void {
  const state = piece.stateOf(params);
  if (!target) return;

  // The free part's width over the whole view's height, which `fov` and `orthographicSize` span.
  const widthPerHeight = params.aspect * params.freeHeight;
  const instant = damping.isInstant(params.damping);
  if (params.orthographic) {
    const width = instant ? params.width : damping.damp(state.damper, params.width, params.damping, dt).value;
    out.orthographicSize = width / (2 * widthPerHeight);
    return;
  }

  const maxFov = clamp(params.fovRange[1], 1, 179);
  const minFov = clamp(params.fovRange[0], 1, maxFov);
  const distance = vec3.distance(out.position, target);
  let fov = maxFov;
  if (distance > MIN_DISTANCE) {
    let width = clamp(
      params.width,
      widthAt(distance, minFov, widthPerHeight),
      widthAt(distance, maxFov, widthPerHeight),
    );
    if (!instant) {
      if (state.damper.hasUpdated) state.damper.value = widthAt(distance, state.fov, widthPerHeight);
      width = damping.damp(state.damper, width, params.damping, dt).value;
    }
    fov = radiansToDegrees(2 * Math.atan(width / widthPerHeight / (2 * distance)));
  }
  state.fov = out.fov = clamp(fov, minFov, maxFov);
}
