import type { RefObject } from 'react';
import { describe, expect, it } from 'vitest';

import type { ShotQualityEvaluatorExtension } from '../../../src/core/extension/ShotQualityEvaluatorExtension';
import type { Obstacles } from '../../../src/core/Obstacles';

import * as Aim from '../../../src/react/aim/Aim';
import * as Extension from '../../../src/react/extension/Extension';
import type { ShotQualityEvaluatorProps } from '../../../src/react/extension/ShotQualityEvaluator';

import { expectPropsReachInstance, expectRefChangesKept, mountInCamera } from '../wiring';

/** A wall across `z` that blocks everything past it. */
const wall = (z: number): Obstacles => ({
  cast: (from, to, radius) => (to[2] + radius < z ? 1 : Math.max(0, (z - radius - from[2]) / (to[2] - from[2]))),
});

describe('Extension.ShotQualityEvaluator', () => {
  it('registers an extension that judges the shot against its obstacles every frame', async () => {
    const mounted = await mountInCamera(
      <>
        <Aim.HardLookAt target={[0, 0, 0]} />
        <Extension.ShotQualityEvaluator obstacles={wall(5)} />
      </>,
      { position: [0, 0, 10] },
    );
    await mounted.frame();
    expect(mounted.state.shotQuality).toBeCloseTo(0.2, 12);
  });

  it('updates its own obstacles every frame, which Klipp does not know', async () => {
    let updates = 0;
    const obstacles: Obstacles = { ...wall(5), update: () => void updates++ };
    const mounted = await mountInCamera(<Extension.ShotQualityEvaluator obstacles={obstacles} />);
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
        <Extension.ShotQualityEvaluator obstacles={ref} />
      </>,
      { position: [0, 0, 10] },
    );
    await mounted.frame();
    expect(mounted.state.shotQuality).toBe(1);

    ref.current = { ...wall(5), update: () => void updates++ };
    await mounted.frame();
    expect(mounted.state.shotQuality).toBeCloseTo(0.2, 12);
    expect(updates).toBe(1);
  });

  it('keeps fields set through its ref when it renders again', async () => {
    const render = (props: object, ref: RefObject<ShotQualityEvaluatorExtension | null>) => (
      <Extension.ShotQualityEvaluator ref={ref} {...props} />
    );
    const props = () => ({ obstacles: wall(5), nearLimit: 3 });
    await expectRefChangesKept(render, props, 'nearLimit', { ref: 9, prop: 4, default: 5 });
  });

  it('passes every prop to the same extension, on mount and when props change', async () => {
    await expectPropsReachInstance<ShotQualityEvaluatorProps, ShotQualityEvaluatorExtension>(
      (props, ref) => <Extension.ShotQualityEvaluator ref={ref} {...props} />,
      {
        obstacles: wall(5),
        minimumDistanceFromTarget: 0.5,
        cameraRadius: 0.3,
        optimalDistance: 8,
        nearLimit: 3,
        farLimit: 20,
        maxQualityBoost: 0.3,
      },
      {
        obstacles: null,
        minimumDistanceFromTarget: 1,
        cameraRadius: 0,
        optimalDistance: 0,
        nearLimit: 5,
        farLimit: 30,
        maxQualityBoost: 0.1,
      },
    );
  });
});
