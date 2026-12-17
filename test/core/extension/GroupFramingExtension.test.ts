import { vec3 } from 'math';
import { describe, expect, it } from 'vitest';

import * as cameraState from '../../../src/core/cameraState';
import * as groupFraming from '../../../src/core/extension/groupFraming';
import { GroupFramingExtension } from '../../../src/core/extension/GroupFramingExtension';

describe('GroupFramingExtension', () => {
  it('matches groupFraming.update on members the caller updates', () => {
    const members = [groupFraming.createMember(), groupFraming.createMember()];
    members.forEach((member, i) => {
      vec3.set(member.position, i * 4 - 2, 0, -10);
      member.extent.radius = 1;
    });
    const options = { positionMode: 'groupAverage' as const, damping: 0.3, aspect: 800 / 600 };
    const extension = new GroupFramingExtension(members, options);
    const state = groupFraming.createState();
    const params = groupFraming.createParams(options);
    const a = cameraState.create();
    const b = cameraState.create();

    for (let i = 0; i < 20; i++) {
      members[1].position[0] = 2 + i * 0.5;
      extension.update(a, 1 / 60, i === 0);
      if (i === 0) groupFraming.activate(state);
      groupFraming.update(b, state, params, members, 1 / 60);
      expect(a).toEqual(b);
    }
    expect(a.position[2]).toBeGreaterThan(0);
  });
});
