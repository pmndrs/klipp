import { quat, vec3 } from 'math';
import { describe, expect, it } from 'vitest';

import * as hardLookAt from '../../../src/core/aim/hardLookAt';
import * as rotationComposer from '../../../src/core/aim/rotationComposer';
import * as cameraSpace from '../../../src/core/cameraSpace';
import * as cameraState from '../../../src/core/cameraState';
import * as targetPose from '../../../src/core/targetPose';
import { RotationComposerAim } from '../../../src/core/aim/RotationComposerAim';
import { OrbitFollowBody } from '../../../src/core/body/OrbitFollowBody';
import { VirtualCamera } from '../../../src/core/VirtualCamera';

import { expectSameAs } from '../expectSameAs';

import { maxTurnWhileStrafing } from './strafing';

describe('RotationComposerAim', () => {
  it("composes the Body's tracked point with lookAt: 'body', so a damped Body moves the camera without turning it", () => {
    const pose = targetPose.create();
    expect(maxTurnWhileStrafing(pose, new RotationComposerAim(pose).update)).toBeGreaterThan(0.01);
    expect(maxTurnWhileStrafing(pose, new RotationComposerAim(null, { lookAt: 'body' }).update)).toBeLessThan(1e-9);
  });

  it("applies targetOffset in the target's rotation around the Body's tracked point, leaving the target as is", () => {
    const pose = targetPose.create();
    vec3.set(pose.position, 50, 0, 0);
    quat.setAxisAngle(pose.rotation, [0, 1, 0], Math.PI / 2);
    pose.hasRotation = true;
    const out = cameraState.create();
    vec3.set(out.position, 0, 0, 10);
    out.hasTarget = true;
    new RotationComposerAim(pose, { lookAt: 'body', targetOffset: [1, 0, 0] }).update(out, 1 / 60, true);

    const expected = cameraState.create();
    vec3.set(expected.position, 0, 0, 10);
    hardLookAt.update(expected, [0, 0, -1]);
    expect(quat.getAngle(out.quaternion, expected.quaternion)).toBeLessThan(1e-6);
    expect(pose.position).toEqual([50, 0, 0]);
  });

  it("leaves the rotation as is with lookAt: 'body' when the Body has no target", () => {
    const out = cameraState.create();
    quat.setAxisAngle(out.quaternion, [0, 1, 0], 0.5);
    const before = quat.clone(out.quaternion);
    new RotationComposerAim(targetPose.create(), { lookAt: 'body' }).update(out, 1 / 60, true);
    expect(out.quaternion).toEqual(before);
  });

  it('keeps the rotation finite when an orthographic target is closer than its place on screen is to the middle', () => {
    const pose = targetPose.create();
    vec3.set(pose.position, 0, 0, -3);
    const aim = new RotationComposerAim(pose, { screenPosition: [0.5, 0] });
    aim.orthographic = true;
    aim.aspect = 16 / 9;
    const out = cameraState.create();
    out.orthographicSize = 10;

    aim.update(out, 1 / 60, true);

    expect(out.quaternion.every(Number.isFinite)).toBe(true);
  });

  it('keeps the horizon level and the target on its screen point as a damped camera orbits up and down', () => {
    const pose = targetPose.create();
    const body = new OrbitFollowBody(pose, { orbitStyle: 'threeRing', vertical: { damping: 0.1 } });
    const screenPosition: [number, number] = [-0.5, -0.1];
    const aim = new RotationComposerAim(pose, { screenPosition, damping: 0.5, aspect: 16 / 9 });
    const camera = new VirtualCamera('orbit');
    camera.setBody(body);
    camera.setAim(aim);
    const out = cameraState.create();
    const right = vec3.create();
    const local = vec3.create();
    let maxTilt = 0;
    let maxDrift = 0;
    for (let frame = 0; frame < 200; frame++) {
      if (frame >= 60) body.vertical.setValue(Math.floor(frame / 10) % 2 ? -1 : 1);
      camera.update(out, 1 / 60, frame === 0);
      if (frame < 60) continue;
      maxTilt = Math.max(
        maxTilt,
        Math.abs(vec3.dot(vec3.transformQuat(right, [1, 0, 0], out.quaternion), out.referenceUp)),
      );
      cameraSpace.fromWorld(local, out.position, out.quaternion, pose.position);
      const halfHeight = cameraSpace.halfHeightAt(out, false, -local[2]);
      const x = local[0] / (halfHeight * aim.aspect);
      const y = local[1] / halfHeight;
      maxDrift = Math.max(maxDrift, Math.hypot(x - screenPosition[0], y - screenPosition[1]));
    }
    expect(maxTilt).toBeLessThan(1e-9);
    expect(maxDrift).toBeLessThan(1e-6);
  });

  it('turns with the orbit when the target was behind the camera', () => {
    const pose = targetPose.create();
    vec3.set(pose.position, 0, 0, -5);
    const aim = new RotationComposerAim(pose, { damping: 1000 });
    const out = cameraState.create();
    aim.update(out, 1 / 60, true);
    const before = quat.copy(quat.create(), out.quaternion);

    vec3.set(pose.position, 0, 0, 5);
    quat.setAxisAngle(out.rotationDampingBypass, [0, 1, 0], 0.2);
    aim.update(out, 1 / 60, false);

    const expected = quat.multiply(quat.create(), out.rotationDampingBypass, before);
    expect(quat.getAngle(out.quaternion, expected)).toBeLessThan(1e-3);
  });

  it('matches rotationComposer.update step for step on a TargetPose the caller updates', () => {
    const composed = { damping: 0.3, deadZone: [0.1, 0.1] as [number, number] };
    expectSameAs(
      (pose) => new RotationComposerAim(pose, composed),
      (pose) => {
        const state = rotationComposer.createState();
        const params = rotationComposer.createParams(composed);
        return (out, dt, justActivated) => {
          if (justActivated) rotationComposer.activate(state);
          rotationComposer.update(out, state, params, pose, dt);
        };
      },
    );
  });
});
