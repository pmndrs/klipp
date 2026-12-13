import { useEffect, useImperativeHandle, useState, type Ref } from 'react';

import * as hardLookAt from '../../core/aim/hardLookAt';
import type { HardLookAtOptions } from '../../core/aim/HardLookAtAim';

import { HardLookAtAimThree } from '../../three/aim/HardLookAtAimThree';
import type { Target } from '../../three/resolve/Target';

import { assignChanged } from '../assignChanged';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useVirtualCamera } from '../VirtualCameraContext';

export type HardLookAtProps = HardLookAtOptions & {
  /** Target to look at. Unresolved targets are ignored. */
  target?: Target;
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled?: boolean;
  ref?: Ref<HardLookAtAimThree>;
};

/** Rotates the camera to look straight at a target. */
export function HardLookAt({ target, enabled = true, ref, ...settings }: HardLookAtProps) {
  const camera = useVirtualCamera();
  const params = hardLookAt.createParams(settings);
  const [aim] = useState(() => new HardLookAtAimThree(target, params));
  assignChanged(aim, { ...params, enabled }, { target });

  useImperativeHandle(ref, () => aim, [aim]);
  useInvalidateOnRender();
  useEffect(() => camera.setAim(aim), [camera, aim]);

  return null;
}
