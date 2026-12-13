import { useFrame } from '@react-three/fiber';
import { useEffect, useImperativeHandle, useState, type ReactNode, type Ref } from 'react';

import * as orbitFollow from '../../core/body/orbitFollow';
import type { OrbitFollowBody } from '../../core/body/OrbitFollowBody';
import type { InputAxisSettings } from '../../core/input/axis';

import { OrbitFollowBodyThree, type OrbitFollowThreeOptions } from '../../three/body/OrbitFollowBodyThree';
import { OrbitFollowHelperThree } from '../../three/body/OrbitFollowHelperThree';
import { resolveVec3 } from '../../three/resolve/resolveVector3';
import type { Target } from '../../three/resolve/Target';

import { assignChanged } from '../assignChanged';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useVirtualCamera } from '../VirtualCameraContext';

import { assignAxisSettings } from '../input/assignAxisSettings';
import { InputAxisOwnerContext } from '../input/InputAxisOwnerContext';

export type OrbitFollowProps = OrbitFollowThreeOptions & {
  /** Target to orbit. Unresolved targets are ignored. */
  target?: Target;
  /** Angle around the target, in degrees. */
  horizontal?: InputAxisSettings;
  /** Elevation above the target in degrees, or from the bottom to the top ring for `threeRing`. */
  vertical?: InputAxisSettings;
  /** Natural log of the radius scale. */
  radial?: InputAxisSettings;
  /** `horizontal.autoNormalize`: keeps it inside its range after each drag. */
  autoNormalize?: boolean;
  /** Draws the orbit in the scene. */
  debug?: boolean;
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled?: boolean;
  ref?: Ref<OrbitFollowBodyThree>;
  /** Nested `<InputController>` picks up `horizontal`/`vertical`/`radial` without an explicit `target`. */
  children?: ReactNode;
};

function applyAxes(body: OrbitFollowBodyThree, { horizontal, vertical, radial, autoNormalize }: OrbitFollowProps) {
  const defaults = orbitFollow.createAxisSettings();
  defaults.horizontal.autoNormalize = autoNormalize;
  assignAxisSettings(body.horizontal, defaults.horizontal, horizontal);
  assignAxisSettings(body.vertical, defaults.vertical, vertical);
  assignAxisSettings(body.radial, defaults.radial, radial);
}

/** Orbits a target, driven by the `horizontal`, `vertical` and `radial` axes. */
export function OrbitFollow({
  target,
  targetOffset,
  horizontal,
  vertical,
  radial,
  autoNormalize = false,
  debug = false,
  enabled = true,
  ref,
  children,
  ...settings
}: OrbitFollowProps) {
  const camera = useVirtualCamera();
  const { targetOffset: defaultTargetOffset, ...params } = orbitFollow.createParams(settings);
  const [body] = useState(() => {
    const created = new OrbitFollowBodyThree(target, params);
    applyAxes(created, { horizontal, vertical, radial, autoNormalize });
    for (const axis of [created.horizontal, created.vertical, created.radial]) axis.setValue(axis.center);
    return created;
  });
  assignChanged(
    body,
    { ...params, enabled, targetOffset: resolveVec3([0, 0, 0], targetOffset ?? defaultTargetOffset) },
    { target },
  );
  applyAxes(body, { horizontal, vertical, radial, autoNormalize });

  useImperativeHandle(ref, () => body, [body]);
  useInvalidateOnRender();
  useEffect(() => camera.setBody(body), [camera, body]);

  return (
    <InputAxisOwnerContext.Provider value={body}>
      {children}
      {debug && <OrbitDebug body={body} />}
    </InputAxisOwnerContext.Provider>
  );
}

/** Draws `body`'s orbit in the scene. */
export function OrbitDebug({ body }: { body: OrbitFollowBody<unknown> }) {
  const [helper] = useState(() => new OrbitFollowHelperThree());
  useEffect(() => () => helper.dispose(), [helper]);
  useFrame(() => helper.sync(body));
  return <primitive object={helper} />;
}
