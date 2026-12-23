import { parent, replay } from '../internal';
import type { VirtualCameraOptions } from '../VirtualCameraBase';

import { BlendCurves } from '../blend/BlendCurves';
import type { BlendDefinition } from '../blend/BlendDefinition';

import * as sequencer from './sequencer';
import { CameraManager } from './CameraManager';
import type { SequencerInstruction, SequencerParams } from './sequencer';

export type SequencerCameraOptions = VirtualCameraOptions & Partial<SequencerParams>;

/** Shows its children one after another, each for its own `hold`. Starts over whenever it becomes the active camera. */
export class SequencerCamera extends CameraManager implements SequencerParams {
  declare instructions: SequencerInstruction[];
  declare loop: boolean;
  declare paused: boolean;
  declare defaultBlend: BlendDefinition;

  readonly sequence = sequencer.createState();
  // The parent already blends into the sequence, so its first shot cuts in.
  private readonly cutIn: BlendDefinition = { curve: BlendCurves.cut, time: 0 };
  private restarted = false;
  private readonly unknownNames = new Set<string>();

  constructor(name: string, { instructions, loop, paused, defaultBlend, ...options }: SequencerCameraOptions = {}) {
    super(name, options);
    Object.assign(this, sequencer.createParams({ instructions, loop, paused, defaultBlend }));
  }

  /** Whether this run has held its last instruction for its `hold`. `false` while the sequencer is not the active camera. */
  get isFinished(): boolean {
    return this[parent]?.isActive(this.name) === true && sequencer.isFinished(this.sequence, this);
  }

  /** Jumps to the instruction at `index`, blending in with its `blend`. Does nothing until the sequence starts. */
  goTo(index: number): void {
    sequencer.goTo(this.sequence, this, index);
    this.klipp?.requestFrame();
  }

  /** Jumps to the next instruction, or from the last one to the first with `loop`. */
  next(): void {
    sequencer.next(this.sequence, this);
    this.klipp?.requestFrame();
  }

  /** Jumps to the previous instruction, or from the first one to the last with `loop`. */
  previous(): void {
    sequencer.previous(this.sequence, this);
    this.klipp?.requestFrame();
  }

  /** Cuts back to the first instruction and holds it from the start. Does nothing until the sequence starts. */
  restart(): void {
    if (this.sequence.index >= 0) this[replay]();
    this.klipp?.requestFrame();
  }

  override [replay](): void {
    sequencer.restart(this.sequence);
    this.restarted = true;
    super[replay]();
  }

  // A hold still counting needs frames, but only on screen: activation starts the sequence over.
  protected override runChildren(dt: number, justActivated: boolean): boolean {
    return (
      super.runChildren(dt, justActivated) || (sequencer.isPlaying(this.sequence, this) && this.isActiveOnScreen())
    );
  }

  protected chooseCamera(dt: number): string | null {
    // The first shot appears only now, and `dt` can include time the sequence spent off screen.
    const shownFor = this.restarted ? 0 : dt;
    const blending = this.children.isBlending || this.isGroupBlending();
    const instruction = sequencer.update(this.sequence, this, shownFor, blending);
    if (!instruction) return null;
    this.checkCamera(instruction.camera);
    this.children.defaultBlend = this.restarted ? this.cutIn : sequencer.blendInto(this, instruction);
    this.restarted = false;
    return instruction.camera;
  }

  private checkCamera(name: string): void {
    if (this.children.state.cameras.has(name) || this.unknownNames.has(name)) return;
    this.unknownNames.add(name);
    console.warn(
      `SequencerCamera "${this.name}": no active child camera is named "${name}", so its step shows nothing new.`,
    );
  }
}
