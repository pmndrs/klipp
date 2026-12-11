import { useState } from 'react';

import * as basicMultiChannelPerlin from '../../core/noise/basicMultiChannelPerlin';

import { BasicMultiChannelPerlinNoiseThree } from '../../three/noise/BasicMultiChannelPerlinNoiseThree';
import { resolveVec3 } from '../../three/resolve/resolveVector3';

import type { BasicMultiChannelPerlinProps } from './BasicMultiChannelPerlin';

/** Creates and synchronizes a shared Perlin noise instance from props. */
export function useBasicMultiChannelPerlinNoise({
  positionAmplitude,
  positionFrequency,
  rotationAmplitude,
  rotationFrequency,
  seed,
  ...settings
}: Omit<BasicMultiChannelPerlinProps, 'enabled' | 'ref'>): BasicMultiChannelPerlinNoiseThree {
  const {
    positionAmplitude: defaultPositionAmplitude,
    positionFrequency: defaultPositionFrequency,
    rotationAmplitude: defaultRotationAmplitude,
    rotationFrequency: defaultRotationFrequency,
    ...params
  } = basicMultiChannelPerlin.createParams(settings);
  const [noise] = useState(() => new BasicMultiChannelPerlinNoiseThree({ ...params, seed }));
  Object.assign(noise, params);
  resolveVec3(noise.positionAmplitude, positionAmplitude ?? defaultPositionAmplitude);
  resolveVec3(noise.positionFrequency, positionFrequency ?? defaultPositionFrequency);
  resolveVec3(noise.rotationAmplitude, rotationAmplitude ?? defaultRotationAmplitude);
  resolveVec3(noise.rotationFrequency, rotationFrequency ?? defaultRotationFrequency);

  return noise;
}
