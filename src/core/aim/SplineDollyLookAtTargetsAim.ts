import { vec3, type Vec3 } from 'math';

import type { CameraState } from '../cameraState';
import type { BodyPiece } from '../VirtualCamera';

import { isDollyReady } from '../body/SplineDollyBody';

import * as splineDollyLookAtTargets from './splineDollyLookAtTargets';
import type { SplineDollyLookAtTarget, SplineDollyLookAtTargetsParams } from './splineDollyLookAtTargets';

export type SplineDollyLookAtTargetsOptions<T = Vec3> = Partial<SplineDollyLookAtTargetsParams<T>>;

/**
 * Looks along the path of the camera's Body, a `SplineDollyBody` or any `SplineDollyLike`, or at the targets placed
 * along it. Layers override `readLookAt` to read their own targets.
 */
export class SplineDollyLookAtTargetsAim<T = Vec3> implements SplineDollyLookAtTargetsParams<T> {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;
  /** The points to look at along the path, read into the record every frame. */
  targets: SplineDollyLookAtTarget<T>[];
  /** The camera's Body, kept up to date by the camera. */
  cameraBody: BodyPiece | null = null;

  /** The record `splineDollyLookAtTargets` works on: its settings, with `targets` as points, and its history. */
  readonly store: splineDollyLookAtTargets.SplineDollyLookAtTargets;
  private readonly pool: SplineDollyLookAtTarget[] = [];

  constructor(options?: SplineDollyLookAtTargetsOptions<T>) {
    const { targets, easing } = splineDollyLookAtTargets.createParams<T>(options);
    this.targets = targets;
    this.store = splineDollyLookAtTargets.create({ easing });
  }

  get easing(): number {
    return this.store.easing;
  }
  set easing(value: number) {
    this.store.easing = value;
  }

  start = (from: Readonly<Partial<CameraState>>): void => splineDollyLookAtTargets.start(this.store, from);
  reset = (): void => splineDollyLookAtTargets.reset(this.store);
  stop = (): void => splineDollyLookAtTargets.stop(this.store);

  update = (out: CameraState, _dt: number): void => {
    const dolly = this.cameraBody;
    if (!isDollyReady(dolly)) return;
    this.readTargets();
    splineDollyLookAtTargets.update(out, this.store, dolly.spline, dolly.positionUnits, dolly.store.distance);
  };

  /** Writes the point `lookAt` stands for into `out`. Returns `false` when it can't be read this frame. */
  protected readLookAt(out: Vec3, lookAt: T): boolean {
    vec3.copy(out, lookAt as Vec3);
    return true;
  }

  private readTargets(): void {
    const { targets, store, pool } = this;
    let count = 0;
    for (let i = 0; i < targets.length; i++) {
      if (pool.length <= i) pool.push({ position: 0, lookAt: [0, 0, 0] });
      const target = pool[i];
      if (!this.readLookAt(target.lookAt, targets[i].lookAt)) continue;
      target.position = targets[i].position;
      store.targets[count++] = target;
    }
    store.targets.length = count;
  }
}
