import { useEffect, useImperativeHandle, type Ref } from 'react';

import type {
  BasicMultiChannelPerlinNoiseThree,
  BasicMultiChannelPerlinThreeOptions,
} from '../../three/noise/BasicMultiChannelPerlinNoiseThree';

import { assignChanged } from '../assignChanged';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useVirtualCamera } from '../VirtualCameraContext';

import { useBasicMultiChannelPerlinNoise } from './useBasicMultiChannelPerlinNoise';

export type BasicMultiChannelPerlinProps = BasicMultiChannelPerlinThreeOptions & {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled?: boolean;
  ref?: Ref<BasicMultiChannelPerlinNoiseThree>;
};

/** Adds position and rotation noise to the camera. */
export function BasicMultiChannelPerlin({ enabled = true, ref, ...props }: BasicMultiChannelPerlinProps) {
  const camera = useVirtualCamera();
  const noise = useBasicMultiChannelPerlinNoise(props);
  assignChanged(noise, { enabled });

  useImperativeHandle(ref, () => noise, [noise]);
  useInvalidateOnRender();
  useEffect(() => camera.addNoise(noise), [camera, noise]);

  return null;
}
