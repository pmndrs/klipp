import type { CameraState } from '../cameraState';
import { pieceState, type PendingStart } from '../piece';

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
  declare fov?: number;
  declare orthographicSize?: number;
  declare near?: number;
  declare far?: number;
  declare fovDamping: DampingConstant;
  declare orthographicSizeDamping: DampingConstant;
  declare nearDamping: DampingConstant;
  declare farDamping: DampingConstant;
  declare fovMaxSpeed: number | null;
  declare orthographicSizeMaxSpeed: number | null;
  declare nearMaxSpeed: number | null;
  declare farMaxSpeed: number | null;

  readonly zoom = new InputAxis();
  /** What `lens` works on, with the axis above as its `zoom`. */
  readonly state = { ...lens.createState(), zoom: this.zoom };
  readonly [pieceState] = this.state;
  readonly inputAxes = { zoom: this.zoom };
  readonly applyAfter = 'start';

  constructor(options?: LensOptions) {
    Object.assign(this, lens.createParams(options));
    applyAxisSettings(this.zoom, lens.createAxisSettings().zoom, options?.zoom);
    this.zoom.setValue(this.zoom.center);
  }

  start = (from?: Readonly<Partial<CameraState>>): void => lens.start(this.state, from);
  readonly pendingStart: PendingStart = {
    capture: this.start,
    isPending: () => {
      const { fov, orthographicSize, near, far } = this.state.initialLens;
      return fov !== undefined || orthographicSize !== undefined || near !== undefined || far !== undefined;
    },
  };

  update = (out: CameraState, dt: number): boolean => {
    return lens.update(out, this, dt);
  };
}
