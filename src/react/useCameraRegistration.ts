import { useEffect, useSyncExternalStore } from 'react';

import type { BlendHints } from '../core/blend/BlendHints';
import type { VirtualCameraBase } from '../core/VirtualCameraBase';

import { useCameraMixer } from './CameraMixerContext';

type Registration = { name: string; priority: number; hints: BlendHints; active: boolean };

/**
 * Keeps `camera` in the nearest mixer with these settings. A camera in a group is active and live only while
 * the group is too.
 */
export function useCameraRegistration(
  camera: VirtualCameraBase,
  { name, priority, hints, active }: Registration,
): { isActive: boolean; isLive: boolean } {
  const { mixer, active: mixerActive, live: mixerLive } = useCameraMixer();

  // Settings first, so a (re)registration below already uses them.
  useEffect(() => {
    camera.name = name;
  }, [camera, name]);

  useEffect(() => {
    camera.priority = priority;
  }, [camera, priority]);

  useEffect(() => {
    camera.hints = hints;
  }, [camera, hints]);

  useEffect(() => {
    camera.active = active;
  }, [camera, active]);

  useEffect(() => mixer.add(camera), [mixer, camera]);

  const isActive = useSyncExternalStore(
    mixer.subscribeActiveCamera,
    () => mixerActive && active && mixer.isActive(name),
  );
  // A camera turned off stays live until the blend away from it ends.
  const isLive = useSyncExternalStore(mixer.subscribeLiveCamera, () => mixerLive && mixer.isLive(name));
  return { isActive, isLive };
}
