import { useEffect, useImperativeHandle, useState, type Ref } from 'react';

import * as shotQualityEvaluator from '../../core/extension/shotQualityEvaluator';
import {
  ShotQualityEvaluatorExtension,
  type ShotQualityEvaluatorOptions,
} from '../../core/extension/ShotQualityEvaluatorExtension';

import { useKlipp } from '../KlippContext';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useVirtualCamera } from '../VirtualCameraContext';
import { withoutCameraFields } from '../withoutCameraFields';

export type ShotQualityEvaluatorProps = Omit<ShotQualityEvaluatorOptions, 'aspect' | 'freeHeight' | 'orthographic'> & {
  ref?: Ref<ShotQualityEvaluatorExtension>;
};

/** Judges the finished shot by whether the camera sees its target and how far it is, with the `obstacles` of `<Klipp>`. */
export function ShotQualityEvaluator({ obstacles = null, ref, ...settings }: ShotQualityEvaluatorProps) {
  const klipp = useKlipp();
  const camera = useVirtualCamera();
  const params = withoutCameraFields(shotQualityEvaluator.createParams(settings));
  const [extension] = useState(() => new ShotQualityEvaluatorExtension({ ...params, obstacles }));
  extension.obstacles = obstacles;
  Object.assign(extension, params);

  useImperativeHandle(ref, () => extension, [extension]);
  useInvalidateOnRender();
  useEffect(() => camera.addExtension(extension), [camera, extension]);
  useEffect(() => {
    if (!obstacles?.update) return;
    return klipp.registerUpdate(() => obstacles.update?.());
  }, [klipp, obstacles]);

  return null;
}
