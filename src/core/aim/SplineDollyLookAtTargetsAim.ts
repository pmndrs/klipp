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
  declare targets: SplineDollyLookAtTarget<T>[];
  declare easing: number;
  /** The camera's Body, kept up to date by the camera. */
  cameraBody: BodyPiece | null = null;

  readonly state = splineDollyLookAtTargets.create();
  private readonly pool: SplineDollyLookAtTarget[] = [];

  constructor(options?: SplineDollyLookAtTargetsOptions<T>) {
    Object.assign(this, splineDollyLookAtTargets.createParams<T>(options));
  }

  start = (from: Readonly<Partial<CameraState>>): void => splineDollyLookAtTargets.start(this.state, from);
  reset = (): void => splineDollyLookAtTargets.reset(this.state);
  stop = (): void => splineDollyLookAtTargets.stop(this.state);

  update = (out: CameraState, _dt: number): void => {
    const dolly = this.cameraBody;
    if (!isDollyReady(dolly)) return;
    this.readTargets();
    splineDollyLookAtTargets.update(out, this.state, dolly.spline, dolly.positionUnits, dolly.state.distance);
  };

  /** Writes the point `lookAt` stands for into `out`. Returns `false` when it can't be read this frame. */
  protected readLookAt(out: Vec3, lookAt: T): boolean {
    vec3.copy(out, lookAt as Vec3);
    return true;
  }

  private readTargets(): void {
    const { targets, state, pool } = this;
    state.easing = this.easing;
    let count = 0;
    for (let i = 0; i < targets.length; i++) {
      if (pool.length <= i) pool.push({ position: 0, lookAt: [0, 0, 0] });
      const target = pool[i];
      if (!this.readLookAt(target.lookAt, targets[i].lookAt)) continue;
      target.position = targets[i].position;
      state.targets[count++] = target;
    }
    state.targets.length = count;
  }
}
