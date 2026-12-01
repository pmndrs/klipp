import { useEffect, useImperativeHandle, useState, type Ref } from 'react';

import * as deoccluder from '../../core/extension/deoccluder';
import { DeoccluderExtension, type DeoccluderOptions } from '../../core/extension/DeoccluderExtension';

import { useKlipp } from '../KlippContext';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useVirtualCamera } from '../VirtualCameraContext';

export type DeoccluderProps = DeoccluderOptions & { ref?: Ref<DeoccluderExtension> };

/** Moves the camera in front of obstacles between it and its target, with the `obstacles` of `<Klipp>`. */
export function Deoccluder({ obstacles = null, ref, ...settings }: DeoccluderProps) {
  const klipp = useKlipp();
  const camera = useVirtualCamera();
  const params = deoccluder.createParams(settings);
  const [extension] = useState(() => new DeoccluderExtension({ ...params, obstacles }));
  extension.obstacles = obstacles;
  Object.assign(extension, params);

  useImperativeHandle(ref, () => extension, [extension]);
  useInvalidateOnRender();
  useEffect(() => camera.addExtension(extension), [camera, extension]);
  useEffect(() => {
    if (!obstacles?.update) return;
    return klipp.registerUpdate(() => obstacles.update?.());
  }, [klipp, obstacles]);

  return null;
}
