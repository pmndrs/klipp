import type { CameraState } from '../cameraState';
import type { VirtualCameraBase, VirtualCameraOptions } from '../VirtualCameraBase';

import { BlendCurves } from '../blend/BlendCurves';

import * as mixing from './mixing';
import { CameraManager } from './CameraManager';
import type { MixingParams } from './mixing';

export type MixingCameraOptions = VirtualCameraOptions & Partial<MixingParams>;

/** Mixes its children by `weights` into one shot. The child with the highest weight is the live one. */
export class MixingCamera extends CameraManager implements MixingParams {
  /** The record `mixing` works on: `weights` and the history of the mix. */
  readonly store: mixing.Mixing;

  constructor(name: string, { weights, ...options }: MixingCameraOptions = {}) {
    super(name, { ...options, defaultBlend: { curve: BlendCurves.cut, time: 0 } });
    this.store = mixing.create({ weights });
  }

  get weights(): Record<string, number> {
    return this.store.weights;
  }
  set weights(value: Record<string, number>) {
    this.store.weights = value;
  }

  protected chooseCamera(): string | null {
    return mixing.dominant(this.store, this.children.state.cameras);
  }

  protected override contributes(camera: VirtualCameraBase): boolean {
    return this.store.weights[camera.name] > 0;
  }

  protected override childWeight(name: string): number {
    return mixing.share(this.store, this.children.state.cameras, name);
  }

  protected override writeShot(out: CameraState): void {
    mixing.mix(out, this.store, this.children.state.cameras, this.klipp?.up);
  }
}
