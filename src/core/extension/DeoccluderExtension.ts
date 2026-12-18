import type { CameraState } from '../cameraState';
import type { Obstacles } from '../Obstacles';
import { pieceState } from '../piece';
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
  declare cameraRadius: number;
  declare minimumDistanceFromTarget: number;
  declare distanceLimit: number;
  declare minimumOcclusionTime: number;
  declare smoothingTime: number;
  declare dampingWhenOccluded: DampingConstant;
  declare damping: DampingConstant;

  /** Obstacles of its own, in place of the camera's `klipp.obstacles`. */
  obstacles: Obstacles | null;
  readonly state = deoccluder.createState();
  readonly [pieceState] = this.state;
  readonly applyAfter = 'aim';
  /** The camera the extension is on, set by the camera. */
  camera: VirtualCamera | null = null;

  constructor({ obstacles = null, ...options }: DeoccluderOptions = {}) {
    this.obstacles = obstacles;
    Object.assign(this, deoccluder.createParams(options));
  }

  start = (from: Readonly<Partial<CameraState>>): void => deoccluder.start(this.state, from);
  reset = (): void => deoccluder.reset(this.state);
  stop = (): void => deoccluder.stop(this.state);

  update = (out: CameraState, dt: number): boolean => {
    return deoccluder.update(out, this, this.obstacles ?? this.camera?.klipp?.obstacles ?? null, dt);
  };
}
