import { describe, expect, it } from 'vitest';

import * as cameraState from '../../../src/core/cameraState';
import * as impulseListener from '../../../src/core/impulse/impulseListener';
import * as impulses from '../../../src/core/impulse/impulses';

describe('impulseListener.update', () => {
  it('samples the supplied field at the supplied time with the same settings', () => {
    const params = impulseListener.createParams();
    const field = impulses.createFieldState();
    impulses.generate(field, { position: [0, 0, 0], direction: [2, 0, 0], shape: (t) => t, duration: 2 }, 10);
    const out = cameraState.create();

    expect(impulseListener.update(out, params, impulses.createFieldState(), 11)).toBe(0);
    expect(impulseListener.update(out, params, field, 10)).toBe(0);
    expect(impulseListener.update(out, params, field, 11)).toBe(0.5);
    expect(out.position).toEqual([1, 0, 0]);
  });
});
