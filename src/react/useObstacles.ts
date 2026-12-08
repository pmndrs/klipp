import { useEffect, useMemo } from 'react';

import type { Obstacles } from '../core/Obstacles';
import { blocks } from '../core/obstacles/blocks';

import type { RefLike } from '../three/resolve/Target';

import { useKlipp } from './KlippContext';

/** Obstacles that cast against the ones `ref` points to, or `fallback` while it is empty. */
export const refObstacles = (
  ref: RefLike<Obstacles | null>,
  fallback: () => Obstacles | null = () => null,
): Obstacles => ({
  cast: (from, to, radius) => (ref.current ?? fallback())?.cast(from, to, radius) ?? 1,
  blocks: (from, to, radius) => {
    const obstacles = ref.current ?? fallback();
    return obstacles !== null && blocks(obstacles, from, to, radius);
  },
  update: () => ref.current?.update?.(),
});

/**
 * A piece's own `obstacles`, or the ones a ref points to, updated every frame like `klipp.obstacles`. An empty ref
 * casts against `klipp.obstacles` with `fallback`, and against nothing without it.
 */
export function useObstacles(
  obstacles: Obstacles | RefLike<Obstacles | null> | null,
  fallback = true,
): Obstacles | null {
  const klipp = useKlipp();
  const resolved = useMemo(
    () =>
      obstacles && 'current' in obstacles
        ? refObstacles(obstacles, fallback ? () => klipp.obstacles : undefined)
        : obstacles,
    [klipp, obstacles, fallback],
  );
  useEffect(() => {
    if (!resolved?.update) return;
    return klipp.registerUpdate(() => resolved.update?.());
  }, [klipp, resolved]);
  return resolved;
}
