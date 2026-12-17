import type { Vec3 } from 'math';

import type { CameraState } from '../cameraState';

import type { DampingConstant } from '../damping/damping';

import * as basicMultiChannelPerlin from './basicMultiChannelPerlin';
import type { BasicMultiChannelPerlinParams, BasicMultiChannelPerlinState } from './basicMultiChannelPerlin';

export type BasicMultiChannelPerlinOptions = Omit<Partial<BasicMultiChannelPerlinParams>, 'seed'> & {
  /** Where in the noise field the six channels read. Random when omitted. */
  seed?: number;
};

/** Adds Perlin position and rotation noise to a camera state. */
export class BasicMultiChannelPerlinNoise implements BasicMultiChannelPerlinParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;
  declare positionAmplitude: Vec3;
  declare positionFrequency: Vec3;
  declare rotationAmplitude: Vec3;
  declare rotationFrequency: Vec3;
  declare amplitudeGain: number;
  declare frequencyGain: number;
  declare amplitudeDamping: DampingConstant;
  declare seed: number;

  readonly state: BasicMultiChannelPerlinState;

  constructor(options?: BasicMultiChannelPerlinOptions) {
    Object.assign(this, basicMultiChannelPerlin.createParams(options));
    // The namespace has one fixed default, so that it stays a function of its arguments. The random one is ours.
    this.seed = options?.seed ?? Math.random() * 10000;
    this.state = basicMultiChannelPerlin.createState();
  }

  update = (out: CameraState, dt: number, justActivated: boolean): void => {
    if (justActivated) basicMultiChannelPerlin.activate(this.state);
    basicMultiChannelPerlin.update(out, this.state, this, dt);
  };
}
