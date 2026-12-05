import { useEffect, useMemo } from 'react';

import type { Obstacles } from '../core/Obstacles';

import type { RefLike } from '../three/resolve/Target';

import { useKlipp } from './KlippContext';

/** A piece's own `obstacles`, or the ones a ref points to, updated every frame like `klipp.obstacles`. */
export function useObstacles(obstacles: Obstacles | RefLike<Obstacles | null> | null): Obstacles | null {
  const klipp = useKlipp();
  const resolved = useMemo((): Obstacles | null => {
    if (!obstacles || !('current' in obstacles)) return obstacles;
    return {
      cast: (from, to, radius) => (obstacles.current ?? klipp.obstacles)?.cast(from, to, radius) ?? 1,
      update: () => obstacles.current?.update?.(),
    };
  }, [klipp, obstacles]);
  useEffect(() => {
    if (!resolved?.update) return;
    return klipp.registerUpdate(() => resolved.update?.());
  }, [klipp, resolved]);
  return resolved;
}
