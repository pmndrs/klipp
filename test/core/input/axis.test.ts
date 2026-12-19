import { describe, expect, it } from 'vitest';

import * as panTilt from '../../../src/core/aim/panTilt';
import * as orbitFollow from '../../../src/core/body/orbitFollow';
import * as lens from '../../../src/core/extension/lens';
import * as inputAxis from '../../../src/core/input/axis';
import { PanTiltAim } from '../../../src/core/aim/PanTiltAim';
import { OrbitFollowBody } from '../../../src/core/body/OrbitFollowBody';
import { LensExtension } from '../../../src/core/extension/LensExtension';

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

  it('keeps class methods on the axis that drives each piece', () => {
    const orbit = new OrbitFollowBody(null);
    const aim = new PanTiltAim();
    const lens = new LensExtension();
    orbit.horizontal.setValue(35);
    aim.pan.setValue(12);
    lens.zoom.setValue(0.5);
    const copy = structuredClone({ orbit: orbit.state, aim: aim.state, lens: lens.state });

    expect(copy.orbit.horizontal.value).toBe(35);
    expect(copy.aim.pan.value).toBe(12);
    expect(copy.lens.zoom.value).toBe(0.5);
    inputAxis.setValue(aim.state.pan, 24);
    expect(aim.pan.value).toBe(24);
    expect(copy.aim.pan.value).toBe(12);
  });
});
