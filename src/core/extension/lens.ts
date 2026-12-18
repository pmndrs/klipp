import { degreesToRadians, radiansToDegrees } from 'math';

import type { CameraState } from '../cameraState';
import { dataSchema, selectSchema } from '../dataSchema';
import { definePiece, type PieceInput } from '../piece';

import * as damping from '../damping/damping';
import * as inputAxis from '../input/axis';
import type { DamperState, DampingConstant } from '../damping/damping';
import type { InputAxisData, InputAxisSettings } from '../input/axis';

export type LensParams = {
  /** Overrides the camera's field of view, in degrees. `undefined` leaves the current value untouched. */
  fov?: number;
  /** Overrides half the view's height in world units, for an orthographic camera. `undefined` leaves it untouched. */
  orthographicSize?: number;
  /** Overrides the near clip plane. `undefined` leaves the current value untouched. */
  near?: number;
  /** Overrides the far clip plane. `undefined` leaves the current value untouched. */
  far?: number;
  /** Spring response time to `fov` as it changes. `0` is instant. */
  fovDamping: DampingConstant;
  /** Spring response time to `orthographicSize` as it changes. `0` is instant. */
  orthographicSizeDamping: DampingConstant;
  /** Spring response time to `near` as it changes. `0` is instant. */
  nearDamping: DampingConstant;
  /** Spring response time to `far` as it changes. `0` is instant. */
  farDamping: DampingConstant;
  /** Caps how fast `fovDamping` can close the gap, in degrees/sec. `null` means no cap. */
  fovMaxSpeed: number | null;
  /** Caps how fast `orthographicSizeDamping` can close the gap, in world units/sec. `null` means no cap. */
  orthographicSizeMaxSpeed: number | null;
  /** Caps how fast `nearDamping` can close the gap, in world units/sec. `null` means no cap. */
  nearMaxSpeed: number | null;
  /** Caps how fast `farDamping` can close the gap, in world units/sec. `null` means no cap. */
  farMaxSpeed: number | null;
};

/** Default settings of `zoom`, the natural log of the magnification: from `1×` at `0` to `10×`. */
export const createAxisSettings = (): { zoom: InputAxisSettings } => ({
  zoom: { center: 0, range: [0, Math.log(10)] },
});
export const axisSettingsSchema = /* @__PURE__ */ dataSchema(createAxisSettings, { zoom: inputAxis.settingsSchema });

export type LensState = {
  initialLens: LensSource;
  zoom: InputAxisData;
  fovDamper: DamperState;
  orthographicSizeDamper: DamperState;
  nearDamper: DamperState;
  farDamper: DamperState;
  currentFov: number;
  currentOrthographicSize: number;
  currentNear: number;
  currentFar: number;
};

export type Lens = LensParams & LensState;
type Input = PieceInput<LensParams, LensState>;
type LensSource = Partial<Pick<CameraState, 'fov' | 'orthographicSize' | 'near' | 'far'>>;
const piece = /* @__PURE__ */ definePiece<LensParams, LensState>(
  () => ({
    fov: undefined,
    orthographicSize: undefined,
    near: undefined,
    far: undefined,
    fovDamping: 0,
    orthographicSizeDamping: 0,
    nearDamping: 0,
    farDamping: 0,
    fovMaxSpeed: null,
    orthographicSizeMaxSpeed: null,
    nearMaxSpeed: null,
    farMaxSpeed: null,
  }),
  () => {
    const { zoom } = createAxisSettings();
    return {
      initialLens: { fov: undefined, orthographicSize: undefined, near: undefined, far: undefined },
      zoom: inputAxis.create({ ...zoom, value: zoom.center }),
      fovDamper: damping.createState(),
      orthographicSizeDamper: damping.createState(),
      nearDamper: damping.createState(),
      farDamper: damping.createState(),
      currentFov: 0,
      currentOrthographicSize: 0,
      currentNear: 0,
      currentFar: 0,
    };
  },
  {
    keep: ['zoom', 'initialLens'],
    capture(state, from) {
      const initial = state.initialLens;
      initial.fov = from?.fov;
      initial.orthographicSize = from?.orthographicSize;
      initial.near = from?.near;
      initial.far = from?.far;
    },
  },
);
export const { create, createParams, createState, reset, start, stop } = piece;
export const schema = /* @__PURE__ */ dataSchema(create, {
  zoom: inputAxis.schema,
  fovDamping: 'damping',
  orthographicSizeDamping: 'damping',
  nearDamping: 'damping',
  farDamping: 'damping',
  fovMaxSpeed: 'nullableNumber',
  orthographicSizeMaxSpeed: 'nullableNumber',
  nearMaxSpeed: 'nullableNumber',
  farMaxSpeed: 'nullableNumber',
});
export const paramsSchema = /* @__PURE__ */ selectSchema(schema, createParams);
export const stateSchema = /* @__PURE__ */ selectSchema(schema, createState);

