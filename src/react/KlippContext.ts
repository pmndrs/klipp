import { createContext, use } from 'react';

import type { Obstacles } from '../core/Obstacles';

import type { KlippThree } from '../three/KlippThree';

export const KlippContext = createContext<KlippThree | null>(null);

/** The nearest `<Klipp>`'s `KlippThree`, which picks the camera and knows about every one. */
export function useKlipp(): KlippThree {
  const value = use(KlippContext);
  if (!value) throw new Error('useKlipp must be used within a <Klipp> provider.');
  return value;
}

/** Adds obstacles to the nearest `<Klipp>`'s `klipp.obstacles`. Returns a function that removes them. */
export const ObstaclesContext = createContext<((obstacles: Obstacles) => () => void) | null>(null);
