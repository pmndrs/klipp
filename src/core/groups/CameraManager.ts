import * as cameraState from '../cameraState';
import { CameraMixer } from '../CameraMixer';
import type { CameraState } from '../cameraState';
import {
  advance,
  attachTo,
  members,
  owner,
  parent,
  replay,
  root,
  rootChanged,
  runCameras,
  setActive,
  startFresh,
} from '../internal';
import type { Klipp } from '../Klipp';
import type { KlippParams } from '../klippState';
import { VirtualCameraBase, type VirtualCameraOptions } from '../VirtualCameraBase';

import * as blend from '../blend/blend';

export type CameraManagerOptions = VirtualCameraOptions & Partial<KlippParams>;

class ChildCameras extends CameraMixer {
  private readonly group: VirtualCameraBase;
  private readonly contributes: (camera: VirtualCameraBase) => boolean;
  private readonly share: (name: string) => number;

  constructor(
    group: VirtualCameraBase,
    settings: Partial<KlippParams>,
    contributes: (camera: VirtualCameraBase) => boolean,
    share: (name: string) => number,
  ) {
    super('manual', settings);
    this.group = group;
    this.contributes = contributes;
    this.share = share;
  }

  override weightOf(name: string): number {
    return this.share(name);
  }

  override [root](): Klipp | null {
    return this.group.klipp;
  }

  override [owner](): VirtualCameraBase {
    return this.group;
  }

  protected override runsEveryFrame(camera: VirtualCameraBase): boolean {
    return super.runsEveryFrame(camera) || this.contributes(camera);
  }
}

/** Whether `mixer` is in a blend this frame, one that starts at the end of it included. */
function isMidBlend(mixer: CameraMixer): boolean {
  const { activeName, customBlendFromName, blend: state } = mixer.state;
  if (activeName === null || activeName === blend.targetName(state)) return state.transition.active;
  if (!state.hasEverActivated) return false;
  return !blend.isCut(blend.resolveDefinition(mixer.customBlends, customBlendFromName, activeName, mixer.defaultBlend));
}

/** A camera made of other cameras: picks one of its `children` every frame and blends between them. */
export abstract class CameraManager extends VirtualCameraBase {
  /** The child cameras, with their own arbitration, blends and events. */
  readonly children: CameraMixer;

  constructor(name: string, { defaultBlend, customBlends, ...options }: CameraManagerOptions = {}) {
    super(name, options);
    this.children = new ChildCameras(
      this,
      { defaultBlend, customBlends },
      (camera) => this.contributes(camera),
      (name) => this.childWeight(name),
    );
    this.addEventListener('activated', () => this[replay]());
  }

  // Its active child stays the same, so nothing else tells it.
  override [replay](): void {
    for (const camera of this.children[members]) if (this.children.isActive(camera.name)) camera[replay]();
  }

  /** Name of the child to head to this frame. */
  protected abstract chooseCamera(dt: number): string | null;

  /** Whether a blend above this group, up to its `Klipp`, moves the shot into or out of it. */
  protected isGroupBlending(): boolean {
    for (let mixer = this[parent]; mixer; mixer = mixer[owner]()?.[parent] ?? null) {
      if (isMidBlend(mixer)) return true;
    }
    return false;
  }

  /** Whether `camera` adds to this frame's shot, so it runs every frame whatever its `standbyUpdate`. */
  protected contributes(camera: VirtualCameraBase): boolean {
    return camera.name === this.children.activeCameraName;
  }

  /** Share of the child named `name` in this group's shot. */
  protected childWeight(name: string): number {
    return blend.weightOf(this.children.state.blend, name);
  }

  /** Writes this frame's shot from `blended`, the blend between the children. */
  protected writeShot(out: CameraState, blended: CameraState): void {
    if (this.children.state.blend.hasEverActivated) cameraState.copy(out, blended);
  }

  override [attachTo](mixer: CameraMixer | null): void {
    super[attachTo](mixer);
    this.children[rootChanged]();
  }

  /** Heads to the child `chooseCamera` names and runs the children. Returns `true` while one of them moves. */
  protected runChildren(dt: number, _justActivated: boolean): boolean {
    this.children[setActive](this.chooseCamera(dt));
    return this.children[runCameras](dt);
  }

  override update = (out: CameraState, dt: number, justActivated: boolean): boolean => {
    if (justActivated) this.children[startFresh]();
    const stillInFlight = this.runChildren(dt, justActivated);
    this.writeShot(out, this.children[advance](dt));
    return stillInFlight || this.children.isBlending;
  };
}
