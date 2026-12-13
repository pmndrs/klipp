import { useEffect, useImperativeHandle, useState, type Ref } from 'react';

import * as decollider from '../../core/extension/decollider';
import { DecolliderExtension, type DecolliderOptions } from '../../core/extension/DecolliderExtension';
import type { Obstacles } from '../../core/Obstacles';

import type { RefLike } from '../../three/resolve/Target';

import { assignChanged } from '../assignChanged';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useObstacles } from '../useObstacles';
import { useVirtualCamera } from '../VirtualCameraContext';

export type DecolliderProps = Omit<DecolliderOptions, 'obstacles' | 'terrain'> & {
  /** Obstacles of its own, or a ref to them, in place of the `obstacles` of `<Klipp>`. */
  obstacles?: Obstacles | RefLike<Obstacles | null> | null;
  /** The ground to keep the camera above, or a ref to it. */
  terrain?: Obstacles | RefLike<Obstacles | null> | null;
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled?: boolean;
  ref?: Ref<DecolliderExtension>;
};

/** Keeps the camera above the `terrain` and out of the `obstacles` of `<Klipp>`. */
export function Decollider({ obstacles = null, terrain = null, enabled = true, ref, ...settings }: DecolliderProps) {
  const camera = useVirtualCamera();
  const own = useObstacles(obstacles);
  const ground = useObstacles(terrain, false);
  const params = decollider.createParams(settings);
  const [extension] = useState(() => new DecolliderExtension({ ...params, obstacles: own, terrain: ground }));
  assignChanged(extension, { ...params, enabled }, { obstacles: own, terrain: ground });

  useImperativeHandle(ref, () => extension, [extension]);
  useInvalidateOnRender();
  useEffect(() => camera.addExtension(extension), [camera, extension]);

  return null;
}
