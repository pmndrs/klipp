import type { Vec3 } from 'math';

import * as impulses from './impulses';
import type { GenerateImpulseOptions } from './impulses';

const defaultClock = () => performance.now() / 1000;

/** Stores one-shot impulses and samples their combined effect at a world position. */
export class ImpulseField {
  readonly state = impulses.createFieldState();
  /** The time impulses play by, in seconds. Point it at your game clock to pause or slow them with the game. */
  clock = defaultClock;
  private readonly impulseListeners = new Set<() => void>();

  /** Register a new impulse event. */
  generate(options: GenerateImpulseOptions): void {
    impulses.generate(this.state, options, this.clock());
    for (const listener of this.impulseListeners) listener();
  }

  /** Calls `listener` after every `generate`, for a loop that runs only on demand. Returns a function that stops it. */
  subscribeImpulses = (listener: () => void): (() => void) => {
    this.impulseListeners.add(listener);
    return () => this.impulseListeners.delete(listener);
  };

  /** Write the summed offset into `outPositionOffset` and return its current strength. */
  sample(outPositionOffset: Vec3, samplePosition: Vec3, channelMask = 1, gain = 1): number {
    return impulses.sample(outPositionOffset, this.state, samplePosition, channelMask, gain, this.clock());
  }

  /** Whether any event remains within its lifetime. */
  get hasEvents(): boolean {
    return this.state.events.length > 0;
  }
}

/** Shared impulse field. Create another instance for an isolated event stream. */
export const impulseField = new ImpulseField();
