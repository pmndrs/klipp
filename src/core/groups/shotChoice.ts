import { dataSchema, objectSchema, standardSchema } from '../dataSchema';
import { withDefaults } from '../params';

export type ClearShotParams = {
  /** Seconds a child has to stay the best before the shot heads to it. */
  activateAfter: number;
  /** Seconds the shot stays on a child before it may head to another. */
  minDuration: number;
};

/** Every setting from `settings`, or its default. */
export const createParams = (settings?: Partial<ClearShotParams>): ClearShotParams =>
  withDefaults({ activateAfter: 0, minDuration: 0 }, settings);

export type ClearShotState = {
  /** Seconds since the shot headed to its current child. */
  activeTime: number;
  /** The best child while it waits for `activateAfter` and `minDuration`, or `null`. */
  pending: string | null;
  /** Seconds `pending` has been the best. */
  pendingTime: number;
};

export const createState = (): ClearShotState => ({ activeTime: 0, pending: null, pendingTime: 0 });

export const paramsSchema = /* @__PURE__ */ dataSchema(createParams);
export const stateSchema = /* @__PURE__ */ dataSchema(createState, { pending: () => ({ type: ['string', 'null'] }) });

export function reset(state: ClearShotState): void {
  state.activeTime = 0;
  state.pending = null;
  state.pendingTime = 0;
}

/** A child to choose from: its name, priority and the shot it last rated. */
export type ClearShotCandidate = {
  readonly name: string;
  readonly priority: number;
  readonly state: { readonly shotQuality: number };
};

export const candidateSchema = /* @__PURE__ */ standardSchema<ClearShotCandidate>(() =>
  objectSchema({
    name: { type: 'string' },
    priority: { type: 'number' },
    state: objectSchema({ shotQuality: { type: 'number' } }),
  }),
);

/**
 * Name of the candidate with the highest `shotQuality`, of those `rated` accepts. A tie goes to the higher priority,
 * then to `current`, then to the first in `candidates`.
 */
export function best<C extends ClearShotCandidate>(
  candidates: Iterable<C>,
  current: string | null,
  rated: (candidate: C) => boolean,
): string | null {
  let chosen: C | null = null;
  for (const candidate of candidates) {
    if (rated(candidate) && (chosen === null || beats(candidate, chosen, current))) chosen = candidate;
  }
  return chosen?.name ?? null;
}

function beats(candidate: ClearShotCandidate, chosen: ClearShotCandidate, current: string | null): boolean {
  const quality = candidate.state.shotQuality;
  if (quality !== chosen.state.shotQuality) return quality > chosen.state.shotQuality;
  if (candidate.priority !== chosen.priority) return candidate.priority > chosen.priority;
  return candidate.name === current;
}

/**
 * The child to head to this frame: `best` once it has been the best for `activateAfter` and the shot has stayed on
 * `current` for `minDuration`, `current` until then. Without `current` it heads to `best` at once.
 */
export function choose(
  state: ClearShotState,
  params: ClearShotParams,
  current: string | null,
  best: string | null,
  dt: number,
): string | null {
  state.activeTime += dt;
  if (best === null || best === current) {
    state.pending = null;
    return current ?? best;
  }
  if (current !== null) {
    if (state.pending === best) state.pendingTime += dt;
    else {
      state.pending = best;
      state.pendingTime = 0;
    }
    if (state.pendingTime < params.activateAfter || state.activeTime < params.minDuration) return current;
  }
  state.activeTime = 0;
  state.pending = null;
  return best;
}
