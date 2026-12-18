import { objectSchema, standardSchema } from '../dataSchema';

import type { Ease } from './BlendCurves';

/** A fixed-duration curve or a damped transition. */
export type BlendDefinition =
  | { curve: Ease; time: number; damping?: never; maxSpeed?: never }
  | { damping: number; maxSpeed?: number; curve?: never; time?: never };

// Only damped blends have a definition with no runtime curve function.
export const definitionSchema = /* @__PURE__ */ standardSchema<BlendDefinition>(() =>
  objectSchema({ damping: { type: 'number' }, maxSpeed: { type: 'number' } }, ['damping']),
);

/** A blend override for an optional source and destination camera. */
export type CustomBlend = {
  from?: string;
  to?: string;
  blend: BlendDefinition;
};
