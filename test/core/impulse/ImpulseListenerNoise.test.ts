import { quat, vec3 } from 'math';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import * as cameraState from '../../../src/core/cameraState';
import { ImpulseField, impulseField } from '../../../src/core/impulse/ImpulseField';
import { ImpulseListenerNoise } from '../../../src/core/impulse/ImpulseListenerNoise';
import { BasicMultiChannelPerlinNoise } from '../../../src/core/noise/BasicMultiChannelPerlinNoise';

const always = () => 1;
let time = 0;

/** A field on the test clock `time`, which stands at `at` for `generate`. */
function fieldAt(at = 0) {
  const field = new ImpulseField();
  field.clock = () => time;
  time = at;
  return field;
}

function kickX(amount: number, options: { duration?: number; channel?: number; dissipationDistance?: number } = {}) {
  const field = fieldAt();
  field.generate({ position: [0, 0, 0], direction: [amount, 0, 0], shape: always, duration: 10, ...options });
  time = 0.5;
  return field;
}

describe('ImpulseListenerNoise', () => {
  it('adds the offset felt at the camera, scaled by gain, without turning it', () => {
    const out = cameraState.create();
    vec3.set(out.position, 5, 0, 0);
    quat.normalize(out.quaternion, [0.1, 0.2, 0.3, 0.9]);
    const rotation = quat.clone(out.quaternion);

    new ImpulseListenerNoise({ field: kickX(3), channelMask: 1, gain: 2 }).update(out, 0.1, false);

    expect(out.position[0]).toBeCloseTo(11, 4);
    expect(out.quaternion).toEqual(rotation);
  });

  it('feels only its channels, at its own position', () => {
    const offCamera = cameraState.create();
    new ImpulseListenerNoise({ field: kickX(3, { channel: 0b10 }), channelMask: 0b01 }).update(offCamera, 0.1, false);
    expect(offCamera.position[0]).toBe(0);

    const listener = new ImpulseListenerNoise({ field: kickX(10, { dissipationDistance: 100 }) });
    const near = cameraState.create();
    const far = cameraState.create();
    vec3.set(far.position, 90, 0, 0);
    listener.update(near, 0.1, false);
    listener.update(far, 0.1, false);
    expect(near.position[0]).toBeGreaterThan(far.position[0] - 90);
  });

  it('reads the clock once per update for both the impulse and its shake', () => {
    const field = kickX(3);
    const clock = vi.spyOn(field, 'clock');
    const shake = new BasicMultiChannelPerlinNoise({ seed: 1 });
    const listener = new ImpulseListenerNoise({ field, shake });

    listener.update(cameraState.create(), 0.1, false);

    expect(clock).toHaveBeenCalledTimes(1);
    expect(shake.amplitudeGain).toBe(1);
  });

  it('uses the shared field and the shared clock by default', () => {
    vi.spyOn(impulseField, 'clock').mockReturnValueOnce(0).mockReturnValue(1);
    onTestFinished(() => void (impulseField.state.events.length = 0));
    impulseField.generate({ position: [0, 0, 0], direction: [7, 0, 0], shape: always, duration: 60 });
    const out = cameraState.create();

    new ImpulseListenerNoise().update(out, 0.1, false);

    expect(out.position[0]).toBeCloseTo(7, 4);
  });

  it('reports in flight while the field has an event, even when the offset holds steady', () => {
    const listener = new ImpulseListenerNoise({ field: kickX(3, { duration: 1.2 }) });
    const out = cameraState.create();
    time = 0.4;
    expect(listener.update(out, 0.1, false)).toBe(true);
    time = 0.5;
    expect(listener.update(out, 0.1, false)).toBe(true);
    time = 5;
    expect(listener.update(out, 0.1, false)).toBe(false);
    expect(listener.field.shapes).toHaveLength(0);
  });

  it("holds the impulse while the field's clock stands, as in a paused game", () => {
    const listener = new ImpulseListenerNoise({ field: kickX(3, { duration: 1 }) });
    for (let i = 0; i < 100; i++) {
      const out = cameraState.create();
      listener.update(out, 0.1, false);
      expect(out.position[0]).toBeCloseTo(3, 4);
    }
  });

  it("stops reporting in flight while the field's clock stands, until it moves again", () => {
    const listener = new ImpulseListenerNoise({ field: kickX(3) });
    const out = cameraState.create();
    expect(listener.update(out, 0.1, false)).toBe(true);
    expect(listener.update(out, 0.1, false)).toBe(false);
    time = 0.6;
    expect(listener.update(out, 0.1, false)).toBe(true);
  });

  it('turns the offset with the camera only in cameraSpace', () => {
    const run = (cameraSpace: boolean) => {
      const out = cameraState.create();
      quat.setAxisAngle(out.quaternion, [0, 1, 0], Math.PI / 2);
      new ImpulseListenerNoise({ field: kickX(1), channelMask: 1, gain: 1, cameraSpace }).update(out, 0.1, false);
      return out.position;
    };

    const world = run(false);
    expect(world[0]).toBeCloseTo(1, 5);
    expect(world[2]).toBeCloseTo(0, 5);
    const local = run(true);
    expect(local[0]).toBeCloseTo(0, 5);
    expect(local[2]).toBeCloseTo(-1, 5);
  });

  describe('shake', () => {
    it("follows the field's strength, and rests when the field is empty", () => {
      const field = fieldAt();
      field.generate({ position: [0, 0, 0], shape: () => 0.6, duration: 0.3 });
      const shake = new BasicMultiChannelPerlinNoise({ positionAmplitude: [1, 0, 0] });
      const listener = new ImpulseListenerNoise({ field, channelMask: 1, gain: 1, shake });
      const out = cameraState.create();

      time = 0.1;
      listener.update(out, 0.1, false);
      expect(shake.amplitudeGain).toBeCloseTo(0.6, 5);

      time = 5;
      listener.update(out, 0.1, false);
      expect(shake.amplitudeGain).toBe(0);
    });

    it('adds rotation, which the kick alone never does', () => {
      const field = fieldAt();
      field.generate({ position: [0, 0, 0], shape: always, duration: 10 });
      const shake = new BasicMultiChannelPerlinNoise({
        rotationAmplitude: [20, 0, 0],
        amplitudeGain: 1,
        frequencyGain: 1,
        seed: 1,
      });
      const listener = new ImpulseListenerNoise({ field, channelMask: 1, gain: 1, shake });
      const out = cameraState.create();

      for (let i = 0; i < 10; i++) {
        time = 0.5 + i * 0.1;
        listener.update(out, 0.1, false);
      }

      expect(out.quaternion).not.toEqual([0, 0, 0, 1]);
    });

    it("stands while the field's clock stands, and moves with it", () => {
      const field = fieldAt();
      field.generate({ position: [0, 0, 0], shape: always, duration: 10 });
      const shake = new BasicMultiChannelPerlinNoise({ rotationAmplitude: [20, 0, 0], seed: 1 });
      const listener = new ImpulseListenerNoise({ field, shake });
      const shaken = () => {
        const out = cameraState.create();
        listener.update(out, 0.1, false);
        return out.quaternion;
      };

      time = 0.5;
      shaken();
      const held = shaken();
      expect(shaken()).toEqual(held);
      time = 0.6;
      expect(shaken()).not.toEqual(held);
    });

    it('moves one frame, not the gap between them, after its field or clock changes', () => {
      const shake = new BasicMultiChannelPerlinNoise({ rotationAmplitude: [20, 0, 0] });
      const update = vi.spyOn(shake, 'update');
      const listener = new ImpulseListenerNoise({ field: fieldAt(1), shake });
      const out = cameraState.create();
      listener.update(out, 0.1, false);
      time = 1.1;
      listener.update(out, 0.1, false);
      expect(update.mock.lastCall?.[1]).toBeCloseTo(0.1, 9);

      listener.field = fieldAt(100);
      listener.update(out, 0.1, false);
      expect(update.mock.lastCall?.[1]).toBe(0.1);
      listener.field.clock = () => 500;
      listener.update(out, 0.1, false);
      expect(update.mock.lastCall?.[1]).toBe(0.1);
    });
  });
});
