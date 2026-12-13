import { quat, vec3, type Vec3 } from 'math';
import { describe, expect, it } from 'vitest';

import * as cameraSpace from '../../src/core/cameraSpace';
import { lookRotation } from '../../src/core/aim/lookRotation';

const yaw = (degrees: number) => quat.setAxisAngle(quat.create(), [0, 1, 0], (degrees * Math.PI) / 180);

describe('cameraSpace', () => {
  it('puts a world point in the space of the camera: x right, y up, looking down -z', () => {
    const out: Vec3 = [0, 0, 0];
    cameraSpace.fromWorld(out, [1, 0, 0], yaw(90), [0, 2, 0]);
    expect(out[0]).toBeCloseTo(0, 10);
    expect(out[1]).toBeCloseTo(2, 10);
    expect(out[2]).toBeCloseTo(-1, 10);
  });

  it('turns a rotation looking at a point so the point lies along the given direction, with the horizon level', () => {
    const up = vec3.normalize(vec3.create(), [0.3, 1, -0.2]);
    const point: Vec3 = [4, 6, -5];
    const lookAt = lookRotation(quat.create(), [0, 0, 0], point, up, quat.create());
    const direction: Vec3 = [1, 0.5, -2];
    const rotation = cameraSpace.rotateToDirection(quat.create(), lookAt, direction, up);

    const local = vec3.normalize(vec3.create(), cameraSpace.fromWorld(vec3.create(), [0, 0, 0], rotation, point));
    const expected = vec3.normalize(vec3.create(), direction);
    for (let i = 0; i < 3; i++) expect(local[i]).toBeCloseTo(expected[i], 10);
    expect(vec3.dot(vec3.transformQuat(vec3.create(), [1, 0, 0], rotation), up)).toBeCloseTo(0, 10);
    expect(vec3.dot(vec3.transformQuat(vec3.create(), [0, 1, 0], rotation), up)).toBeGreaterThan(0);
  });

  it('turns a point straight to the side as it turns one just ahead of it', () => {
    for (const point of [
      [0, 0, -3],
      [0, 2, -3],
      [0, -2, -3],
    ] as Vec3[]) {
      const lookAt = lookRotation(quat.create(), [0, 0, 0], point, [0, 1, 0], quat.create());
      const side = cameraSpace.rotateToDirection(quat.create(), lookAt, [2, 0, 0], [0, 1, 0]);
      const nearSide = cameraSpace.rotateToDirection(quat.create(), lookAt, [2, 0, -1e-9], [0, 1, 0]);
      expect(side.every(Number.isFinite)).toBe(true);
      expect(Math.abs(quat.dot(side, nearSide))).toBeCloseTo(1, 10);
    }
  });
});
