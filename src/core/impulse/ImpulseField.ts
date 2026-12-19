import type { Vec3 } from 'math';

import * as impulses from './impulses';
import type { GenerateImpulseOptions, ImpulseShape } from './impulses';

const defaultClock = () => performance.now() / 1000;

/** Stores one-shot impulses and samples their combined effect at a world position. */
export class ImpulseField {
  readonly state = impulses.createFieldState();
  /** Keep a copy of this list with a snapshot that uses custom shapes. */
  readonly shapes: ImpulseShape[] = [];
  /** The time impulses play by, in seconds. Point it at your game clock to pause or slow them with the game. */
  clock = defaultClock;
  private readonly impulseListeners = new Set<() => void>();

  /** Register a new impulse event. */
  generate(options: GenerateImpulseOptions): void {
    const now = this.clock();
    if (options.shape) this.shapes.push(options.shape);
    impulses.generate(this.state, options, now, this.shapes);
    compactShapes(this);
    for (const listener of this.impulseListeners) listener();
  }

  /** Calls `listener` after every `generate`, for a loop that runs only on demand. Returns a function that stops it. */
  subscribeImpulses = (listener: () => void): (() => void) => {
    this.impulseListeners.add(listener);
    return () => this.impulseListeners.delete(listener);
  };

  /** Write the summed offset into `outPositionOffset` and return its current strength. */
  sample(outPositionOffset: Vec3, samplePosition: Vec3, channelMask = 1, gain = 1): number {
    const count = this.state.events.length;
    const strength = impulses.sample(
      outPositionOffset,
      this.state,
      samplePosition,
      channelMask,
      gain,
      this.clock(),
      this.shapes,
    );
    if (this.state.events.length !== count) compactShapes(this);
    return strength;
  }

  /** Whether any event remains within its lifetime. */
  get hasEvents(): boolean {
    return this.state.events.length > 0;
  }
}

// Custom shapes follow their events in insertion order, so pruning can only move them to earlier slots.
export function compactShapes({ state, shapes }: ImpulseField): void {
  if (shapes.length === 0) return;
  let count = 0;
  for (const event of state.events) {
    if (typeof event.shape !== 'number') continue;
    shapes[count] = shapes[event.shape];
    event.shape = count++;
  }
  shapes.length = count;
}

/** Shared impulse field. Create another instance for an isolated event stream. */
export const impulseField = new ImpulseField();
