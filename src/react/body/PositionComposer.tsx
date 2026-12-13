import { useEffect, useImperativeHandle, useState, type Ref } from 'react';

import * as positionComposer from '../../core/body/positionComposer';
import * as debugZones from '../../core/debug/debugZones';

import {
  PositionComposerBodyThree,
  type PositionComposerThreeOptions,
} from '../../three/body/PositionComposerBodyThree';
import { resolveVec3 } from '../../three/resolve/resolveVector3';
import type { Target } from '../../three/resolve/Target';

import { assignChanged } from '../assignChanged';
import { DebugZoneOverlay } from '../DebugZoneOverlay';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useVirtualCamera } from '../VirtualCameraContext';
import { withoutCameraFields } from '../withoutCameraFields';

export type PositionComposerProps = Omit<PositionComposerThreeOptions, 'aspect' | 'freeHeight' | 'orthographic'> & {
  /** Target to compose around. Unresolved targets are ignored. */
  target?: Target;
  /** Draws the `deadZone` and `hardLimit` overlays. */
  debug?: boolean;
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled?: boolean;
  ref?: Ref<PositionComposerBodyThree>;
};

/** Positions the camera around a target while maintaining screen composition. */
export function PositionComposer({
  target,
  targetOffset,
  debug = false,
  enabled = true,
  ref,
  ...settings
}: PositionComposerProps) {
  const camera = useVirtualCamera();
  const { targetOffset: defaultTargetOffset, ...params } = withoutCameraFields(positionComposer.createParams(settings));
  const [body] = useState(() => new PositionComposerBodyThree(target, params));
  assignChanged(
    body,
    {
      ...params,
      enabled,
      targetOffset: resolveVec3([0, 0, 0], targetOffset ?? defaultTargetOffset),
      radius: settings.radius,
      size: settings.size,
    },
    { target },
  );

  useImperativeHandle(ref, () => body, [body]);
  useInvalidateOnRender();
  useEffect(() => camera.setBody(body), [camera, body]);

  if (!debug) return null;
  return (
    <DebugZoneOverlay
      zones={debugZones.composer(body.screenPosition, body.deadZone, body.hardLimit)}
      crosshair={body.screenPosition}
    />
  );
}
