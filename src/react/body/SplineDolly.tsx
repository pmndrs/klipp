import { useFrame } from '@react-three/fiber';
import { useEffect, useImperativeHandle, useMemo, useState, type Ref } from 'react';

import * as splineDolly from '../../core/body/splineDolly';
import type { Spline } from '../../core/spline';

import { SplineDollyBodyThree, type SplineDollyThreeOptions } from '../../three/body/SplineDollyBodyThree';
import { SplineHelperThree } from '../../three/body/SplineHelperThree';
import { toSpline, type SplineSource } from '../../three/createSpline';
import { resolveVec3 } from '../../three/resolve/resolveVector3';

import { assignChanged } from '../assignChanged';
import { useInvalidateOnRender } from '../useInvalidateOnRender';
import { useVirtualCamera } from '../VirtualCameraContext';

export type SplineDollyProps = Omit<SplineDollyThreeOptions, 'spline'> & {
  /**
   * The path: a curve, its points or a `Spline`. Built again when this, `closed` or `tension` changes, not when its
   * points move.
   */
  spline?: SplineSource | Spline | null;
  /** Draws the path, its knots and the camera's point on it. */
  debug?: boolean;
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled?: boolean;
  ref?: Ref<SplineDollyBodyThree>;
};

/** Moves the camera along a path, to `position` or by itself. */
export function SplineDolly({
  target,
  spline: source,
  closed = false,
  tension = 0,
  splineOffset,
  debug = false,
  enabled = true,
  ref,
  ...settings
}: SplineDollyProps) {
  const camera = useVirtualCamera();
  const path = useMemo(() => toSpline(source, { closed, tension }) ?? null, [source, closed, tension]);
  const {
    splineOffset: defaultSplineOffset,
    spline,
    ...params
  } = splineDolly.createParams({ ...settings, spline: path });
  const [body] = useState(() => new SplineDollyBodyThree({ ...params, spline, target }));
  assignChanged(
    body,
    { ...params, enabled, splineOffset: resolveVec3([0, 0, 0], splineOffset ?? defaultSplineOffset) },
    { target, spline },
  );

  useImperativeHandle(ref, () => body, [body]);
  useInvalidateOnRender();
  useEffect(() => camera.setBody(body), [camera, body]);

  return debug ? <SplineDebug body={body} /> : null;
}

function SplineDebug({ body }: { body: SplineDollyBodyThree }) {
  const [helper] = useState(() => new SplineHelperThree());
  useEffect(() => () => helper.dispose(), [helper]);
  useFrame(() => helper.sync(body));
  return <primitive object={helper} />;
}
