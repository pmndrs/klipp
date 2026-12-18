import { describe, it } from 'vitest';

import * as rotateWithFollowTarget from '../../../src/core/aim/rotateWithFollowTarget';
import { RotateWithFollowTargetAim } from '../../../src/core/aim/RotateWithFollowTargetAim';

import { expectSameAs } from '../expectSameAs';

const damped = { damping: 0.3 };

describe('RotateWithFollowTargetAim', () => {
  it('matches rotateWithFollowTarget.update step for step on a TargetPose the caller updates', () => {
    expectSameAs(
      (pose) => new RotateWithFollowTargetAim(pose, damped),
      (pose) => {
        const store = rotateWithFollowTarget.create(damped);
        return (out, dt) => rotateWithFollowTarget.update(out, store, pose.rotation, dt);
      },
    );
  });
});
