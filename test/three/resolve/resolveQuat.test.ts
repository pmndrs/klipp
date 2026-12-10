import type { Quat } from 'math';
import { Quaternion } from 'three';
import { describe, expect, it } from 'vitest';

import { resolveQuat } from '../../../src/three/resolve/resolveQuat';

describe('resolveQuat', () => {
  it('resolves a Quaternion or an [x, y, z, w] tuple into the tuple', () => {
    const out: Quat = [0, 0, 0, 1];
    expect(resolveQuat(out, new Quaternion(0.5, 0.5, 0.5, 0.5))).toBe(out);
    expect(out).toEqual([0.5, 0.5, 0.5, 0.5]);
    expect(resolveQuat(out, [0, 1, 0, 0])).toEqual([0, 1, 0, 0]);
  });

  it('reads a Quaternion from another copy of three', () => {
    const prototype = Object.defineProperties({}, Object.getOwnPropertyDescriptors(Quaternion.prototype));
    const foreign = Object.setPrototypeOf({ isQuaternion: true, _x: 0, _y: 0, _z: 1, _w: 0 }, prototype) as Quaternion;
    expect(foreign).not.toBeInstanceOf(Quaternion);
    expect(resolveQuat([0, 0, 0, 1], foreign)).toEqual([0, 0, 1, 0]);
  });
});
