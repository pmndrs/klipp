import { useFrame, useThree } from '@react-three/fiber';
import type { Vec3 } from 'math';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Camera } from 'three';

import * as klippState from '../core/klippState';
import type { Insets, KlippMode, KlippOptions } from '../core/Klipp';
import type { Obstacles } from '../core/Obstacles';
import { combineObstacles } from '../core/obstacles/combineObstacles';

import { KlippThree } from '../three/KlippThree';
import type { RefLike } from '../three/resolve/Target';

import { assignChanged } from './assignChanged';
import { CameraMixerContext, type CameraMixerScope } from './CameraMixerContext';
import { KlippContext, ObstaclesContext, useKlipp } from './KlippContext';
import { useMixerEvent, type CameraTransitionEventProps } from './useCameraEvent';
import { refObstacles } from './useObstacles';

/** Bound `dt` under `frameloop="demand"` after an idle gap, so the blend doesn't jump forward in one frame. */
const DEMAND_MODE_MAX_DELTA = 1 / 30;

export type KlippProps = Pick<KlippOptions, 'defaultBlend' | 'customBlends' | 'up' | 'insets' | 'insetsDamping'> & {
  /** The collision world pieces cast against, or a ref to it, combined with every `<MeshObstacles>` inside. */
  obstacles?: Obstacles | RefLike<Obstacles | null> | null;
  children?: ReactNode;
  camera?: Camera;
  mode?: KlippMode;
};

const noInsets: Partial<Insets> = {};

/** The `obstacles` prop and every `<MeshObstacles>` inside, combined into `klipp.obstacles`. */
type ObstacleSources = { own: Obstacles | null; added: Obstacles[]; all: Obstacles[]; combined: Obstacles };

function applyObstacles(klipp: KlippThree, sources: ObstacleSources): void {
  const { all } = sources;
  all.length = 0;
  if (sources.own) all.push(sources.own);
  all.push(...sources.added);
  klipp.obstacles = all.length > 1 ? sources.combined : (all[0] ?? null);
}

/** Provides the camera driver and writes its output to the active camera. */
export function Klipp({
  children,
  defaultBlend,
  customBlends,
  up,
  insets = noInsets,
  insetsDamping = 0,
  obstacles = null,
  camera: cameraProp,
  mode = 'enabled',
}: KlippProps) {
  const defaultCamera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);
  const camera = cameraProp ?? defaultCamera;
  const [klipp] = useState(() => new KlippThree(camera, { defaultBlend, customBlends }));
  const [scope] = useState<CameraMixerScope>(() => ({ mixer: klipp, active: true, live: true }));
  const [sources] = useState<ObstacleSources>(() => {
    const all: Obstacles[] = [];
    return { own: null, added: [], all, combined: combineObstacles(all) };
  });
  const [addObstacles] = useState(() => (obstacles: Obstacles) => {
    sources.added.push(obstacles);
    applyObstacles(klipp, sources);
    return () => {
      const index = sources.added.indexOf(obstacles);
      if (index !== -1) sources.added.splice(index, 1);
      applyObstacles(klipp, sources);
    };
  });
  // `setInsets` as a field, so it runs only when the prop changes.
  const [insetsField] = useState(() => ({
    set insets(insets: Partial<Insets>) {
      klipp.setInsets(insets);
    },
  }));
  const blendParams = klippState.createParams({ defaultBlend, customBlends });
  const sceneUp = up ?? (camera.up.toArray() as Vec3);
  assignChanged(klipp, { ...blendParams, mode, up: sceneUp, insetsDamping }, { camera });
  assignChanged(insetsField, { insets });
  klipp.setSize(size.width, size.height);
  const own = useMemo(() => (obstacles && 'current' in obstacles ? refObstacles(obstacles) : obstacles), [obstacles]);
  if (own !== sources.own) {
    sources.own = own;
    applyObstacles(klipp, sources);
  }

  // Children register their cameras before this runs, so it also asks for the first frame itself.
  useEffect(() => {
    const stop = klipp.subscribeFrameRequest(invalidate);
    invalidate();
    return stop;
  }, [klipp, invalidate]);

  const moving = useRef(false);
  useFrame((state, rawDelta) => {
    // A frame the last update asked for follows no gap, so a slow device still runs in real time.
    const idle = state.frameloop === 'demand' && !moving.current;
    moving.current = klipp.update(idle ? Math.min(rawDelta, DEMAND_MODE_MAX_DELTA) : rawDelta);
    if (moving.current) state.invalidate();
  });

  return (
    <KlippContext.Provider value={klipp}>
      <ObstaclesContext.Provider value={addObstacles}>
        <CameraMixerContext.Provider value={scope}>{children}</CameraMixerContext.Provider>
      </ObstaclesContext.Provider>
    </KlippContext.Provider>
  );
}

/** Listen to transitions from every camera in the nearest `<Klipp>`. */
function KlippEvents({
  onActivated,
  onDeactivated,
  onBlendCreated,
  onBlendFinished,
  onCut,
}: CameraTransitionEventProps) {
  const klipp = useKlipp();

  useMixerEvent(klipp, 'activated', onActivated);
  useMixerEvent(klipp, 'deactivated', onDeactivated);
  useMixerEvent(klipp, 'blendCreated', onBlendCreated);
  useMixerEvent(klipp, 'blendFinished', onBlendFinished);
  useMixerEvent(klipp, 'cut', onCut);

  return null;
}

Klipp.Events = KlippEvents;
