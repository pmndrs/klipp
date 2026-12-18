import { nullable, objectSchema, standardSchema } from '../dataSchema';

import * as inputAxis from './axis';
import type { InputAxisData } from './axis';
import type { ConsumedInput } from './consumedInput';
import { ModifierKeys } from './ModifierKeys';

/** Inverts both axes or configures them independently. */
export type InputInvert = boolean | { x?: boolean; y?: boolean };

/** One input feeding up to two axes, given as the axes or their names. Leave one out to ignore that direction. */
export type InputSourceMapping<A = InputAxisData> = {
  axes: { x?: A; y?: A };
  /** Multiplies the raw delta before it reaches the axes. */
  gain?: number;
  /** Whether either axis is inverted. */
  invert?: InputInvert;
  /** A zoom axis like `zoom` on `Lens`: the drag slows down as it magnifies the view. */
  zoomAxis?: A;
};

/** One input feeding one axis, given as the axis or its name. */
export type InputAxisMapping<A = InputAxisData> = {
  axis: A;
  /** Multiplies the raw delta before it reaches the axis. */
  gain?: number;
  invert?: boolean;
};

/** What dragging with each mouse button drives. */
export type InputMouseButtons<A = InputAxisData> = {
  left?: InputSourceMapping<A> | null;
  right?: InputSourceMapping<A> | null;
  middle?: InputSourceMapping<A> | null;
};

/** Which axes each input drives. Leave a source out, or set it to `null`, to ignore it. */
export type InputControllerConfig<A = InputAxisData> = {
  /** Dragging with each mouse button held. */
  mouseButtons?: InputMouseButtons<A>;
  /**
   * What the mouse buttons drive instead while a key is held as they go down. A button a key leaves out drives what
   * it always does. With several keys held, the first of `ctrl`, `meta`, `shift` and `alt` that maps it wins.
   */
  modifiers?: {
    ctrl?: InputMouseButtons<A> | null;
    meta?: InputMouseButtons<A> | null;
    shift?: InputMouseButtons<A> | null;
    alt?: InputMouseButtons<A> | null;
  } | null;
  /** Dragging with one, two or three fingers. */
  touches?: {
    one?: InputSourceMapping<A> | null;
    two?: InputSourceMapping<A> | null;
    three?: InputSourceMapping<A> | null;
  };
  /** Vertical wheel scrolling, in pixels. Scrolling up is positive, like spreading a pinch. */
  wheel?: InputAxisMapping<A> | null;
  /** Horizontal wheel scrolling, or Shift with a single wheel, in pixels. Scrolling right is positive. */
  wheelX?: InputAxisMapping<A> | null;
  /** Pinch with two fingers or on a trackpad, as the change in `ln(scale)`. Spreading is positive. */
  pinch?: InputAxisMapping<A> | null;
  /** Twist with two fingers or on a trackpad, in degrees. Clockwise is positive. */
  twist?: InputAxisMapping<A> | null;
};

// Refer to an axis by name so multiple bindings can point to the same control.
export const invertSchema = /* @__PURE__ */ standardSchema<InputInvert>(() => {
  const flag = { type: 'boolean' };
  return { anyOf: [flag, objectSchema({ x: flag, y: flag }, [])] };
});
export const sourceSchema = /* @__PURE__ */ standardSchema<InputSourceMapping<string>>((options) => {
  const name = { type: 'string' };
  const axes = objectSchema({ x: name, y: name }, []);
  const invert = invertSchema['~standard'].jsonSchema.output(options);
  return objectSchema({ axes, gain: { type: 'number' }, invert, zoomAxis: name }, ['axes']);
});
export const axisSchema = /* @__PURE__ */ standardSchema<InputAxisMapping<string>>(() =>
  objectSchema({ axis: { type: 'string' }, gain: { type: 'number' }, invert: { type: 'boolean' } }, ['axis']),
);
export const mouseButtonsSchema = /* @__PURE__ */ standardSchema<InputMouseButtons<string>>((options) => {
  const drag = nullable(sourceSchema)(options);
  return objectSchema({ left: drag, middle: drag, right: drag }, []);
});
export const schema = /* @__PURE__ */ standardSchema<InputControllerConfig<string>>((options) => {
  const mouseButtons = mouseButtonsSchema['~standard'].jsonSchema.output(options);
  const buttons = nullable(mouseButtonsSchema)(options);
  const drag = nullable(sourceSchema)(options);
  const axis = nullable(axisSchema)(options);
  return objectSchema(
    {
      mouseButtons,
      modifiers: {
        anyOf: [{ type: 'null' }, objectSchema({ ctrl: buttons, meta: buttons, shift: buttons, alt: buttons }, [])],
      },
      touches: objectSchema({ one: drag, two: drag, three: drag }, []),
      wheel: axis,
      wheelX: axis,
      pinch: axis,
      twist: axis,
    },
    [],
  );
});

