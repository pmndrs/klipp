import { quat, vec3, type Vec3 } from 'math';
import { describe, expect, it } from 'vitest';

import * as blend from '../../../src/core/blend/blend';
import * as cameraState from '../../../src/core/cameraState';
import { BlendCurves } from '../../../src/core/blend/BlendCurves';
import type { BlendDefinition } from '../../../src/core/blend/BlendDefinition';
import { BlendHints } from '../../../src/core/blend/BlendHints';

const linear: BlendDefinition = { curve: BlendCurves.linear, time: 1 };
const states = { a: cameraState.create(), b: cameraState.create(), c: cameraState.create() };
type Name = keyof typeof states;
const stateOf = (name: Name) => states[name];

function setup(first: Name = 'a') {
  const state = blend.create<Name>();
  blend.setTarget(state, first, states[first], linear);
  blend.tick(state, 0, stateOf);
  const to = (name: Name, definition = linear) => blend.setTarget(state, name, states[name], definition);
  const tick = (dt: number) => blend.tick(state, dt, stateOf);
  const weights = () => ({
    a: blend.weightOf(state, 'a'),
    b: blend.weightOf(state, 'b'),
    c: blend.weightOf(state, 'c'),
  });
  return { state, to, tick, weights };
}

const expectWeights = (actual: Record<Name, number>, expected: Record<Name, number>) => {
  for (const name of ['a', 'b', 'c'] as const) expect(actual[name]).toBeCloseTo(expected[name], 9);
};

describe('blend.weightOf', () => {
  it('gives the live camera all of the output when settled, and the first camera all of it at once', () => {
    const { weights } = setup();
    expectWeights(weights(), { a: 1, b: 0, c: 0 });
  });

  it('follows the curve during a blend, starting from the outgoing camera before the first tick', () => {
    const { to, tick, weights } = setup();
    to('b', { curve: BlendCurves.easeIn, time: 1 });
    expectWeights(weights(), { a: 1, b: 0, c: 0 });
    tick(0.5);
    const eased = BlendCurves.easeIn(0.5);
    expectWeights(weights(), { a: 1 - eased, b: eased, c: 0 });
    tick(0.5);
    expectWeights(weights(), { a: 0, b: 1, c: 0 });
  });

  it('follows the damped progress of a damped blend', () => {
    const { state, to, tick, weights } = setup();
    to('b', { damping: 0.5 });
    tick(0.2);
    const progress = state.transition.progress;
    expect(progress).toBeGreaterThan(0);
    expect(progress).toBeLessThan(1);
    expectWeights(weights(), { a: 1 - progress, b: progress, c: 0 });
  });

  it('splits an interrupted blend between every camera still in the frozen output', () => {
    const { to, tick, weights } = setup();
    to('b');
    tick(0.4);
    to('c');
    tick(0.5);
    expectWeights(weights(), { a: 0.6 * 0.5, b: 0.4 * 0.5, c: 0.5 });
    to('a');
    tick(0.5);
    expectWeights(weights(), { a: 0.3 * 0.5 + 0.5, b: 0.2 * 0.5, c: 0.5 * 0.5 });
  });

  it('jumps on a cut', () => {
    const { to, tick, weights } = setup();
    to('b', { curve: BlendCurves.cut, time: 0 });
    tick(0.016);
    expectWeights(weights(), { a: 0, b: 1, c: 0 });
  });

  it('drops a camera that went away without its last state, and its share with it', () => {
    const { state, to, tick, weights } = setup();
    to('b');
    tick(0.4);
    to('c');
    tick(0.5);
    blend.forget(state, 'a');
    expectWeights(weights(), { a: 0, b: 0.2, c: 0.5 });
    blend.forget(state, 'c');
    expectWeights(weights(), { a: 0, b: 0, c: 0 });
  });
});

