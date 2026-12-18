import { describe, expect, it } from 'vitest';

import * as panTilt from '../../../src/core/aim/panTilt';
import * as orbitFollow from '../../../src/core/body/orbitFollow';
import * as lens from '../../../src/core/extension/lens';
import * as inputAxis from '../../../src/core/input/axis';
import { InputAxis } from '../../../src/core/input/InputAxis';

describe('inputAxis.create', () => {
  it('makes an axis of plain data, resting at its value', () => {
    const axis = inputAxis.create({ range: [-90, 90], damping: 0.2, value: 30 });

    expect(structuredClone(axis)).toEqual(axis);
    expect(axis.value).toBe(30);
    expect(inputAxis.update(axis, 0.1)).toBe(false);
    expect(axis.value).toBe(30);
  });

  it('keeps the axes in camera state independently cloneable', () => {
    const original = { orbit: orbitFollow.createState(), aim: panTilt.createState(), lens: lens.createState() };
    const copy = structuredClone(original);
    for (const axis of [copy.orbit.horizontal, copy.aim.pan, copy.lens.zoom]) {
      inputAxis.setValue(axis, 0.5);
      expect(axis.value).toBe(0.5);
    }
    expect(original.orbit.horizontal.value).toBe(0);
    expect(original.aim.pan.value).toBe(0);
    expect(original.lens.zoom.value).toBe(0);
  });

  it('eases from its value on the first update, where a new damper would snap', () => {
    const axis = inputAxis.create({ damping: 0.5 });

    inputAxis.applyDelta(axis, 10);
    inputAxis.update(axis, 0.016);

    expect(axis.value).toBeGreaterThan(0);
    expect(axis.value).toBeLessThan(10);
  });

  it('holds the same data as an InputAxis, which adds the methods', () => {
    const settings = { center: 5, range: [-10, 10] as [number, number], wrap: true, recentering: { enabled: true } };
    const { camera: _camera, ...data } = new InputAxis(settings);
    const own = Object.fromEntries(Object.entries(data).filter(([, value]) => typeof value !== 'function'));

    expect(own).toEqual(inputAxis.create(settings));
  });
});
