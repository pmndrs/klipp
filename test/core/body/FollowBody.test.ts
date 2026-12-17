import { describe, it } from 'vitest';

import * as follow from '../../../src/core/body/follow';
import { FollowBody } from '../../../src/core/body/FollowBody';

import { expectSameAs } from '../expectSameAs';

const damped = { damping: 0.3 };

describe('FollowBody', () => {
  it('matches follow.update step for step on a TargetPose the caller updates', () => {
    expectSameAs(
      (pose) => new FollowBody(pose, damped),
      (pose) => {
        const state = follow.createState();
        const params = follow.createParams(damped);
        return (out, dt, justActivated) => {
          if (justActivated) follow.activate(state);
          follow.update(out, state, params, pose, dt);
        };
      },
    );
  });
});
