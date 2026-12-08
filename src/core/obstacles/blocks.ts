import type { Vec3 } from 'math';

import type { Obstacles } from '../Obstacles';

/** Whether a sphere of `radius` touches any of `obstacles` from `from` to `to`. */
export const blocks = (obstacles: Obstacles, from: Vec3, to: Vec3, radius: number): boolean =>
  obstacles.blocks ? obstacles.blocks(from, to, radius) : obstacles.cast(from, to, radius) < 1;
