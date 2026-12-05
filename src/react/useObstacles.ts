import { useEffect, useMemo } from 'react';

import type { Obstacles } from '../core/Obstacles';

import type { RefLike } from '../three/resolve/Target';

import { useKlipp } from './KlippContext';

/** Obstacles that cast against the ones `ref` points to, or `fallback` while it is empty. */
export const refObstacles = (
  ref: RefLike<Obstacles | null>,
  fallback: () => Obstacles | null = () => null,
): Obstacles => ({
  cast: (from, to, radius) => (ref.current ?? fallback())?.cast(from, to, radius) ?? 1,
  update: () => ref.current?.update?.(),
});

/** A piece's own `obstacles`, or the ones a ref points to, updated every frame like `klipp.obstacles`. */
export function useObstacles(obstacles: Obstacles | RefLike<Obstacles | null> | null): Obstacles | null {
  const klipp = useKlipp();
  const resolved = useMemo(
    () => (obstacles && 'current' in obstacles ? refObstacles(obstacles, () => klipp.obstacles) : obstacles),
    [klipp, obstacles],
  );
  useEffect(() => {
    if (!resolved?.update) return;
    return klipp.registerUpdate(() => resolved.update?.());
  }, [klipp, resolved]);
  return resolved;
}
