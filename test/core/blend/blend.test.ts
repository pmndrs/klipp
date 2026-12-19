import { quat, vec3, type Vec3 } from 'math';
import { describe, expect, it } from 'vitest';

import * as blend from '../../../src/core/blend/blend';
import * as cameraState from '../../../src/core/cameraState';
import { lookRotation } from '../../../src/core/aim/lookRotation';
import { BlendCurves, type Ease } from '../../../src/core/blend/BlendCurves';
import type { BlendDefinition } from '../../../src/core/blend/BlendDefinition';
import { BlendHints } from '../../../src/core/blend/BlendHints';

import { angleBetween } from '../mathHelpers';

const linear: BlendDefinition = { curve: BlendCurves.linear, time: 1 };
const states = { a: cameraState.create(), b: cameraState.create(), c: cameraState.create() };
type Name = keyof typeof states;
const stateOf = (name: Name) => states[name];

function setup(first: Name = 'a') {
  const state = blend.create<Name>();
  blend.setTarget(state, first, states[first], linear);
  blend.tick(state, 0, stateOf);
  const to = (name: Name, definition = linear) => blend.setTarget(state, name, states[name], definition);
  const tick = (dt: number, curve?: Ease) => blend.tick(state, dt, stateOf, undefined, curve);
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

  it('splits an interrupted blend between every camera still in the output', () => {
    const { to, tick, weights } = setup();
    to('b');
    tick(0.4);
    to('c');
    expectWeights(weights(), { a: 0.6, b: 0.4, c: 0 });
    tick(0.5);
    const before = weights();
    expect(before.a + before.b + before.c).toBeCloseTo(1, 9);
    expect(before.c).toBeCloseTo(0.5, 9);
    to('a');
    expectWeights(weights(), before);
  });

  it('keeps the shares of a blend it cuts short changing as fast as they did, easing off', () => {
    const { state, to, tick } = setup();
    to('b');
    tick(0.4);
    to('c', { curve: BlendCurves.linear, time: 4 });
    const shareOfB = () => state.transition.sources.find((source) => source.name === 'b')!.weight;
    tick(0.01);
    expect((shareOfB() - 0.4) / 0.01).toBeCloseTo(1, 2);
    tick(0.5);
    const first = shareOfB();
    tick(0.5);
    const second = shareOfB();
    tick(0.5);
    expect(second).toBeGreaterThan(first);
    expect(shareOfB() - second).toBeLessThan(second - first);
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
    const before = weights();
    blend.forget(state, 'a');
    expectWeights(weights(), { a: 0, b: before.b, c: before.c });
    blend.forget(state, 'c');
    expectWeights(weights(), { a: 0, b: 0, c: 0 });
  });
});

