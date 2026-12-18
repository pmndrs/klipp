import type { CameraState } from '../cameraState';
import type { Obstacles } from '../Obstacles';
import { pieceState } from '../piece';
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
  declare minimumDistanceFromTarget: number;
  declare cameraRadius: number;
  declare optimalDistance: number;
  declare nearLimit: number;
  declare farLimit: number;
  declare maxQualityBoost: number;
  declare aspect: number;
  declare freeHeight: number;
  declare orthographic: boolean;

  /** Obstacles of its own, in place of the camera's `klipp.obstacles`. */
  obstacles: Obstacles | null;
  readonly state = shotQualityEvaluator.createState();
  readonly [pieceState] = this.state;
  readonly applyAfter = 'finalize';
  /** The camera the extension is on, set by the camera. */
  camera: VirtualCamera | null = null;

  constructor({ obstacles = null, ...options }: ShotQualityEvaluatorOptions = {}) {
    this.obstacles = obstacles;
    Object.assign(this, shotQualityEvaluator.createParams(options));
  }

  start = (from: Readonly<Partial<CameraState>>): void => shotQualityEvaluator.start(this.state, from);
  reset = (): void => shotQualityEvaluator.reset(this.state);
  stop = (): void => shotQualityEvaluator.stop(this.state);

  update = (out: CameraState): void =>
    shotQualityEvaluator.update(out, this, this.obstacles ?? this.camera?.klipp?.obstacles ?? null);
}
