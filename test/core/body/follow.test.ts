import { quat, vec3, type Vec3 } from 'math';
import { describe, expect, expectTypeOf, it } from 'vitest';

import * as follow from '../../../src/core/body/follow';
import * as cameraState from '../../../src/core/cameraState';
import * as targetPose from '../../../src/core/targetPose';

const expectVec3 = (actual: Vec3, expected: Vec3) => {
  for (let i = 0; i < 3; i++) expect(actual[i]).toBeCloseTo(expected[i], 9);
};

describe('follow.update', () => {
  it('measures the offset with y along up, and passes it on as referenceUp', () => {
    const body = follow.create({ offset: [0, 3, 8], bindingMode: 'worldSpace' });
    const target = targetPose.create();
    vec3.set(target.position, 1, 2, 3);
    const out = cameraState.create();
    follow.update(out, body, target, 0.016, [0, 0, 1]);
    expectVec3(out.position, [1, -6, 6]);
    expectVec3(out.referenceUp, [0, 0, 1]);
  });

  it('keeps to up, not to the referenceUp it wrote the frame before', () => {
    const body = follow.create({ bindingMode: 'lockToTargetNoRoll' });
    const target = targetPose.create();
    target.hasRotation = true;
    quat.setAxisAngle(target.rotation, [1, 0, 0], 0.5);
    const out = cameraState.create();
    follow.update(out, body, target, 0.016);
    const first = vec3.clone(out.position);
    follow.update(out, body, target, 0.016);
    expectVec3(out.position, first);
    expectVec3(body.tracker.up, [0, 1, 0]);
  });
});

describe('Follow lifecycle', () => {
  it('uses the same row type for construction, activation and updates', () => {
    expectTypeOf(follow.create()).toEqualTypeOf<follow.Follow>();
    expectTypeOf<follow.Follow>().toMatchTypeOf<Parameters<typeof follow.activate>[0]>();
    expectTypeOf<follow.Follow>().toMatchTypeOf<Parameters<typeof follow.update>[1]>();
  });

  it('captures inherited values before clearing aliased history, even for a zero-time sample', () => {
    const body = follow.create({ damping: 0.4 });
    const target = targetPose.create();
    target.position[0] = 25;
    const out = cameraState.create();
    follow.update(out, body, target, 0);
    follow.activate(body, { position: body.tracker.trackedPoint });
    expect(body.initialPosition[0]).toBe(25);
    expect(body.tracker.trackedPoint[0]).toBe(0);
    target.position[0] = 0;
    follow.update(out, body, target, 0);
    expect(out.position[0]).toBe(25);
  });

  it('recaptures a rotated target after a restart, before checking whether rotation is needed', () => {
    const body = follow.create({ bindingMode: 'lockToTargetOnAssign', damping: 0.4 });
    const target = targetPose.create();
    target.hasRotation = true;
    const out = cameraState.create();
    follow.update(out, body, target, 1 / 60);
    expect(follow.needsTargetRotation(body)).toBe(false);
    quat.setAxisAngle(target.rotation, [0, 1, 0], Math.PI / 2);
    follow.activate(body);
    expect(follow.needsTargetRotation(body)).toBe(true);
    follow.update(out, body, target, 1 / 60);
    expectVec3(out.position, [10, 0, 0]);
  });

  it('copies the last requested position until a target exists and consumes it once', () => {
    const body = follow.create({ damping: 0.4 });
    const target = targetPose.create();
    const out = cameraState.create();
    follow.activate(body, { position: [10, 0, 0] });
    const position: Vec3 = [40, 0, 0];
    follow.activate(body, { position });
    position[0] = 500;
    follow.update(out, body, null, 1 / 60);
    follow.retarget(body);
    expect(body.hasInitialPosition).toBe(true);
    const copy = structuredClone(body);
    const twin = structuredClone(out);
    follow.update(out, body, target, 1 / 60);
    expect(out.position[0]).toBeGreaterThan(39);
    expect(out.position[0]).toBeLessThan(40);
    expect(body.hasInitialPosition).toBe(false);
    follow.update(twin, copy, target, 1 / 60);
    expect(twin).toEqual(out);
    follow.update(out, body, target, 1 / 60);
    expect(out.position[0]).toBeLessThan(twin.position[0]);
    follow.activate(body, { position });
    follow.activate(body);
    follow.update(out, body, target, 1 / 60);
    expectVec3(out.position, [0, 0, 10]);
  });
});