describe('blend.tick', () => {
  it('resumes custom easing with the supplied function and no shared history', () => {
    const { state, to, tick } = setup();
    const curve = (t: number) => t * t;
    to('b', { curve, time: 1 });
    tick(0.25, curve);
    const copy = structuredClone(state);
    expect(() => blend.tick(copy, 0.25, stateOf)).toThrow(/custom blend curve/);
    expect(copy).toEqual(state);
    blend.tick(copy, 0.25, stateOf, undefined, curve);
    expect(blend.weightOf(copy, 'b')).toBe(0.25);
    expect(blend.weightOf(state, 'b')).toBe(0.0625);
  });

  it('ends a timed blend when its time is up, wherever the curve is on the way', () => {
    const { state, to, tick, weights } = setup();
    const slow = (t: number) => 0.999 * t;
    to('b', { curve: slow, time: 1 });
    tick(1, slow);
    expect(state.transition.active).toBe(false);
    expect(state.liveName).toBe('b');
    expectWeights(weights(), { a: 0, b: 1, c: 0 });

    const overshoot = (t: number) => t * (2.5 - 1.5 * t);
    to('c', { curve: overshoot, time: 1 });
    tick(0.7, overshoot);
    expect(state.transition.active).toBe(true);
    tick(0.3, overshoot);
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
      all['abcdefgh'[i]] = cameraState.create();
      all['abcdefgh'[i]].position[0] = x;
    });
    const state = blend.create<string>();
    const tick = (dt: number) => blend.tick(state, dt, (name) => all[name]).position[0];
    const to = (name: string) => blend.setTarget(state, name, all[name], linear);
    to('a');
    tick(0);
    return { all, state, tick, to };
  }

  it('blends from the blend it cuts short as its cameras move, at the share they have', () => {
    const { all, state, tick, to } = onLine(0, 10, 20);
    to('b');
    tick(0.5);
    to('c');
    expect(tick(0)).toBeCloseTo(5, 9);
    tick(0.5);

    const before = tick(0);
    const share = blend.weightOf(state, 'a');
    all.a.position[0] += 100;
    expect(tick(0)).toBeCloseTo(before + 100 * share, 9);
    blend.forget(state, 'a', all.a);
    all.a.position[0] = 1000;
    expect(tick(0)).toBeCloseTo(before + 100 * share, 9);
  });

  it('keeps every camera of a chain of blends cut short moving, at its share', () => {
    const { all, state, tick, to } = onLine(0, 10, 20, 30);
    to('b');
    tick(0.5);
    to('c');
    tick(0.5);
    to('d');
    tick(0.5);

    const before = tick(0);
    const moves = { a: 100, b: 90, c: 20 };
    let expected = before;
    for (const [name, move] of Object.entries(moves)) {
      expected += move * blend.weightOf(state, name);
      all[name].position[0] += move;
    }
    expect(tick(0)).toBeCloseTo(expected, 9);
  });

  it('keeps the shot moving at the speed it had when a damped blend is cut short to go back', () => {
    const { all, state, tick } = onLine(0, 10);
    const damped = (name: string) => blend.setTarget(state, name, all[name], { damping: 0.75 });
    damped('b');
    let previous = tick(0);
    let speed = 0;
    for (let i = 0; i < 30; i++) {
      const x = tick(1 / 60);
      speed = x - previous;
      previous = x;
    }
    damped('a');
    expect((tick(1 / 60) - previous) / speed).toBeGreaterThan(0.9);
  });

  it('keeps the shot moving at the speed it had when the camera a blend heads to goes away for another', () => {
    const { all, state, tick } = onLine(0, 10, 20);
    const damped = (name: string) => blend.setTarget(state, name, all[name], { damping: 0.75 });
    damped('b');
    let previous = tick(0);
    let speed = 0;
    for (let i = 0; i < 10; i++) {
      const x = tick(1 / 60);
      speed = x - previous;
      previous = x;
    }
    blend.forget(state, 'b', all.b);
    all.b.position[0] = 1000;
    damped('c');
    const step = (tick(1 / 60) - previous) / speed;
    expect(step).toBeGreaterThan(0.9);
    expect(step).toBeLessThan(1.5);
  });

  it.each([
    ['goes away for another', true],
    ['is cut short for another', false],
  ])('keeps the shot in place when a blend from a camera that is gone %s', (_, forgotten) => {
    const { all, state, tick } = onLine(0, 10, 20);
    const damped = (name: string) => blend.setTarget(state, name, all[name], { damping: 0.75 });
    blend.forget(state, 'a', all.a);
    damped('b');
    let previous = tick(0);
    let speed = 0;
    for (let i = 0; i < 10; i++) {
      const x = tick(1 / 60);
      speed = x - previous;
      previous = x;
    }
    if (forgotten) blend.forget(state, 'b', all.b);
    damped('c');
    const step = (tick(1 / 60) - previous) / speed;
    expect(step).toBeGreaterThan(0.9);
    expect(step).toBeLessThan(1.5);
  });

  it('still counts the cameras of a blend whose target went away, until the next tick', () => {
    const { all, state, tick, to } = onLine(0, 10);
    to('b');
    tick(0.5);
    const weight = blend.weightOf(state, 'a');
    blend.forget(state, 'b', all.b);
    expect(blend.weightOf(state, 'a')).toBeCloseTo(weight, 9);
    expect(blend.holds(state, 'a')).toBe(true);
    expect(blend.holds(state, 'b')).toBe(false);

    tick(0.1);
    expect(blend.weightOf(state, 'a')).toBe(0);
    expect(blend.holds(state, 'a')).toBe(false);
  });

  it('blends from the shot as it stands when no camera takes over before the next tick', () => {
    const { all, state, tick, to } = onLine(0, 10, 20);
    to('b');
    const before = tick(0.5);
    blend.forget(state, 'b', all.b);
    tick(0.1);
    all.a.position[0] = -100;
    to('c');
    expect(tick(0)).toBeCloseTo(before, 9);
  });

  it.each([
    ['set in the middle of a blend', BlendHints.none],
    ['from the start', BlendHints.ignoreTarget],
  ])('keeps the shot in place and moving through blends cut short with ignoreTarget %s', (_, firstHints) => {
    const looking = (target: Vec3, offset: Vec3) => {
      const state = cameraState.create();
      vec3.add(state.position, target, offset);
      vec3.copy(state.target, target);
      vec3.copy(state.lookAtTarget, target);
      state.hasTarget = state.hasLookAtTarget = true;
      lookRotation(state.quaternion, state.position, target, [0, 1, 0], state.quaternion);
      return state;
    };
    const all: Record<string, cameraState.CameraState> = {
      high: looking([5, 1.3, -5], [1, 10, 3]),
      low: looking([0, 1.5, 0], [-10, 2.7, -7]),
    };
    const state = blend.create<string>();
    const definition = { curve: BlendCurves.easeInOut, time: 2.5 };
    const tick = () =>
      cameraState.copy(
        cameraState.create(),
        blend.tick(state, 1 / 60, (name) => all[name]),
      );
    blend.setTarget(state, 'low', all.low, definition);
    blend.setTarget(state, 'high', all.high, definition, firstHints);
    const shots = [tick()];
    let current = 'high';
    for (const frames of [60, 30, 25, 35, 20, 120]) {
      for (let i = 0; i < frames; i++) shots.push(tick());
      current = current === 'high' ? 'low' : 'high';
      blend.setTarget(state, current, all[current], definition, BlendHints.ignoreTarget);
    }
    // How much the step of the shot from one frame to the next changes, which a jump or a sudden stop shows.
    for (let i = 2; i < shots.length; i++) {
      const [last, before, after] = [shots[i - 2], shots[i - 1], shots[i]];
      const move = vec3.distance(after.position, before.position) - vec3.distance(before.position, last.position);
      const turn = angleBetween(after.quaternion, before.quaternion) - angleBetween(before.quaternion, last.quaternion);
      expect(Math.abs(move)).toBeLessThan(0.015);
      expect(Math.abs(turn)).toBeLessThan((0.5 * Math.PI) / 180);
    }
  });

  it('keeps the shot in place at every cut of a long run back and forth between cameras round different targets', () => {
    const cameras: { name: string; hints: BlendHints; target: Vec3; looks: boolean }[] = [
      { name: 'a', hints: BlendHints.sphericalPosition, target: [-8, 1, 4], looks: true },
      { name: 'b', hints: BlendHints.sphericalPosition, target: [-2, 1, -3], looks: false },
      { name: 'c', hints: BlendHints.none, target: [3, 1, 0], looks: true },
      { name: 'd', hints: BlendHints.none, target: [6, 1, 5], looks: true },
    ];
    const all: Record<string, cameraState.CameraState> = {};
    const move = (time: number) =>
      cameras.forEach(({ name, target, looks }, i) => {
        const state = (all[name] ??= cameraState.create());
        const angle = 0.7 * Math.sin(time * (1 + i * 0.3) + i);
        vec3.set(
          state.position,
          target[0] + Math.sin(angle) * (3 + i),
          1.5 + i * 0.5,
          target[2] - Math.cos(angle) * (3 + i),
        );
        vec3.copy(state.target, target);
        vec3.copy(state.lookAtTarget, target);
        state.hasTarget = true;
        state.hasLookAtTarget = looks;
        lookRotation(state.quaternion, state.position, target, [0, 1, 0], state.quaternion);
      });
    let seed = 34;
    const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    const state = blend.create<string>();
    const tick = (dt: number) =>
      cameraState.copy(
        cameraState.create(),
        blend.tick(state, dt, (name) => all[name]),
      );
    let time = 0;
    move(time);
    let index = 2;
    blend.setTarget(state, 'c', all.c, { damping: 0.75 });
    for (let cut = 0; cut < 60; cut++) {
      const frames = 4 + Math.floor(random() * 40);
      for (let i = 0; i < frames; i++) {
        move((time += 1 / 60));
        tick(1 / 60);
      }
      const before = tick(1 / 60);
      const from = cameras[index];
      index = Math.max(0, Math.min(cameras.length - 1, index + (random() < 0.5 ? -1 : 1)));
      const to = cameras[index];
      blend.setTarget(state, to.name, all[to.name], { damping: 0.75 }, from.hints | to.hints);
      const after = tick(0);
      expect(vec3.distance(after.position, before.position)).toBeLessThan(5e-3);
      expect(angleBetween(after.quaternion, before.quaternion)).toBeLessThan(2e-3);
    }
  });

  it('keeps the shot finite through a long run of blends cut short at random', () => {
    const { to, tick } = setup();
    const curves = [BlendCurves.linear, BlendCurves.easeInOut, BlendCurves.easeIn, BlendCurves.easeOut];
    let seed = 1;
    const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    for (let frame = 0; frame < 600; frame++) {
      if (random() < 0.15) {
        const name = (['a', 'b', 'c'] as const)[Math.floor(random() * 3)];
        to(name, { curve: curves[Math.floor(random() * curves.length)], time: 0.2 + random() * 2 });
      }
      expect(Number.isFinite(tick(1 / 60).position[0])).toBe(true);
    }
  });

  it('freezes the oldest cameras of a long chain of blends cut short together, without a jump', () => {
    const { all, state, tick, to } = onLine(0, 10, 20, 30, 40, 50, 60, 70);
    for (const name of ['b', 'c', 'd', 'e', 'f', 'g', 'h']) {
      tick(0.3);
      const before = tick(0);
      to(name);
      expect(tick(0)).toBeCloseTo(before, 9);
    }
    expect(state.transition.sourceCount).toBe(4);
    const frozen = state.transition.sources[0];
    expect(frozen.name).toBeNull();

    const before = tick(0);
    all.a.position[0] += 100;
    all.b.position[0] += 100;
    expect(tick(0)).toBeCloseTo(before, 9);
    for (const name of ['c', 'd', 'e', 'f', 'g', 'h']) all[name].position[0] += 100;
    expect(tick(0)).toBeCloseTo(before + 100 * (1 - frozen.weight * (1 - state.transition.weight)), 9);
  });

  it('freezes the oldest cameras once they ease out of a long run of blends cut short, keeping the shot', () => {
    const { all, state, tick } = onLine(0, 10, 20, 30, 40);
    const damped = (name: string) => blend.setTarget(state, name, all[name], { damping: 0.75 });
    for (const name of 'bcdeabcdeab') {
      for (let i = 0; i < 30; i++) tick(1 / 60);
      damped(name);
    }
    for (let i = 0; i < 90; i++) tick(1 / 60);
    expect(state.transition.active).toBe(true);
    expect(state.transition.sourceCount).toBeLessThan(5);
    expect(state.transition.sources[0].name).toBeNull();
    expect(blend.holds(state, 'c')).toBe(false);

    const before = tick(0);
    all.c.position[0] += 100;
    expect(tick(0)).toBeCloseTo(before, 9);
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
    for (const [i, name] of ['looking', 'free', 'looking', 'free'].entries()) {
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
    expect(state.transition.sources.slice(0, state.transition.sourceCount).every(({ name }) => name !== null)).toBe(
      true,
    );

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

  it('keeps the shot in place going back and forth between a camera with only a target and one with only a look-at target', () => {
    const orbiting = cameraState.create();
    orbiting.hasTarget = true;
    const looking = cameraState.create();
    looking.hasLookAtTarget = true;
    const all: Record<string, cameraState.CameraState> = { orbiting, looking };
    const move = (time: number) => {
      vec3.set(orbiting.position, 4 * Math.cos(time), 2, 4 * Math.sin(time));
      quat.setAxisAngle(orbiting.quaternion, [0, 1, 0], Math.PI / 2 - time);
      vec3.set(looking.position, 6 + time, 1, -3);
      vec3.set(looking.lookAtTarget, 12 + time, 0, -8);
      quat.setAxisAngle(looking.quaternion, [0, 1, 0], 2.4 + time * 0.3);
    };
    const state = blend.create<string>();
    const to = (name: string) =>
      blend.setTarget(state, name, all[name], { damping: 0.75 }, BlendHints.sphericalPosition);
    move(0);
    to('orbiting');
    blend.tick(state, 0, (name) => all[name]);

    let time = 0;
    for (const [i, name] of ['looking', 'orbiting', 'looking', 'orbiting', 'looking'].entries()) {
      for (let frame = 0; frame < 12 + i; frame++) {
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
