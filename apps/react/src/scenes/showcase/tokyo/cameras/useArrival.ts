import type { SplineDollyBodyThree } from '@pmndrs/klipp/three';
import { useFrame } from '@react-three/fiber';
import { useRef, type RefObject } from 'react';

// Close enough to where it heads, in knots, for the next shot to take over without it showing.
const arriveWithin = 0.02;

/** Whether the damped dolly has caught up with where it headed in the last frame. */
export const caughtUp = (dolly: SplineDollyBodyThree | null): boolean => !dolly || dolly.remaining() < arriveWithin;

/** While `waiting`, calls `onArrive` once the damped dolly has caught up with where it heads. */
export function useArrival(
  dolly: RefObject<SplineDollyBodyThree | null>,
  waiting: boolean,
  onArrive: () => void,
): void {
  // In the first frame it waits, the dolly still heads where it did before.
  const headed = useRef(false);
  useFrame(() => {
    if (waiting && headed.current && caughtUp(dolly.current)) onArrive();
    headed.current = waiting;
  });
}
