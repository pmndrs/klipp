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
        const state = rotateWithFollowTarget.createState();
        const params = rotateWithFollowTarget.createParams(damped);
        return (out, dt, justActivated) => {
          if (justActivated) rotateWithFollowTarget.activate(state);
          rotateWithFollowTarget.update(out, state, params, pose.rotation, dt);
        };
      },
    );
  });
});
