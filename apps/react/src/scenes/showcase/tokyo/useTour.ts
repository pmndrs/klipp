import type { SplineDollyBodyThree } from '@pmndrs/klipp/three';
import { useState, type RefObject } from 'react';

import { caughtUp } from './cameras/useArrival';
import { locate, progressThrough, tramCut, type Location, type SectionId } from './page/layout';

/**
 * Sections whose camera rides a path. Leaving one before its camera catches up, the camera stays on until it reaches
 * the end of its way. Off its shot, the camera keeps heading where it last did.
 */
export type Ride = 'dive' | 'alley';

const isRide = (id: SectionId): id is Ride => id === 'dive' || id === 'alley';

export type Tour = {
  /** Where the page is. The text follows it at once. */
  at: Location;
  /** The section whose shot is on: where the page is, or a ride still on its way to its end. */
  shot: SectionId;
  /** The ride still on its way to its end, if any. */
  finishing: Ride | null;
  /** Ends `finishing`, once its camera has arrived. */
  arrive: () => void;
  /** How far each section whose camera follows the scroll has come, from `0` to `1`. */
  progress: { dive: number; alley: number; tram: number };
  /** Whether the tram is filmed from outside, past its cut. */
  tramSide: boolean;
  /** Whether the page is on the mascot's second screen, where the camera slides after it. */
  mascotSlide: boolean;
};

/**
 * Which shot is on as the page scrolls to `scroll` screens, and how far its camera has come. `dollies` are the rides'
 * dollies, which tell whether a ride has caught up as the page leaves it.
 */
export function useTour(scroll: number, dollies: Record<Ride, RefObject<SplineDollyBodyThree | null>>): Tour {
  const at = locate(scroll);
  const [section, setSection] = useState(at.id);
  const [finishing, setFinishing] = useState<Ride | null>(null);
  const [held, setHeld] = useState<Record<Ride, number>>({ dive: 0, alley: 0 });
  let leaving = finishing;
  if (at.id !== section) {
    leaving = isRide(section) && !caughtUp(dollies[section].current) ? section : null;
    setSection(at.id);
    setFinishing(leaving);
  }
  const shot = leaving ?? at.id;
  const progress = { ...held, tram: progressThrough(at, 'tram', leaving) };
  if (isRide(shot)) {
    progress[shot] = progressThrough(at, shot, leaving);
    if (progress[shot] !== held[shot]) setHeld({ ...held, [shot]: progress[shot] });
  }
  return {
    at,
    shot,
    finishing: leaving,
    arrive: () => setFinishing(null),
    progress,
    tramSide: shot === 'tram' && progress.tram >= tramCut,
    mascotSlide: at.id === 'mascot' && at.step === 1,
  };
}
