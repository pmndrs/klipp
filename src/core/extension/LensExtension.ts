import type { CameraState } from '../cameraState';

import type { DampingConstant } from '../damping/damping';
import { applyAxisSettings } from '../input/applyAxisSettings';
import type { InputAxisSettings } from '../input/axis';
import { InputAxis } from '../input/InputAxis';
import type { InputAxisOwner } from '../input/InputAxisOwner';

import * as lens from './lens';
import type { LensParams, LensState } from './lens';

export type LensOptions = Partial<LensParams> & {
  /** Settings of the `zoom` axis, the natural log of the magnification. */
  zoom?: InputAxisSettings;
};

/** Overrides lens fields with independent damping, and magnifies the view with the `zoom` input axis. */
export class LensExtension implements LensParams, InputAxisOwner {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;
  declare fov?: number;
  declare orthographicSize?: number;
  declare near?: number;
  declare far?: number;
  declare fovDamping: DampingConstant;
  declare orthographicSizeDamping: DampingConstant;
  declare nearDamping: DampingConstant;
  declare farDamping: DampingConstant;
  declare fovMaxSpeed: number;
  declare orthographicSizeMaxSpeed: number;
  declare nearMaxSpeed: number;
  declare farMaxSpeed: number;

  readonly zoom = new InputAxis();
  /** What `lens` works on, with the axis above as its `zoom`. */
  readonly state: LensState = { ...lens.createState(), zoom: this.zoom };
  readonly inputAxes = { zoom: this.zoom };
  readonly applyAfter = 'start';

  constructor(options?: LensOptions) {
    Object.assign(this, lens.createParams(options));
    applyAxisSettings(this.zoom, lens.createAxisSettings().zoom, options?.zoom);
    this.zoom.setValue(this.zoom.center);
  }

  update = (out: CameraState, dt: number, justActivated: boolean): boolean => {
    if (justActivated) lens.activate(this.state);
    return lens.update(out, this.state, this, dt);
  };

  primeFrom = (initialState: Partial<CameraState>): void => lens.prime(this.state, initialState);
}
