import type { Vec3 } from 'math';

import * as cameraState from './cameraState';
import type { CameraState } from './cameraState';
import { dataSchema, list, objectSchema, standardSchema } from './dataSchema';
import { withDefaults } from './params';

import * as blend from './blend/blend';
import type { BlendState } from './blend/blend';
import { BlendCurves } from './blend/BlendCurves';
import type { BlendDefinition, CustomBlend } from './blend/BlendDefinition';
import { BlendHints } from './blend/BlendHints';

export type VirtualCameraConfig = {
  name: string;
  priority: number;
  /** Mutable live state read by the core. */
  state: CameraState;
  /** Blend hints for transitions involving this camera. */
  hints?: BlendHints;
};

/** `leaving`: turned off, but still in the shot until the blend away from it ends. */
export type KlippCamera = VirtualCameraConfig & { activatedAt: number; leaving: boolean };

/** Transition events emitted by the core and virtual camera controllers. */
export type CameraTransitionEventMap = {
  /** A camera became the active candidate. */
  activated: { incoming: string; outgoing: string | null };
  /** A camera stopped contributing to output. */
  deactivated: { outgoing: string };
  /** A switch from another camera started, a blend or a cut with a `time` of `0`. */
  blendCreated: { incoming: string; outgoing: string | null };
  /** A blend transition finished. */
  blendFinished: { incoming: string };
  /** An instant transition occurred. */
  cut: { incoming: string; outgoing: string | null };
};

/** Transition events plus `activeCameraChanged` / `liveCameraChanged`, in the order they happened. */
export type KlippEvent =
  | { [K in keyof CameraTransitionEventMap]: { type: K } & CameraTransitionEventMap[K] }[keyof CameraTransitionEventMap]
  | { type: 'activeCameraChanged' }
  | { type: 'liveCameraChanged' };

export type KlippParams = {
  /** Used when no `customBlends` entry matches a from→to transition. */
  defaultBlend: BlendDefinition;
  customBlends: CustomBlend[];
};

/** Every setting from `settings`, or its default. */
export const createParams = (settings?: Partial<KlippParams>): KlippParams =>
  withDefaults({ defaultBlend: { curve: BlendCurves.easeInOut, time: 2 }, customBlends: [] }, settings);

export const configSchema = /* @__PURE__ */ standardSchema<VirtualCameraConfig>((options) =>
  objectSchema(
    {
      name: { type: 'string' },
      priority: { type: 'number' },
      state: cameraState.schema['~standard'].jsonSchema.output(options),
      hints: { type: 'number' },
    },
    ['name', 'priority', 'state'],
  ),
);

export const cameraSchema = /* @__PURE__ */ standardSchema<KlippCamera>((options) => {
  const config = configSchema['~standard'].jsonSchema.output(options);
  return objectSchema(
    {
      ...(config.properties as Record<string, object>),
      activatedAt: { type: 'number' },
      leaving: { type: 'boolean' },
    },
    ['name', 'priority', 'state', 'activatedAt', 'leaving'],
  );
});

export const eventSchema = /* @__PURE__ */ standardSchema<KlippEvent>(() => ({
  anyOf: [
    objectSchema({
      type: { enum: ['activated', 'blendCreated', 'cut'] },
      incoming: { type: 'string' },
      outgoing: { type: ['string', 'null'] },
    }),
    objectSchema({ type: { const: 'deactivated' }, outgoing: { type: 'string' } }),
    objectSchema({ type: { const: 'blendFinished' }, incoming: { type: 'string' } }),
    objectSchema({ type: { enum: ['activeCameraChanged', 'liveCameraChanged'] } }),
  ],
}));

export const customBlendSchema = /* @__PURE__ */ standardSchema<CustomBlend>((options) =>
  objectSchema(
    {
      from: { type: 'string' },
      to: { type: 'string' },
      blend: blend.definitionSchema['~standard'].jsonSchema.output(options),
    },
    ['blend'],
  ),
);
export const paramsSchema = /* @__PURE__ */ dataSchema(createParams, {
  defaultBlend: blend.definitionSchema,
  customBlends: list(customBlendSchema),
});

/** `'priority'` picks the highest-priority camera itself, `'manual'` leaves the choice to `setActive`. */
export type CameraSelection = 'priority' | 'manual';

export type KlippState = {
  selection: CameraSelection;
  cameras: Map<string, KlippCamera>;
  /** The state of a registered camera, by name. */
  stateOf: (name: string) => CameraState | undefined;
  /** The camera the output is heading to. */
  activeName: string | null;
  activationCounter: number;
  blend: BlendState<string>;
  customBlendFromName: string | null;
  customBlendFromHints: BlendHints;
  /** Events since the last drain. The caller empties it. */
  events: KlippEvent[];
};

export function create(selection: CameraSelection = 'priority'): KlippState {
  const cameras = new Map<string, KlippCamera>();
  return {
    selection,
    cameras,
    stateOf: (name) => cameras.get(name)?.state,
    activeName: null,
    activationCounter: 0,
    blend: blend.create<string>(),
    customBlendFromName: null,
    customBlendFromHints: BlendHints.none,
    events: [],
  };
}

function activate(state: KlippState, name: string | null): void {
  if (name === state.activeName) return;
  const outgoing = state.activeName;
  state.activeName = name;
  state.events.push({ type: 'activeCameraChanged' });
  if (name !== null) state.events.push({ type: 'activated', incoming: name, outgoing });
}