describe('blend.tick', () => {
  it('ends a timed blend when its time is up, wherever the curve is on the way', () => {
    const { state, to, tick, weights } = setup();
    to('b', { curve: (t) => 0.999 * t, time: 1 });
    tick(1);
    expect(state.transition.active).toBe(false);
    expect(state.liveName).toBe('b');
    expectWeights(weights(), { a: 0, b: 1, c: 0 });

    to('c', { curve: (t) => t * (2.5 - 1.5 * t), time: 1 });
    tick(0.7);
    expect(state.transition.active).toBe(true);
    tick(0.3);
    expect(state.liveName).toBe('c');
  });

  it('blends from the camera it leaves as that camera moves, and from its last state once it goes away', () => {
    const leaving = cameraState.create();
    const coming = cameraState.create();
    vec3.set(coming.position, 10, 0, 0);
    const all: Record<string, cameraState.CameraState> = { leaving, coming };
    const state = blend.create<string>();
    blend.setTarget(state, 'leaving', leaving, linear);
    blend.tick(state, 0, (name) => all[name]);
    blend.setTarget(state, 'coming', coming, linear);

    leaving.position[0] = 4;
    expect(blend.tick(state, 0.5, (name) => all[name]).position[0]).toBeCloseTo(7, 9);
    blend.forget(state, 'leaving', leaving);
    leaving.position[0] = 100;
    expect(blend.tick(state, 0.25, (name) => all[name]).position[0]).toBeCloseTo(8.5, 9);
  });

  function onLine(...xs: number[]) {
    const all: Record<string, cameraState.CameraState> = {};
    xs.forEach((x, i) => {
      all['abcde'[i]] = cameraState.create();
      all['abcde'[i]].position[0] = x;
    });
    const state = blend.create<string>();
    const tick = (dt: number) => blend.tick(state, dt, (name) => all[name]).position[0];
    const to = (name: string) => blend.setTarget(state, name, all[name], linear);
    to('a');
    tick(0);
    return { all, state, tick, to };
  }

  it('blends from the blend it cuts short as its cameras move, at the weight it had', () => {
    const { all, state, tick, to } = onLine(0, 10, 20);
    to('b');
    tick(0.5);
    to('c');

    all.a.position[0] = 100;
    expect(tick(0.5)).toBeCloseTo(37.5, 9);
    blend.forget(state, 'a', all.a);
    all.a.position[0] = 1000;
    expect(tick(0.25)).toBeCloseTo(28.75, 9);
  });

  it('keeps every camera of a chain of blends cut short moving, at its share', () => {
    const { all, tick, to } = onLine(0, 10, 20, 30);
    to('b');
    tick(0.5);
    to('c');
    expect(tick(0.5)).toBeCloseTo(12.5, 9);
    to('d');
    expect(tick(0.5)).toBeCloseTo(21.25, 9);

    all.a.position[0] = 100;
    all.b.position[0] = 100;
    all.c.position[0] = 40;
    expect(tick(0.25)).toBeCloseTo(40, 9);
  });

  it('freezes the oldest cameras of a long chain of blends cut short together, without a jump', () => {
    const { all, state, tick, to } = onLine(0, 10, 20, 30, 40);
    for (const name of ['b', 'c', 'd', 'e']) {
      tick(0.3);
      const before = tick(0);
      to(name);
      expect(tick(0)).toBeCloseTo(before, 9);
    }
    expect(state.transition.sourceCount).toBe(3);
    const frozen = state.transition.sources[0];
    expect(frozen.name).toBeNull();

    const before = tick(0);
    all.a.position[0] += 100;
    all.b.position[0] += 100;
    expect(tick(0)).toBeCloseTo(before, 9);
    for (const name of ['c', 'd', 'e']) all[name].position[0] += 100;
    expect(tick(0)).toBeCloseTo(before + 100 * (1 - frozen.weight * (1 - state.transition.weight)), 9);
  });

  it('keeps the shot in place each time a blend between two moving cameras is cut short to go back', () => {
    const looking = cameraState.create();
    looking.hasTarget = true;
    looking.hasLookAtTarget = true;
    const free = cameraState.create();
    free.hasTarget = true;
    const all: Record<string, cameraState.CameraState> = { looking, free };
    const move = (time: number) => {
      const pivot = [time * 3, 0, -time * 2] as const;
      for (const state of [looking, free]) {
        vec3.copy(state.target, pivot);
        vec3.copy(state.lookAtTarget, pivot);
      }
      vec3.set(looking.position, pivot[0] + 4 * Math.cos(time), 1, pivot[2] + 4 * Math.sin(time));
      quat.setAxisAngle(looking.quaternion, [0, 1, 0], Math.PI / 2 - time);
      vec3.set(free.position, pivot[0] - 0.5, -0.3, pivot[2] + 1);
      quat.setAxisAngle(free.quaternion, [0, 0, 1], 0.3 + time * 0.5);
    };
    const state = blend.create<string>();
    const to = (name: string) =>
      blend.setTarget(state, name, all[name], { damping: 0.75 }, BlendHints.sphericalPosition);
    move(0);
    to('free');
    blend.tick(state, 0, (name) => all[name]);

    let time = 0;
    for (const [i, name] of ['looking', 'free', 'looking', 'free', 'looking', 'free'].entries()) {
      for (let frame = 0; frame < 6 + i; frame++) {
        time += 1 / 60;
        move(time);
        blend.tick(state, 1 / 60, (name) => all[name]);
      }
      const before = cameraState.copy(cameraState.create(), state.output);
      to(name);
      const after = blend.tick(state, 0, (name) => all[name]);
      expect(vec3.distance(after.position, before.position)).toBeCloseTo(0, 9);
      expect(Math.abs(quat.dot(after.quaternion, before.quaternion))).toBeCloseTo(1, 9);
    }
    expect(state.transition.sourceCount).toBe(2);

    const before = cameraState.copy(cameraState.create(), state.output);
    const turn = quat.setAxisAngle([0, 0, 0, 1], [0, 1, 0], Math.PI / 2);
    const pivot = vec3.clone(looking.target);
    const turnAround = (point: Vec3) => {
      vec3.add(point, vec3.transformQuat(point, vec3.subtract(point, point, pivot), turn), pivot);
    };
    for (const camera of [looking, free]) {
      turnAround(camera.position);
      quat.multiply(camera.quaternion, turn, camera.quaternion);
    }
    turnAround(before.position);
    quat.multiply(before.quaternion, turn, before.quaternion);
    const after = blend.tick(state, 0, (name) => all[name]);
    expect(vec3.distance(after.position, before.position)).toBeCloseTo(0, 9);
    expect(Math.abs(quat.dot(after.quaternion, before.quaternion))).toBeCloseTo(1, 9);
  });

  it('keeps the shot of a chain of blends cut short as it is while its cameras move together', () => {
    const looking = cameraState.create();
    vec3.set(looking.position, 0, 0, 10);
    looking.hasTarget = true;
    looking.hasLookAtTarget = true;
    const free = cameraState.create();
    vec3.set(free.position, 3, 0, 8);
    const all: Record<string, cameraState.CameraState> = { looking, free };
    const state = blend.create<string>();
    const tick = (dt: number) => blend.tick(state, dt, (name) => all[name]);
    const to = (name: string) => blend.setTarget(state, name, all[name], linear, BlendHints.sphericalPosition);
    to('looking');
    tick(0);
    for (const name of ['free', 'looking', 'free']) {
      to(name);
      tick(0.3);
    }
    const before = cameraState.copy(cameraState.create(), state.output);

    for (const { position, target, lookAtTarget } of [looking, free]) {
      for (const point of [position, target, lookAtTarget]) point[0] += 100;
    }
    const after = tick(0);
    expect(after.position[0] - before.position[0]).toBeCloseTo(100, 9);
    expect(Math.abs(quat.dot(after.quaternion, before.quaternion))).toBeCloseTo(1, 9);
  });

  it('blends around the target after interrupting a blend that started from a camera without one', () => {
    const free = cameraState.create();
    vec3.set(free.position, 0, 0, 10);
    const orbit = (x: number, z: number) => {
      const out = cameraState.create();
      vec3.set(out.position, x, 0, z);
      out.hasTarget = true;
      return out;
    };
    const right = orbit(10, 0);
    const behind = orbit(0, -10);
    const all: Record<string, cameraState.CameraState> = { free, right, behind };

    const state = blend.create<string>();
    blend.setTarget(state, 'free', free, linear);
    blend.tick(state, 0, (name) => all[name]);
    blend.setTarget(state, 'right', right, linear, BlendHints.sphericalPosition);
    const interrupted = vec3.length(blend.tick(state, 0.5, (name) => all[name]).position);
    blend.setTarget(state, 'behind', behind, linear, BlendHints.sphericalPosition);
    const output = blend.tick(state, 0.5, (name) => all[name]);

    expect(output.hasTarget).toBe(true);
    expect(vec3.length(output.position)).toBeCloseTo((interrupted + 10) / 2, 9);
  });

  it('keeps going the same way round the target while the incoming camera turns past half a turn', () => {
    const around = (out: cameraState.CameraState, degrees: number) => {
      const radians = (degrees * Math.PI) / 180;
      vec3.set(out.position, Math.sin(radians) * 10, 0, Math.cos(radians) * 10);
      out.hasTarget = true;
      return out;
    };
    const start = around(cameraState.create(), 0);
    const turning = around(cameraState.create(), 0);
    const bearing = ({ position }: cameraState.CameraState) => Math.atan2(position[0], position[2]);

    const all: Record<string, cameraState.CameraState> = { start, turning };

    const state = blend.create<string>();
    blend.setTarget(state, 'start', start, linear);
    blend.tick(state, 0, (name) => all[name]);
    blend.setTarget(state, 'turning', turning, { curve: BlendCurves.linear, time: 2 }, BlendHints.sphericalPosition);
    let previous = 0;
    for (let degrees = 10; degrees <= 300; degrees += 10) {
      around(turning, degrees);
      const now = bearing(blend.tick(state, 0.05, (name) => all[name]));
      expect(Math.abs(Math.atan2(Math.sin(now - previous), Math.cos(now - previous)))).toBeLessThan(Math.PI / 6);
      previous = now;
    }

    blend.setTarget(state, 'start', start, linear, BlendHints.sphericalPosition);
    expect(state.transition.angle.delta).toBeNaN();
  });
});
