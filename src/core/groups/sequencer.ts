import { clamp } from 'math';

import { dataSchema, list, objectSchema, selectSchema, standardSchema } from '../dataSchema';
import { withDefaults } from '../params';

import { defaultBlend, definitionSchema, type BlendDefinition } from '../blend/BlendDefinition';

export type SequencerInstruction = {
  /** Name of the child camera to show. */
  camera: string;
  /** Seconds to stay on it once the blend into it has finished. The last instruction stays unless `loop`. */
  hold: number;
  /** Blend into this camera. */
  blend?: BlendDefinition;
};

export type SequencerParams = {
  instructions: SequencerInstruction[];
  /** Start over from the first instruction after the last one's `hold`. */
  loop: boolean;
  /** Keep holding the current instruction instead of moving on. */
  paused: boolean;
  /** Blend into an instruction that has no `blend` of its own. */
  defaultBlend: BlendDefinition;
};

/** Every setting from `settings`, or its default. */
export const createParams = (settings?: Partial<SequencerParams>): SequencerParams =>
  withDefaults({ instructions: [], loop: false, paused: false, defaultBlend: defaultBlend() }, settings);

/** The current instruction, `-1` until the sequence starts, and how long it has been held. */
export type SequencerState = { index: number; held: number };
export type Sequencer = SequencerParams & SequencerState;

/** A sequence that has not started, with every setting from `settings` or its default. */
export const create = (settings?: Partial<SequencerParams>): Sequencer =>
  Object.assign(createParams(settings), { index: -1, held: 0 });

export const instructionSchema = /* @__PURE__ */ standardSchema<SequencerInstruction>((options) =>
  objectSchema(
    {
      camera: { type: 'string' },
      hold: { type: 'number' },
      blend: definitionSchema['~standard'].jsonSchema.output(options),
    },
    ['camera', 'hold'],
  ),
);
export const schema = /* @__PURE__ */ dataSchema(create, {
  instructions: list(instructionSchema),
  defaultBlend: definitionSchema,
});
export const paramsSchema = /* @__PURE__ */ selectSchema(schema, createParams);

/** Start over from the first instruction. */
export function restart(store: Sequencer): void {
  store.index = 0;
  store.held = 0;
}

/**
 * Holds the current instruction for `dt` and moves on once its `hold` has passed, but neither while still `blending`
 * into it or `paused`. Returns the current instruction, or `null` until the sequence starts.
 */
export function update(store: Sequencer, dt: number, blending: boolean): SequencerInstruction | null {
  const { instructions } = store;
  if (store.index < 0 || instructions.length === 0) return null;
  store.index = Math.min(store.index, instructions.length - 1);
  if (blending || store.paused) return instructions[store.index];
  store.held += dt;

  const isLast = store.index === instructions.length - 1;
  const hold = instructions[store.index].hold;
  if ((!isLast || store.loop) && store.held >= hold) {
    store.index = isLast ? 0 : store.index + 1;
    // Only this frame's time past the hold carries over, not time already spent waiting on the last instruction.
    store.held = Math.min(store.held - hold, dt);
  }
  return instructions[store.index];
}

/** Jumps to the instruction at `index` and holds it from the start. Does nothing until the sequence starts. */
export function goTo(store: Sequencer, index: number): void {
  const last = store.instructions.length - 1;
  if (store.index < 0 || last < 0) return;
  store.index = clamp(index, 0, last);
  store.held = 0;
}

/** Jumps to the next instruction, or from the last one to the first with `loop`. */
export function next(store: Sequencer): void {
  if (store.index < store.instructions.length - 1) goTo(store, store.index + 1);
  else if (store.loop) goTo(store, 0);
}

/** Jumps to the previous instruction, or from the first one to the last with `loop`. */
export function previous(store: Sequencer): void {
  if (store.index > 0) goTo(store, store.index - 1);
  else if (store.loop) goTo(store, store.instructions.length - 1);
}

/** Whether the last instruction has been held for its `hold`. Without `loop`, it then stays on screen for good. */
export function isFinished(store: Sequencer): boolean {
  const last = store.instructions.length - 1;
  return !store.loop && last >= 0 && store.index === last && store.held >= store.instructions[last].hold;
}

/** Whether the sequence moves on with time: started, not `paused` and not finished. */
export function isPlaying(store: Sequencer): boolean {
  return store.index >= 0 && store.instructions.length > 0 && !store.paused && !isFinished(store);
}

/** The blend into `instruction`'s camera. */
export const blendInto = (store: Sequencer, instruction: SequencerInstruction): BlendDefinition =>
  instruction.blend ?? store.defaultBlend;
