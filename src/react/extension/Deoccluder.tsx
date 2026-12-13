import { useEffect, useImperativeHandle, useState, type Ref } from 'react';

import * as deoccluder from '../../core/extension/deoccluder';
import { DeoccluderExtension, type DeoccluderOptions } from '../../core/extension/DeoccluderExtension';
import type { Obstacles } from '../../core/Obstacles';

import type { RefLike } from '../../three/resolve/Target';

import { assignChanged } from '../assignChanged';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useObstacles } from '../useObstacles';
import { useVirtualCamera } from '../VirtualCameraContext';

export type DeoccluderProps = Omit<DeoccluderOptions, 'obstacles'> & {
  /** Obstacles of its own, or a ref to them, in place of the `obstacles` of `<Klipp>`. */
  obstacles?: Obstacles | RefLike<Obstacles | null> | null;
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled?: boolean;
  ref?: Ref<DeoccluderExtension>;
};

/** Moves the camera in front of obstacles between it and its target, with the `obstacles` of `<Klipp>`. */
export function Deoccluder({ obstacles = null, enabled = true, ref, ...settings }: DeoccluderProps) {
  const camera = useVirtualCamera();
  const own = useObstacles(obstacles);
  const params = deoccluder.createParams(settings);
  const [extension] = useState(() => new DeoccluderExtension({ ...params, obstacles: own }));
  assignChanged(extension, { ...params, enabled }, { obstacles: own });

  useImperativeHandle(ref, () => extension, [extension]);
  useInvalidateOnRender();
  useEffect(() => camera.addExtension(extension), [camera, extension]);

  return null;
}
