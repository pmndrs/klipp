import * as klippState from '../klippState';
import { members, replay, runCameras, setActive, started } from '../internal';
import type { KlippParams } from '../klippState';
import type { VirtualCameraBase, VirtualCameraOptions } from '../VirtualCameraBase';

import * as blend from '../blend/blend';
import { BlendCurves } from '../blend/BlendCurves';
import type { BlendDefinition, CustomBlend } from '../blend/BlendDefinition';

import * as clearShot from './shotChoice';
import { CameraManager } from './CameraManager';
import type { ClearShotParams } from './shotChoice';

export type ClearShotOptions = VirtualCameraOptions & Partial<ClearShotParams & KlippParams>;

const isRated = (camera: VirtualCameraBase): boolean => camera.active && camera[started];

/**
 * Heads to the child with the highest `shotQuality`, like one with an unobstructed view of its target, and cuts to the
 * best one whenever it becomes the active camera. Children rate their shots as they run, so one on standby keeps the
 * rating of its last run.
 */
export class ClearShot extends CameraManager implements ClearShotParams, KlippParams {
  declare activateAfter: number;
  declare minDuration: number;
  /** Blend between children that has no `customBlends` entry. */
  declare defaultBlend: BlendDefinition;
  /** Blends between particular children. */
  declare customBlends: CustomBlend[];

  readonly choice = clearShot.createState();
  // The parent already blends into the group, so its first shot cuts in.
  private readonly cutIn: BlendDefinition = { curve: BlendCurves.cut, time: 0 };
  private readonly noCustomBlends: CustomBlend[] = [];
  private restarted = false;

  constructor(
    name: string,
    { activateAfter, minDuration, defaultBlend, customBlends, ...options }: ClearShotOptions = {},
  ) {
    super(name, options);
    Object.assign(
      this,
      clearShot.createParams({ activateAfter, minDuration }),
      klippState.createParams({ defaultBlend, customBlends }),
    );
  }

  override [replay](): void {
    this.restarted = true;
    super[replay]();
  }

  // A child without a rating runs at once, whatever its `standbyUpdate`.
  protected override contributes(camera: VirtualCameraBase): boolean {
    return super.contributes(camera) || !camera[started];
  }

  protected override runChildren(dt: number, justActivated: boolean): boolean {
    if (!justActivated) return super.runChildren(dt, justActivated) || this.waitsOnScreen();
    // Every child rates its shot first, so the first one on screen is already the best.
    this.restarted = true;
    const stillInFlight = this.children[runCameras](dt);
    this.children[setActive](this.chooseCamera(dt));
    return stillInFlight;
  }

  // A switch waiting for `activateAfter` or `minDuration` needs frames, but only on screen: activation starts over.
  private waitsOnScreen(): boolean {
    return this.choice.pending !== null && this.isActiveOnScreen();
  }

  protected chooseCamera(dt: number): string | null {
    const restarted = this.restarted;
    this.restarted = false;
    this.children.defaultBlend = restarted ? this.cutIn : this.defaultBlend;
    this.children.customBlends = restarted ? this.noCustomBlends : this.customBlends;
    if (restarted) clearShot.reset(this.choice);
    const current = this.children.activeCameraName;
    const best = clearShot.best(this.children[members], current, isRated);
    const from = restarted ? null : current;
    return clearShot.choose(this.choice, this, from, best, dt, this.cutsMidBlend(from, best));
  }

  /** Whether heading to `to` now would cut in the middle of a blend into or out of this group. */
  private cutsMidBlend(from: string | null, to: string | null): boolean {
    if (from === null || to === null || from === to) return false;
    return (
      blend.isCut(blend.resolveDefinition(this.customBlends, from, to, this.defaultBlend)) && this.isGroupBlending()
    );
  }
}
