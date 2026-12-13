import { useEffect, useImperativeHandle, useState, type Ref } from 'react';

import * as splineDollyLookAtTargets from '../../core/aim/splineDollyLookAtTargets';
import type { SplineDollyLookAtTargetsOptions } from '../../core/aim/SplineDollyLookAtTargetsAim';

import { SplineDollyLookAtTargetsAimThree } from '../../three/aim/SplineDollyLookAtTargetsAimThree';
import type { Target } from '../../three/resolve/Target';

import { assignChanged } from '../assignChanged';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useVirtualCamera } from '../VirtualCameraContext';

export type SplineDollyLookAtTargetsProps = SplineDollyLookAtTargetsOptions<Target> & {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled?: boolean;
  ref?: Ref<SplineDollyLookAtTargetsAimThree>;
};

/** Looks along the path of the camera's `<Body.SplineDolly>`, or at the targets placed along it. */
export function SplineDollyLookAtTargets({ enabled = true, ref, ...settings }: SplineDollyLookAtTargetsProps) {
  const camera = useVirtualCamera();
  const { targets, ...params } = splineDollyLookAtTargets.createParams<Target>(settings);
  const [aim] = useState(() => new SplineDollyLookAtTargetsAimThree({ ...params, targets }));
  assignChanged(aim, { ...params, enabled }, { targets });

  useImperativeHandle(ref, () => aim, [aim]);
  useInvalidateOnRender();
  useEffect(() => camera.setAim(aim), [camera, aim]);

  return null;
}
