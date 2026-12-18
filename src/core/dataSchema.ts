import type { StandardJSONSchemaV1 } from '@standard-schema/spec';

type Scalar = number | string | boolean | undefined;
type References<T> = { [K in keyof T]-?: T[K] extends Scalar ? never : K }[keyof T];
type Input<T, K extends keyof T> = Partial<T> & Pick<T, K | References<T>>;

type Options = StandardJSONSchemaV1.Options;
type Property = Record<string, unknown>;
type Kind = 'number' | 'damping';

// Each row owns its mutable fields, including fixed-size vectors.
function property(value: unknown, target: string, kind?: Kind): Property {
  if (kind === 'damping') return dampingProperty();
  if (kind === 'number' || value === undefined) return { type: 'number' };
  if (value === null) return { type: ['object', 'null'] };
  if (Array.isArray(value)) {
    if (!value.length) return { type: 'array' };
    const elements = value.map(() => ({ type: 'number' }));
    return {
      type: 'array',
      minItems: value.length,
      maxItems: value.length,
      ...(target === 'draft-07'
        ? { items: elements, additionalItems: false }
        : { prefixItems: elements, items: false }),
    };
  }
  if (typeof value === 'object') return { type: 'object' };
  return { type: typeof value, default: value };
}

function dampingProperty(): Property {
  return {
    anyOf: [
      { type: 'number' },
      {
        type: 'object',
        properties: { into: { type: 'number' }, from: { type: 'number' } },
        required: ['into', 'from'],
      },
    ],
  };
}

/** The row a host stores. Non-finite numbers and values with more than one shape need an explicit input. */
export function dataSchema<T extends object, K extends keyof T = never>(
  create: () => T,
  runtime?: Record<K, Kind>,
  enums?: { [P in keyof T]?: readonly T[P][] },
): StandardJSONSchemaV1<Input<T, K>, T> {
  const kinds: Record<string, Kind> = runtime ?? {};

  function describe({ target }: Options, output: boolean) {
    if (target !== 'draft-2020-12' && target !== 'draft-07') {
      throw new TypeError(`Unsupported JSON Schema target: ${target}`);
    }
    const row = create();
    const properties: Record<string, Property> = {};
    const required: string[] = [];
    for (const key in row) {
      const value = row[key];
      const field = property(value, target, kinds[key]);
      if (enums?.[key]) field.enum = [...enums[key]];
      properties[key] = field;
      if (value !== undefined && (output || !('default' in field))) required.push(key);
    }
    return { type: 'object', properties, required, additionalProperties: false };
  }

  return {
    '~standard': {
      version: 1,
      vendor: 'klipp',
      jsonSchema: {
        input: (options) => describe(options, false),
        output: (options) => describe(options, true),
      },
    },
  };
}
