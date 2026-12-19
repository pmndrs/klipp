import type { Vec3 } from 'math';
import type { RefObject } from 'react';
import { Object3D } from 'three';
import { describe, expect, it } from 'vitest';

import type { HardLockToTargetBodyThree } from '../../../src/three/body/HardLockToTargetBodyThree';

import * as Body from '../../../src/react/body/Body';

import { expectPropsReachInstance, expectRefChangesKept, expectStopsWhenUnmounted, mountInCamera } from '../wiring';

describe('Body.HardLockToTarget', () => {
  it('registers a body that runs every frame', async () => {
    const target = new Object3D();
    target.position.set(3, 0, 0);
    const mounted = await mountInCamera(<Body.HardLockToTarget target={target} />);
    await mounted.frame();
    expect(mounted.state.position).toEqual([3, 0, 0]);
  });

  it('follows an array target edited in place', async () => {
    const target: Vec3 = [0, 0, -20];
    const mounted = await mountInCamera(<Body.HardLockToTarget target={target} />);
    await mounted.frame();
    target[0] = 30;
    await mounted.frame();
    expect(mounted.state.position).toEqual([30, 0, -20]);
  });

  it('keeps fields set through its ref when it renders again', async () => {
    const render = (props: object, ref: RefObject<HardLockToTargetBodyThree | null>) => (
      <Body.HardLockToTarget ref={ref} {...props} />
    );
    const props = () => ({ target: new Object3D(), damping: 0.5 });
    await expectRefChangesKept(render, props, 'damping', { ref: 2, prop: 0.8, default: 0 });
    const point = () => ({ target: [0, 0, -20] });
    await expectRefChangesKept(render, point, 'target', { ref: [5, 5, 5], prop: [1, 2, 3], default: undefined });
  });

  it('passes every prop to the same body, on mount and when props change', async () => {
    await expectPropsReachInstance<object, HardLockToTargetBodyThree>(
      (props, ref) => <Body.HardLockToTarget ref={ref} {...props} />,
      { target: new Object3D(), damping: 0.5, maxSpeed: 4 },
      { target: new Object3D(), damping: { into: 0.2, from: 1 }, maxSpeed: 8 },
    );
  });

  it('stops moving the camera once unmounted', async () => {
    await expectStopsWhenUnmounted((target) => <Body.HardLockToTarget target={target} />);
  });
});
