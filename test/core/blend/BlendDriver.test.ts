import { vec3, type Vec3 } from 'math';
import { describe, expect, it } from 'vitest';

import * as cameraState from '../../../src/core/cameraState';
import { BlendCurves } from '../../../src/core/blend/BlendCurves';
import { BlendDriver } from '../../../src/core/blend/BlendDriver';
import { BlendHints } from '../../../src/core/blend/BlendHints';
import type { CameraState } from '../../../src/core/cameraState';

function stateAt(x: number): CameraState {
  const state = cameraState.create();
  vec3.set(state.position, x, 0, 0);
  return state;
}

const cut = { curve: BlendCurves.linear, time: 0 };
const linear2s = { curve: BlendCurves.linear, time: 2 };

describe('BlendDriver', () => {
  it('skips a target with no state, and forgets a camera already gone from the lookup', () => {
    const states: Partial<Record<'a' | 'b' | 'c', CameraState>> = { a: stateAt(0), b: stateAt(10) };
    const driver = new BlendDriver<'a' | 'b' | 'c'>((name) => states[name]);
    driver.setTarget('a', cut);
    driver.tick(0);
    driver.setTarget('b', linear2s);
    driver.tick(1);

    driver.setTarget('c', cut);
    expect(driver.blendTargetName).toBe('b');
    delete states.a;
    driver.forget('a');
    expect(driver.tick(0.5).position.every(Number.isFinite)).toBe(true);
  });

  it('starts empty, and snaps to its first target without blending', () => {
    const states = { a: stateAt(5) };
    const driver = new BlendDriver<'a'>((name) => states[name]);
    expect([driver.liveName, driver.blendTargetName, driver.isBlending, driver.hasEverActivated]).toEqual([
      null,
      null,
      false,
      false,
    ]);

    driver.setTarget('a', linear2s);

    expect([driver.liveName, driver.isBlending, driver.hasEverActivated]).toEqual(['a', false, true]);
    expect(driver.tick(0).position[0]).toBe(5);
  });

  it('ignores a repeated target and keeps writing into the same output', () => {
    const states = { a: stateAt(5) };
    const driver = new BlendDriver<'a'>((name) => states[name]);
    driver.setTarget('a', linear2s);
    const output = driver.tick(0);

    driver.setTarget('a', linear2s);

    expect(driver.isBlending).toBe(false);
    expect(driver.tick(0.1)).toBe(output);
  });

  it('blends to a later target, keeping the old one live until the blend completes', () => {
    const states = { a: stateAt(0), b: stateAt(10) };
    const driver = new BlendDriver<'a' | 'b'>((name) => states[name]);
    driver.setTarget('a', linear2s);
    driver.tick(0);

    driver.setTarget('b', linear2s);
    expect([driver.isBlending, driver.blendTargetName, driver.liveName]).toEqual([true, 'b', 'a']);
    expect(driver.tick(1).position[0]).toBeCloseTo(5, 5);

    expect(driver.tick(1).position[0]).toBeCloseTo(10, 5);
    expect([driver.isBlending, driver.liveName]).toEqual([false, 'b']);
  });

  it('a `time: 0` (cut) definition resolves to the destination on the very next tick', () => {
    const states = { a: stateAt(0), b: stateAt(10) };
    const driver = new BlendDriver<'a' | 'b'>((name) => states[name]);
    driver.setTarget('a', linear2s);
    driver.tick(0);

    driver.setTarget('b', cut);
    const out = driver.tick(0);

    expect(driver.isBlending).toBe(false);
    expect(driver.liveName).toBe('b');
    expect(out.position[0]).toBe(10);
  });

  it('mid-blend interruption: retargeting blends from the CURRENT composited output, not the original start', () => {
    const states = { a: stateAt(0), b: stateAt(10), c: stateAt(-10) };
    const driver = new BlendDriver<'a' | 'b' | 'c'>((name) => states[name]);
    driver.setTarget('a', linear2s);
    driver.tick(0);

    driver.setTarget('b', linear2s);
    driver.tick(1); // halfway to 'b' (x=5)

    driver.setTarget('c', linear2s); // interrupt - retarget to 'c' from wherever we are NOW
    const justAfterRetarget = driver.tick(0);
    expect(justAfterRetarget.position[0]).toBeCloseTo(5, 5); // still at the interruption point, not back at 'a'

    const out = driver.tick(2); // full 2s of the NEW blend, from x=5 toward c's x=-10
    expect(out.position[0]).toBeCloseTo(-10, 5);
  });

  it('the target candidate is tracked LIVE while settled - a moving state pulls the output with it', () => {
    const target = stateAt(0);
    const states = { a: target };
    const driver = new BlendDriver<'a'>((name) => states[name]);
    driver.setTarget('a', linear2s);
    driver.tick(0);

    vec3.set(target.position, 42, 0, 0); // the live candidate's own state moves
    const out = driver.tick(0.1);

    expect(out.position[0]).toBe(42);
  });

  it('arcs blend hints around the up it ticks with', () => {
    const aimedFrom = (x: number, z: number): CameraState => {
      const state = stateAt(x);
      state.position[2] = z;
      state.hasTarget = true;
      return state;
    };
    const midway = (up?: Vec3) => {
      const states = { a: aimedFrom(10, 0), b: aimedFrom(0, 10) };
      const driver = new BlendDriver<'a' | 'b'>((name) => states[name]);
      driver.setTarget('a', cut);
      driver.tick(0, up);
      driver.setTarget('b', linear2s, BlendHints.cylindricalPosition);
      return driver.tick(1, up).position[0];
    };

    expect(midway()).toBeCloseTo(10 * Math.SQRT1_2, 5);
    expect(midway([1, 0, 0])).toBeCloseTo(5, 5);
  });

  describe('forget', () => {
    it('forgetting the live id keeps the output and hasEverActivated, and the next target blends from there', () => {
      const states: Record<string, CameraState> = { a: stateAt(0) };
      const driver = new BlendDriver<string>((name) => states[name]);
      driver.setTarget('a', linear2s);
      const output = driver.tick(0);

      driver.forget('unknown');
      expect(driver.liveName).toBe('a');

      driver.forget('a');
      expect([driver.liveName, driver.blendTargetName, driver.hasEverActivated]).toEqual([null, null, true]);
      expect(driver.tick(0)).toBe(output);

      states.b = stateAt(20);
      driver.setTarget('b', linear2s);
      expect(driver.isBlending).toBe(true);
      expect(driver.tick(1).position[0]).toBeCloseTo(10, 5); // from the frozen 0, not a snap to 20
    });

    it('forgetting the in-progress blend target cancels the blend AND clears liveName', () => {
      const states = { a: stateAt(0), b: stateAt(10) };
      const driver = new BlendDriver<'a' | 'b'>((name) => states[name]);
      driver.setTarget('a', linear2s);
      driver.tick(0);
      driver.setTarget('b', linear2s);
      driver.tick(1); // mid-blend toward 'b'

      driver.forget('b');

      expect(driver.isBlending).toBe(false);
      expect(driver.liveName).toBeNull();
    });

    it('blends on from the in-progress blend target it forgets, at its state, into a target set before the next tick', () => {
      const states: Partial<Record<'a' | 'b' | 'c', CameraState>> = { a: stateAt(0), b: stateAt(10), c: stateAt(20) };
      const driver = new BlendDriver<'a' | 'b' | 'c'>((name) => states[name]);
      driver.setTarget('a', linear2s);
      driver.tick(0);
      driver.setTarget('b', linear2s);
      driver.tick(1);

      driver.forget('b');
      delete states.b;
      driver.setTarget('c', linear2s);
      states.a!.position[0] = -10;

      expect(driver.tick(0).position[0]).toBeCloseTo(0, 5);
    });
  });

  describe('damping-based blend', () => {
    const damped = { damping: 0.3 };

    it('eases toward the target, never overshooting, and settles', () => {
      const states = { a: stateAt(0), b: stateAt(10) };
      const driver = new BlendDriver<'a' | 'b'>((name) => states[name]);
      driver.setTarget('a', damped);
      driver.tick(0);
      driver.setTarget('b', damped);
      expect(driver.isBlending).toBe(true);

      let previous = 0;
      for (let i = 0; i < 500 && driver.isBlending; i++) {
        const x = driver.tick(0.016).position[0];
        expect(x).toBeGreaterThanOrEqual(previous);
        expect(x).toBeLessThanOrEqual(10 + 1e-6);
        previous = x;
      }

      expect([driver.isBlending, driver.liveName]).toEqual([false, 'b']);
    });

    it('maxSpeed clamps how fast damping can advance progress, in progress/sec (a floor on total blend duration)', () => {
      const states = { a: stateAt(0), b: stateAt(10) };

      const unclamped = new BlendDriver<'a' | 'b'>((name) => states[name]);
      unclamped.setTarget('a', damped);
      unclamped.tick(0);
      unclamped.setTarget('b', damped);
      const xUnclamped = unclamped.tick(0.05).position[0];

      const clamped = new BlendDriver<'a' | 'b'>((name) => states[name]);
      clamped.setTarget('a', damped);
      clamped.tick(0);
      clamped.setTarget('b', { damping: 0.3, maxSpeed: 1 });
      const xClamped = clamped.tick(0.05).position[0];

      expect(xClamped).toBeLessThan(xUnclamped);
    });
  });
});