/** Whether `name` is registered and not leaving, so it can be the active camera. */
function inTheRunning(state: KlippState, name: string): boolean {
  const camera = state.cameras.get(name);
  return camera !== undefined && !camera.leaving;
}

function recompute(state: KlippState): void {
  if (state.selection === 'manual') {
    if (state.activeName !== null && !inTheRunning(state, state.activeName)) activate(state, null);
    return;
  }
  let winner: KlippCamera | null = null;
  for (const camera of state.cameras.values()) {
    if (camera.leaving) continue;
    if (
      !winner ||
      camera.priority > winner.priority ||
      (camera.priority === winner.priority && camera.activatedAt > winner.activatedAt)
    ) {
      winner = camera;
    }
  }
  activate(state, winner?.name ?? null);
}

/** Make `name` the active camera, for `'manual'` selection. A name that is not registered is ignored. */
export function setActive(state: KlippState, name: string | null): void {
  if (name === null || inTheRunning(state, name)) activate(state, name);
}

function reportLiveChange(state: KlippState, previousLiveName: string | null): void {
  if (state.blend.liveName === previousLiveName) return;
  state.events.push({ type: 'liveCameraChanged' });
  if (previousLiveName !== null) state.events.push({ type: 'deactivated', outgoing: previousLiveName });
}

/** Register a camera and return its record, needed to unregister it. */
export function register(state: KlippState, config: VirtualCameraConfig): KlippCamera {
  const camera: KlippCamera = { ...config, activatedAt: ++state.activationCounter, leaving: false };
  state.cameras.set(config.name, camera);
  recompute(state);
  return camera;
}

/** Unregister `camera`, unless its name has since been taken by a newer registration. */
export function unregister(state: KlippState, camera: KlippCamera): void {
  if (state.cameras.get(camera.name) !== camera) return;
  state.cameras.delete(camera.name);
  // Continue from the current output if the camera disappears.
  const previousLiveName = state.blend.liveName;
  blend.forget(state.blend, camera.name, camera.state);
  reportLiveChange(state, previousLiveName);
  recompute(state);
}

/** Whether the output follows `name`, with an active camera to go to. */
export function holdsShot(state: KlippState, name: string): boolean {
  return state.activeName !== null && blend.holds(state.blend, name);
}

/**
 * Take a camera out of the running while the output still follows it. Returns `false` when it doesn't, so it can
 * go. Whether a camera takes over is known after the next `tick`, so one turned on right after it is blended to.
 */
export function leave(state: KlippState, name: string): boolean {
  const camera = state.cameras.get(name);
  if (!camera) return false;
  camera.leaving = true;
  recompute(state);
  return blend.holds(state.blend, name);
}

/** Put a camera that was leaving back in the running. */
export function rejoin(state: KlippState, name: string): void {
  const camera = state.cameras.get(name);
  if (!camera?.leaving) return;
  camera.leaving = false;
  recompute(state);
}

/** Change a camera's priority without restarting the current blend. */
export function setPriority(state: KlippState, name: string, priority: number): void {
  const camera = state.cameras.get(name);
  if (!camera) return;
  camera.priority = priority;
  recompute(state);
}

/** Change a camera's blend hints in place. */
export function setHints(state: KlippState, name: string, hints: BlendHints): void {
  const camera = state.cameras.get(name);
  if (camera) camera.hints = hints;
  if (name === state.customBlendFromName) state.customBlendFromHints = hints;
}

/** Start a transition to `incoming`. Returns `true` when it resolved to an instant cut. */
function retarget(state: KlippState, params: KlippParams, incoming: string): boolean {
  const definition = blend.resolveDefinition(
    params.customBlends,
    state.customBlendFromName,
    incoming,
    params.defaultBlend,
  );
  const incomingCamera = state.cameras.get(incoming)!;
  const toHints = incomingCamera.hints ?? BlendHints.none;
  // Prefer current hints when the outgoing camera still exists.
  const fromCamera = state.customBlendFromName !== null ? state.cameras.get(state.customBlendFromName) : undefined;
  const fromHints = fromCamera?.hints ?? state.customBlendFromHints;
  const outgoing = blend.targetName(state.blend);
  const isFirstEver = !state.blend.hasEverActivated;
  blend.setTarget(state.blend, incoming, incomingCamera.state, definition, fromHints | toHints);
  state.customBlendFromName = incoming;
  state.customBlendFromHints = toHints;

  if (isFirstEver) {
    state.events.push({ type: 'cut', incoming, outgoing: null });
    return false;
  }
  state.events.push({ type: 'blendCreated', incoming, outgoing });
  if ('damping' in definition || definition.time > 0) return false;
  state.events.push({ type: 'cut', incoming, outgoing });
  return true;
}

/** Head for the active camera, advance the blend and return the reusable output state. Blend hints arc around `up`. */
export function tick(state: KlippState, params: KlippParams, dt: number, up?: Vec3): CameraState {
  const blendState = state.blend;
  const previousLiveName = blendState.liveName;
  const justCreatedCut =
    state.activeName !== null &&
    state.activeName !== blend.targetName(blendState) &&
    retarget(state, params, state.activeName);

  const wasBlending = blendState.transition.active;
  const result = blend.tick(blendState, dt, state.stateOf, up);
  if (wasBlending && !blendState.transition.active && !justCreatedCut) {
    state.events.push({ type: 'blendFinished', incoming: blendState.liveName! });
  }
  reportLiveChange(state, previousLiveName);
  return result;
}
