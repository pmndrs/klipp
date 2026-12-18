import { EulerOrder, quat, vec3, type Quat } from 'math';
import { describe, expect, it } from 'vitest';

import * as panTilt from '../../../src/core/aim/panTilt';
import * as cameraState from '../../../src/core/cameraState';
import * as inputAxis from '../../../src/core/input/axis';

function roundTrip(targetRotation: Quat | null, rotation: Quat, upFromTarget = true): Quat {
  const state = panTilt.createState();
  const out = cameraState.create();
  if (targetRotation && upFromTarget) vec3.transformQuat(out.referenceUp, [0, 1, 0], targetRotation);
  panTilt.setFromRotation(state, targetRotation, rotation, out.referenceUp);
  // A long step settles both axes on their seeded values.
  panTilt.update(out, state, targetRotation, 1);
  return out.quaternion;
}

const expectSameRotation = (a: Quat, b: Quat) => expect(Math.abs(quat.dot(a, b))).toBeCloseTo(1, 9);

describe('panTilt.start', () => {
  it.each([true, false])('a new start replaces older input even if its rotation aliases state = %s', (alias) => {
    const state = panTilt.create();
    panTilt.start(state, { quaternion: quat.create() });
    inputAxis.applyDelta(state.pan, 25);
    panTilt.start(state, { quaternion: alias ? state.initialRotation : quat.clone(state.initialRotation) });
    panTilt.update(cameraState.create(), state, null, 1 / 60);
    expect(state.pan.value).toBeCloseTo(0);
  });

  it('applies new input to the inherited angles before clamping, including on a cloned store', () => {
    const state = panTilt.create();
    inputAxis.setValue(state.tilt, 90);
    panTilt.start(state, { quaternion: quat.create() });
    inputAxis.applyDelta(state.tilt, 15);
    inputAxis.applyDelta(state.tilt, 10);

    const copy = structuredClone(state);
    panTilt.update(cameraState.create(), copy, null, 1 / 60);
    expect(copy.tilt.value).toBeCloseTo(25);
    expect(state.hasInitialRotation).toBe(true);
  });

  it('replaces earlier relative input with a newer inherited direction', () => {
    const state = panTilt.create();
    panTilt.start(state, { quaternion: quat.create() });
    inputAxis.applyDelta(state.pan, 30);
    panTilt.start(state, { quaternion: quat.setAxisAngle(quat.create(), [0, 1, 0], -Math.PI / 4) });
    panTilt.update(cameraState.create(), state, null, 1 / 60);
    expect(state.pan.value).toBeCloseTo(45);
  });
});

describe('panTilt.setFromRotation', () => {
  it('reproduces the seeded rotation without a target rotation', () => {
    const rotation = quat.fromEuler(quat.create(), [-0.4, 0.9, 0, EulerOrder.YXZ]);
    expectSameRotation(roundTrip(null, rotation), rotation);
  });

  it('lands on the rotation while an axis is still easing (real bug: it measured from the eased value)', () => {
    const state = panTilt.createState();
    state.pan.damping = 0.5;
    inputAxis.applyDelta(state.pan, 90);
    panTilt.update(cameraState.create(), state, null, 1 / 60);

    panTilt.setFromRotation(state, null, quat.create(), [0, 1, 0]);

    expect(state.pan.rawValue).toBeCloseTo(0, 9);
  });

  it('takes the short way to the rotation after several turns (real bug: it unwound every turn)', () => {
    const state = panTilt.createState();
    inputAxis.setValue(state.pan, 730);

    panTilt.setFromRotation(state, null, quat.create(), [0, 1, 0]);

    expect(state.pan.rawValue).toBeCloseTo(720, 9);
  });

  it('reproduces the seeded rotation relative to a pitched target', () => {
    const targetRotation = quat.fromEuler(quat.create(), [0.6, 0.3, 0, EulerOrder.YXZ]);
    const relative = quat.fromEuler(quat.create(), [-0.3, 0.5, 0, EulerOrder.YXZ]);
    const rotation = quat.multiply(quat.create(), targetRotation, relative);
    expectSameRotation(roundTrip(targetRotation, rotation), rotation);
  });

  it('reproduces it relative to a pitched target while referenceUp stays world up (real bug: off by degrees)', () => {
    const targetRotation = quat.fromEuler(quat.create(), [0.6, 0.3, 0.2, EulerOrder.YXZ]);
    const relative = quat.fromEuler(quat.create(), [-0.3, 0.5, 0, EulerOrder.YXZ]);
    const rotation = quat.multiply(quat.create(), targetRotation, relative);
    expectSameRotation(roundTrip(targetRotation, rotation, false), rotation);
  });
});

describe('panTilt.lookAt', () => {
  it('looks at the point from a pitched target while referenceUp stays world up (real bug: off by degrees)', () => {
    const targetRotation = quat.fromEuler(quat.create(), [0.6, 0.3, 0.2, EulerOrder.YXZ]);
    const state = panTilt.createState();
    const out = cameraState.create();
    vec3.set(out.position, 1, 2, 3);
    const point: [number, number, number] = [-4, 0.5, -6];

    panTilt.lookAt(state, targetRotation, out.position, point, out.referenceUp);
    panTilt.update(out, state, targetRotation, 1);

    const forward = vec3.transformQuat(vec3.create(), [0, 0, -1], out.quaternion);
    const expected = vec3.normalize(vec3.create(), vec3.subtract(vec3.create(), point, out.position));
    expect(vec3.dot(forward, expected)).toBeCloseTo(1, 9);
  });
});
