import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { isVector3Like, resolveVec3, resolveVector3 } from '../../../src/three/resolve/resolveVector3';

/** A `Vector3` as another copy of three makes it: same fields and methods, a different class. */
function foreignVector3(x: number, y: number, z: number): Vector3 {
  const prototype = Object.defineProperties({}, Object.getOwnPropertyDescriptors(Vector3.prototype));
  return Object.setPrototypeOf({ x, y, z }, prototype) as Vector3;
}

describe('resolveVector3', () => {
  it('resolves a Vector3, a tuple, or a number broadcast to all three axes', () => {
    expect(resolveVector3(new Vector3(), new Vector3(1, 2, 3)).toArray()).toEqual([1, 2, 3]);
    expect(resolveVector3(new Vector3(), [4, 5, 6]).toArray()).toEqual([4, 5, 6]);
    expect(resolveVector3(new Vector3(), 5).toArray()).toEqual([5, 5, 5]);
  });

  it('reads a Vector3 from another copy of three', () => {
    const point = foreignVector3(1, 2, 3);
    expect(point).not.toBeInstanceOf(Vector3);
    expect(isVector3Like(point)).toBe(true);
    expect(resolveVector3(new Vector3(), point).toArray()).toEqual([1, 2, 3]);
    expect(resolveVec3([0, 0, 0], point)).toEqual([1, 2, 3]);
  });

  it('isVector3Like tells points from objects and refs', () => {
    expect([new Vector3(), [1, 2, 3], 5].map(isVector3Like)).toEqual([true, true, true]);
    expect([{ isObject3D: true }, { current: null }].map(isVector3Like)).toEqual([false, false]);
  });
});
