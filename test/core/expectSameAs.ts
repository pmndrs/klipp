import { quat, vec3 } from 'math';
import { expect } from 'vitest';

import * as cameraState from '../../src/core/cameraState';
import * as targetPose from '../../src/core/targetPose';
import type { CameraState } from '../../src/core/cameraState';
import type { TargetPose } from '../../src/core/targetPose';

export type Step = (out: CameraState, dt: number, justActivated: boolean) => unknown;

/** Runs a piece and its function side by side on one pose that moves and turns every frame. */
export function expectSameAs(piece: (pose: TargetPose) => { update: Step }, fn: (pose: TargetPose) => Step) {
  const pose = targetPose.create();
  pose.hasRotation = true;
  pose.extent.radius = 0.5;
  const a = { out: cameraState.create(), step: piece(pose).update };
  const b = { out: cameraState.create(), step: fn(pose) };
  vec3.set(a.out.position, 0, 2, 15);
  vec3.set(b.out.position, 0, 2, 15);
  for (let i = 0; i < 30; i++) {
    vec3.set(pose.position, Math.sin(i * 0.2) * 4, 0, -i * 0.3);
    quat.setAxisAngle(pose.rotation, [0, 1, 0], i * 0.1);
    a.step(a.out, 1 / 60, i === 0);
    b.step(b.out, 1 / 60, i === 0);
    expect(a.out).toEqual(b.out);
  }
}
