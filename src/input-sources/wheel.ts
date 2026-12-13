import { clamp } from 'math';

import { isInsideInteractiveArea, type InteractiveArea } from './isInsideInteractiveArea';

/** Wheel and trackpad scrolling, in pixels, summed per frame. */
export type WheelState = {
  /** Scroll since the last `update`. */
  deltaX: number;
  deltaY: number;
  /** Trackpad pinch since the last `update`, as the change in `ln(scale)`. Spreading is positive. */
  pinchDelta: number;
  /** Only scrolls that start inside this normalized region count. */
  interactiveArea: InteractiveArea | null;
  /** Keep the page from scrolling sideways under the element. */
  preventPageScrollX: boolean;
  /** Keep the page from scrolling up and down under the element. */
  preventPageScrollY: boolean;
  /** Keep a trackpad pinch from zooming the page. */
  preventPageZoom: boolean;
  /** Pixels per line, for wheels that report lines. */
  pixelsPerLine: number;
  /** Pixels per page, for wheels that report pages. */
  pixelsPerPage: number;
  /** Internal. */
  pendingX: number;
  pendingY: number;
  pendingPinch: number;
};

export const create = (): WheelState => ({
  deltaX: 0,
  deltaY: 0,
  pinchDelta: 0,
  interactiveArea: null,
  preventPageScrollX: true,
  preventPageScrollY: true,
  preventPageZoom: true,
  pixelsPerLine: 33,
  pixelsPerPage: 800,
  pendingX: 0,
  pendingY: 0,
  pendingPinch: 0,
});

/** The largest pinch one wheel event gives, as `ln(scale)`. A trackpad sends far less, a mouse wheel notch with Ctrl `1`. */
const maxPinchStep = Math.log(1.1);

const pixelsPerUnit = (state: WheelState, deltaMode: number): number =>
  deltaMode === WheelEvent.DOM_DELTA_LINE
    ? state.pixelsPerLine
    : deltaMode === WheelEvent.DOM_DELTA_PAGE
      ? state.pixelsPerPage
      : 1;

/** Listens to `element`'s wheel. Returns a function that stops. */
export function connect(state: WheelState, element: HTMLElement, onInput?: () => void): () => void {
  const onWheel = (event: WheelEvent): void => {
    if (!isInsideInteractiveArea(element, state.interactiveArea, event.clientX, event.clientY)) return;
    const scale = pixelsPerUnit(state, event.deltaMode);
    if (event.ctrlKey) {
      if (state.preventPageZoom) event.preventDefault();
      // Browsers send a trackpad pinch as a ctrlKey wheel with deltaY = -100 * ln(scale).
      state.pendingPinch -= clamp((event.deltaY * scale) / 100, -maxPinchStep, maxPinchStep);
    } else {
      // Most mice have one wheel and report shift+scroll on deltaY.
      const sideways = event.shiftKey && event.deltaX === 0;
      const deltaX = sideways ? event.deltaY : event.deltaX;
      const deltaY = sideways ? 0 : event.deltaY;
      if ((deltaX !== 0 && state.preventPageScrollX) || (deltaY !== 0 && state.preventPageScrollY)) {
        event.preventDefault();
      }
      state.pendingX += deltaX * scale;
      state.pendingY += deltaY * scale;
    }
    onInput?.();
  };
  element.addEventListener('wheel', onWheel, { passive: false });
  return () => element.removeEventListener('wheel', onWheel);
}

/** Starts a new frame: the scroll gathered since the last call becomes this frame's. */
export function update(state: WheelState): void {
  state.deltaX = state.pendingX;
  state.deltaY = state.pendingY;
  state.pinchDelta = state.pendingPinch;
  state.pendingX = 0;
  state.pendingY = 0;
  state.pendingPinch = 0;
}
