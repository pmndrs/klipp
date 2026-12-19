import { describe, it } from 'vitest';

import * as positionComposer from '../../../src/core/body/positionComposer';
import { PositionComposerBody } from '../../../src/core/body/PositionComposerBody';

import { expectSameAs } from '../expectSameAs';

const composed = { damping: 0.3, deadZone: [0.1, 0.1] as [number, number] };

describe('PositionComposerBody', () => {
  it('matches positionComposer.update step for step on a TargetPose the caller updates', () => {
    expectSameAs(
      (pose) => new PositionComposerBody(pose, composed),
      (pose) => {
        const store = positionComposer.create(composed);
        return (out, dt) => positionComposer.update(out, store, pose, dt);
      },
    );
  });
});
