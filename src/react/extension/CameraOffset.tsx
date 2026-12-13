import { useEffect, useImperativeHandle, useState, type Ref } from 'react';

import * as cameraOffset from '../../core/extension/cameraOffset';

import {
  CameraOffsetExtensionThree,
  type CameraOffsetThreeOptions,
} from '../../three/extension/CameraOffsetExtensionThree';
import { resolveVec3 } from '../../three/resolve/resolveVector3';

import { assignChanged } from '../assignChanged';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useVirtualCamera } from '../VirtualCameraContext';
import { withoutCameraFields } from '../withoutCameraFields';

export type CameraOffsetProps = Omit<CameraOffsetThreeOptions, 'orthographic'> & {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled?: boolean;
  ref?: Ref<CameraOffsetExtensionThree>;
};

/** Moves the camera in its own space after the Body and Aim. */
export function CameraOffset({ offset, enabled = true, ref, ...settings }: CameraOffsetProps) {
  const camera = useVirtualCamera();
  const { offset: defaultOffset, ...params } = withoutCameraFields(cameraOffset.createParams(settings));
  const [extension] = useState(() => new CameraOffsetExtensionThree(params));
  assignChanged(extension, { ...params, enabled, offset: resolveVec3([0, 0, 0], offset ?? defaultOffset) });

  useImperativeHandle(ref, () => extension, [extension]);
  useInvalidateOnRender();
  useEffect(() => camera.addExtension(extension), [camera, extension]);

  return null;
}
