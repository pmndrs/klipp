import type { Quat } from 'math';
import { Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import * as targetPose from '../../src/core/targetPose';
import { angleBetween, yaw } from '../core/mathHelpers';

import { readTargetPose, readTargetRotation } from '../../src/three/readTargetPose';
import { TargetRegistry } from '../../src/three/resolve/TargetRegistry';

/** A child turned 90° about Y under a parent at x = 10 turned another 90°. */
function nested() {
  const parent = new Object3D();
  parent.position.set(10, 0, 0);
  parent.rotation.y = Math.PI / 2;
  const child = new Object3D();
  child.position.set(0, 2, 3);
  child.rotation.y = Math.PI / 2;
  parent.add(child);
  return { parent, child };
}

const halfTurn = yaw(180);

describe('readTargetPose', () => {
  it("reads an object's world position, and its world rotation when asked", () => {
    const { child } = nested();
    const out = targetPose.create();
    expect(readTargetPose(out, child, true)).toBe(true);
    out.position.forEach((value, i) => expect(value).toBeCloseTo([13, 2, 0][i], 9));
    expect(out.hasRotation).toBe(true);
    expect(angleBetween(out.rotation, halfTurn)).toBeCloseTo(0, 6);

    expect(readTargetPose(out, child, false)).toBe(true);
    expect(out.hasRotation).toBe(false);
  });

  it('has no rotation for a fixed point', () => {
    const out = targetPose.create();
    expect(readTargetPose(out, new Vector3(1, 2, 3), true)).toBe(true);
    expect([out.position, out.hasRotation]).toEqual([[1, 2, 3], false]);
  });

  it('returns false and leaves the pose for an empty ref', () => {
    const out = targetPose.create();
    out.position = [9, 9, 9];
    expect(readTargetPose(out, { current: null }, true)).toBe(false);
    expect(out.position).toEqual([9, 9, 9]);
  });

  it("reads a slot's transform once a frame", () => {
    const object = new Object3D();
    const registry = new TargetRegistry();
    const slot = registry.acquire(object);
    registry.refresh();
    const out = targetPose.create();

    readTargetPose(out, object, false, slot);
    object.position.set(5, 0, 0);
    readTargetPose(out, object, false, slot);
    expect(out.position).toEqual([0, 0, 0]);

    registry.refresh();
    readTargetPose(out, object, false, slot);
    expect(out.position).toEqual([5, 0, 0]);
  });
});

describe('readTargetRotation', () => {
  it("reads an object's world rotation, and returns false for a fixed point", () => {
    const out: Quat = [0, 0, 0, 1];
    expect(readTargetRotation(out, nested().child)).toBe(true);
    expect(angleBetween(out, halfTurn)).toBeCloseTo(0, 6);
    expect(readTargetRotation(out, [1, 2, 3])).toBe(false);
  });
});
