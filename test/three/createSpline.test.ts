import { Vector3, type CatmullRomCurve3 } from 'three';
import { describe, expect, it } from 'vitest';

import { createSpline, toSpline } from '../../src/three/createSpline';

describe('createSpline', () => {
  it('builds a spline from a CatmullRomCurve3 of another copy of three', () => {
    const points = [new Vector3(0, 0, 0), new Vector3(1, 0, 0), new Vector3(1, 0, 1)];
    const curve = { isCatmullRomCurve3: true, points, closed: true, curveType: 'centripetal' } as CatmullRomCurve3;
    const spline = createSpline(curve);
    expect(spline.knots).toEqual([
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
    ]);
    expect(spline.closed).toBe(true);
    expect(toSpline(curve).knots).toEqual(spline.knots);
  });
});
