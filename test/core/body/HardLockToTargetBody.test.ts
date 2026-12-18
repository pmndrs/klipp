import { describe, it } from 'vitest';

import * as hardLockToTarget from '../../../src/core/body/hardLockToTarget';
import { HardLockToTargetBody } from '../../../src/core/body/HardLockToTargetBody';

import { expectSameAs } from '../expectSameAs';

const damped = { damping: 0.3 };

describe('HardLockToTargetBody', () => {
  it('matches hardLockToTarget.update step for step on a TargetPose the caller updates', () => {
    expectSameAs(
      (pose) => new HardLockToTargetBody(pose, damped),
      (pose) => {
        const store = hardLockToTarget.create(damped);
        return (out, dt) => hardLockToTarget.update(out, store, pose.position, dt);
      },
    );
  });
});
