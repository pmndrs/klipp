import { describe, expect, it } from 'vitest';

import * as follow from '../../src/core/body/follow';

const { jsonSchema } = follow.schema['~standard'];
const target = 'draft-2020-12';

describe('dataSchema', () => {
  it('distinguishes the fields a host supplies from the fields a solver receives', () => {
    const input = jsonSchema.input({ target });
    const output = jsonSchema.output({ target });
    expect(input.required).toEqual(['offset', 'damping', 'rotationDamping', 'maxSpeed', 'initialPosition', 'tracker']);
    expect(output.required).toEqual(Object.keys(follow.create()));
    expect(output.properties).toMatchObject({
      bindingMode: { default: 'lockToTarget', enum: expect.arrayContaining(['worldSpace', 'lockToTarget']) },
      offset: { minItems: 3, maxItems: 3, items: false, prefixItems: Array(3).fill({ type: 'number' }) },
      damping: { anyOf: [{ type: 'number' }, { type: 'object', required: ['into', 'from'] }] },
      maxSpeed: { type: 'number' },
      hasInitialPosition: { type: 'boolean', default: false },
      tracker: { type: 'object' },
    });
  });

  it('uses the tuple syntax of the requested draft', () => {
    const schema = jsonSchema.output({ target: 'draft-07' });
    expect(schema.properties).toMatchObject({
      offset: { additionalItems: false, items: Array(3).fill({ type: 'number' }) },
    });
    expect(() => jsonSchema.output({ target: 'openapi-3.0' })).toThrow(/openapi-3.0/);
  });
});
