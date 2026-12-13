import { useImperativeHandle, useState, type Ref } from 'react';

import * as clearShot from '../../core/groups/shotChoice';
import * as klippState from '../../core/klippState';
import { ClearShot as ClearShotCore } from '../../core/groups/ClearShot';
import type { ClearShotParams } from '../../core/groups/shotChoice';
import type { KlippParams } from '../../core/klippState';

import { assignChanged } from '../assignChanged';

import { CameraGroup, type CameraGroupProps } from './CameraGroup';

export type ClearShotProps = CameraGroupProps &
  Partial<ClearShotParams & KlippParams> & {
    ref?: Ref<ClearShotCore>;
  };

/**
 * Shows the `<VirtualCamera>` inside with the best `shotQuality`, like one with an unobstructed view of its target, and
 * cuts to it whenever it becomes the active camera.
 */
export function ClearShot({ activateAfter, minDuration, defaultBlend, customBlends, ref, ...group }: ClearShotProps) {
  const params = {
    ...clearShot.createParams({ activateAfter, minDuration }),
    ...klippState.createParams({ defaultBlend, customBlends }),
  };
  const [camera] = useState(() => new ClearShotCore(group.name, params));
  assignChanged(camera, params);
  useImperativeHandle(ref, () => camera, [camera]);

  return <CameraGroup group={camera} {...group} />;
}
