import type { CameraState } from '../cameraState';
import type { Obstacles } from '../Obstacles';
import { pieceState } from '../piece';
import type { VirtualCamera } from '../VirtualCamera';

import * as decollider from './decollider';
import type {
  DecolliderDecollision,
  DecolliderParams,
  DecolliderSettings,
  DecolliderTerrainResolution,
} from './decollider';

export type DecolliderOptions = DecolliderSettings & {
  /** Obstacles of its own to push the camera out of, in place of the camera's `klipp.obstacles`. */
  obstacles?: Obstacles | null;
  /** The ground to keep the camera above. */
  terrain?: Obstacles | null;
};

/** Keeps the camera above the `terrain` and out of `klipp.obstacles`, after the Aim. */
export class DecolliderExtension implements DecolliderParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;
  declare cameraRadius: number;
  declare decollision: DecolliderDecollision;
  declare terrainResolution: DecolliderTerrainResolution;

  /** Obstacles of its own to push the camera out of, in place of the camera's `klipp.obstacles`. */
  obstacles: Obstacles | null;
  /** The ground to keep the camera above. */
  terrain: Obstacles | null;
  readonly state = decollider.createState();
  readonly [pieceState] = this.state;
  readonly applyAfter = 'aim';
  /** The camera the extension is on, set by the camera. */
  camera: VirtualCamera | null = null;

  constructor({ obstacles = null, terrain = null, ...settings }: DecolliderOptions = {}) {
    this.obstacles = obstacles;
    this.terrain = terrain;
    Object.assign(this, decollider.createParams(settings));
  }

  start = (from: Readonly<Partial<CameraState>>): void => decollider.start(this.state, from);
  reset = (): void => decollider.reset(this.state);
  stop = (): void => decollider.stop(this.state);

  update = (out: CameraState, dt: number): boolean => {
    return decollider.update(out, this, this.obstacles ?? this.camera?.klipp?.obstacles ?? null, this.terrain, dt);
  };
}
