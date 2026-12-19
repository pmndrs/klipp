import type { CameraState } from '../cameraState';

import type { BasicMultiChannelPerlinNoise } from '../noise/BasicMultiChannelPerlinNoise';

import * as impulseListener from './impulseListener';
import { impulseField, type ImpulseField } from './ImpulseField';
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
  shake?: BasicMultiChannelPerlinNoise;
  private lastTime = NaN;
  private lastField: ImpulseField | null = null;
  private lastClock: (() => number) | null = null;

  /** The record `impulseListener` works on. */
  readonly store: impulseListener.ImpulseListenerParams;

  constructor(options?: ImpulseListenerOptions) {
    this.store = impulseListener.create(options);
    this.field = options?.field ?? impulseField;
    this.shake = options?.shake;
  }

  get channelMask(): number {
    return this.store.channelMask;
  }
  set channelMask(value: number) {
    this.store.channelMask = value;
  }

  get gain(): number {
    return this.store.gain;
  }
  set gain(value: number) {
    this.store.gain = value;
  }

  get cameraSpace(): boolean {
    return this.store.cameraSpace;
  }
  set cameraSpace(value: boolean) {
    this.store.cameraSpace = value;
  }

  reset = (): void => {
    this.lastTime = NaN;
    this.shake?.reset();
  };

  /** Apply the current impulse effect and report whether events remain active and their clock moves. */
  update = (out: CameraState, dt: number): boolean => {
    const { field } = this;
    const time = field.clock();
    const strength = impulseListener.update(out, this.store, field.state, time);
    // Another field or clock keeps its own time.
    if (field !== this.lastField || field.clock !== this.lastClock) {
      this.lastField = field;
      this.lastClock = field.clock;
      this.lastTime = NaN;
    }
    const moving = time !== this.lastTime;
    if (this.shake) {
      // The shake runs on the field's clock, so it pauses and slows down with the impulses.
      const shakeDt = !(time >= this.lastTime) ? dt : time - this.lastTime;
      this.shake.amplitudeGain = strength;
      this.shake.update(out, shakeDt);
    }
    this.lastTime = time;
    return moving && field.hasEvents;
  };
}
