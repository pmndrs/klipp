import type { CameraState } from '../cameraState';
import type { Obstacles } from '../Obstacles';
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

  /** Obstacles of its own to push the camera out of, in place of the camera's `klipp.obstacles`. */
  obstacles: Obstacles | null;
  /** The ground to keep the camera above. */
  terrain: Obstacles | null;
  /** The record `decollider` works on: these settings and its history. */
  readonly store: decollider.Decollider;
  readonly applyAfter = 'aim';
  /** The camera the extension is on, set by the camera. */
  camera: VirtualCamera | null = null;

  constructor({ obstacles = null, terrain = null, ...settings }: DecolliderOptions = {}) {
    this.obstacles = obstacles;
    this.terrain = terrain;
    this.store = decollider.create(settings);
  }

  get cameraRadius(): number {
    return this.store.cameraRadius;
  }
  set cameraRadius(value: number) {
    this.store.cameraRadius = value;
  }

  get decollision(): DecolliderDecollision {
    return this.store.decollision;
  }
  set decollision(value: DecolliderDecollision) {
    this.store.decollision = value;
  }

  get terrainResolution(): DecolliderTerrainResolution {
    return this.store.terrainResolution;
  }
  set terrainResolution(value: DecolliderTerrainResolution) {
    this.store.terrainResolution = value;
  }

  start = (from: Readonly<Partial<CameraState>>): void => decollider.start(this.store, from);
  reset = (): void => decollider.reset(this.store);
  stop = (): void => decollider.stop(this.store);

  update = (out: CameraState, dt: number): boolean => {
    return decollider.update(
      out,
      this.store,
      this.obstacles ?? this.camera?.klipp?.obstacles ?? null,
      this.terrain,
      dt,
    );
  };
}
