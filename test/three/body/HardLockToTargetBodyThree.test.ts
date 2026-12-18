import { vec3 } from 'math';
import { Object3D, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import * as cameraState from '../../../src/core/cameraState';

import { HardLockToTargetBodyThree } from '../../../src/three/body/HardLockToTargetBodyThree';

/** Runs one update so the next one damps instead of snapping, then moves the camera back to the origin. */
function warmUp(body: HardLockToTargetBodyThree) {
  const out = cameraState.create();
  body.update(out, 0.016);
  vec3.set(out.position, 0, 0, 0);
  return out;
}

describe('HardLockToTargetBodyThree', () => {
  it("locks onto the target's world position and publishes it as out.target", () => {
    const target = new Object3D();
    target.position.set(2, 3, 4);
    const out = cameraState.create();

    new HardLockToTargetBodyThree(target).update(out, 0.1);

    expect(out.position).toEqual([2, 3, 4]);
    expect(out.target).toEqual([2, 3, 4]);
    expect(out.hasTarget).toBe(true);
  });

  it('leaves out untouched without a target', () => {
    const out = cameraState.create();
    new HardLockToTargetBodyThree(null).update(out, 0.1);
    expect(out.position).toEqual([0, 0, 0]);
  });

  it('a reactivation snaps even when the target only resolves a frame later (real bug: it eased from the old shot)', () => {
    const ref: { current: Object3D | null } = { current: new Object3D() };
    const body = new HardLockToTargetBodyThree(ref, { damping: 0.5 });
    const out = cameraState.create();
    body.activate();
    body.update(out, 0.016);
    ref.current!.position.set(10, 0, 0);
    for (let i = 0; i < 5; i++) body.update(out, 0.016);

    ref.current = null;
    body.activate();
    body.update(out, 0.016);
    ref.current = new Object3D();
    ref.current.position.set(-20, 0, 0);
    body.update(out, 0.016);

    expect(out.position).toEqual([-20, 0, 0]);
  });

  describe('damping', () => {
    it('snaps on the very first update, then eases toward the target and converges', () => {
      const body = new HardLockToTargetBodyThree(new Vector3(10, 5, -3), { damping: 0.3 });
      const first = cameraState.create();
      body.update(first, 0.016);
      expect(first.position).toEqual([10, 5, -3]);

      vec3.set(first.position, 0, 0, 0);
      body.update(first, 0.016);
      expect(first.position[0]).toBeGreaterThan(0);
      expect(first.position[0]).toBeLessThan(10);

      for (let i = 0; i < 300; i++) body.update(first, 0.016);
      expect(first.position[0]).toBeCloseTo(10, 2);
      expect(first.position[1]).toBeCloseTo(5, 2);
      expect(first.position[2]).toBeCloseTo(-3, 2);
    });

    it('publishes the damped position as out.target, not the raw target (real bug: blend hints read the lag as an orbit offset)', () => {
      const body = new HardLockToTargetBodyThree(new Vector3(10, 0, 0), { damping: 0.5 });
      const out = warmUp(body);

      body.update(out, 0.016);

      expect(out.position[0]).toBeLessThan(10);
      expect(out.target).toEqual(out.position);
    });

    it('damps each axis on its own', () => {
      const target = new Vector3(10, 0, 0);
      const body = new HardLockToTargetBodyThree(target, { damping: 0.5 });
      const out = cameraState.create();

      body.update(out, 0.1);
      expect(out.position[1]).toBe(0);

      target.set(10, 10, 0);
      body.update(out, 0.1);
      expect(out.position[1]).toBeGreaterThan(0);
    });

    it('maxSpeed caps how fast damping closes the gap', () => {
      const run = (maxSpeed: number) => {
        const body = new HardLockToTargetBodyThree(new Vector3(100, 0, 0), { damping: 1, maxSpeed });
        const out = warmUp(body);
        body.update(out, 0.05);
        return out.position[0];
      };

      expect(run(2)).toBeLessThan(run(Infinity));
    });
  });

  it('eases once from the inherited position', () => {
    const body = new HardLockToTargetBodyThree(new Vector3(), { damping: 0.5 });
    const out = cameraState.create();
    vec3.set(out.position, -50, 0, 0);
    body.activate(out);

    body.update(out, 0.016);
    expect(out.position[0]).toBeGreaterThan(-50);
    expect(out.position[0]).toBeLessThan(0);

    body.target = new Vector3(-40, 12, 3);
    body.activate();
    body.update(out, 0.016);
    expect(out.position).toEqual([-40, 12, 3]);
  });

  it('activation snaps to a new target from a stale position, where a plain update would ease', () => {
    const run = (restart: boolean) => {
      const body = new HardLockToTargetBodyThree(new Vector3(10, 0, 0), { damping: 0.5 });
      const out = cameraState.create();
      body.activate();
      body.update(out, 0.016);
      body.update(out, 0.016);
      body.target = new Vector3(-40, 12, 3);
      if (restart) body.activate();
      body.update(out, 0.016);
      return out.position;
    };

    expect(run(true)).toEqual([-40, 12, 3]);
    expect(run(false)).not.toEqual([-40, 12, 3]);
  });
});
