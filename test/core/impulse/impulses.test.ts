import type { Vec3 } from 'math';
import { describe, expect, it } from 'vitest';

import * as impulses from '../../../src/core/impulse/impulses';
import { ImpulseShapes } from '../../../src/core/impulse/impulses';

const feel = (field: impulses.ImpulseFieldState, now: number, at: Vec3 = [0, 0, 0]) => {
  const offset: Vec3 = [0, 0, 0];
  const strength = impulses.sample(offset, field, at, 1, 1, now);
  return { offset, strength };
};

describe('impulses', () => {
  it('plays a named shape like its function, and a bump by default', () => {
    const named = impulses.create();
    const local = impulses.create();
    const byDefault = impulses.create();
    impulses.generate(named, { position: [0, 0, 0], direction: [2, 0, 0], shape: 'recoil', duration: 1 }, 0);
    impulses.generate(
      local,
      { position: [0, 0, 0], direction: [2, 0, 0], shape: ImpulseShapes.recoil, duration: 1 },
      0,
    );
    impulses.generate(byDefault, { position: [0, 0, 0], direction: [2, 0, 0], duration: 1 }, 0);

    expect(feel(named, 0.25)).toEqual(feel(local, 0.25));
    expect(feel(byDefault, 0.25).strength).toBeCloseTo(ImpulseShapes.bump(0.25), 10);
  });

  it('keeps a field of named shapes as plain data, which plays on the same after a copy', () => {
    const field = impulses.create();
    impulses.generate(field, { position: [0, 0, 0], direction: [0, 3, 0], shape: 'explosion', duration: 2 }, 1);
    impulses.generate(
      field,
      { position: [4, 0, 0], direction: [1, 0, 0], radius: 1, dissipationDistance: 8, propagationSpeed: 20 },
      1.5,
    );

    const copy: impulses.ImpulseFieldState = JSON.parse(JSON.stringify(field));
    expect(copy).toEqual(field);
    for (const now of [1.6, 1.8, 2.4]) expect(feel(copy, now, [1, 0, 0])).toEqual(feel(field, now, [1, 0, 0]));
  });

  it('delays an impulse by its distance only with a propagation speed', () => {
    const field = impulses.create();
    impulses.generate(field, { position: [0, 0, 0], direction: [1, 0, 0], shape: () => 1, duration: 1 }, 0);
    expect(field.events[0].propagationSpeed).toBe(0);
    expect(feel(field, 0.1, [50, 0, 0]).strength).toBe(1);

    const delayed = impulses.create();
    impulses.generate(
      delayed,
      { position: [0, 0, 0], direction: [1, 0, 0], shape: () => 1, duration: 1, radius: 100, propagationSpeed: 100 },
      0,
    );
    expect(feel(delayed, 0.1, [50, 0, 0]).strength).toBe(0);
    expect(feel(delayed, 0.6, [50, 0, 0]).strength).toBe(1);
  });
});
