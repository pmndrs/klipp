import { describe, expect, it } from 'vitest';

import * as core from '../../src/core/index';

describe('params factories', () => {
  for (const [name, api] of Object.entries(core)) {
    if (typeof api !== 'object' || !('createParams' in api)) continue;

    it(`${name}.createParams treats undefined as the default and gives each caller its own objects`, () => {
      const defaults = api.createParams();
      const undefinedSettings = Object.fromEntries(Object.keys(defaults).map((key) => [key, undefined]));

      const other: Record<string, unknown> = api.createParams(undefinedSettings);
      expect(other).toEqual(defaults);
      for (const [key, value] of Object.entries(defaults)) {
        if (value && typeof value === 'object') expect(other[key]).not.toBe(value);
      }
    });
  }
});

describe('state factories', () => {
  for (const [name, api] of Object.entries(core)) {
    if (typeof api !== 'object' || !('createState' in api)) continue;

    it(`${name}.createState returns plain data`, () => {
      const state = api.createState();
      expect(structuredClone(state)).toStrictEqual(state);
    });
  }
});
