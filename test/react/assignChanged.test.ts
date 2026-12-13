import { Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { assignChanged } from '../../src/react/assignChanged';

type Target = {
  damping: number;
  enabled: boolean;
  screenPosition: number[];
  weights: Record<string, number>;
  points: { position: number[]; roll: number }[];
  up: Vector3;
  target: Object3D | null;
};

const params = (overrides: Partial<Target> = {}): Partial<Target> => ({
  damping: 0.5,
  enabled: true,
  screenPosition: [0.1, 0.2],
  weights: { a: 1, b: 0 },
  points: [{ position: [0, 1, 2], roll: 10 }],
  up: new Vector3(0, 1, 0),
  ...overrides,
});

const create = (): Target => ({
  damping: 0,
  enabled: false,
  screenPosition: [0, 0],
  weights: {},
  points: [],
  up: new Vector3(),
  target: null,
});

describe('assignChanged', () => {
  it('sets every field on the first call', () => {
    const target = create();
    assignChanged(target, params());
    expect(target).toMatchObject({ damping: 0.5, enabled: true, screenPosition: [0.1, 0.2], weights: { a: 1, b: 0 } });
  });

  it('keeps fields changed on the target while the params hold the same values, in new objects', () => {
    const target = create();
    assignChanged(target, params());
    target.damping = 2;
    target.screenPosition[0] = 0.9;
    target.weights = { a: 0 };
    target.points = [];
    target.up = new Vector3(1, 0, 0);

    assignChanged(target, params());

    expect(target).toMatchObject({ damping: 2, screenPosition: [0.9, 0.2], weights: { a: 0 }, points: [] });
    expect(target.up.x).toBe(1);
  });

  it('sets only the fields whose value changed, a default included', () => {
    const target = create();
    assignChanged(target, params({ damping: 0.8 }));
    target.enabled = false;
    target.damping = 2;

    assignChanged(target, params({ damping: 0.5, weights: { a: 1, b: 2 } }));

    expect(target).toMatchObject({ damping: 0.5, enabled: false, weights: { a: 1, b: 2 } });
  });

  it('compares points and vectors by value, and other objects by reference', () => {
    const target = create();
    const first = new Object3D();
    assignChanged(target, params({ target: first }));
    target.points = [];
    target.up = new Vector3(1, 0, 0);

    assignChanged(target, params({ target: first, points: [{ position: [0, 1, 3], roll: 10 }] }));
    expect(target.points).toEqual([{ position: [0, 1, 3], roll: 10 }]);
    expect(target.up.x).toBe(1);

    const second = new Object3D();
    assignChanged(
      target,
      params({ target: second, points: [{ position: [0, 1, 3], roll: 10 }], up: new Vector3(0, 0, 1) }),
    );
    expect(target.target).toBe(second);
    expect(target.up.z).toBe(1);
  });

  it('sets other objects as given, plain ones included', () => {
    const target = create();
    const weights = { a: 1, b: 0 };
    const points = [{ position: [0, 1, 2], roll: 10 }];
    assignChanged(target, params({ weights, points }));
    expect(target.weights).toBe(weights);
    expect(target.points).toBe(points);
  });

  it("keeps an array of numbers its own, written in place, and never writes into the caller's", () => {
    const target = create();
    const first = [0.1, 0.2];
    assignChanged(target, params({ screenPosition: first }));
    const own = target.screenPosition;
    expect(own).not.toBe(first);

    const second = [0.3, 0.4];
    assignChanged(target, params({ screenPosition: second }));
    expect(target.screenPosition).toBe(own);
    expect(own).toEqual([0.3, 0.4]);
    expect(first).toEqual([0.1, 0.2]);

    const fromRef = [0, 0];
    target.screenPosition = fromRef;
    assignChanged(target, params({ screenPosition: [0.5, 0.6] }));
    expect(fromRef).toEqual([0, 0]);
    expect(target.screenPosition).toEqual([0.5, 0.6]);
  });

  it('copies an array of numbers the caller changed in place', () => {
    const target = create();
    const screenPosition = [0.1, 0.2];
    assignChanged(target, params({ screenPosition }));
    screenPosition[0] = 0.7;
    assignChanged(target, params({ screenPosition }));
    expect(target.screenPosition).toEqual([0.7, 0.2]);
  });

  it('sets live fields as given, an equal one anew only while no ref has set the field', () => {
    const object: { target: number[] | null } = { target: null };
    const first = [0, 0, -20];
    assignChanged(object, {}, { target: first });
    expect(object.target).toBe(first);

    const equal = [0, 0, -20];
    assignChanged(object, {}, { target: equal });
    expect(object.target).toBe(equal);

    const fromRef = [1, 1, 1];
    object.target = fromRef;
    assignChanged(object, {}, { target: [0, 0, -20] });
    expect(object.target).toBe(fromRef);

    const moved = [0, 0, -10];
    assignChanged(object, {}, { target: moved });
    expect(object.target).toBe(moved);
  });
});
