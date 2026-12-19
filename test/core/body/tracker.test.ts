import { quat, vec3, type Quat, type Vec3 } from 'math';
import { describe, expect, it } from 'vitest';

import * as tracker from '../../../src/core/body/tracker';
import * as targetPose from '../../../src/core/targetPose';

import { angleBetween, yaw } from '../mathHelpers';

function setup(damping = 0) {
  const state = tracker.create();
  const params: tracker.TrackerParams = {
    bindingMode: 'worldSpace',
    damping,
    rotationDamping: 0,
    maxSpeed: Infinity,
  };
  const target = targetPose.create();
  const point: Vec3 = [0, 0, 0];
  const orientation = quat.create();
  const track = (offset: Vec3, dt = 0.016, targetOffset: Vec3 = [0, 0, 0]) =>
    tracker.trackTarget(point, orientation, state, params, target, offset, targetOffset, dt);
  return { state, params, target, point, orientation, track };
}

const expectVec3 = (actual: Vec3, expected: Vec3) => {
  for (let i = 0; i < 3; i++) expect(actual[i]).toBeCloseTo(expected[i], 9);
};

describe('tracker.trackTarget', () => {
  it('tracks the target position exactly without damping', () => {
    const { target, point, track } = setup();
    vec3.set(target.position, 1, 2, 3);
    track([0, 0, 10]);
    expectVec3(point, [1, 2, 3]);

    vec3.set(target.position, -4, 0, 5);
    track([0, 0, 10]);
    expectVec3(point, [-4, 0, 5]);
  });

  it('snaps on the first call, then chases a moving target with damping', () => {
    const { target, point, track } = setup(0.5);
    vec3.set(target.position, 1, 0, 0);
    track([0, 0, 10]);
    expectVec3(point, [1, 0, 0]);

    vec3.set(target.position, 5, 0, 0);
    track([0, 0, 10]);
    expect(point[0]).toBeGreaterThan(1);
    expect(point[0]).toBeLessThan(5);

    for (let i = 0; i < 600; i++) track([0, 0, 10]);
    expectVec3(point, [5, 0, 0]);
  });

  it('turns the lagging point with the offset instead of damping the turn', () => {
    const { target, point, track } = setup(1);
    track([0, 0, 10]);
    vec3.set(target.position, 4, 0, 0);
    track([0, 0, 10]);
    const lag = vec3.subtract(vec3.create(), point, target.position);

    const turn = yaw(90);
    const offset = vec3.transformQuat(vec3.create(), [0, 0, 10], turn);
    track(offset, 0);
    expectVec3(vec3.subtract(vec3.create(), point, target.position), vec3.transformQuat(vec3.create(), lag, turn));
  });

  it('turns the lagging point with a change of pitch', () => {
    const { target, point, track } = setup(1);
    track([0, 0, 10]);
    vec3.set(target.position, 0, 0, 4);
    track([0, 0, 10]);
    const lag = vec3.subtract(vec3.create(), point, target.position);

    const pitch = quat.setAxisAngle(quat.create(), [1, 0, 0], -Math.PI / 6);
    track(vec3.transformQuat(vec3.create(), [0, 0, 10], pitch), 0);
    expectVec3(vec3.subtract(vec3.create(), point, target.position), vec3.transformQuat(vec3.create(), lag, pitch));
  });

  it('keeps the camera on the orbit while the offset turns around a resting target', () => {
    const { point, track } = setup(1);
    track([0, 0, 10]);
    for (let degrees = 5; degrees <= 180; degrees += 5) {
      const offset = vec3.transformQuat(vec3.create(), [0, 0, 10], yaw(degrees));
      track(offset);
      expectVec3(point, [0, 0, 0]);
    }
  });

  it('places the target offset in the reference orientation', () => {
    const { params, target, point, orientation, track } = setup();
    params.bindingMode = 'lockToTarget';
    target.hasRotation = true;
    quat.copy(target.rotation, yaw(90));
    track([0, 0, 10], 0.016, [1, 0, 0]);
    expectVec3(point, [0, 0, -1]);
    expect(quat.equals(orientation, target.rotation)).toBe(true);

    params.bindingMode = 'worldSpace';
    track([0, 0, 10], 0.016, [1, 0, 0]);
    expectVec3(point, [1, 0, 0]);
  });

  it('eases the reference orientation with rotationDamping', () => {
    const { params, target, orientation, track } = setup();
    params.bindingMode = 'lockToTarget';
    params.rotationDamping = 0.5;
    target.hasRotation = true;
    track([0, 0, 10]);
    quat.copy(target.rotation, yaw(90));
    track([0, 0, 10]);
    const turned = 2 * Math.acos(Math.min(1, Math.abs(quat.dot(orientation, quat.create()))));
    expect(turned).toBeGreaterThan(0);
    expect(turned).toBeLessThan(Math.PI / 2);

    for (let i = 0; i < 600; i++) track([0, 0, 10]);
    expect(Math.abs(quat.dot(orientation, target.rotation))).toBeCloseTo(1, 9);
  });

  it('eases from the point it starts from instead of snapping', () => {
    const { state, point, track } = setup(0.5);
    tracker.start(state, [-20, 0, 0], [0, 0, 10], quat.create());
    track([0, 0, 10]);
    expect(point[0]).toBeGreaterThan(-20);
    expect(point[0]).toBeLessThan(0);
  });

  it('snaps again after a reset', () => {
    const { state, target, point, track } = setup(1);
    track([0, 0, 10]);
    vec3.set(target.position, 10, 0, 0);
    tracker.reset(state);
    track([0, 0, 10]);
    expectVec3(point, [10, 0, 0]);
  });
});

