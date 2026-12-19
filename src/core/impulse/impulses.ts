import { smoothstep, vec3, type Vec3 } from 'math';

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
  /** The envelope's amplitude curve. */
  shape?: ImpulseShape;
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

export type ImpulseEvent = {
  position: Vec3;
  direction: Vec3;
  startTime: number;
  /** Built-in name or index into the caller's custom shapes. */
  shape: keyof typeof ImpulseShapes | number;
  duration: number;
  radius: number;
  dissipationDistance: number;
  propagationSpeed: number;
  channel: number;
  expiresAt: number;
};

export type ImpulseFieldState = { events: ImpulseEvent[] };

export const createFieldState = (): ImpulseFieldState => ({ events: [] });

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

function shapeKey(shape: ImpulseShape, shapes: readonly ImpulseShape[] | undefined): ImpulseEvent['shape'] {
  for (const key in ImpulseShapes) {
    const name = key as keyof typeof ImpulseShapes;
    if (ImpulseShapes[name] === shape) return name;
  }
  const index = shapes?.lastIndexOf(shape) ?? -1;
  if (index < 0) throw new Error('Include the custom impulse shape in the shapes passed to generate and sample');
  return index;
}

/** Supply the same list of custom shapes to generate and sample, including for copies of the field. */
export function generate(
  state: ImpulseFieldState,
  options: GenerateImpulseOptions,
  now: number,
  shapes?: readonly ImpulseShape[],
): void {
  const shape = options.shape ? shapeKey(options.shape, shapes) : 'bump';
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
    shape,
    duration,
    radius,
    dissipationDistance,
    propagationSpeed,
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
  shapes?: readonly ImpulseShape[],
): number {
  if (state.events.length > 0) prune(state, now);

  // A custom shape can sample another listener before this offset is complete.
  let x = 0;
  let y = 0;
  let z = 0;
  let strength = 0;
  for (const event of state.events) {
    if ((event.channel & channelMask) === 0) continue;

    const distance = vec3.distance(samplePosition, event.position);
    const hasPropagationDelay = Number.isFinite(event.propagationSpeed) && event.propagationSpeed > 0;
    const delay = hasPropagationDelay ? distance / event.propagationSpeed : 0;
    const localTime = now - event.startTime - delay;
    const t = event.duration > 0 ? localTime / event.duration : -1;
    // Felt once the clock moves past the moment it was fired, so a stopped clock holds every shape at rest.
    if (localTime <= 0 || t < 0 || t > 1) continue;

    const shape = typeof event.shape === 'number' ? shapes?.[event.shape] : ImpulseShapes[event.shape];
    if (!shape) throw new Error('Pass the custom impulse shapes to sample');
    const amplitude = shape(t) * distanceFalloff(distance, event.radius, event.dissipationDistance) * gain;
    if (amplitude <= 0) continue;

    x += event.direction[0] * amplitude;
    y += event.direction[1] * amplitude;
    z += event.direction[2] * amplitude;
    strength += amplitude;
  }

  vec3.set(outPositionOffset, x, y, z);
  return strength;
}
