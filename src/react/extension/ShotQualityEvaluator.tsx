import { useEffect, useImperativeHandle, useState, type Ref } from 'react';

import * as shotQualityEvaluator from '../../core/extension/shotQualityEvaluator';
import {
  ShotQualityEvaluatorExtension,
  type ShotQualityEvaluatorOptions,
} from '../../core/extension/ShotQualityEvaluatorExtension';
import type { Obstacles } from '../../core/Obstacles';

import type { RefLike } from '../../three/resolve/Target';

import { assignChanged } from '../assignChanged';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useObstacles } from '../useObstacles';
import { useVirtualCamera } from '../VirtualCameraContext';
import { withoutCameraFields } from '../withoutCameraFields';

export type ShotQualityEvaluatorProps = Omit<
  ShotQualityEvaluatorOptions,
  'aspect' | 'freeHeight' | 'orthographic' | 'obstacles'
> & {
  /** Obstacles of its own, or a ref to them, in place of the `obstacles` of `<Klipp>`. */
  obstacles?: Obstacles | RefLike<Obstacles | null> | null;
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled?: boolean;
  ref?: Ref<ShotQualityEvaluatorExtension>;
};

/** Judges the finished shot by whether the camera sees its target and how far it is, with the `obstacles` of `<Klipp>`. */
export function ShotQualityEvaluator({
  obstacles = null,
  enabled = true,
  ref,
  ...settings
}: ShotQualityEvaluatorProps) {
  const camera = useVirtualCamera();
  const own = useObstacles(obstacles);
  const params = withoutCameraFields(shotQualityEvaluator.createParams(settings));
  const [extension] = useState(() => new ShotQualityEvaluatorExtension({ ...params, obstacles: own }));
  assignChanged(extension, { ...params, enabled }, { obstacles: own });

  useImperativeHandle(ref, () => extension, [extension]);
  useInvalidateOnRender();
  useEffect(() => camera.addExtension(extension), [camera, extension]);

  return null;
}
