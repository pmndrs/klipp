import * as damping from './damping';
import type { DampingConstant } from './damping';

/** Stateful wrapper over `damp`. */
export class Damper {
  readonly store = damping.create();

  get velocity(): number {
    return this.store.velocity;
  }

  set velocity(value: number) {
    this.store.velocity = value;
  }

  update(
    current: number,
    target: number,
    dampingTime: DampingConstant,
    dt: number,
    maxSpeed = Infinity,
    epsilon = damping.EPSILON,
  ): number {
    this.store.value = current;
    return damping.damp(this.store, target, dampingTime, dt, maxSpeed, epsilon).value;
  }

  /** Reset the spring state so the next call snaps to the target again. */
  reset(): void {
    damping.reset(this.store);
  }
}
