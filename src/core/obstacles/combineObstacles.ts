import { vec3, type Vec3 } from 'math';

import type { Obstacles } from '../Obstacles';

import { blocks } from './blocks';

/** The obstacles in `list` as one: the nearest hit of all, and each one's `update`. `list` can change in place. */
export function combineObstacles(list: readonly Obstacles[]): Obstacles {
  const reach: Vec3 = [0, 0, 0];
  return {
    cast(from, to, radius) {
      let fraction = 1;
      for (let i = 0; i < list.length; i++) {
        // Past the nearest hit so far nothing counts, so the next ones cast only up to it.
        fraction *= list[i].cast(from, fraction === 1 ? to : vec3.lerp(reach, from, to, fraction), radius);
        if (fraction === 0) return 0;
      }
      return fraction;
    },
    blocks(from, to, radius) {
      for (let i = 0; i < list.length; i++) if (blocks(list[i], from, to, radius)) return true;
      return false;
    },
    update() {
      for (let i = 0; i < list.length; i++) list[i].update?.();
    },
  };
}
