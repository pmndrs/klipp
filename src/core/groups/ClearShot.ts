import * as klippState from '../klippState';
import { members, runCameras, setActive, started } from '../internal';
import type { KlippParams } from '../klippState';
import type { VirtualCameraBase, VirtualCameraOptions } from '../VirtualCameraBase';

import { BlendCurves } from '../blend/BlendCurves';
import type { BlendDefinition, CustomBlend } from '../blend/BlendDefinition';

import * as clearShot from './shotChoice';
import { CameraManager } from './CameraManager';
import type { ClearShotParams } from './shotChoice';

export type ClearShotOptions = VirtualCameraOptions & Partial<ClearShotParams & KlippParams>;

// The parent already blends into the group, so its first shot cuts in.
const cutIn: BlendDefinition = { curve: BlendCurves.cut, time: 0 };
const noCustomBlends: CustomBlend[] = [];

const isRated = (camera: VirtualCameraBase): boolean => camera.active && camera[started];

/**
 * Heads to the child with the highest `shotQuality`, like one with an unobstructed view of its target, and cuts to the
 * best one whenever it becomes the active camera. Children rate their shots as they run, so one on standby keeps the
 * rating of its last run.
 */
export class ClearShot extends CameraManager implements ClearShotParams, KlippParams {
  /** Blend between children that has no `customBlends` entry. */
  declare defaultBlend: BlendDefinition;
  /** Blends between particular children. */
  declare customBlends: CustomBlend[];

  /** The record `clearShot` works on: `activateAfter`, `minDuration` and the history of the choice. */
  readonly store: clearShot.ShotChoice;
  private restarted = false;

  constructor(
    name: string,
    { activateAfter, minDuration, defaultBlend, customBlends, ...options }: ClearShotOptions = {},
  ) {
    super(name, options);
    this.store = clearShot.create({ activateAfter, minDuration });
    Object.assign(this, klippState.createParams({ defaultBlend, customBlends }));
    this.addEventListener('activated', () => (this.restarted = true));
  }

  get activateAfter(): number {
    return this.store.activateAfter;
  }
  set activateAfter(value: number) {
    this.store.activateAfter = value;
  }

  get minDuration(): number {
    return this.store.minDuration;
  }
  set minDuration(value: number) {
    this.store.minDuration = value;
  }

  // A child without a rating runs at once, whatever its `standbyUpdate`.
  protected override contributes(camera: VirtualCameraBase): boolean {
    return super.contributes(camera) || !camera[started];
  }

  protected override runChildren(dt: number): boolean {
    if (this[started]) return super.runChildren(dt) || this.waitsOnScreen();
    // Every child rates its shot first, so the first one on screen is already the best.
    this.restarted = true;
    const stillInFlight = this.children[runCameras](dt);
    this.children[setActive](this.chooseCamera(dt));
    return stillInFlight;
  }

  // A switch waiting for `activateAfter` or `minDuration` needs frames, but only on screen: activation starts over.
  private waitsOnScreen(): boolean {
    return this.store.pending !== null && this.isActiveOnScreen();
  }

  protected chooseCamera(dt: number): string | null {
    const restarted = this.restarted;
    this.restarted = false;
    this.children.defaultBlend = restarted ? cutIn : this.defaultBlend;
    this.children.customBlends = restarted ? noCustomBlends : this.customBlends;
    if (restarted) clearShot.reset(this.store);
    const current = this.children.activeCameraName;
    const best = clearShot.best(this.children[members], current, isRated);
    return clearShot.choose(this.store, restarted ? null : current, best, dt);
  }
}
