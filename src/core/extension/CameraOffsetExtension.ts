import type { Vec3 } from 'math';

import type { CameraState } from '../cameraState';

import * as cameraOffset from './cameraOffset';
import type { CameraOffsetParams } from './cameraOffset';

export type CameraOffsetOptions = Partial<CameraOffsetParams>;

/** Moves the camera in its own space after the Body and Aim, optionally keeping the look-at target in place. */
export class CameraOffsetExtension implements CameraOffsetParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;

  /** The record `cameraOffset` works on. */
  readonly store: cameraOffset.CameraOffsetParams;

  constructor(options?: CameraOffsetOptions) {
    this.store = cameraOffset.create(options);
  }

  get offset(): Vec3 {
    return this.store.offset;
  }
  set offset(value: Vec3) {
    this.store.offset = value;
  }

  get preserveComposition(): boolean {
    return this.store.preserveComposition;
  }
  set preserveComposition(value: boolean) {
    this.store.preserveComposition = value;
  }

  get orthographic(): boolean {
    return this.store.orthographic;
  }
  set orthographic(value: boolean) {
    this.store.orthographic = value;
  }

  update = (out: CameraState): void => cameraOffset.update(out, this.store);
}
