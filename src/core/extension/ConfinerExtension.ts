import type { CameraState } from '../cameraState';

import * as confiner from './confiner';
import type { ConfinerBounds, ConfinerParams } from './confiner';

export type ConfinerOptions = Partial<ConfinerParams>;

/** Keeps the camera inside a box or a sphere, before the Aim. Layers override `readBounds` to read their own. */
export class ConfinerExtension<B = ConfinerBounds | null> implements ConfinerParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;

  bounds: B;
  readonly applyAfter = 'body';

  /** The record `confiner` works on. */
  readonly store: confiner.ConfinerParams;

  constructor(bounds: B, options?: ConfinerOptions) {
    this.bounds = bounds;
    this.store = confiner.create(options);
  }

  get slowingDistance(): number {
    return this.store.slowingDistance;
  }
  set slowingDistance(value: number) {
    this.store.slowingDistance = value;
  }

  update = (out: CameraState): void => confiner.update(out, this.store, this.readBounds());

  /** This frame's bounds, or `null` when there are none. */
  protected readBounds(): ConfinerBounds | null {
    return this.bounds as ConfinerBounds | null;
  }
}
