import { useEffect, useImperativeHandle, useState, type Ref } from 'react';

import * as rotateWithFollowTarget from '../../core/aim/rotateWithFollowTarget';
import type { RotateWithFollowTargetOptions } from '../../core/aim/RotateWithFollowTargetAim';

import { RotateWithFollowTargetAimThree } from '../../three/aim/RotateWithFollowTargetAimThree';
import type { Target } from '../../three/resolve/Target';

import { assignChanged } from '../assignChanged';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useVirtualCamera } from '../VirtualCameraContext';

export type RotateWithFollowTargetProps = RotateWithFollowTargetOptions & {
  /** Target rotation to copy. Unresolved targets are ignored. */
  target?: Target;
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled?: boolean;
  ref?: Ref<RotateWithFollowTargetAimThree>;
};

/** Copies a target's rotation, optionally with damping. */
export function RotateWithFollowTarget({ target, enabled = true, ref, ...settings }: RotateWithFollowTargetProps) {
  const camera = useVirtualCamera();
  const params = rotateWithFollowTarget.createParams(settings);
  const [aim] = useState(() => new RotateWithFollowTargetAimThree(target, params));
  assignChanged(aim, { ...params, enabled }, { target });

  useImperativeHandle(ref, () => aim, [aim]);
  useInvalidateOnRender();
  useEffect(() => camera.setAim(aim), [camera, aim]);

  return null;
}
