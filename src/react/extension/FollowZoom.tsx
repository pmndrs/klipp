import { useEffect, useImperativeHandle, useState, type Ref } from 'react';

import * as followZoom from '../../core/extension/followZoom';
import type { FollowZoomOptions } from '../../core/extension/FollowZoomExtension';

import { FollowZoomExtensionThree } from '../../three/extension/FollowZoomExtensionThree';
import type { Target } from '../../three/resolve/Target';

import { assignChanged } from '../assignChanged';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useVirtualCamera } from '../VirtualCameraContext';
import { withoutCameraFields } from '../withoutCameraFields';

export type FollowZoomProps = Omit<FollowZoomOptions, 'aspect' | 'freeHeight' | 'orthographic'> & {
  /** Target to keep the same size on screen. Unresolved targets are ignored. */
  target?: Target;
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled?: boolean;
  ref?: Ref<FollowZoomExtensionThree>;
};

/** Keeps a target the same size on screen by changing the lens. */
export function FollowZoom({ target, enabled = true, ref, ...settings }: FollowZoomProps) {
  const camera = useVirtualCamera();
  const params = withoutCameraFields(followZoom.createParams(settings));
  const [extension] = useState(() => new FollowZoomExtensionThree(target, params));
  assignChanged(extension, { ...params, enabled }, { target });

  useImperativeHandle(ref, () => extension, [extension]);
  useInvalidateOnRender();
  useEffect(() => camera.addExtension(extension), [camera, extension]);

  return null;
}
