import type { CameraState } from '../cameraState';
import type { Obstacles } from '../Obstacles';
import type { VirtualCamera } from '../VirtualCamera';

import type { DampingConstant } from '../damping/damping';

import * as deoccluder from './deoccluder';
import type { DeoccluderParams } from './deoccluder';

export type DeoccluderOptions = Partial<DeoccluderParams> & {
  /** Obstacles of its own, in place of the camera's `klipp.obstacles`. */
  obstacles?: Obstacles | null;
};

/** Moves the camera in front of obstacles between it and its target, after the Aim, with `klipp.obstacles`. */
export class DeoccluderExtension implements DeoccluderParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;

  /** Obstacles of its own, in place of the camera's `klipp.obstacles`. */
  obstacles: Obstacles | null;
  /** The record `deoccluder` works on: these settings and its history. */
  readonly store: deoccluder.Deoccluder;
  readonly applyAfter = 'aim';
  /** The camera the extension is on, set by the camera. */
  camera: VirtualCamera | null = null;

  constructor({ obstacles = null, ...options }: DeoccluderOptions = {}) {
    this.obstacles = obstacles;
    this.store = deoccluder.create(options);
  }

  get cameraRadius(): number {
    return this.store.cameraRadius;
  }
  set cameraRadius(value: number) {
    this.store.cameraRadius = value;
  }

  get minimumDistanceFromTarget(): number {
    return this.store.minimumDistanceFromTarget;
  }
  set minimumDistanceFromTarget(value: number) {
    this.store.minimumDistanceFromTarget = value;
  }

  get distanceLimit(): number {
    return this.store.distanceLimit;
  }
  set distanceLimit(value: number) {
    this.store.distanceLimit = value;
  }

  get minimumOcclusionTime(): number {
    return this.store.minimumOcclusionTime;
  }
  set minimumOcclusionTime(value: number) {
    this.store.minimumOcclusionTime = value;
  }

  get smoothingTime(): number {
    return this.store.smoothingTime;
  }
  set smoothingTime(value: number) {
    this.store.smoothingTime = value;
  }

  get dampingWhenOccluded(): DampingConstant {
    return this.store.dampingWhenOccluded;
  }
  set dampingWhenOccluded(value: DampingConstant) {
    this.store.dampingWhenOccluded = value;
  }

  get damping(): DampingConstant {
    return this.store.damping;
  }
  set damping(value: DampingConstant) {
    this.store.damping = value;
  }

  start = (from: Readonly<Partial<CameraState>>): void => deoccluder.start(this.store, from);
  reset = (): void => deoccluder.reset(this.store);
  stop = (): void => deoccluder.stop(this.store);

  update = (out: CameraState, dt: number): boolean => {
    return deoccluder.update(out, this.store, this.obstacles ?? this.camera?.klipp?.obstacles ?? null, dt);
  };
}
