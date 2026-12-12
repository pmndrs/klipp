import { bench, group } from '@pmndrs/labs';
import type { Vec3 } from 'math';

import * as cameraState from '../../src/core/cameraState';
import { ImpulseField } from '../../src/core/impulse/ImpulseField';
import { ImpulseListenerNoise } from '../../src/core/impulse/ImpulseListenerNoise';
import { BasicMultiChannelPerlinNoise } from '../../src/core/noise/BasicMultiChannelPerlinNoise';

import { makeClock } from '../targets';

const always = () => 1;

group('ImpulseField.sample @impulse', () => {
  function makeFieldWithEvents(count: number, clock: Float64Array): ImpulseField {
    const field = new ImpulseField();
    field.clock = () => clock[0];
    for (let i = 0; i < count; i++) {
      field.generate({ position: [i, 0, 0], direction: [1, 0, 0], shape: always, duration: Infinity });
    }
    return field;
  }

  bench('1 concurrent event', function* () {
    const clock = makeClock();
    const field = makeFieldWithEvents(1, clock);
    const out: Vec3 = [0, 0, 0];
    const samplePosition: Vec3 = [0, 0, 0];
    yield () => {
      clock[0] += 0.016;
      field.sample(out, samplePosition, 1, 1);
      return out[0];
    };
  });

  bench('10 concurrent events', function* () {
    const clock = makeClock();
    const field = makeFieldWithEvents(10, clock);
    const out: Vec3 = [0, 0, 0];
    const samplePosition: Vec3 = [0, 0, 0];
    yield () => {
      clock[0] += 0.016;
      field.sample(out, samplePosition, 1, 1);
      return out[0];
    };
  });

  bench('50 concurrent events', function* () {
    const clock = makeClock();
    const field = makeFieldWithEvents(50, clock);
    const out: Vec3 = [0, 0, 0];
    const samplePosition: Vec3 = [0, 0, 0];
    yield () => {
      clock[0] += 0.016;
      field.sample(out, samplePosition, 1, 1);
      return out[0];
    };
  });
});

group('ImpulseListenerNoise.update @impulse', () => {
  bench('kick only', function* () {
    const clock = makeClock();
    const field = new ImpulseField();
    field.clock = () => clock[0];
    field.generate({ position: [0, 0, 0], direction: [1, 0, 0], shape: always, duration: Infinity });
    const listener = new ImpulseListenerNoise({ field });
    const out = cameraState.create();
    yield () => {
      clock[0] += 0.016;
      listener.update(out, 0.016, false);
      return out.position[0];
    };
  });

  bench('kick + shake', function* () {
    const clock = makeClock();
    const field = new ImpulseField();
    field.clock = () => clock[0];
    field.generate({ position: [0, 0, 0], direction: [1, 0, 0], shape: always, duration: Infinity });
    const shake = new BasicMultiChannelPerlinNoise({
      positionAmplitude: [0.1, 0.1, 0.1],
      rotationAmplitude: [3, 3, 3],
    });
    const listener = new ImpulseListenerNoise({ field, channelMask: 1, gain: 1, shake });
    const out = cameraState.create();
    yield () => {
      clock[0] += 0.016;
      listener.update(out, 0.016, false);
      return out.position[0];
    };
  });

  bench('kick + cameraSpace', function* () {
    const clock = makeClock();
    const field = new ImpulseField();
    field.clock = () => clock[0];
    field.generate({ position: [0, 0, 0], direction: [1, 0, 0], shape: always, duration: Infinity });
    const listener = new ImpulseListenerNoise({ field, channelMask: 1, gain: 1, cameraSpace: true });
    const out = cameraState.create();
    yield () => {
      clock[0] += 0.016;
      listener.update(out, 0.016, false);
      return out.position[0];
    };
  });
});
