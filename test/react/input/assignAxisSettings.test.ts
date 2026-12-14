import { describe, expect, it } from 'vitest';

import { InputAxis } from '../../../src/core/input/InputAxis';

import { assignAxisSettings } from '../../../src/react/input/assignAxisSettings';

describe('assignAxisSettings', () => {
  it('sets the settings over the defaults, leaving the value as it is', () => {
    const axis = new InputAxis();
    axis.value = 0.5;
    assignAxisSettings(axis, { range: [-1, 1], damping: 0.1 }, { damping: 0.2, recentering: { enabled: true } });
    expect([axis.range, axis.damping, axis.recentering.enabled, axis.recentering.wait]).toEqual([
      [-1, 1],
      0.2,
      true,
      1,
    ]);
    expect(axis.value).toBe(0.5);
  });

  it('keeps settings set through a ref until their own setting changes, and restores a removed one', () => {
    const axis = new InputAxis();
    const defaults = { damping: 0.1 };
    assignAxisSettings(axis, defaults, { damping: 0.2, autoMove: { speed: 5 } });
    axis.damping = 0.9;
    axis.autoMove.speed = 30;

    assignAxisSettings(axis, defaults, { damping: 0.2, autoMove: { speed: 5 } });
    expect([axis.damping, axis.autoMove.speed]).toEqual([0.9, 30]);

    assignAxisSettings(axis, defaults, { damping: 0.3, autoMove: { speed: 5 } });
    expect([axis.damping, axis.autoMove.speed]).toEqual([0.3, 30]);

    assignAxisSettings(axis, defaults, {});
    expect([axis.damping, axis.autoMove.speed]).toEqual([0.1, 12]);
  });
});
