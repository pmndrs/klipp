import type { RefObject } from 'react';
import { describe, expect, it } from 'vitest';

import type { DecolliderExtension } from '../../../src/core/extension/DecolliderExtension';
import type { Obstacles } from '../../../src/core/Obstacles';

import * as Aim from '../../../src/react/aim/Aim';
import * as Extension from '../../../src/react/extension/Extension';
import type { DecolliderProps } from '../../../src/react/extension/Decollider';
import { MeshObstacles } from '../../../src/react/obstacles/MeshObstacles';

import { expectPropsReachInstance, expectRefChangesKept, mountInCamera } from '../wiring';

/** A thin plane across `axis` at `level`, which a sphere can't pass from either side. */
const plane = (axis: number, level: number): Obstacles => ({
  cast(from, to, radius) {
    const side = Math.sign(from[axis] - level) || 1;
    const start = side * (from[axis] - level);
    const end = side * (to[axis] - level);
    if (start <= radius) return 0;
    return end < radius ? (start - radius) / (start - end) : 1;
  },
});

describe('Extension.Decollider', () => {
  it('registers an extension that keeps the camera above its terrain every frame', async () => {
    const mounted = await mountInCamera(
      <>
        <Aim.HardLookAt target={[0, 0, 0]} />
        <Extension.Decollider terrain={plane(1, 0)} cameraRadius={0.2} terrainResolution={{ damping: 0 }} />
      </>,
      { position: [0, -1, 10] },
    );
    await mounted.frame();
    expect(mounted.state.position[1]).toBeCloseTo(0.201, 6);
  });

  it('pushes the camera out of the obstacles of <Klipp>', async () => {
    const mounted = await mountInCamera(
      <>
        <Aim.HardLookAt target={[0, 0, 0]} />
        <Extension.Decollider cameraRadius={0.3} decollision={{ damping: 0 }} />
        <MeshObstacles>
          <mesh position={[0, 0, 10]}>
            <boxGeometry args={[2, 2, 0.5]} />
          </mesh>
        </MeshObstacles>
      </>,
      { position: [0, 0, 10] },
    );
    await mounted.frame();
    expect(mounted.state.position[2]).toBeCloseTo(9.449, 6);
  });

  it('updates its own terrain every frame, which Klipp does not know', async () => {
    let updates = 0;
    const terrain: Obstacles = { ...plane(1, 0), update: () => void updates++ };
    const mounted = await mountInCamera(<Extension.Decollider terrain={terrain} />);
    const before = updates;
    await mounted.frame();
    await mounted.frame();
    expect(updates - before).toBe(2);
  });

  it('keeps the camera above what a terrain ref points to, and above nothing while it is empty', async () => {
    const ref: { current: Obstacles | null } = { current: null };
    const mounted = await mountInCamera(
      <>
        <Aim.HardLookAt target={[0, 0, 0]} />
        <Extension.Decollider
          terrain={ref}
          cameraRadius={0.2}
          decollision={{ enabled: false }}
          terrainResolution={{ damping: 0 }}
        />
        <MeshObstacles>
          <mesh position={[0, -0.5, 0]}>
            <boxGeometry args={[100, 1, 100]} />
          </mesh>
        </MeshObstacles>
      </>,
      { position: [0, -1, 10] },
    );
    await mounted.frame();
    expect(mounted.state.position[1]).toBeCloseTo(-1, 6);

    ref.current = plane(1, 0);
    await mounted.frame();
    expect(mounted.state.position[1]).toBeCloseTo(0.201, 6);
  });

  it('keeps fields set through its ref when it renders again', async () => {
    const render = (props: object, ref: RefObject<DecolliderExtension | null>) => (
      <Extension.Decollider ref={ref} {...props} />
    );
    const props = () => ({ obstacles: plane(2, 5), cameraRadius: 0.3 });
    await expectRefChangesKept(render, props, 'cameraRadius', { ref: 2, prop: 1, default: 0.4 });
  });

  it('passes every prop to the same extension, on mount and when props change', async () => {
    await expectPropsReachInstance<DecolliderProps, DecolliderExtension>(
      (props, ref) => <Extension.Decollider ref={ref} {...props} />,
      {
        obstacles: plane(2, 5),
        terrain: plane(1, 0),
        cameraRadius: 0.3,
        decollision: { enabled: true, minimumDistanceFromTarget: 0.6, damping: 0.2, smoothingTime: 0.5 },
        terrainResolution: { enabled: false, maximumRaycast: 4, damping: 0.6 },
      },
      {
        obstacles: null,
        terrain: null,
        cameraRadius: 0.1,
        decollision: {
          enabled: false,
          minimumDistanceFromTarget: 0,
          damping: { into: 0.1, from: 0.3 },
          smoothingTime: 0,
        },
        terrainResolution: { enabled: true, maximumRaycast: 10, damping: 1 },
      },
    );
  });
});