/** `fov`, in degrees, magnified `e^zoom` times. */
const zoomFov = (fov: number, zoom: number): number =>
  radiansToDegrees(2 * Math.atan(Math.tan(degreesToRadians(fov) / 2) * Math.exp(-zoom)));

/** Inherit the lens fields in `initial` as seen through the current `zoom`. */
function inheritLens(state: LensState, initial: LensSource): void {
  const zoom = state.zoom.value;
  if (initial.fov !== undefined) {
    state.currentFov = zoomFov(initial.fov, -zoom);
    damping.start(state.fovDamper);
    initial.fov = undefined;
  }
  if (initial.orthographicSize !== undefined) {
    state.currentOrthographicSize = initial.orthographicSize * Math.exp(zoom);
    damping.start(state.orthographicSizeDamper);
    initial.orthographicSize = undefined;
  }
  if (initial.near !== undefined) {
    state.currentNear = initial.near;
    damping.start(state.nearDamper);
    initial.near = undefined;
  }
  if (initial.far !== undefined) {
    state.currentFar = initial.far;
    damping.start(state.farDamper);
    initial.far = undefined;
  }
}

function dampLensField(
  damper: DamperState,
  current: number,
  target: number,
  dampingTime: DampingConstant,
  dt: number,
  maxSpeed: number | null,
): number {
  if (damping.isInstant(dampingTime)) return target;
  damper.value = current;
  return damping.damp(damper, target, dampingTime, dt, maxSpeed).value;
}

/**
 * Overrides the lens fields that are set in `params`, each with its own damping, then magnifies the view by `zoom`.
 * Returns true while still moving.
 */
export function update(out: CameraState, params: Input, dt: number): boolean {
  const state = piece.stateOf(params);
  inheritLens(state, state.initialLens);
  if (params.fov !== undefined) {
    state.currentFov = dampLensField(
      state.fovDamper,
      state.currentFov,
      params.fov,
      params.fovDamping,
      dt,
      params.fovMaxSpeed,
    );
    out.fov = state.currentFov;
  }
  if (params.orthographicSize !== undefined) {
    state.currentOrthographicSize = dampLensField(
      state.orthographicSizeDamper,
      state.currentOrthographicSize,
      params.orthographicSize,
      params.orthographicSizeDamping,
      dt,
      params.orthographicSizeMaxSpeed,
    );
    out.orthographicSize = state.currentOrthographicSize;
  }
  if (params.near !== undefined) {
    state.currentNear = dampLensField(
      state.nearDamper,
      state.currentNear,
      params.near,
      params.nearDamping,
      dt,
      params.nearMaxSpeed,
    );
    out.near = state.currentNear;
  }
  if (params.far !== undefined) {
    state.currentFar = dampLensField(
      state.farDamper,
      state.currentFar,
      params.far,
      params.farDamping,
      dt,
      params.farMaxSpeed,
    );
    out.far = state.currentFar;
  }

  const zooming = inputAxis.update(state.zoom, dt);
  const zoom = state.zoom.value;
  if (zoom !== 0) {
    out.fov = zoomFov(out.fov, zoom);
    out.orthographicSize *= Math.exp(-zoom);
  }

  return (
    zooming ||
    (params.fov !== undefined && state.currentFov !== params.fov) ||
    (params.orthographicSize !== undefined && state.currentOrthographicSize !== params.orthographicSize) ||
    (params.near !== undefined && state.currentNear !== params.near) ||
    (params.far !== undefined && state.currentFar !== params.far)
  );
}
