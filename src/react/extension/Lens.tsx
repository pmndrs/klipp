import { useEffect, useImperativeHandle, useState, type ReactNode, type Ref } from 'react';

import * as lens from '../../core/extension/lens';
import { LensExtension, type LensOptions } from '../../core/extension/LensExtension';

import { assignChanged } from '../assignChanged';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useVirtualCamera } from '../VirtualCameraContext';

import { assignAxisSettings } from '../input/assignAxisSettings';
import { InputAxisOwnerContext } from '../input/InputAxisOwnerContext';

export type LensProps = LensOptions & {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled?: boolean;
  ref?: Ref<LensExtension>;
  /** Nested `<InputController>` picks up `zoom` without an explicit `target`. */
  children?: ReactNode;
};

/** Animates the camera lens without forcing a React re-render, and magnifies it with the `zoom` input axis. */
export function Lens({ enabled = true, ref, zoom, children, ...settings }: LensProps) {
  const camera = useVirtualCamera();
  const params = lens.createParams(settings);
  const [extension] = useState(() => new LensExtension({ ...params, zoom }));
  assignChanged(extension, { ...params, enabled });
  assignAxisSettings(extension.zoom, lens.createAxisSettings().zoom, zoom);

  useImperativeHandle(ref, () => extension, [extension]);
  useInvalidateOnRender();
  useEffect(() => camera.addExtension(extension), [camera, extension]);

  return <InputAxisOwnerContext.Provider value={extension}>{children}</InputAxisOwnerContext.Provider>;
}
