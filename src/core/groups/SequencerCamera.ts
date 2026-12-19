import { parent } from '../internal';
import type { VirtualCameraOptions } from '../VirtualCameraBase';

import { BlendCurves } from '../blend/BlendCurves';
import type { BlendDefinition } from '../blend/BlendDefinition';

import * as sequencer from './sequencer';
import { CameraManager } from './CameraManager';
import type { SequencerInstruction, SequencerParams } from './sequencer';

export type SequencerCameraOptions = VirtualCameraOptions & Partial<SequencerParams>;

// The parent already blends into the sequence, so its first shot cuts in.
const cutIn: BlendDefinition = { curve: BlendCurves.cut, time: 0 };

/** Shows its children one after another, each for its own `hold`. Starts over whenever it becomes the active camera. */
export class SequencerCamera extends CameraManager implements SequencerParams {
  /** The record `sequencer` works on: these settings, the current `index` and how long it has been `held`. */
  readonly store: sequencer.Sequencer;
  private restarted = false;

  constructor(name: string, { instructions, loop, paused, defaultBlend, ...options }: SequencerCameraOptions = {}) {
    super(name, options);
    this.store = sequencer.create({ instructions, loop, paused, defaultBlend });
    this.addEventListener('activated', () => this.startOver());
  }

  get instructions(): SequencerInstruction[] {
    return this.store.instructions;
  }
  set instructions(value: SequencerInstruction[]) {
    this.store.instructions = value;
  }

  get loop(): boolean {
    return this.store.loop;
  }
  set loop(value: boolean) {
    this.store.loop = value;
  }

  get paused(): boolean {
    return this.store.paused;
  }
  set paused(value: boolean) {
    this.store.paused = value;
  }

  get defaultBlend(): BlendDefinition {
    return this.store.defaultBlend;
  }
  set defaultBlend(value: BlendDefinition) {
    this.store.defaultBlend = value;
  }

  /** Whether this run has held its last instruction for its `hold`. `false` while the sequencer is not the active camera. */
  get isFinished(): boolean {
    return this[parent]?.isActive(this.name) === true && sequencer.isFinished(this.store);
  }

  /** Jumps to the instruction at `index`, blending in with its `blend`. Does nothing until the sequence starts. */
  goTo(index: number): void {
    sequencer.goTo(this.store, index);
    this.klipp?.requestFrame();
  }

  /** Jumps to the next instruction, or from the last one to the first with `loop`. */
  next(): void {
    sequencer.next(this.store);
    this.klipp?.requestFrame();
  }

  /** Jumps to the previous instruction, or from the first one to the last with `loop`. */
  previous(): void {
    sequencer.previous(this.store);
    this.klipp?.requestFrame();
  }

  /** Cuts back to the first instruction and holds it from the start. Does nothing until the sequence starts. */
  restart(): void {
    if (this.store.index >= 0) this.startOver();
    this.klipp?.requestFrame();
  }

  private startOver(): void {
    sequencer.restart(this.store);
    this.restarted = true;
  }

  // A hold still counting needs frames, but only on screen: activation starts the sequence over.
  protected override runChildren(dt: number): boolean {
    return super.runChildren(dt) || (sequencer.isPlaying(this.store) && this.isActiveOnScreen());
  }

  protected chooseCamera(dt: number): string | null {
    const instruction = sequencer.update(this.store, dt, this.children.isBlending);
    if (!instruction) return null;
    this.children.defaultBlend = this.restarted ? cutIn : sequencer.blendInto(this.store, instruction);
    this.restarted = false;
    return instruction.camera;
  }
}
