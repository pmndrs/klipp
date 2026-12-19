import type { Vec3 } from 'math';

import type { CameraState } from '../cameraState';

import * as blend from './blend';
import type { Ease } from './BlendCurves';
import type { BlendDefinition } from './BlendDefinition';
import { BlendHints } from './BlendHints';

/** Stateful wrapper over the blend functions, resolving camera states by name. */
export class BlendDriver<Name> {
  readonly state = blend.create<Name>();
  private curve?: Ease;
  private readonly getState: (name: Name) => CameraState | undefined;

  /** `getState` gives each camera's state by name, `undefined` for one that is gone. */
  constructor(getState: (name: Name) => CameraState | undefined) {
    this.getState = getState;
  }

  /** Candidate whose state is currently settled in the output. */
  get liveName(): Name | null {
    return this.state.liveName;
  }

  get isBlending(): boolean {
    return this.state.transition.active;
  }

  /** Whether the driver has produced a real output at least once. */
  get hasEverActivated(): boolean {
    return this.state.hasEverActivated;
  }

  /** Destination of the active blend, or `liveName` when settled. */
  get blendTargetName(): Name | null {
    return blend.targetName(this.state);
  }

  /** Set the transition destination, if it has a state. Retargeting mid-blend starts from the current output. */
  setTarget(toName: Name, definition: BlendDefinition, hints: BlendHints = BlendHints.none): void {
    if (toName === blend.targetName(this.state)) return;
    const toState = this.getState(toName);
    if (!toState) return;
    blend.setTarget(this.state, toName, toState, definition, hints);
    this.curve = definition.curve;
  }

  /**
   * Remove a candidate, keeping the current output. A blend from it finishes from its state, if it has one, and so
   * does a blend to it when a new target is set before the next `tick`.
   */
  forget(name: Name): void {
    const { sources, sourceCount, active, toName } = this.state.transition;
    let held = active && toName === name;
    for (let i = 0; i < sourceCount; i++) held ||= sources[i].name === name;
    blend.forget(this.state, name, held ? this.getState(name) : undefined);
  }

  /** Advance the blend and return the reusable output state. Blend hints arc around `up`. */
  tick(dt: number, up?: Vec3): CameraState {
    return blend.tick(this.state, dt, this.getState, up, this.curve);
  }
}