describe('tracker with another up', () => {
  const zUp: Vec3 = [0, 0, 1];
  const toZUp = quat.rotationTo(quat.create(), [0, 1, 0], zUp);
  const bindingModes = [
    'worldSpace',
    'lockToTarget',
    'lockToTargetWithWorldUp',
    'lockToTargetNoRoll',
    'lockToTargetOnAssign',
  ] as const;

  it('turns y onto up for worldSpace and for a target without a rotation', () => {
    const { state, params, track, orientation } = setup();
    vec3.copy(state.up, zUp);
    for (const bindingMode of bindingModes) {
      params.bindingMode = bindingMode;
      tracker.reset(state);
      track([0, 0, 10]);
      expectVec3(vec3.transformQuat(vec3.create(), [0, 1, 0], orientation), zUp);
    }
  });

  /** Points and orientations over a damped ride, with the whole scene turned by `turn` and `up` its turned y. */
  function ride(bindingMode: (typeof bindingModes)[number], turn: Quat) {
    const { state, params, target, point, orientation, track } = setup(0.3);
    params.bindingMode = bindingMode;
    params.rotationDamping = 0.2;
    vec3.transformQuat(state.up, [0, 1, 0], turn);
    target.hasRotation = true;
    const tilt = quat.create();
    const frames: { point: Vec3; orientation: Quat }[] = [];
    for (let i = 0; i < 60; i++) {
      const t = i * 0.05;
      vec3.transformQuat(target.position, [Math.sin(t) * 3, Math.cos(t * 0.7), t], turn);
      quat.setAxisAngle(tilt, [1, 0, 0], Math.sin(t) * 0.3);
      quat.multiply(target.rotation, turn, quat.multiply(target.rotation, yaw(30 + 40 * t), tilt));
      track([1, 2, 6], 0.05, [0, 0.5, 0]);
      frames.push({ point: vec3.clone(point), orientation: quat.clone(orientation) });
    }
    return frames;
  }

  it('gives every binding mode the y-up result turned onto up, damping included', () => {
    for (const bindingMode of bindingModes) {
      const yUp = ride(bindingMode, quat.create());
      const turned = ride(bindingMode, toZUp);
      yUp.forEach((frame, i) => {
        expectVec3(turned[i].point, vec3.transformQuat(vec3.create(), frame.point, toZUp));
        const expected = quat.multiply(quat.create(), toZUp, frame.orientation);
        expect(angleBetween(turned[i].orientation, expected)).toBeLessThan(1e-6);
      });
    }
  });
});
