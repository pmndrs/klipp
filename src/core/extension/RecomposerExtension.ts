import type { CameraState } from '../cameraState';

import * as recomposer from './recomposer';
import type { RecomposerParams } from './recomposer';

export type RecomposerOptions = Partial<RecomposerParams>;

/** Turns, rolls and zooms the finished shot, for a final touch on a composition. */
export class RecomposerExtension implements RecomposerParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;

  /** The record `recomposer` works on. */
  readonly store: recomposer.RecomposerParams;

  constructor(options?: RecomposerOptions) {
    this.store = recomposer.create(options);
  }

  get tilt(): number {
    return this.store.tilt;
  }
  set tilt(value: number) {
    this.store.tilt = value;
  }

  get pan(): number {
    return this.store.pan;
  }
  set pan(value: number) {
    this.store.pan = value;
  }

  get dutch(): number {
    return this.store.dutch;
  }
  set dutch(value: number) {
    this.store.dutch = value;
  }

  get zoomScale(): number {
    return this.store.zoomScale;
  }
  set zoomScale(value: number) {
    this.store.zoomScale = value;
  }

  update = (out: CameraState): void => recomposer.update(out, this.store);
}
