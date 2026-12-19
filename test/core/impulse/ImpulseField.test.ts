import type { Vec3 } from 'math';
import { describe, expect, it, vi } from 'vitest';

import * as impulses from '../../../src/core/impulse/impulses';
import { ImpulseField } from '../../../src/core/impulse/ImpulseField';
import { ImpulseShapes, type GenerateImpulseOptions } from '../../../src/core/impulse/impulses';

const always = () => 1;

/** A field whose clock stands at `time`. */
function fieldAt(time: number) {
  const field = new ImpulseField();
  field.clock = () => time;
  return field;
}

/** A field with one event from the origin, kicking +X by 10. */
function fieldWith(options: Partial<GenerateImpulseOptions> = {}, start = 0) {
  const field = fieldAt(start);
  field.generate({ position: [0, 0, 0], direction: [10, 0, 0], shape: always, duration: 1, ...options });
  return field;
}

/** The offset and strength felt at `at`, at time `now`. */
function feel(field: ImpulseField, now: number, at: Vec3 = [0, 0, 0], channelMask = 1, gain = 1) {
  field.clock = () => now;
  const offset: Vec3 = [9, 9, 9];
  const strength = field.sample(offset, at, channelMask, gain);
  return { offset, strength };
}

describe('ImpulseField', () => {
  it('samples built-in shapes from a copy after the original expires', () => {
    const state = impulses.createFieldState();
    impulses.generate(state, { position: [0, 0, 0], direction: [1, 0, 0], shape: ImpulseShapes.recoil }, 0);
    impulses.generate(state, { position: [0, 0, 0], direction: [0, 2, 0] }, 0);
    const copy = structuredClone(state);
    impulses.prune(state, 1);
    const offset: Vec3 = [0, 0, 0];
    impulses.sample(offset, copy, [0, 0, 0], 1, 1, 0.2);
    expect(offset).toEqual([ImpulseShapes.recoil(0.5), 2 * ImpulseShapes.bump(0.5), 0]);
    expect(state.events).toHaveLength(0);
  });

  it('keeps custom functions outside the field when events expire out of order', () => {
    const ramp = (t: number) => t;
    const field = fieldWith({ shape: always, duration: 1 });
    field.generate({ position: [0, 0, 0], shape: ramp, duration: 2 });
    field.generate({ position: [0, 0, 0], shape: always, duration: 2 });
    const copy = structuredClone(field.state);
    const shapes = field.shapes.slice();
    expect(feel(field, 1.5).strength).toBe(1.75);
    expect(impulses.sample([0, 0, 0], copy, [0, 0, 0], 1, 1, 0.5, shapes)).toBe(2.25);
    expect(feel(field, 3).strength).toBe(0);
    expect(field.shapes).toHaveLength(0);
  });

  it('looks up custom shapes in the list passed to each simulation', () => {
    const ramp = (t: number) => t;
    const state = impulses.createFieldState();
    const shapes = [always, ramp];
    const options: GenerateImpulseOptions = { position: [0, 0, 0], shape: ramp, duration: 1 };
    expect(() => impulses.generate(state, options, 0)).toThrow(/custom impulse shape/);
    impulses.generate(state, options, 0, shapes);
    const copy = structuredClone(state);
    expect(impulses.sample([0, 0, 0], copy, [0, 0, 0], 1, 1, 0.25, shapes)).toBe(0.25);
    expect(impulses.sample([0, 0, 0], state, [0, 0, 0], 1, 1, 0.75, shapes)).toBe(0.75);
  });

  it('feels nothing without events, and nothing without a direction', () => {
    expect(feel(new ImpulseField(), 0)).toEqual({ offset: [0, 0, 0], strength: 0 });
    expect(feel(fieldWith({ direction: undefined }), 0.5).offset).toEqual([0, 0, 0]);
  });

  it('scales the kick by shape(t) over its duration, and nothing outside it', () => {
    const field = fieldWith({ shape: (t) => t, duration: 2 }, 5);
    expect(feel(field, 6).offset[0]).toBeCloseTo(5, 5);
    expect(feel(field, 6).strength).toBeCloseTo(0.5, 5);
    expect(feel(field, 4.9).offset).toEqual([0, 0, 0]);
    expect(feel(field, 7.01).offset).toEqual([0, 0, 0]);
  });

  it('is felt once the clock moves past the moment it was fired, even a recoil at full strength', () => {
    const field = fieldWith({ shape: ImpulseShapes.recoil });
    expect(feel(field, 0).strength).toBe(0);
    expect(feel(field, 0.01).strength).toBeGreaterThan(0.99);
    expect(feel(fieldWith({ duration: Infinity }), 1000).offset[0]).toBeCloseTo(10, 5);
  });

  it('defaults to the bump shape and a 0.4 s duration', () => {
    const field = fieldAt(0);
    field.generate({ position: [0, 0, 0], direction: [10, 0, 0] });
    expect(feel(field, 0.2 * 0.4).offset[0]).toBeCloseTo(10 * ImpulseShapes.bump(0.2), 5);
  });

  it('built-in shapes: recoil fades from full to nothing, rumble holds through the middle', () => {
    expect(ImpulseShapes.recoil(0)).toBeCloseTo(1, 5);
    expect(ImpulseShapes.recoil(1)).toBeCloseTo(0, 5);
    expect(ImpulseShapes.rumble(0.5)).toBeCloseTo(1, 5);
  });

  it('reaches everywhere by default, full inside radius, fading to nothing over dissipationDistance', () => {
    expect(feel(fieldWith(), 0.5, [1000, 0, 0]).offset[0]).toBeCloseTo(10, 5);

    const falloff = fieldWith({ radius: 5, dissipationDistance: 10 });
    expect(feel(falloff, 0.5, [4, 0, 0]).offset[0]).toBeCloseTo(10, 5);
    expect(feel(falloff, 0.5, [10, 0, 0]).offset[0]).toBeCloseTo(5, 5);
    expect(feel(falloff, 0.5, [20, 0, 0]).offset).toEqual([0, 0, 0]);
  });

  it('with a propagation speed, reaches a distant listener later', () => {
    const field = fieldWith({ duration: 10, propagationSpeed: 10 });
    expect(feel(field, 4, [50, 0, 0]).offset).toEqual([0, 0, 0]);
    expect(feel(field, 6, [50, 0, 0]).offset[0]).toBeCloseTo(10, 5);
    expect(feel(fieldWith(), 0.001, [100000, 0, 0]).offset[0]).toBeCloseTo(10, 5);
  });

  it('treats a propagation speed of 0 as no delay (real bug: divided by zero, never expiring or never felt)', () => {
    const lingering = fieldWith({ duration: 0.1, radius: 5, propagationSpeed: 0 });
    feel(lingering, 1000);
    expect(lingering.hasEvents).toBe(false);

    expect(feel(fieldWith({ propagationSpeed: 0 }), 0.5).offset[0]).toBeCloseTo(10, 5);
  });

  it('is only felt by listeners on its channel', () => {
    const field = fieldWith({ channel: 0b10 });
    expect(feel(field, 0.5, [0, 0, 0], 0b01)).toEqual({ offset: [0, 0, 0], strength: 0 });
    expect(feel(field, 0.5, [0, 0, 0], 0b10).offset[0]).toBeCloseTo(10, 5);
  });

  it('adds up overlapping events, scaled by gain', () => {
    const field = fieldWith();
    field.generate({ position: [0, 0, 0], direction: [0, 5, 0], shape: always, duration: 1 });

    const { offset, strength } = feel(field, 0.5, [0, 0, 0], 1, 2);

    expect(offset[0]).toBeCloseTo(20, 5);
    expect(offset[1]).toBeCloseTo(10, 5);
    expect(strength).toBeCloseTo(4, 5);
  });

  it('plays by the seconds of performance.now() unless given its own clock', () => {
    vi.spyOn(performance, 'now').mockReturnValue(1250);
    expect(new ImpulseField().clock()).toBe(1.25);
  });

  it('uses sensible defaults for a plain sample call', () => {
    const field = fieldAt(0);
    field.generate({ position: [0, 0, 0], direction: [1, 0, 0], shape: always, duration: 10 });
    const offset: Vec3 = [0, 0, 0];
    field.clock = () => 1;
    field.sample(offset, [0, 0, 0]);
    expect(offset[0]).toBe(1);
  });

  describe('expired events', () => {
    it('are dropped without disturbing the live events after them', () => {
      const field = fieldWith({ duration: 0.1 });
      field.generate({ position: [0, 0, 0], direction: [0, 20, 0], shape: always, duration: 5 });

      const { offset } = feel(field, 1);

      expect(offset[0]).toBe(0);
      expect(offset[1]).toBeCloseTo(20, 5);
    });

    it('are dropped on generate too, while live ones stay (real bug: grew without bound when nothing listened)', () => {
      const field = new ImpulseField();
      for (let i = 0; i < 10_000; i++) {
        field.clock = () => i;
        field.generate({ position: [0, 0, 0], duration: 0.4 });
      }
      expect(field.state.events).toHaveLength(1);

      const live = fieldWith();
      live.clock = () => 0.5;
      live.generate({ position: [0, 0, 0], direction: [1, 0, 0], shape: always, duration: 1 });
      expect(feel(live, 0.75).strength).toBe(2);
    });

    it('are dropped when the clock goes back past them, so a restarted clock never plays them again', () => {
      const field = fieldWith({ duration: 1 }, 100);
      feel(field, 0);
      expect(field.hasEvents).toBe(false);
      expect(feel(field, 100.5).strength).toBe(0);
    });

    it('hasEvents is true from generate until an event expires, on any channel', () => {
      expect(new ImpulseField().hasEvents).toBe(false);

      const field = fieldWith({ duration: 0.3, channel: 0b10 });
      expect(field.hasEvents).toBe(true);
      feel(field, 0.15);
      expect(field.hasEvents).toBe(true);
      feel(field, 1);
      expect(field.hasEvents).toBe(false);
    });
  });

  it('calls every subscribed listener after each generate until it unsubscribes', () => {
    const field = new ImpulseField();
    const listener = vi.fn();
    const stop = field.subscribeImpulses(listener);

    field.generate({ position: [0, 0, 0] });
    stop();
    field.generate({ position: [0, 0, 0] });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
