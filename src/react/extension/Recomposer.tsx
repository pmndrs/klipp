import { useEffect, useImperativeHandle, useState, type Ref } from 'react';

import * as recomposer from '../../core/extension/recomposer';
import { RecomposerExtension, type RecomposerOptions } from '../../core/extension/RecomposerExtension';

import { assignChanged } from '../assignChanged';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useVirtualCamera } from '../VirtualCameraContext';

export type RecomposerProps = RecomposerOptions & {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled?: boolean;
  ref?: Ref<RecomposerExtension>;
};

/** Turns, rolls and zooms the finished shot. */
export function Recomposer({ enabled = true, ref, ...settings }: RecomposerProps) {
  const camera = useVirtualCamera();
  const params = recomposer.createParams(settings);
  const [extension] = useState(() => new RecomposerExtension(params));
  assignChanged(extension, { ...params, enabled });

  useImperativeHandle(ref, () => extension, [extension]);
  useInvalidateOnRender();
  useEffect(() => camera.addExtension(extension), [camera, extension]);

  return null;
}
