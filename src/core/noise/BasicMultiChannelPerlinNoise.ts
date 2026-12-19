import type { Vec3 } from 'math';

import type { CameraState } from '../cameraState';

import type { DampingConstant } from '../damping/damping';

import * as basicMultiChannelPerlin from './basicMultiChannelPerlin';
import type { BasicMultiChannelPerlinParams } from './basicMultiChannelPerlin';

export type BasicMultiChannelPerlinOptions = Omit<Partial<BasicMultiChannelPerlinParams>, 'seed'> & {
  /** Where in the noise field the six channels read. Random when omitted. */
  seed?: number;
};

/** Adds Perlin position and rotation noise to a camera state. */
export class BasicMultiChannelPerlinNoise implements BasicMultiChannelPerlinParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;

  /** The record `basicMultiChannelPerlin` works on: these settings and its history. */
  readonly store: basicMultiChannelPerlin.BasicMultiChannelPerlin;

  constructor(options?: BasicMultiChannelPerlinOptions) {
    this.store = basicMultiChannelPerlin.create(options);
    // The namespace has one fixed default, so that it stays a function of its arguments. The random one is ours.
    this.seed = options?.seed ?? Math.random() * 10000;
  }

  get positionAmplitude(): Vec3 {
    return this.store.positionAmplitude;
  }
  set positionAmplitude(value: Vec3) {
    this.store.positionAmplitude = value;
  }

  get positionFrequency(): Vec3 {
    return this.store.positionFrequency;
  }
  set positionFrequency(value: Vec3) {
    this.store.positionFrequency = value;
  }

  get rotationAmplitude(): Vec3 {
    return this.store.rotationAmplitude;
  }
  set rotationAmplitude(value: Vec3) {
    this.store.rotationAmplitude = value;
  }

  get rotationFrequency(): Vec3 {
    return this.store.rotationFrequency;
  }
  set rotationFrequency(value: Vec3) {
    this.store.rotationFrequency = value;
  }

  get amplitudeGain(): number {
    return this.store.amplitudeGain;
  }
  set amplitudeGain(value: number) {
    this.store.amplitudeGain = value;
  }

  get frequencyGain(): number {
    return this.store.frequencyGain;
  }
  set frequencyGain(value: number) {
    this.store.frequencyGain = value;
  }

  get amplitudeDamping(): DampingConstant {
    return this.store.amplitudeDamping;
  }
  set amplitudeDamping(value: DampingConstant) {
    this.store.amplitudeDamping = value;
  }

  get seed(): number {
    return this.store.seed;
  }
  set seed(value: number) {
    this.store.seed = value;
  }

  start = (from: Readonly<Partial<CameraState>>): void => basicMultiChannelPerlin.start(this.store, from);
  reset = (): void => basicMultiChannelPerlin.reset(this.store);
  stop = (): void => basicMultiChannelPerlin.stop(this.store);

  update = (out: CameraState, dt: number): void => {
    basicMultiChannelPerlin.update(out, this.store, dt);
  };
}
