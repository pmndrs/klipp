import { describe, expect, it } from 'vitest';

import * as cameraState from '../../../src/core/cameraState';
import * as impulseListener from '../../../src/core/impulse/impulseListener';
import * as impulses from '../../../src/core/impulse/impulses';

describe('impulseListener.update', () => {
  it('keeps the kick separate when a shape samples another camera', () => {
    const params = impulseListener.createParams();
    const a = impulses.createFieldState();
    const b = impulses.createFieldState();
    const first = cameraState.create();
    const second = cameraState.create();
    const always = () => 1;
    const shape = () => impulseListener.update(second, params, b, 0.1, [always]);
    impulses.generate(b, { position: [0, 0, 0], direction: [0, 2, 0], shape: always }, 0, [always]);
    impulses.generate(a, { position: [0, 0, 0], direction: [1, 0, 0], shape }, 0, [shape]);

    impulseListener.update(first, params, a, 0.1, [shape]);

    expect(first.position).toEqual([1, 0, 0]);
    expect(second.position).toEqual([0, 2, 0]);
  });

  it('samples the supplied field at the supplied time with the same settings', () => {
    const params = impulseListener.createParams();
    const field = impulses.createFieldState();
    const ramp = (t: number) => t;
    impulses.generate(field, { position: [0, 0, 0], direction: [2, 0, 0], shape: ramp, duration: 2 }, 10, [ramp]);
    const out = cameraState.create();

    expect(impulseListener.update(out, params, impulses.createFieldState(), 11)).toBe(0);
    expect(impulseListener.update(out, params, field, 10, [ramp])).toBe(0);
    expect(impulseListener.update(out, params, field, 11, [ramp])).toBe(0.5);
    expect(out.position).toEqual([1, 0, 0]);
  });
});
