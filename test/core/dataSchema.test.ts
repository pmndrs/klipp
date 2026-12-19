import type { StandardJSONSchemaV1 } from '@standard-schema/spec';
import { describe, expect, it } from 'vitest';

import * as follow from '../../src/core/body/follow';
import * as core from '../../src/core/index';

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
      maxSpeed: { type: ['number', 'null'] },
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

describe('public data records', () => {
  // These own live functions, lookup tables or typed geometry buffers.
  const runtime = new Set([
    'klippState.create',
    'impulses.createFieldState',
    'meshTable.create',
    'meshTable.createInstances',
    'meshTable.createTreeCaster',
    'triangleTree.create',
  ]);

  for (const [name, namespace] of Object.entries(core)) {
    if (typeof namespace !== 'object') continue;
    for (const [key, create] of Object.entries(namespace)) {
      if (!key.startsWith('create') || typeof create !== 'function' || runtime.has(`${name}.${key}`)) continue;
      const suffix = key.slice('create'.length);
      const field = suffix ? suffix[0].toLowerCase() + suffix.slice(1) + 'Schema' : 'schema';
      it(`${name}.${key} has ${name}.${field}, with its fields in each draft`, () => {
        const schema = Reflect.get(namespace, field);
        expect(schema).toBeDefined();
        const row = create();
        expect(JSON.parse(JSON.stringify(row))).toEqual(row);
        for (const target of ['draft-07', 'draft-2020-12']) {
          const { jsonSchema } = schema['~standard'];
          for (const description of [jsonSchema.input({ target }), jsonSchema.output({ target })]) {
            expect(JSON.parse(JSON.stringify(description))).toStrictEqual(description);
            expect(Object.keys(description.properties)).toEqual(Object.keys(row));
            expect(description.additionalProperties).toBe(false);
          }
        }
      });
    }
  }

  // A schema with no factory describes an argument, so only its descriptions can be checked.
  for (const [name, namespace] of Object.entries(core)) {
    if (typeof namespace !== 'object') continue;
    for (const [key, schema] of Object.entries(namespace)) {
      if (key !== 'schema' && !key.endsWith('Schema')) continue;
      it(`${name}.${key} describes its input and output as JSON in each draft`, () => {
        const { jsonSchema } = (schema as StandardJSONSchemaV1)['~standard'];
        for (const target of ['draft-07', 'draft-2020-12'] as const) {
          for (const description of [jsonSchema.input({ target }), jsonSchema.output({ target })]) {
            expect(Object.keys(description).length).toBeGreaterThan(0);
            expect(JSON.parse(JSON.stringify(description))).toStrictEqual(description);
          }
        }
        expect(() => jsonSchema.output({ target: 'openapi-3.0' })).toThrow(/openapi-3.0/);
      });
    }
  }

  it('uses the defaults of the enclosing record for nested input axes', () => {
    const output = (schema: StandardJSONSchemaV1) => schema['~standard'].jsonSchema.output({ target });
    for (const record of [
      core.orbitFollow.schema,
      core.orbitFollow.axisSettingsSchema,
      core.controls.axisSettingsSchema,
    ]) {
      expect(output(record).properties).toMatchObject({ horizontal: { properties: { wrap: { default: true } } } });
    }
    for (const record of [core.panTilt.schema, core.panTilt.axisSettingsSchema]) {
      expect(output(record).properties).toMatchObject({ pan: { properties: { wrap: { default: true } } } });
    }
    expect(output(core.inputAxis.schema).properties).toMatchObject({ wrap: { default: false } });
  });

  it('describes the fields of a complete shot, pose and follow packet', () => {
    const fields = (schema: StandardJSONSchemaV1) => schema['~standard'].jsonSchema.output({ target });
    expect(fields(core.cameraState.schema).required).toEqual(Object.keys(core.cameraState.create()));
    expect(fields(core.targetPose.schema).properties).toMatchObject({
      extent: fields(core.targetExtent.schema),
      rotation: { minItems: 4, maxItems: 4 },
    });
    const tracker = fields(core.tracker.stateSchema);
    expect(fields(core.follow.schema).properties).toMatchObject({ tracker });
    expect(tracker.properties).toMatchObject({
      damper: { properties: { x: fields(core.damping.stateSchema) } },
    });
  });

  it('describes shared input records independently and in their parent', () => {
    const output = (schema: StandardJSONSchemaV1) => schema['~standard'].jsonSchema.output({ target });
    expect(output(core.inputAxis.schema).properties).toMatchObject({
      recentering: output(core.inputAxis.recenteringSchema),
      autoMove: output(core.inputAxis.autoMoveSchema),
    });
    expect(output(core.inputMapping.schema).properties).toMatchObject({
      mouseButtons: output(core.inputMapping.mouseButtonsSchema),
      wheel: { anyOf: [output(core.inputMapping.axisSchema), { type: 'null' }] },
    });
    expect(output(core.controls.paramsSchema).properties).toMatchObject({
      panLock: output(core.controls.panLockSchema),
    });
    expect(output(core.decollider.settingsSchema).properties).toMatchObject({
      decollision: { required: [] },
      terrainResolution: { required: [] },
    });
  });

  it('keeps list elements, nullable inputs and asymmetric damping in nested schemas', () => {
    const describe = (schema: StandardJSONSchemaV1) => schema['~standard'].jsonSchema.output({ target });
    expect(describe(core.splineRoll.schema).properties).toMatchObject({
      points: { type: 'array', items: describe(core.splineRoll.pointSchema) },
    });
    expect(describe(core.splineDolly.schema).properties).toMatchObject({
      spline: { anyOf: [describe(core.spline.schema), { type: 'null' }] },
    });
    expect(describe(core.panTilt.schema).properties).toMatchObject({
      pan: {
        properties: { damping: describe(core.damping.constantSchema), pendingDelta: { type: ['number', 'null'] } },
      },
    });
  });
});
