import type { StandardJSONSchemaV1 } from '@standard-schema/spec';

type Scalar = number | string | boolean | undefined;
type References<T> = { [K in keyof T]-?: T[K] extends Scalar ? never : K }[keyof T];
type Input<T, K extends keyof T> = Partial<T> & Pick<T, K | References<T>>;

type Options = StandardJSONSchemaV1.Options;
type Property = Record<string, unknown>;
type Field = 'nullableNumber' | 'damping' | StandardJSONSchemaV1 | ((options: Options) => Property);

export function objectSchema(properties: Record<string, Property>, required = Object.keys(properties)) {
  return { type: 'object', properties, required, additionalProperties: false };
}

function tuple(options: Options, items: Property[]): Property {
  return {
    type: 'array',
    minItems: items.length,
    maxItems: items.length,
    ...(options.target === 'draft-07' ? { items, additionalItems: false } : { prefixItems: items, items: false }),
  };
}

export function vector(options: Options, length: number): Property {
  return tuple(
    options,
    Array.from({ length }, () => ({ type: 'number' })),
  );
}

export function nullable(schema: StandardJSONSchemaV1) {
  return (options: Options) => ({ anyOf: [schema['~standard'].jsonSchema.output(options), { type: 'null' }] });
}

export function list(schema: StandardJSONSchemaV1) {
  return (options: Options) => ({ type: 'array', items: schema['~standard'].jsonSchema.output(options) });
}

export function dampingProperty() {
  return { anyOf: [{ type: 'number' }, objectSchema({ into: { type: 'number' }, from: { type: 'number' } })] };
}

// A composed record supplies its own defaults, such as wrap on a pan axis.
function applyDefaults(schema: Property, value: unknown): void {
  if ('default' in schema) schema.default = value;
  if (!schema.properties || !value || typeof value !== 'object') return;
  const properties = schema.properties as Record<string, Property>;
  for (const [key, nested] of Object.entries(value)) {
    if (properties[key]) applyDefaults(properties[key], nested);
  }
}

function property(value: unknown, options: Options, field?: Field): Property {
  if (field === 'damping') return dampingProperty();
  if (field === 'nullableNumber') return { type: ['number', 'null'] };
  if (field) {
    const description = typeof field === 'function' ? field(options) : field['~standard'].jsonSchema.output(options);
    applyDefaults(description, value);
    return description;
  }
  if (value === undefined) return { type: 'number' };
  if (Array.isArray(value) && value.length) {
    return tuple(
      options,
      value.map((item) => property(item, options)),
    );
  }
  if (typeof value === 'object' && value && Object.getPrototypeOf(value) === Object.prototype) {
    return describe(value, options, true);
  }
  if (typeof value === 'number' && !Number.isFinite(value)) throw new TypeError('Use a finite default or null.');
  if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
    return { type: typeof value, default: value };
  }
  throw new TypeError('A nullable field, dynamic list or runtime value needs an explicit schema.');
}

function describe<T extends object>(
  row: T,
  options: Options,
  output: boolean,
  fields?: Record<string, Field>,
  enums?: { [P in keyof T]?: readonly T[P][] },
) {
  const properties: Record<string, Property> = {};
  const required: string[] = [];
  for (const key in row) {
    const value = row[key];
    const field = property(value, options, fields?.[key]);
    if (enums?.[key]) field.enum = [...enums[key]];
    properties[key] = field;
    if (value !== undefined && (output || !('default' in field))) required.push(key);
  }
  return objectSchema(properties, required);
}

/** Mutable fields and values with more than one shape need an explicit input. */
export function dataSchema<T extends object, K extends keyof T = never>(
  create: () => T,
  fields?: Record<K, Field>,
  enums?: { [P in keyof T]?: readonly T[P][] },
): StandardJSONSchemaV1<Input<T, K>, T> {
  return standardSchema((options, output) => describe(create(), options, output, fields, enums));
}

/** A settings or memory record uses the same fields as its combined store. */
export function selectSchema<I extends object, O extends object, T extends Partial<O>>(
  schema: StandardJSONSchemaV1<I, O>,
  create: () => T,
): StandardJSONSchemaV1<Pick<I, keyof I & keyof T>, T> {
  return standardSchema((options, output) => {
    const converter = schema['~standard'].jsonSchema;
    const full = output ? converter.output(options) : converter.input(options);
    const fields = full.properties as Record<string, Property>;
    const keys = Object.keys(create());
    const properties = Object.fromEntries(keys.map((key) => [key, fields[key]]));
    return objectSchema(
      properties,
      keys.filter((key) => (full.required as string[]).includes(key)),
    );
  });
}

export function standardSchema<I, O = I>(
  build: (options: Options, output: boolean) => Property,
): StandardJSONSchemaV1<I, O> {
  function convert(options: Options, output: boolean) {
    if (options.target !== 'draft-2020-12' && options.target !== 'draft-07') {
      throw new TypeError(`Unsupported JSON Schema target: ${options.target}`);
    }
    return build(options, output);
  }

  return {
    '~standard': {
      version: 1,
      vendor: 'klipp',
      jsonSchema: {
        input: (options) => convert(options, false),
        output: (options) => convert(options, true),
      },
    },
  };
}
