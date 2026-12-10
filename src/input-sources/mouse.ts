import { vec2, type Vec2 } from 'math';

import { isInsideInteractiveArea, type InteractiveArea } from './isInsideInteractiveArea';
import { suppressNativeGestures } from './suppressNativeGestures';

/** `PointerEvent.buttons` bit of each mouse button. */
export const MouseButtons = { left: 1, right: 2, middle: 4 } as const;

export type MouseButtonName = keyof typeof MouseButtons;

/** Which modifier keys were held. */
export type MouseModifiers = { shift: boolean; ctrl: boolean; alt: boolean; meta: boolean };

/** Mouse buttons and movement, summed per frame. */
export type MouseState = {
  /** Buttons held, as `MouseButtons` bits. */
  held: number;
  /** Buttons that went down this frame, as `MouseButtons` bits. */
  pressed: number;
  /** Buttons that went up this frame, as `MouseButtons` bits. */
  released: number;
  /** Movement this frame while each button was held, in pixels. */
  readonly drag: Record<MouseButtonName, Vec2>;
  /** Modifier keys held as each button went down. */
  readonly modifiers: Record<MouseButtonName, MouseModifiers>;
  /** Movement this frame while the pointer was locked with no button held. */
  readonly lockedMovement: Vec2;
  /** Whether the pointer is locked to the element. */
  locked: boolean;
  /** Only presses that start inside this normalized region count. */
  interactiveArea: InteractiveArea | null;
  /** Suppress the native right-click menu. */
  suppressContextMenu: boolean;
  /** Internal. */
  pending: MousePending;
};

type MousePending = {
  drag: Record<MouseButtonName, Vec2>;
  modifiers: Record<MouseButtonName, MouseModifiers>;
  lockedMovement: Vec2;
  /** Buttons held as of the last event, as `MouseButtons` bits. */
  held: number;
  /** Buttons that went down since the last update, as `MouseButtons` bits. */
  pressed: number;
  /** Buttons that went up since the last update, as `MouseButtons` bits. */
  released: number;
  pointerId: number | null;
  x: number;
  y: number;
  /** The next move sets the position instead of measuring from it, since it went stale. */
  reanchor: boolean;
  /** The next move with no button held is dropped, since browsers report the cursor warp on a lock as movement. */
  skipLockedMove: boolean;
};

const trackedButtons = MouseButtons.left | MouseButtons.right | MouseButtons.middle;

const createModifiers = (): MouseModifiers => ({ shift: false, ctrl: false, alt: false, meta: false });

export const create = (): MouseState => ({
  held: 0,
  pressed: 0,
  released: 0,
  drag: { left: [0, 0], middle: [0, 0], right: [0, 0] },
  modifiers: { left: createModifiers(), middle: createModifiers(), right: createModifiers() },
  lockedMovement: [0, 0],
  locked: false,
  interactiveArea: null,
  suppressContextMenu: false,
  pending: {
    drag: { left: [0, 0], middle: [0, 0], right: [0, 0] },
    modifiers: { left: createModifiers(), middle: createModifiers(), right: createModifiers() },
    lockedMovement: [0, 0],
    held: 0,
    pressed: 0,
    released: 0,
    pointerId: null,
    x: 0,
    y: 0,
    reanchor: false,
    skipLockedMove: false,
  },
});

function copyModifiers(out: MouseModifiers, source: MouseModifiers): void {
  out.shift = source.shift;
  out.ctrl = source.ctrl;
  out.alt = source.alt;
  out.meta = source.meta;
}

function copyEventModifiers(out: MouseModifiers, event: PointerEvent): void {
  out.shift = event.shiftKey;
  out.ctrl = event.ctrlKey;
  out.alt = event.altKey;
  out.meta = event.metaKey;
}

/**
 * Records a press or release for every button that differs between the last event and `buttons`, keeping the
 * modifier keys `event` holds for each press.
 */
function setHeld(pending: MousePending, buttons: number, event: PointerEvent | null): void {
  const held = buttons & trackedButtons;
  const pressed = held & ~pending.held;
  pending.pressed |= pressed;
  pending.released |= pending.held & ~held;
  pending.held = held;
  if (pressed === 0 || !event) return;
  const { modifiers } = pending;
  if ((pressed & MouseButtons.left) !== 0) copyEventModifiers(modifiers.left, event);
  if ((pressed & MouseButtons.right) !== 0) copyEventModifiers(modifiers.right, event);
  if ((pressed & MouseButtons.middle) !== 0) copyEventModifiers(modifiers.middle, event);
}

function addDrag(pending: MousePending, buttons: number, dx: number, dy: number): void {
  const { drag } = pending;
  if ((buttons & MouseButtons.left) !== 0) addTo(drag.left, dx, dy);
  if ((buttons & MouseButtons.right) !== 0) addTo(drag.right, dx, dy);
  if ((buttons & MouseButtons.middle) !== 0) addTo(drag.middle, dx, dy);
}

function addTo(out: Vec2, dx: number, dy: number): void {
  out[0] += dx;
  out[1] += dy;
}

