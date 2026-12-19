import { smoothstep, vec3, type Vec3 } from 'math';

import { dataSchema, list, objectSchema, standardSchema, vector } from '../dataSchema';

/** Maps normalized impulse progress to amplitude. */
export type ImpulseShape = (t: number) => number;

/** Built-in impulse envelope shapes. */
export const ImpulseShapes = {
  recoil: (t) => 1 - smoothstep(0, 1, t),
  bump: (t) => Math.min(1, t / 0.3) * Math.min(1, (1 - t) / 0.6),
  explosion: (t) => Math.min(1, t / 0.1) * Math.min(1, (1 - t) / 0.5),
  rumble: (t) => Math.min(1, t / 0.05) * Math.min(1, (1 - t) / 0.15),
} satisfies Record<string, ImpulseShape>;

export type GenerateImpulseOptions = {
  /** World-space origin of the event. */
  position: Vec3;
  /** World-space direction and peak strength of the kick. */
  direction?: Vec3;
  /** The envelope's amplitude curve: a name from `ImpulseShapes` or your own function. */
  shape?: keyof typeof ImpulseShapes | ImpulseShape;
  /** Seconds `shape` is stretched across. */
  duration?: number;
  /** Distance from `position` within which the event is at full strength. */
  radius?: number;
  /** Distance beyond `radius` over which strength falls to zero. */
  dissipationDistance?: number;
  /** Propagation speed in world units per second. `Infinity` means no delay. */
  propagationSpeed?: number;
  /** Bitmask - a listener only reacts if `(channel & listener.channelMask) !== 0`. */
  channel?: number;
};

export const optionsSchema = /* @__PURE__ */ standardSchema<GenerateImpulseOptions>((options) =>
  objectSchema(
    {
      position: vector(options, 3),
      direction: vector(options, 3),
      shape: { enum: Object.keys(ImpulseShapes) },
      duration: { type: 'number' },
      radius: { type: 'number' },
      dissipationDistance: { type: 'number' },
      propagationSpeed: { type: 'number' },
      channel: { type: 'number' },
    },
    ['position'],
  ),
);

export type ImpulseEvent = {
  position: Vec3;
  direction: Vec3;
  startTime: number;
  shape: keyof typeof ImpulseShapes | ImpulseShape;
  duration: number;
  radius: number;
  dissipationDistance: number;
  /** World units per second, or `0` for no delay. */
  propagationSpeed: number;
  channel: number;
  expiresAt: number;
};

export type ImpulseFieldState = { events: ImpulseEvent[] };

/** A field with no impulses. */
export const create = (): ImpulseFieldState => ({ events: [] });

// Custom functions stay local. A named shape travels with the field.
export const eventSchema = /* @__PURE__ */ standardSchema<ImpulseEvent>((options) =>
  objectSchema({
    position: vector(options, 3),
    direction: vector(options, 3),
    startTime: { type: 'number' },
    shape: { enum: Object.keys(ImpulseShapes) },
    duration: { type: 'number' },
    radius: { type: 'number' },
    dissipationDistance: { type: 'number' },
    propagationSpeed: { type: 'number' },
    channel: { type: 'number' },
    expiresAt: { type: 'number' },
  }),
);
export const schema = /* @__PURE__ */ dataSchema(create, { events: list(eventSchema) });

/** The default impulse clock, in seconds. */
export const now = (): number => performance.now() / 1000;

function distanceFalloff(distance: number, radius: number, dissipationDistance: number): number {
  if (dissipationDistance <= 0) return 1;
  if (distance <= radius) return 1;
  const t = (distance - radius) / dissipationDistance;
  return t >= 1 ? 0 : 1 - t;
}

/** Drop expired events, and those ahead of a clock that went back, in place without allocating. */
export function prune(state: ImpulseFieldState, now: number): void {
  const { events } = state;
  let writeIndex = 0;
  for (let readIndex = 0; readIndex < events.length; readIndex++) {
    const event = events[readIndex];
    if (event.startTime <= now && now <= event.expiresAt) events[writeIndex++] = event;
  }
  events.length = writeIndex;
}

/** Register a new impulse event. */
export function generate(state: ImpulseFieldState, options: GenerateImpulseOptions, now: number): void {
  // Sampling only runs while a listener is active, so prune here too.
  prune(state, now);
  const duration = options.duration ?? 0.4;
  const radius = options.radius ?? 0;
  const dissipationDistance = options.dissipationDistance ?? 0;
  const propagationSpeed = options.propagationSpeed ?? Infinity;

  // Non-positive speeds mean no propagation delay.
  const hasPropagationDelay = Number.isFinite(propagationSpeed) && propagationSpeed > 0;
  const maxDelay = hasPropagationDelay ? (radius + dissipationDistance) / propagationSpeed : 0;

  state.events.push({
    position: vec3.clone(options.position),
    direction: options.direction ? vec3.clone(options.direction) : [0, 0, 0],
    startTime: now,
    shape: options.shape ?? 'bump',
    duration,
    radius,
    dissipationDistance,
    propagationSpeed: hasPropagationDelay ? propagationSpeed : 0,
    channel: options.channel ?? 1,
    expiresAt: now + duration + maxDelay,
  });
}

/** Write the summed offset at `samplePosition` into `outPositionOffset` and return its current strength. */
export function sample(
  outPositionOffset: Vec3,
  state: ImpulseFieldState,
  samplePosition: Vec3,
  channelMask: number,
  gain: number,
  now: number,
): number {
  vec3.set(outPositionOffset, 0, 0, 0);
  if (state.events.length === 0) return 0;

  prune(state, now);

  let strength = 0;
  for (const event of state.events) {
    if ((event.channel & channelMask) === 0) continue;

    const distance = vec3.distance(samplePosition, event.position);
    const delay = event.propagationSpeed > 0 ? distance / event.propagationSpeed : 0;
    const localTime = now - event.startTime - delay;
    const t = event.duration > 0 ? localTime / event.duration : -1;
    // Felt once the clock moves past the moment it was fired, so a stopped clock holds every shape at rest.
    if (localTime <= 0 || t < 0 || t > 1) continue;

    const shape = typeof event.shape === 'string' ? ImpulseShapes[event.shape] : event.shape;
    const amplitude = shape(t) * distanceFalloff(distance, event.radius, event.dissipationDistance) * gain;
    if (amplitude <= 0) continue;

    vec3.scaleAndAdd(outPositionOffset, outPositionOffset, event.direction, amplitude);
    strength += amplitude;
  }

  return strength;
}
