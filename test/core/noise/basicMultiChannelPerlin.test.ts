import { describe, expect, it } from 'vitest';

import * as cameraState from '../../../src/core/cameraState';
import * as basicMultiChannelPerlin from '../../../src/core/noise/basicMultiChannelPerlin';

// The noise field repeats after 256 units of phase, so these frames at one unit a second read all of it once.
const FRAMES = 4096;
const DT = 256 / FRAMES;

/** The x, y and z a layer with `seed` adds to a camera at the origin, frame by frame. */
function shake(seed: number): [number[], number[], number[]] {
  const params = basicMultiChannelPerlin.createParams({ positionAmplitude: [1, 1, 1], seed });
  const state = basicMultiChannelPerlin.createState();
  const axes: [number[], number[], number[]] = [[], [], []];
  for (let frame = 0; frame < FRAMES; frame++) {
    const out = cameraState.create();
    basicMultiChannelPerlin.update(out, state, params, DT, false);
    for (let axis = 0; axis < 3; axis++) axes[axis].push(out.position[axis]);
  }
  return axes;
}

/** How far two series move together: 1 for the same series, about 0 for unrelated ones. */
function correlation(a: number[], b: number[]): number {
  const mean = (series: number[]) => series.reduce((sum, value) => sum + value, 0) / series.length;
  const meanA = mean(a);
  const meanB = mean(b);
  let both = 0;
  let squaredA = 0;
  let squaredB = 0;
  for (let i = 0; i < a.length; i++) {
    both += (a[i] - meanA) * (b[i] - meanB);
    squaredA += (a[i] - meanA) ** 2;
    squaredB += (b[i] - meanB) ** 2;
  }
  return both / Math.sqrt(squaredA * squaredB);
}

describe('basicMultiChannelPerlin', () => {
  it('needs no seed to make a state, and the state holds no noise tables', () => {
    const state = basicMultiChannelPerlin.createState();
    expect(state).not.toHaveProperty('channels');
    expect(basicMultiChannelPerlin.createParams().seed).toBe(0);
  });

  it('resumes the same shake from a copy of its phase and damping state', () => {
    const params = basicMultiChannelPerlin.createParams({ positionAmplitude: [1, 2, 3], amplitudeDamping: 0.5 });
    const state = basicMultiChannelPerlin.createState();
    basicMultiChannelPerlin.update(cameraState.create(), state, params, DT, true);
    const copy = structuredClone(state);
    params.amplitudeGain = 0;
    const out = cameraState.create();
    const resumed = cameraState.create();
    basicMultiChannelPerlin.update(out, state, params, DT, false);
    basicMultiChannelPerlin.update(resumed, copy, params, DT, false);
    expect(resumed).toEqual(out);
    expect(copy).toEqual(state);
  });

  it('gives the same shake for the same seed', () => {
    expect(shake(7)).toEqual(shake(7));
  });

  it('moves each axis on its own', () => {
    const [x, y, z] = shake(7);
    expect(Math.abs(correlation(x, y))).toBeLessThan(0.25);
    expect(Math.abs(correlation(y, z))).toBeLessThan(0.25);
    expect(Math.abs(correlation(x, z))).toBeLessThan(0.25);
  });

  it('gives each seed a shake of its own, whole seeds and fractions alike', () => {
    const seeds = [0, 1, 2, 3, 7, 31, 1234, 0.5, 0.25, 4821.337];
    const shakes = seeds.map(shake);
    for (let a = 0; a < seeds.length; a++) {
      for (let b = a + 1; b < seeds.length; b++) {
        for (let axis = 0; axis < 3; axis++) {
          const together = Math.abs(correlation(shakes[a][axis], shakes[b][axis]));
          expect(together, `seeds ${seeds[a]} and ${seeds[b]}, axis ${axis}`).toBeLessThan(0.25);
        }
      }
    }
  });

  it('keeps the phase when the seed changes', () => {
    const params = basicMultiChannelPerlin.createParams({ positionAmplitude: [1, 1, 1], seed: 7 });
    const state = basicMultiChannelPerlin.createState();
    for (let frame = 0; frame < 10; frame++)
      basicMultiChannelPerlin.update(cameraState.create(), state, params, DT, false);

    params.seed = 31;
    const out = cameraState.create();
    basicMultiChannelPerlin.update(out, state, params, DT, false);
    expect(out.position).toEqual(shake(31).map((axis) => axis[10]));
  });
});
