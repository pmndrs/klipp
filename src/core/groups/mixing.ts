import type { Vec3 } from 'math';

import * as cameraState from '../cameraState';
import type { CameraState } from '../cameraState';
import { dataSchema, list, objectSchema, selectSchema, standardSchema } from '../dataSchema';
import { withDefaults } from '../params';

import type { BlendHints } from '../blend/BlendHints';
import {
  angleContinuitySchema,
  createAngleContinuity,
  lerpCameraState,
  resetAngleContinuity,
  type AngleContinuity,
} from '../blend/lerpCameraState';

export type MixingParams = {
  /** Weight of each child camera, by name. Its share of the shot is its weight over the sum; zero or less leaves it out. */
  weights: Record<string, number>;
};

/** Every setting from `settings`, or its default. */
export const createParams = (settings?: Partial<MixingParams>): MixingParams => withDefaults({ weights: {} }, settings);

/** The cameras mixed in on the last frame, in order, and the way round the target each step of the mix turned. */
export type MixingState = { order: string[]; angles: AngleContinuity[] };
export type Mixing = MixingParams & MixingState;

/** A mix that has not run, with every setting from `settings` or its default. */
export const create = (settings?: Partial<MixingParams>): Mixing =>
  Object.assign(createParams(settings), { order: [], angles: [] });

export const schema = /* @__PURE__ */ dataSchema(create, {
  weights: () => ({ type: 'object', additionalProperties: { type: 'number' } }),
  order: () => ({ type: 'array', items: { type: 'string' } }),
  angles: list(angleContinuitySchema),
});
export const paramsSchema = /* @__PURE__ */ selectSchema(schema, createParams);

/** A camera to mix in, like the cameras of a `KlippState`. */
export type MixedCamera = { state: CameraState; hints?: BlendHints };

export const cameraSchema = /* @__PURE__ */ standardSchema<MixedCamera>((options) =>
  objectSchema({ state: cameraState.schema['~standard'].jsonSchema.output(options), hints: { type: 'number' } }, [
    'state',
  ]),
);

/** The camera with the highest weight, the first one on a tie, or `null` while no weight is positive. */
export function dominant(store: Mixing, cameras: ReadonlyMap<string, MixedCamera>): string | null {
  let best: string | null = null;
  let bestWeight = 0;
  for (const name in store.weights) {
    const weight = store.weights[name];
    if (weight > bestWeight && cameras.has(name)) {
      best = name;
      bestWeight = weight;
    }
  }
  return best;
}

/** Share of the camera named `name` in the mix, from `0` to `1`. */
export function share(store: Mixing, cameras: ReadonlyMap<string, MixedCamera>, name: string): number {
  const weight = store.weights[name];
  if (!(weight > 0) || !cameras.has(name)) return 0;
  let total = 0;
  for (const other in store.weights) {
    const otherWeight = store.weights[other];
    if (otherWeight > 0 && cameras.has(other)) total += otherWeight;
  }
  return weight / total;
}

const scratch = cameraState.create();

/**
 * Writes the weighted average of `cameras` into `out`, with hint arcs around `up`. Returns `false`, leaving `out` as
 * is, while no weight is positive.
 */
export function mix(out: CameraState, store: Mixing, cameras: ReadonlyMap<string, MixedCamera>, up?: Vec3): boolean {
  let total = 0;
  let count = 0;
  let unchanged = true;
  for (const name in store.weights) {
    const weight = store.weights[name];
    const camera = cameras.get(name);
    if (!(weight > 0) || !camera) continue;
    total += weight;
    // A step mixes into the ones before it, so its way round starts over once they change.
    if (store.order[count] !== name) {
      store.order[count] = name;
      unchanged = false;
    }
    const angle = (store.angles[count] ??= createAngleContinuity());
    if (!unchanged) resetAngleContinuity(angle);
    if (count === 0) cameraState.copy(out, camera.state);
    else lerpCameraState(out, cameraState.copy(scratch, out), camera.state, weight / total, camera.hints, angle, up);
    count++;
  }
  store.order.length = count;
  return total > 0;
}
