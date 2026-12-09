import { useEffect, useEffectEvent, useLayoutEffect } from 'react';

import type { EventDispatcher } from '../core/EventDispatcher';
import type { CameraTransitionEventMap } from '../core/klippState';

/** Callback props for camera transition events. */
export type CameraTransitionEventProps = {
  onActivated?: (event: CameraTransitionEventMap['activated']) => void;
  onDeactivated?: (event: CameraTransitionEventMap['deactivated']) => void;
  onBlendCreated?: (event: CameraTransitionEventMap['blendCreated']) => void;
  onBlendFinished?: (event: CameraTransitionEventMap['blendFinished']) => void;
  onCut?: (event: CameraTransitionEventMap['cut']) => void;
};

/** Subscribe to one event of a camera or a mixer. Pass the event map of a camera with events of its own. */
export function useCameraEvent<
  TEventMap extends {} = CameraTransitionEventMap,
  T extends Extract<keyof TEventMap, string> = Extract<keyof TEventMap, string>,
>(dispatcher: EventDispatcher<TEventMap>, type: T, listener: ((event: TEventMap[T]) => void) | undefined): void {
  const onEvent = useEffectEvent((event: TEventMap[T]) => listener?.(event));
  useEffect(() => subscribe(dispatcher, type, onEvent), [dispatcher, type]);
}

/**
 * `useCameraEvent` for a whole mixer. It subscribes before the cameras inside register and unsubscribes before they
 * leave, so it hears the first camera and not the teardown, wherever it is in the tree.
 */
export function useMixerEvent<T extends keyof CameraTransitionEventMap>(
  dispatcher: EventDispatcher<CameraTransitionEventMap>,
  type: T,
  listener: ((event: CameraTransitionEventMap[T]) => void) | undefined,
): void {
  const onEvent = useEffectEvent((event: CameraTransitionEventMap[T]) => listener?.(event));
  useLayoutEffect(() => subscribe(dispatcher, type, onEvent), [dispatcher, type]);
}

function subscribe<TEventMap extends {}, T extends Extract<keyof TEventMap, string>>(
  dispatcher: EventDispatcher<TEventMap>,
  type: T,
  listener: (event: TEventMap[T]) => void,
): () => void {
  dispatcher.addEventListener(type, listener);
  return () => dispatcher.removeEventListener(type, listener);
}
