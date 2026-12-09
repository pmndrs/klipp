import { quat, vec3, type Vec3 } from 'math';
import { describe, expect, it } from 'vitest';

import { safeFromToRotation } from '../../../src/core/body/safeFromToRotation';

const up: Vec3 = [0, 1, 0];

describe('safeFromToRotation', () => {
  it('turns from one direction to the other', () => {
    const rotation = safeFromToRotation(quat.create(), [0, 0, 5], [5, 5, 0], up);
    const turned = vec3.transformQuat(vec3.create(), [0, 0, 1], rotation);
    expect(vec3.distance(turned, vec3.normalize(vec3.create(), [1, 1, 0]))).toBeLessThan(1e-9);
  });

  it('does not turn from or to a zero vector', () => {
    const zero: Vec3 = [0, 0, 0];
    const back: Vec3 = [0, 0, 5];
    const none = (from: Vec3, to: Vec3) =>
      quat.exactEquals(safeFromToRotation(quat.create(), from, to, up), quat.create());
    expect(none(zero, back)).toBe(true);
    expect(none(back, zero)).toBe(true);
    expect(none(zero, zero)).toBe(true);
  });
});
