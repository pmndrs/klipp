import { useEffect, useImperativeHandle, useState, type Ref } from 'react';

import * as follow from '../../core/body/follow';

import { FollowBodyThree, type FollowThreeOptions } from '../../three/body/FollowBodyThree';
import { resolveVec3 } from '../../three/resolve/resolveVector3';
import type { Target } from '../../three/resolve/Target';

import { assignChanged } from '../assignChanged';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useVirtualCamera } from '../VirtualCameraContext';

export type FollowProps = FollowThreeOptions & {
  /** Target to follow. Unresolved targets are ignored. */
  target?: Target;
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled?: boolean;
  ref?: Ref<FollowBodyThree>;
};

/** Follows a target with a configurable offset and rotation frame. */
export function Follow({ target, offset, enabled = true, ref, ...settings }: FollowProps) {
  const camera = useVirtualCamera();
  const { offset: defaultOffset, ...params } = follow.createParams(settings);
  const [body] = useState(() => new FollowBodyThree(target, params));
  assignChanged(body, { ...params, enabled, offset: resolveVec3([0, 0, 0], offset ?? defaultOffset) }, { target });

  useImperativeHandle(ref, () => body, [body]);
  useInvalidateOnRender();
  useEffect(() => camera.setBody(body), [camera, body]);

  return null;
}
