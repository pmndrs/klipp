import type { CameraState } from '../cameraState';

import type { BasicMultiChannelPerlinNoise } from '../noise/BasicMultiChannelPerlinNoise';

import * as impulseListener from './impulseListener';
import type { ImpulseField } from './ImpulseField';
import type { ImpulseListenerParams } from './impulseListener';

export type ImpulseListenerOptions = Partial<ImpulseListenerParams> & {
  /** Perlin shake driven by the impulse strength. */
  shake?: BasicMultiChannelPerlinNoise;
};

/** Applies impulse offsets and optional strength-driven Perlin shake. */
export class ImpulseListenerNoise implements ImpulseListenerParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;
  declare field: ImpulseField;
  declare channelMask: number;
  declare gain: number;
  declare cameraSpace: boolean;
  shake?: BasicMultiChannelPerlinNoise;
  private lastTime = NaN;

  constructor(options?: ImpulseListenerOptions) {
    Object.assign(this, impulseListener.createParams(options));
    this.shake = options?.shake;
  }

  /** Apply the current impulse effect and report whether events remain active. */
  update = (out: CameraState, dt: number, justActivated: boolean): boolean => {
    const strength = impulseListener.update(out, this);
    if (this.shake) {
      // The shake runs on the field's clock, so it pauses and slows down with the impulses.
      const time = this.field.clock();
      const shakeDt = justActivated || !(time >= this.lastTime) ? dt : time - this.lastTime;
      this.lastTime = time;
      this.shake.amplitudeGain = strength;
      this.shake.update(out, shakeDt, justActivated);
    }

    return this.field.hasEvents;
  };
}
