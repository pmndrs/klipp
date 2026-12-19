import type { CameraState } from '../cameraState';
import type { Obstacles } from '../Obstacles';
import type { VirtualCamera } from '../VirtualCamera';

import * as shotQualityEvaluator from './shotQualityEvaluator';
import type { ShotQualityEvaluatorParams } from './shotQualityEvaluator';

export type ShotQualityEvaluatorOptions = Partial<ShotQualityEvaluatorParams> & {
  /** Obstacles of its own, in place of the camera's `klipp.obstacles`. */
  obstacles?: Obstacles | null;
};

/** Judges the finished shot by whether the camera sees its target and how far it is, with `klipp.obstacles`. */
export class ShotQualityEvaluatorExtension implements ShotQualityEvaluatorParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;

  /** Obstacles of its own, in place of the camera's `klipp.obstacles`. */
  obstacles: Obstacles | null;
  /** The record `shotQualityEvaluator` works on: these settings and its history. */
  readonly store: shotQualityEvaluator.ShotQualityEvaluator;
  readonly applyAfter = 'finalize';
  /** The camera the extension is on, set by the camera. */
  camera: VirtualCamera | null = null;

  constructor({ obstacles = null, ...options }: ShotQualityEvaluatorOptions = {}) {
    this.obstacles = obstacles;
    this.store = shotQualityEvaluator.create(options);
  }

  get minimumDistanceFromTarget(): number {
    return this.store.minimumDistanceFromTarget;
  }
  set minimumDistanceFromTarget(value: number) {
    this.store.minimumDistanceFromTarget = value;
  }

  get cameraRadius(): number {
    return this.store.cameraRadius;
  }
  set cameraRadius(value: number) {
    this.store.cameraRadius = value;
  }

  get optimalDistance(): number {
    return this.store.optimalDistance;
  }
  set optimalDistance(value: number) {
    this.store.optimalDistance = value;
  }

  get nearLimit(): number {
    return this.store.nearLimit;
  }
  set nearLimit(value: number) {
    this.store.nearLimit = value;
  }

  get farLimit(): number {
    return this.store.farLimit;
  }
  set farLimit(value: number) {
    this.store.farLimit = value;
  }

  get maxQualityBoost(): number {
    return this.store.maxQualityBoost;
  }
  set maxQualityBoost(value: number) {
    this.store.maxQualityBoost = value;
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

  start = (from: Readonly<Partial<CameraState>>): void => shotQualityEvaluator.start(this.store, from);
  reset = (): void => shotQualityEvaluator.reset(this.store);
  stop = (): void => shotQualityEvaluator.stop(this.store);

  update = (out: CameraState): void =>
    shotQualityEvaluator.update(out, this.store, this.obstacles ?? this.camera?.klipp?.obstacles ?? null);
}
