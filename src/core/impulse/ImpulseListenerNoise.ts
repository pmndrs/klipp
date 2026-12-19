import type { CameraState } from '../cameraState';

import type { BasicMultiChannelPerlinNoise } from '../noise/BasicMultiChannelPerlinNoise';

import * as impulseListener from './impulseListener';
import { compactShapes, impulseField, type ImpulseField } from './ImpulseField';
import type { ImpulseListenerParams } from './impulseListener';

export type ImpulseListenerOptions = Partial<ImpulseListenerParams> & {
  /** Impulse field to sample. The shared `impulseField` when omitted. */
  field?: ImpulseField;
  /** Perlin shake driven by the impulse strength. */
  shake?: BasicMultiChannelPerlinNoise;
};

/** Applies impulse offsets and optional strength-driven Perlin shake. */
export class ImpulseListenerNoise implements ImpulseListenerParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;
  /** Impulse field to sample. */
  field: ImpulseField;
  declare channelMask: number;
  declare gain: number;
  declare cameraSpace: boolean;
  shake?: BasicMultiChannelPerlinNoise;
  private lastTime = NaN;
  private lastField: ImpulseField | null = null;
  private lastClock: (() => number) | null = null;

  constructor(options?: ImpulseListenerOptions) {
    Object.assign(this, impulseListener.createParams(options));
    this.field = options?.field ?? impulseField;
    this.shake = options?.shake;
  }

  /** Apply the current impulse effect and report whether events remain active and their clock moves. */
  update = (out: CameraState, dt: number, justActivated: boolean): boolean => {
    const { field } = this;
    const time = field.clock();
    const count = field.state.events.length;
    const strength = impulseListener.update(out, this, field.state, time, field.shapes);
    if (field.state.events.length !== count) compactShapes(field);
    // Another field or clock keeps its own time.
    if (field !== this.lastField || field.clock !== this.lastClock) {
      this.lastField = field;
      this.lastClock = field.clock;
      this.lastTime = NaN;
    }
    const moving = justActivated || time !== this.lastTime;
    if (this.shake) {
      // The shake runs on the field's clock, so it pauses and slows down with the impulses.
      const shakeDt = justActivated || !(time >= this.lastTime) ? dt : time - this.lastTime;
      this.shake.amplitudeGain = strength;
      this.shake.update(out, shakeDt, justActivated);
    }
    this.lastTime = time;
    return moving && field.hasEvents;
  };
}
