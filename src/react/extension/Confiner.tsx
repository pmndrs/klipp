import { useEffect, useImperativeHandle, useState, type Ref } from 'react';

import * as confiner from '../../core/extension/confiner';
import type { ConfinerOptions } from '../../core/extension/ConfinerExtension';

import { ConfinerExtensionThree } from '../../three/extension/ConfinerExtensionThree';
import type { ConfinerBoundsThree } from '../../three/resolve/resolveConfinerBounds';

import { assignChanged } from '../assignChanged';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useVirtualCamera } from '../VirtualCameraContext';

export type ConfinerProps = ConfinerOptions & {
  /** The box or sphere to keep the camera in: a three.js `Box3`, `Sphere` or `OBB`, or core bounds. */
  bounds?: ConfinerBoundsThree;
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled?: boolean;
  ref?: Ref<ConfinerExtensionThree>;
};

/** Keeps the camera inside a box or a sphere. */
export function Confiner({ bounds = null, enabled = true, ref, ...settings }: ConfinerProps) {
  const camera = useVirtualCamera();
  const params = confiner.createParams(settings);
  const [extension] = useState(() => new ConfinerExtensionThree(bounds, params));
  assignChanged(extension, { ...params, enabled }, { bounds });

  useImperativeHandle(ref, () => extension, [extension]);
  useInvalidateOnRender();
  useEffect(() => camera.addExtension(extension), [camera, extension]);

  return null;
}
