import { objectSchema, standardSchema } from '../dataSchema';

import { BlendCurves, type Ease } from './BlendCurves';

/** A fixed-duration curve or a damped transition. */
export type BlendDefinition =
  | { curve: keyof typeof BlendCurves | Ease; time: number; damping?: never; maxSpeed?: never }
  | { damping: number; maxSpeed?: number; curve?: never; time?: never };

export const defaultBlend = (): BlendDefinition => ({ curve: 'easeInOut', time: 2 });

// Custom functions stay local. A named curve travels with the blend.
export const definitionSchema = /* @__PURE__ */ standardSchema<BlendDefinition>(() => ({
  anyOf: [
    objectSchema({ curve: { enum: Object.keys(BlendCurves) }, time: { type: 'number' } }),
    objectSchema({ damping: { type: 'number' }, maxSpeed: { type: 'number' } }, ['damping']),
  ],
}));

/** A blend override for an optional source and destination camera. */
export type CustomBlend = {
  from?: string;
  to?: string;
  blend: BlendDefinition;
};
