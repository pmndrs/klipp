import type { Vec3 } from 'math';

/** The scene's collision world, answered by the app's own engine. */
export type Obstacles = {
  /**
   * How far a sphere of `radius` gets from `from` to `to` before touching an obstacle: `1` all the way, `0` not at
   * all. A `radius` of `0` casts a ray.
   */
  cast(from: Vec3, to: Vec3, radius: number): number;
  /** Called at the start of each frame of the `Klipp` they belong to, before any camera. */
  update?(): void;
};
