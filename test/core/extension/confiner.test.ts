import { quat, vec3, type Vec3 } from 'math';
import { obb3, type Box3, type OBB3 } from 'math/shapes';
import { describe, expect, it } from 'vitest';

import * as confiner from '../../../src/core/extension/confiner';

const expectVec3 = (actual: Vec3, expected: Vec3) => {
  for (let i = 0; i < 3; i++) expect(actual[i]).toBeCloseTo(expected[i], 9);
};

const box: Box3 = [-2, -2, -2, 2, 2, 2];

/** A box of `halfExtents` around `center`, turned 30° about y. */
function turnedBox(center: Vec3, halfExtents: Vec3): OBB3 {
  const turn = quat.setAxisAngle(quat.create(), [0, 1, 0], Math.PI / 6);
  return obb3.setFromCenterHalfExtentsQuaternion(obb3.create(), center, halfExtents, turn);
}

/** `center` plus `x`, `y` and `z` along the axes of `box`. */
const alongAxes = (box: OBB3, x: number, y: number, z: number): Vec3 => {
  const r = box.rotation;
  const c = box.center;
  return [
    c[0] + x * r[0] + y * r[3] + z * r[6],
    c[1] + x * r[1] + y * r[4] + z * r[7],
    c[2] + x * r[2] + y * r[5] + z * r[8],
  ];
};

describe('confiner with an oriented box', () => {
  const turned = turnedBox([1, 0, -1], [2, 1, 3]);

  it('keeps a point inside along the axes of the box, and leaves one inside where it is', () => {
    const out = vec3.create();
    expectVec3(confiner.confinePoint(out, turned, alongAxes(turned, 1, 0.5, -2)), alongAxes(turned, 1, 0.5, -2));
    expectVec3(confiner.confinePoint(out, turned, alongAxes(turned, 5, -4, 1)), alongAxes(turned, 2, -1, 1));
  });

  it('confines like a box along the world axes when not turned', () => {
    const straight = obb3.setFromBox3(obb3.create(), box);
    const out = vec3.create();
    const expected = vec3.create();
    for (const point of [
      [0.5, 3, -1],
      [-7, 0, 9],
      [1.9, -1.8, 0],
    ] as Vec3[]) {
      expectVec3(confiner.confinePoint(out, straight, point, 1), confiner.confinePoint(expected, box, point, 1));
      expectVec3(
        confiner.confineStep(out, straight, [1, 1, 0], point, 1),
        confiner.confineStep(expected, box, [1, 1, 0], point, 1),
      );
    }
  });

  it('slows a step toward an edge along the axes of the box', () => {
    const out = vec3.create();
    confiner.confineStep(out, turned, alongAxes(turned, 1, 0, 0), alongAxes(turned, 2, 0, 0), 1);
    expectVec3(out, alongAxes(turned, 2 - Math.exp(-1), 0, 0));
  });

  it('confines nothing with a negative half extent', () => {
    const empty = turnedBox([0, 0, 0], [1, -1, 1]);
    expect(confiner.isEmpty(empty)).toBe(true);
    expectVec3(confiner.confinePoint(vec3.create(), empty, [9, 9, 9]), [9, 9, 9]);
    expectVec3(confiner.confineStep(vec3.create(), empty, [0, 0, 0], [9, 9, 9]), [9, 9, 9]);
  });
});

describe('confiner.confineStep', () => {
  it('moves freely away from the edges, and stops at an edge without slowing', () => {
    const out = vec3.create();
    expectVec3(confiner.confineStep(out, box, [0, 0, 0], [1, -1, 0.5], 0.5), [1, -1, 0.5]);
    expectVec3(confiner.confineStep(out, box, [0, 0, 0], [5, 0, 0]), [2, 0, 0]);
  });

  it('covers a shrinking share of the way left within slowingDistance of an edge, and never crosses it', () => {
    const out = vec3.create();
    confiner.confineStep(out, box, [1, 0, 0], [2, 0, 0], 1);
    expect(out[0]).toBeCloseTo(2 - Math.exp(-1), 12);
    confiner.confineStep(out, box, [0, 0, 0], [0, -100, 0], 1);
    expect(out[1]).toBeGreaterThanOrEqual(-2);
    expect(out[1]).toBeCloseTo(-2, 9);
  });

  it('moves away from an edge without slowing, even from inside the zone', () => {
    const out = vec3.create();
    expectVec3(confiner.confineStep(out, box, [1.8, 0, 0], [1.2, 0, 0], 1), [1.2, 0, 0]);
  });

  it('slows the distance from the center of a sphere the same way', () => {
    const out = vec3.create();
    const sphere = { center: [0, 0, 0] as Vec3, radius: 2 };
    confiner.confineStep(out, sphere, [0, 1, 0], [0, 2, 0], 1);
    expectVec3(out, [0, 2 - Math.exp(-1), 0]);
  });

  it('lets an empty box or sphere go anywhere', () => {
    const out = vec3.create();
    expectVec3(confiner.confineStep(out, [1, 1, 1, -1, -1, -1], [0, 0, 0], [5, 5, 5], 1), [5, 5, 5]);
  });
});
