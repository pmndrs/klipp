import { useThree } from '@react-three/fiber';
import { useEffect, useImperativeHandle, useState, type Ref } from 'react';

import * as impulseListener from '../../core/impulse/impulseListener';
import { impulseField } from '../../core/impulse/ImpulseField';
import { ImpulseListenerNoise, type ImpulseListenerOptions } from '../../core/impulse/ImpulseListenerNoise';

import { assignChanged } from '../assignChanged';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useVirtualCamera } from '../VirtualCameraContext';

import type { BasicMultiChannelPerlinProps } from '../noise/BasicMultiChannelPerlin';
import { useBasicMultiChannelPerlinNoise } from '../noise/useBasicMultiChannelPerlinNoise';

/** Perlin shake options driven by the current impulse strength. */
export type ImpulseShakeProps = Omit<BasicMultiChannelPerlinProps, 'amplitudeGain' | 'enabled' | 'ref'>;

export type ImpulseListenerProps = Omit<ImpulseListenerOptions, 'shake'> & {
  /** Optional Perlin shake driven by the impulse strength. */
  shake?: ImpulseShakeProps;
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled?: boolean;
  ref?: Ref<ImpulseListenerNoise>;
};

/** Adds impulse-driven camera shake and kick. */
export function ImpulseListener({
  shake,
  enabled = true,
  field = impulseField,
  ref,
  ...settings
}: ImpulseListenerProps) {
  const camera = useVirtualCamera();
  const invalidate = useThree((state) => state.invalidate);
  const params = impulseListener.createParams(settings);
  const [listener] = useState(() => new ImpulseListenerNoise({ ...params, field }));
  assignChanged(listener, { ...params, field, enabled });

  useImperativeHandle(ref, () => listener, [listener]);
  useInvalidateOnRender();
  useEffect(() => camera.addNoise(listener), [camera, listener]);
  useEffect(() => field.subscribeImpulses(invalidate), [field, invalidate]);

  return shake ? <ImpulseListenerShake listener={listener} {...shake} /> : null;
}

function ImpulseListenerShake({ listener, ...props }: ImpulseShakeProps & { listener: ImpulseListenerNoise }) {
  const shakeNoise = useBasicMultiChannelPerlinNoise(props);

  useEffect(() => {
    listener.shake = shakeNoise;
    return () => {
      listener.shake = undefined;
    };
  }, [listener, shakeNoise]);

  return null;
}
