import type { CameraState } from '../cameraState';
import type { TargetPose } from '../targetPose';

import type { DampingConstant } from '../damping/damping';

import * as followZoom from './followZoom';
import type { FollowZoomParams } from './followZoom';

export type FollowZoomOptions = Partial<FollowZoomParams>;

/** Keeps the target the same size on screen by changing the lens. Layers override `readTarget`. */
export class FollowZoomExtension<T = TargetPose | null> implements FollowZoomParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;

  target: T;
  /** The record `followZoom` works on: these settings and its history. */
  readonly store: followZoom.FollowZoom;
  readonly applyAfter = 'body';

  constructor(target: T, options?: FollowZoomOptions) {
    this.target = target;
    this.store = followZoom.create(options);
  }

  get width(): number {
    return this.store.width;
  }
  set width(value: number) {
    this.store.width = value;
  }

  get damping(): DampingConstant {
    return this.store.damping;
  }
  set damping(value: DampingConstant) {
    this.store.damping = value;
  }

  get fovRange(): [number, number] {
    return this.store.fovRange;
  }
  set fovRange(value: [number, number]) {
    this.store.fovRange = value;
  }

  get aspect(): number {
    return this.store.aspect;
  }
  set aspect(value: number) {
    this.store.aspect = value;
  }

  get freeHeight(): number {
    return this.store.freeHeight;
  }
  set freeHeight(value: number) {
    this.store.freeHeight = value;
  }

  get orthographic(): boolean {
    return this.store.orthographic;
  }
  set orthographic(value: boolean) {
    this.store.orthographic = value;
  }

  start = (from: Readonly<Partial<CameraState>>): void => followZoom.start(this.store, from);
  reset = (): void => followZoom.reset(this.store);
  stop = (): void => followZoom.stop(this.store);

  update = (out: CameraState, dt: number): void => {
    followZoom.update(out, this.store, this.readTarget()?.position ?? null, dt);
  };

  /** This frame's target pose, or `null` when there is none. */
  protected readTarget(): TargetPose | null {
    return this.target as TargetPose | null;
  }
}
