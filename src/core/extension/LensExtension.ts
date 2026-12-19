import type { CameraState } from '../cameraState';

import type { DampingConstant } from '../damping/damping';
import { applyAxisSettings } from '../input/applyAxisSettings';
import type { InputAxisSettings } from '../input/axis';
import { InputAxis } from '../input/InputAxis';
import type { InputAxisOwner } from '../input/InputAxisOwner';

import * as lens from './lens';
import type { LensParams } from './lens';

export type LensOptions = Partial<LensParams> & {
  /** Settings of the `zoom` axis, the natural log of the magnification. */
  zoom?: InputAxisSettings;
};

/** Overrides lens fields with independent damping, and magnifies the view with the `zoom` input axis. */
export class LensExtension implements LensParams, InputAxisOwner {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;

  readonly zoom = new InputAxis();
  /** The record `lens` works on: these settings and its history, with the record of the axis above as its `zoom`. */
  readonly store: lens.Lens;
  readonly inputAxes = { zoom: this.zoom };
  readonly applyAfter = 'start';

  constructor(options?: LensOptions) {
    this.store = { ...lens.create(options), zoom: this.zoom.store };
    applyAxisSettings(this.zoom, lens.createAxisSettings().zoom, options?.zoom);
    this.zoom.setValue(this.zoom.center);
  }

  get fov(): number | undefined {
    return this.store.fov;
  }
  set fov(value: number | undefined) {
    this.store.fov = value;
  }

  get orthographicSize(): number | undefined {
    return this.store.orthographicSize;
  }
  set orthographicSize(value: number | undefined) {
    this.store.orthographicSize = value;
  }

  get near(): number | undefined {
    return this.store.near;
  }
  set near(value: number | undefined) {
    this.store.near = value;
  }

  get far(): number | undefined {
    return this.store.far;
  }
  set far(value: number | undefined) {
    this.store.far = value;
  }

  get fovDamping(): DampingConstant {
    return this.store.fovDamping;
  }
  set fovDamping(value: DampingConstant) {
    this.store.fovDamping = value;
  }

  get orthographicSizeDamping(): DampingConstant {
    return this.store.orthographicSizeDamping;
  }
  set orthographicSizeDamping(value: DampingConstant) {
    this.store.orthographicSizeDamping = value;
  }

  get nearDamping(): DampingConstant {
    return this.store.nearDamping;
  }
  set nearDamping(value: DampingConstant) {
    this.store.nearDamping = value;
  }

  get farDamping(): DampingConstant {
    return this.store.farDamping;
  }
  set farDamping(value: DampingConstant) {
    this.store.farDamping = value;
  }

  get fovMaxSpeed(): number | null {
    return this.store.fovMaxSpeed;
  }
  set fovMaxSpeed(value: number | null) {
    this.store.fovMaxSpeed = value;
  }

  get orthographicSizeMaxSpeed(): number | null {
    return this.store.orthographicSizeMaxSpeed;
  }
  set orthographicSizeMaxSpeed(value: number | null) {
    this.store.orthographicSizeMaxSpeed = value;
  }

  get nearMaxSpeed(): number | null {
    return this.store.nearMaxSpeed;
  }
  set nearMaxSpeed(value: number | null) {
    this.store.nearMaxSpeed = value;
  }

  get farMaxSpeed(): number | null {
    return this.store.farMaxSpeed;
  }
  set farMaxSpeed(value: number | null) {
    this.store.farMaxSpeed = value;
  }

  start = (from: Readonly<Partial<CameraState>>): void => lens.start(this.store, from);
  reset = (): void => lens.reset(this.store);
  stop = (): void => lens.stop(this.store);

  update = (out: CameraState, dt: number): boolean => {
    return lens.update(out, this.store, dt);
  };
}