/** A pen drives like a mouse: its tip is the left button, its barrel button the right. */
const isMouseLike = (event: PointerEvent): boolean => event.pointerType === 'mouse' || event.pointerType === 'pen';

/** Listens to `element`'s mouse, and a pen as one. Returns a function that stops; a pointer lock it holds stays. */
export function connect(state: MouseState, element: HTMLElement, onInput?: () => void): () => void {
  const pending = state.pending;
  const isLocked = () => document.pointerLockElement === element;

  const release = (): void => {
    pending.pointerId = null;
    setHeld(pending, 0, null);
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (!isMouseLike(event)) return;
    if (!isInsideInteractiveArea(element, state.interactiveArea, event.clientX, event.clientY)) return;
    if (pending.pointerId !== null && pending.pointerId !== event.pointerId) return;
    pending.pointerId = event.pointerId;
    pending.x = event.clientX;
    pending.y = event.clientY;
    setHeld(pending, event.buttons, event);
    try {
      element.setPointerCapture(event.pointerId);
    } catch {}
    onInput?.();
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!isMouseLike(event)) return;
    if (pending.pointerId !== event.pointerId) {
      if (!isLocked()) return;
      if (pending.skipLockedMove) {
        pending.skipLockedMove = false;
        return;
      }
      pending.lockedMovement[0] += event.movementX;
      pending.lockedMovement[1] += event.movementY;
      onInput?.();
      return;
    }
    // A move with none of the buttons held means the release happened where this element didn't hear it.
    if ((event.buttons & trackedButtons) === 0) {
      release();
      onInput?.();
      return;
    }
    setHeld(pending, event.buttons, event);
    if (pending.reanchor) {
      pending.reanchor = false;
    } else if (isLocked()) {
      // clientX/Y stay frozen while locked.
      addDrag(pending, event.buttons, event.movementX, event.movementY);
    } else {
      addDrag(pending, event.buttons, event.clientX - pending.x, event.clientY - pending.y);
    }
    pending.x = event.clientX;
    pending.y = event.clientY;
    onInput?.();
  };

  const onPointerUp = (event: PointerEvent): void => {
    if (!isMouseLike(event) || pending.pointerId !== event.pointerId) return;
    release();
    onInput?.();
  };

  const onContextMenu = (event: MouseEvent): void => {
    if (state.suppressContextMenu) event.preventDefault();
  };

  const onPointerLockChange = (): void => {
    const locked = isLocked();
    // The position froze while locked, so the first move after it would jump.
    if (state.locked && !locked && pending.pointerId !== null) pending.reanchor = true;
    // Browsers report the cursor warp around a lock change as one large movement, before or after the change.
    vec2.zero(pending.lockedMovement);
    pending.skipLockedMove = locked;
    state.locked = locked;
  };

  // Without focus, the release may never arrive.
  const releaseLost = (): void => {
    if (pending.pointerId === null) return;
    release();
    onInput?.();
  };
  const onVisibilityChange = (): void => {
    if (document.hidden) releaseLost();
  };

  const restoreStyles = suppressNativeGestures(element);
  element.addEventListener('pointerdown', onPointerDown);
  element.addEventListener('pointermove', onPointerMove);
  element.addEventListener('pointerup', onPointerUp);
  element.addEventListener('pointercancel', onPointerUp);
  element.addEventListener('lostpointercapture', onPointerUp);
  element.addEventListener('contextmenu', onContextMenu);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('blur', releaseLost);
  // A lock can outlive a previous connection, and no event reports it again.
  state.locked = isLocked();

  return () => {
    restoreStyles();
    element.removeEventListener('pointerdown', onPointerDown);
    element.removeEventListener('pointermove', onPointerMove);
    element.removeEventListener('pointerup', onPointerUp);
    element.removeEventListener('pointercancel', onPointerUp);
    element.removeEventListener('lostpointercapture', onPointerUp);
    element.removeEventListener('contextmenu', onContextMenu);
    document.removeEventListener('pointerlockchange', onPointerLockChange);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('blur', releaseLost);
    release();
    pending.reanchor = false;
    pending.skipLockedMove = false;
    state.locked = false;
  };
}

const copyAndZero = (out: Vec2, source: Vec2): void => {
  vec2.copy(out, source);
  vec2.zero(source);
};

/** Starts a new frame: the input gathered since the last call becomes this frame's. */
export function update(state: MouseState): void {
  const pending = state.pending;
  state.held = pending.held;
  state.pressed = pending.pressed;
  state.released = pending.released;
  pending.pressed = 0;
  pending.released = 0;
  copyAndZero(state.drag.left, pending.drag.left);
  copyAndZero(state.drag.middle, pending.drag.middle);
  copyAndZero(state.drag.right, pending.drag.right);
  copyAndZero(state.lockedMovement, pending.lockedMovement);
  copyModifiers(state.modifiers.left, pending.modifiers.left);
  copyModifiers(state.modifiers.middle, pending.modifiers.middle);
  copyModifiers(state.modifiers.right, pending.modifiers.right);
}
