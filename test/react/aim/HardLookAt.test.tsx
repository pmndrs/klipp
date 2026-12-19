import type { RefObject } from 'react';
import { Object3D, PerspectiveCamera, Quaternion } from 'three';
import { describe, expect, it } from 'vitest';

import type { HardLookAtAimThree } from '../../../src/three/aim/HardLookAtAimThree';

import * as Aim from '../../../src/react/aim/Aim';
import * as Body from '../../../src/react/body/Body';
import type { HardLookAtProps } from '../../../src/react/aim/HardLookAt';

import { expectPropsReachInstance, expectRefChangesKept, expectStopsWhenUnmounted, mountInCamera } from '../wiring';

describe('Aim.HardLookAt', () => {
  it('registers an aim that runs every frame, after the Body', async () => {
    const target = new Object3D();
    target.position.set(5, -1, 0);
    const mounted = await mountInCamera(
      <>
        <Aim.HardLookAt target={target} />
        <Body.HardLockToTarget target={[1, 2, 3]} />
      </>,
    );
    await mounted.frame();

    const reference = new PerspectiveCamera();
    reference.position.set(1, 2, 3);
    reference.lookAt(5, -1, 0);
    expect(new Quaternion().fromArray(mounted.state.quaternion).angleTo(reference.quaternion)).toBeLessThan(1e-6);
  });

  it('keeps fields set through its ref when it renders again', async () => {
    const render = (props: object, ref: RefObject<HardLookAtAimThree | null>) => (
      <Aim.HardLookAt ref={ref} {...props} />
    );
    const props = () => ({ target: new Object3D(), lookAt: 'target' });
    await expectRefChangesKept(render, props, 'lookAt', { ref: 'body', prop: 'body', default: 'target' });
  });

  it('passes every prop to the same aim, on mount and when props change', async () => {
    await expectPropsReachInstance<HardLookAtProps, HardLookAtAimThree>(
      (props, ref) => <Aim.HardLookAt ref={ref} {...props} />,
      { target: new Object3D(), lookAt: 'target' },
      { target: new Object3D(), lookAt: 'body' },
    );
  });

  it('stops turning the camera once unmounted', async () => {
    await expectStopsWhenUnmounted((target) => <Aim.HardLookAt target={target} />);
  });
});
