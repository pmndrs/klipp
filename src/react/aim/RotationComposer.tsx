import { useEffect, useImperativeHandle, useState, type Ref } from 'react';

import * as rotationComposer from '../../core/aim/rotationComposer';
import * as debugZones from '../../core/debug/debugZones';

import { RotationComposerAimThree, type RotationComposerThreeOptions } from '../../three/aim/RotationComposerAimThree';
import { resolveVec3 } from '../../three/resolve/resolveVector3';
import type { Target } from '../../three/resolve/Target';

import { assignChanged } from '../assignChanged';
import { DebugZoneOverlay } from '../DebugZoneOverlay';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useVirtualCamera } from '../VirtualCameraContext';
import { withoutCameraFields } from '../withoutCameraFields';

export type RotationComposerProps = Omit<RotationComposerThreeOptions, 'aspect' | 'freeHeight' | 'orthographic'> & {
  /** Target to compose at `screenPosition`. Unresolved targets are ignored. */
  target?: Target;
  /** Draws the `deadZone` and `hardLimit` overlays. */
  debug?: boolean;
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled?: boolean;
  ref?: Ref<RotationComposerAimThree>;
};

/** Keeps a target within a chosen screen region by rotating the camera. */
export function RotationComposer({
  target,
  targetOffset,
  debug = false,
  enabled = true,
  ref,
  ...settings
}: RotationComposerProps) {
  const camera = useVirtualCamera();
  const { targetOffset: defaultTargetOffset, ...params } = withoutCameraFields(rotationComposer.createParams(settings));
  const [aim] = useState(() => new RotationComposerAimThree(target, params));
  assignChanged(
    aim,
    {
      ...params,
      enabled,
      targetOffset: resolveVec3([0, 0, 0], targetOffset ?? defaultTargetOffset),
      radius: settings.radius,
      size: settings.size,
    },
    { target },
  );

  useImperativeHandle(ref, () => aim, [aim]);
  useInvalidateOnRender();
  useEffect(() => camera.setAim(aim), [camera, aim]);

  if (!debug) return null;
  return (
    <DebugZoneOverlay
      zones={debugZones.composer(aim.screenPosition, aim.deadZone, aim.hardLimit)}
      crosshair={aim.screenPosition}
    />
  );
}
