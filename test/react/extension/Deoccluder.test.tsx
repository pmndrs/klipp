import type { RefObject } from 'react';
import { describe, expect, it } from 'vitest';

import type { DeoccluderExtension } from '../../../src/core/extension/DeoccluderExtension';
import type { Obstacles } from '../../../src/core/Obstacles';

import * as Aim from '../../../src/react/aim/Aim';
import * as Extension from '../../../src/react/extension/Extension';
import type { DeoccluderProps } from '../../../src/react/extension/Deoccluder';
import { MeshObstacles } from '../../../src/react/obstacles/MeshObstacles';

import { expectPropsReachInstance, expectRefChangesKept, mountInCamera } from '../wiring';

/** A wall across `z` that blocks everything past it. */
const wall = (z: number): Obstacles => ({
  cast: (from, to, radius) => (to[2] + radius < z ? 1 : Math.max(0, (z - radius - from[2]) / (to[2] - from[2]))),
});

describe('Extension.Deoccluder', () => {
  it('registers an extension that moves the camera in front of its obstacles every frame', async () => {
    const mounted = await mountInCamera(
      <>
        <Aim.HardLookAt target={[0, 0, 0]} />
        <Extension.Deoccluder obstacles={wall(5)} cameraRadius={0.2} damping={0} dampingWhenOccluded={0} />
      </>,
      { position: [0, 0, 10] },
    );
    await mounted.frame();
    expect(mounted.state.position[2]).toBeCloseTo(4.8, 2);
  });

  it('updates its own obstacles every frame, which Klipp does not know', async () => {
    let updates = 0;
    const obstacles: Obstacles = { ...wall(5), update: () => void updates++ };
    const mounted = await mountInCamera(<Extension.Deoccluder obstacles={obstacles} />);
    const before = updates;
    await mounted.frame();
    await mounted.frame();
    expect(updates - before).toBe(2);
  });

  it('casts against and updates what a ref points to, once it is set', async () => {
    let updates = 0;
    const ref: { current: Obstacles | null } = { current: null };
    const mounted = await mountInCamera(
      <>
        <Aim.HardLookAt target={[0, 0, 0]} />
        <Extension.Deoccluder obstacles={ref} cameraRadius={0.2} damping={0} dampingWhenOccluded={0} />
      </>,
      { position: [0, 0, 10] },
    );
    await mounted.frame();
    expect(mounted.state.position[2]).toBeCloseTo(10, 2);

    ref.current = { ...wall(5), update: () => void updates++ };
    await mounted.frame();
    expect(mounted.state.position[2]).toBeCloseTo(4.8, 2);
    expect(updates).toBe(1);
  });

  it('casts against the obstacles of <Klipp> while the ref is empty', async () => {
    const mounted = await mountInCamera(
      <>
        <Aim.HardLookAt target={[0, 0, 0]} />
        <Extension.Deoccluder obstacles={{ current: null }} cameraRadius={0.2} damping={0} dampingWhenOccluded={0} />
        <MeshObstacles>
          <mesh position={[0, 0, 5]}>
            <boxGeometry args={[2, 2, 0.5]} />
          </mesh>
        </MeshObstacles>
      </>,
      { position: [0, 0, 10] },
    );
    await mounted.frame();
    expect(mounted.state.position[2]).toBeCloseTo(4.55, 2);
  });

  it('keeps fields set through its ref when it renders again', async () => {
    const render = (props: object, ref: RefObject<DeoccluderExtension | null>) => (
      <Extension.Deoccluder ref={ref} {...props} />
    );
    const props = () => ({ obstacles: wall(5), damping: 0.6 });
    await expectRefChangesKept(render, props, 'damping', { ref: 2, prop: 1, default: 0.4 });
  });

  it('passes every prop to the same extension, on mount and when props change', async () => {
    await expectPropsReachInstance<DeoccluderProps, DeoccluderExtension>(
      (props, ref) => <Extension.Deoccluder ref={ref} {...props} />,
      {
        obstacles: wall(5),
        cameraRadius: 0.3,
        minimumDistanceFromTarget: 0.5,
        distanceLimit: 4,
        minimumOcclusionTime: 0.3,
        smoothingTime: 0.5,
        dampingWhenOccluded: 0.1,
        damping: 0.6,
      },
      {
        obstacles: null,
        cameraRadius: 0.1,
        minimumDistanceFromTarget: 1,
        distanceLimit: 0,
        minimumOcclusionTime: 0,
        smoothingTime: 0,
        dampingWhenOccluded: { into: 0.2, from: 0.3 },
        damping: 1,
      },
    );
  });
});
