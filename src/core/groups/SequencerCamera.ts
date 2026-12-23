import type { CameraMixer } from '../CameraMixer';
import { owner, parent } from '../internal';
import type { VirtualCameraOptions } from '../VirtualCameraBase';

import * as blend from '../blend/blend';
import { BlendCurves } from '../blend/BlendCurves';
import type { BlendDefinition } from '../blend/BlendDefinition';

import * as sequencer from './sequencer';
import { CameraManager } from './CameraManager';
import type { SequencerInstruction, SequencerParams } from './sequencer';

export type SequencerCameraOptions = VirtualCameraOptions & Partial<SequencerParams>;

/** Whether `mixer` is in a blend this frame, one that starts at the end of it included. */
function isMidBlend(mixer: CameraMixer): boolean {
  const { activeName, customBlendFromName, blend: state } = mixer.state;
  if (activeName === null || activeName === blend.targetName(state)) return state.transition.active;
  if (!state.hasEverActivated) return false;
  const next = blend.resolveDefinition(mixer.customBlends, customBlendFromName, activeName, mixer.defaultBlend);
  return next.damping !== undefined || next.time > 0;
}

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
    this.addEventListener('activated', () => this.startOver());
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
    if (this.sequence.index >= 0) this.startOver();
    this.klipp?.requestFrame();
  }

  private startOver(): void {
    sequencer.restart(this.sequence);
    this.restarted = true;
  }

  // A hold still counting needs frames, but only on screen: activation starts the sequence over.
  protected override runChildren(dt: number, justActivated: boolean): boolean {
    return (
      super.runChildren(dt, justActivated) || (sequencer.isPlaying(this.sequence, this) && this.isActiveOnScreen())
    );
  }

  protected chooseCamera(dt: number): string | null {
    const instruction = sequencer.update(this.sequence, this, dt, this.children.isBlending || this.isGroupBlending());
    if (!instruction) return null;
    this.checkCamera(instruction.camera);
    this.children.defaultBlend = this.restarted ? this.cutIn : sequencer.blendInto(this, instruction);
    this.restarted = false;
    return instruction.camera;
  }

  /** Whether a blend above the sequence, up to its `Klipp`, moves the shot into or out of it. */
  private isGroupBlending(): boolean {
    for (let mixer = this[parent]; mixer; mixer = mixer[owner]()?.[parent] ?? null) {
      if (isMidBlend(mixer)) return true;
    }
    return false;
  }

  private checkCamera(name: string): void {
    if (this.children.state.cameras.has(name) || this.unknownNames.has(name)) return;
    this.unknownNames.add(name);
    console.warn(
      `SequencerCamera "${this.name}": no active child camera is named "${name}", so its step shows nothing new.`,
    );
  }
}
