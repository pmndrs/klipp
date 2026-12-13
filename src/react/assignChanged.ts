import { isVector3 } from '../three/resolve/resolveVector3';

/** What each object was last given: each value as given, and a copy of its plain data to compare. */
const lastWritten = new WeakMap<object, Record<string, { value: unknown; copy: unknown }>>();

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

const isNumberArray = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'number');

/** A copy of plain data and vectors to compare later; other objects are kept as they are. */
function snapshot(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(snapshot);
  if (isVector3(value)) return { isVector3: true, x: value.x, y: value.y, z: value.z };
  if (isPlainObject(value)) {
    const copy: Record<string, unknown> = {};
    for (const key in value) copy[key] = snapshot(value[key]);
    return copy;
  }
  return value;
}

/** Whether `value` equals the snapshot `written`: plain data and vectors by value, other objects by reference. */
function sameValue(written: unknown, value: unknown): boolean {
  if (Object.is(written, value)) return true;
  if (Array.isArray(value)) {
    return (
      Array.isArray(written) &&
      written.length === value.length &&
      value.every((item, index) => sameValue(written[index], item))
    );
  }
  if (isVector3(value)) {
    return isVector3(written) && written.x === value.x && written.y === value.y && written.z === value.z;
  }
  if (isPlainObject(value)) {
    if (!isPlainObject(written)) return false;
    const keys = Object.keys(value);
    return (
      keys.length === Object.keys(written).length &&
      keys.every((key) => key in written && sameValue(written[key], value[key]))
    );
  }
  return false;
}

/** Arrays of numbers this module gave an object, safe to write into. */
const ownArrays = new WeakSet<number[]>();

/**
 * Sets the fields that changed since the last call for `object`, so one set through a ref stays until its prop changes.
 * Both compare by value; arrays of numbers in `params` are set as copies, `live` ones, read every frame, as given.
 */
export function assignChanged<T extends object>(object: T, params: Partial<T>, live?: Partial<T>): void {
  let written = lastWritten.get(object);
  if (!written) lastWritten.set(object, (written = {}));
  const fields = object as Record<string, unknown>;
  for (const key in params) {
    const value: unknown = params[key];
    const numbers = isNumberArray(value);
    const last = written[key];
    if (last && ((value === last.value && !numbers) || sameValue(last.copy, value))) continue;
    written[key] = { value, copy: snapshot(value) };
    const current = fields[key];
    if (!numbers) {
      fields[key] = value;
    } else if (Array.isArray(current) && ownArrays.has(current) && current.length === value.length) {
      for (let i = 0; i < value.length; i++) current[i] = value[i];
    } else {
      const copy = value.slice();
      ownArrays.add(copy);
      fields[key] = copy;
    }
  }
  for (const key in live) {
    const value: unknown = live[key];
    const last = written[key];
    // An equal value given anew replaces the field only while no ref has set it.
    if (last && (value === last.value || (fields[key] !== last.value && sameValue(last.value, value)))) continue;
    written[key] = { value, copy: value };
    fields[key] = value;
  }
}
