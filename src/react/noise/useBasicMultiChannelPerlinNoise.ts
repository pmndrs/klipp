import { useState } from 'react';

import * as basicMultiChannelPerlin from '../../core/noise/basicMultiChannelPerlin';

import { BasicMultiChannelPerlinNoiseThree } from '../../three/noise/BasicMultiChannelPerlinNoiseThree';
import { resolveVec3 } from '../../three/resolve/resolveVector3';

import { assignChanged } from '../assignChanged';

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
  assignChanged(noise, {
    ...params,
    seed: seed ?? noise.seed,
    positionAmplitude: resolveVec3([0, 0, 0], positionAmplitude ?? defaultPositionAmplitude),
    positionFrequency: resolveVec3([0, 0, 0], positionFrequency ?? defaultPositionFrequency),
    rotationAmplitude: resolveVec3([0, 0, 0], rotationAmplitude ?? defaultRotationAmplitude),
    rotationFrequency: resolveVec3([0, 0, 0], rotationFrequency ?? defaultRotationFrequency),
  });

  return noise;
}