const isInverted = (invert: InputInvert | undefined, axis: 'x' | 'y'): boolean =>
  invert === true || (typeof invert === 'object' && !!invert[axis]);

type Mapping = InputSourceMapping | null | undefined;

function applySource(mapping: Mapping, dx: number, dy: number): void {
  if (!mapping || (dx === 0 && dy === 0)) return;
  const { axes, invert, zoomAxis } = mapping;
  const gain = (mapping.gain ?? 1) * (zoomAxis ? Math.exp(-zoomAxis.value) : 1);
  if (axes.x) inputAxis.applyDelta(axes.x, dx * gain * (isInverted(invert, 'x') ? -1 : 1));
  if (axes.y) inputAxis.applyDelta(axes.y, dy * gain * (isInverted(invert, 'y') ? -1 : 1));
}

function applyAxis(mapping: InputAxisMapping | null | undefined, delta: number): void {
  if (!mapping || delta === 0) return;
  inputAxis.applyDelta(mapping.axis, delta * (mapping.gain ?? 1) * (mapping.invert ? -1 : 1));
}

function hold(held: InputAxisData[], axis: InputAxisData | undefined): void {
  if (!axis) return;
  axis.held = true;
  held.push(axis);
}

/** Lets go of the axes in `held` and empties it. */
export function release(held: InputAxisData[]): void {
  while (held.length > 0) held.pop()!.held = false;
}

function mappingOf(buttons: InputMouseButtons | null | undefined, button: keyof InputMouseButtons): Mapping {
  if (!buttons) return undefined;
  return button === 'left' ? buttons.left : button === 'right' ? buttons.right : buttons.middle;
}

/** What `buttons` maps `button` to while `key` is among the held `keys`, `undefined` while it isn't. */
const heldMapping = (
  buttons: InputMouseButtons | null | undefined,
  key: number,
  keys: number,
  button: keyof InputMouseButtons,
): Mapping => ((keys & key) !== 0 ? mappingOf(buttons, button) : undefined);

/** What `button` drives, or what a key held as it went down maps it to instead. */
function buttonMapping(config: InputControllerConfig, button: keyof InputMouseButtons, keys: number): Mapping {
  const { modifiers } = config;
  if (modifiers && keys !== 0) {
    let mapping = heldMapping(modifiers.ctrl, ModifierKeys.ctrl, keys, button);
    if (mapping === undefined) mapping = heldMapping(modifiers.meta, ModifierKeys.meta, keys, button);
    if (mapping === undefined) mapping = heldMapping(modifiers.shift, ModifierKeys.shift, keys, button);
    if (mapping === undefined) mapping = heldMapping(modifiers.alt, ModifierKeys.alt, keys, button);
    if (mapping !== undefined) return mapping;
  }
  return mappingOf(config.mouseButtons, button);
}

function holdSource(held: InputAxisData[], mapping: Mapping, isHeld: boolean): void {
  if (!mapping || !isHeld) return;
  hold(held, mapping.axes.x);
  hold(held, mapping.axes.y);
}

/**
 * Feeds every configured source's shaped delta and hold state into its axes. `held` keeps the axes this call holds, for
 * the next one to let go of, whatever `config` maps by then.
 */
export function feedAxes(
  held: InputAxisData[],
  config: InputControllerConfig,
  input: ConsumedInput,
  enabled: boolean,
): void {
  release(held);
  if (!enabled) return;
  const { mouseButtons, touches } = config;
  const left = buttonMapping(config, 'left', input.leftModifiers);
  const right = buttonMapping(config, 'right', input.rightModifiers);
  const middle = buttonMapping(config, 'middle', input.middleModifiers);
  applySource(left, input.leftDx, input.leftDy);
  applySource(right, input.rightDx, input.rightDy);
  applySource(middle, input.middleDx, input.middleDy);
  applySource(touches?.one, input.touchOneDx, input.touchOneDy);
  applySource(touches?.two, input.touchTwoDx, input.touchTwoDy);
  applySource(touches?.three, input.touchThreeDx, input.touchThreeDy);
  applySource(mouseButtons?.left, input.lockedDx, input.lockedDy);
  holdSource(held, left, input.leftHeld);
  holdSource(held, right, input.rightHeld);
  holdSource(held, middle, input.middleHeld);
  holdSource(held, touches?.one, input.touchOneHeld);
  holdSource(held, touches?.two, input.touchTwoHeld);
  holdSource(held, touches?.three, input.touchThreeHeld);
  applyAxis(config.wheel, -input.wheelDeltaY);
  applyAxis(config.wheelX, input.wheelDeltaX);
  applyAxis(config.pinch, input.pinchDelta);
  applyAxis(config.twist, input.twistDelta);
  if (input.touchTwoHeld) {
    hold(held, config.pinch?.axis);
    hold(held, config.twist?.axis);
  }
}
