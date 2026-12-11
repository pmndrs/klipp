import { useThree } from '@react-three/fiber';
import { use, useEffect, useImperativeHandle, useState, type Ref, type RefObject } from 'react';

import * as inputMapping from '../../core/input/inputMapping';
import type { InputAxisData } from '../../core/input/axis';
import type { InputAxisOwner } from '../../core/input/InputAxisOwner';
import type {
  InputAxisMapping,
  InputControllerConfig,
  InputMouseButtons,
  InputSourceMapping,
} from '../../core/input/inputMapping';

import { InputControllerDom } from '../../dom/InputControllerDom';
import type { InteractiveArea } from '../../dom/InputSystem';

import { useKlipp } from '../KlippContext';
import { useWhileOnScreen } from '../useWhileOnScreen';
import { useVirtualCamera } from '../VirtualCameraContext';

import { InputAxisOwnerContext } from './InputAxisOwnerContext';

export type InputControllerProps = InputControllerConfig<string> & {
  /** Axis owner to drive, or a ref to one. Defaults to the nearest owner context, or else the virtual camera. */
  target?: InputAxisOwner | RefObject<InputAxisOwner | null>;
  /** Share of the shot this camera needs before it listens to input, from `0` to `1`. */
  blendThreshold?: number;
  /** Whether input reaches the axes. Unmount the component to stop listening altogether. */
  enabled?: boolean;
  /** Suppresses the native right-click context menu. */
  suppressContextMenu?: boolean;
  /** Restricts drag/wheel start to a normalized rect of the element's bounds. */
  interactiveArea?: InteractiveArea | null;
  /** Lock diagonal two-finger input to pinch or rotation. */
  lockTouchAxis?: boolean;
  /** Lock the pointer while listening to input, and again on a click after the browser refused or Escape released it. */
  pointerLock?: boolean;
  /** Element to listen on. Defaults to the Canvas `eventSource` when it has one, else the canvas. */
  domElement?: HTMLElement;
  ref?: Ref<InputControllerDom>;
};

function resolveAxis(owner: InputAxisOwner, name: string): InputAxisData | null {
  const axis = owner.inputAxes[name];
  if (!axis) {
    console.warn(`<InputController>: no axis named "${name}" on target's inputAxes.`);
    return null;
  }
  return axis;
}

function resolveSource(owner: InputAxisOwner, source: InputSourceMapping<string> | null | undefined) {
  if (!source) return null;
  const x = source.axes.x === undefined ? undefined : resolveAxis(owner, source.axes.x);
  const y = source.axes.y === undefined ? undefined : resolveAxis(owner, source.axes.y);
  if (x === null || y === null) return null;
  const zoomAxis = source.zoomAxis === undefined ? undefined : (resolveAxis(owner, source.zoomAxis) ?? undefined);
  return { axes: { x, y }, gain: source.gain, invert: source.invert, zoomAxis };
}

/** The buttons a modifier key maps, resolved, keeping the ones it leaves out. */
function resolveButtons(owner: InputAxisOwner, buttons: InputMouseButtons<string> | null | undefined) {
  if (!buttons) return buttons;
  const resolve = (source: InputSourceMapping<string> | null | undefined) =>
    source === undefined ? undefined : resolveSource(owner, source);
  return { left: resolve(buttons.left), right: resolve(buttons.right), middle: resolve(buttons.middle) };
}

function resolveAxisSource(owner: InputAxisOwner, source: InputAxisMapping<string> | null | undefined) {
  if (!source) return null;
  const axis = resolveAxis(owner, source.axis);
  return axis && { axis, gain: source.gain, invert: source.invert };
}

function buildConfig(owner: InputAxisOwner, props: InputControllerProps): InputControllerConfig {
  return {
    mouseButtons: {
      left: resolveSource(owner, props.mouseButtons?.left),
      right: resolveSource(owner, props.mouseButtons?.right),
      middle: resolveSource(owner, props.mouseButtons?.middle),
    },
    modifiers: props.modifiers && {
      ctrl: resolveButtons(owner, props.modifiers.ctrl),
      meta: resolveButtons(owner, props.modifiers.meta),
      shift: resolveButtons(owner, props.modifiers.shift),
      alt: resolveButtons(owner, props.modifiers.alt),
    },
    touches: {
      one: resolveSource(owner, props.touches?.one),
      two: resolveSource(owner, props.touches?.two),
      three: resolveSource(owner, props.touches?.three),
    },
    wheel: resolveAxisSource(owner, props.wheel),
    wheelX: resolveAxisSource(owner, props.wheelX),
    pinch: resolveAxisSource(owner, props.pinch),
    twist: resolveAxisSource(owner, props.twist),
  };
}

/** What the config was last built from. */
type Binding = {
  props: InputControllerProps;
  contextOwner: InputAxisOwner | null;
  owner: InputAxisOwner | null;
  axes: InputAxisOwner['inputAxes'] | null;
  stale: boolean;
};

/** Connects DOM input sources to named axes on a camera component. */
export function InputController(props: InputControllerProps) {
  const {
    blendThreshold = 1,
    enabled = true,
    suppressContextMenu = false,
    interactiveArea = null,
    lockTouchAxis = false,
    pointerLock = false,
    ref,
  } = props;
  const contextOwner = use(InputAxisOwnerContext);
  const camera = useVirtualCamera();
  const klipp = useKlipp();
  const canvas = useThree((state) => state.gl.domElement);
  const connected: unknown = useThree((state) => state.events.connected);
  // The Canvas's own wrapper also holds HTML overlays, whose clicks a drag's pointer capture would take over.
  const eventSource = connected instanceof HTMLElement && connected !== canvas.parentElement?.parentElement;
  const domElement = props.domElement ?? (eventSource ? connected : canvas);
  const invalidate = useThree((state) => state.invalidate);

  const [controller] = useState(() => new InputControllerDom({}));
  const [binding] = useState<Binding>(() => ({ props, contextOwner, owner: null, axes: null, stale: true }));
  useImperativeHandle(ref, () => controller, [controller]);

  controller.enabled = enabled;
  controller.inputSystem.suppressContextMenu = suppressContextMenu;
  controller.inputSystem.interactiveArea = interactiveArea;
  controller.inputSystem.lockTouchAxis = lockTouchAxis;

  // An effect, since it locks the pointer once connected.
  useEffect(() => {
    controller.inputSystem.pointerLock = pointerLock;
  }, [controller, pointerLock]);

  useEffect(() => {
    binding.props = props;
    binding.contextOwner = contextOwner;
    binding.stale = true;
  });

  useEffect(() => {
    const stopUpdating = klipp.registerUpdate(() => {
      // Resolved per frame, since the camera's pieces can register after this or change later.
      const { target } = binding.props;
      const owner = (target && 'current' in target ? target.current : target) ?? binding.contextOwner ?? camera;
      if (binding.stale || owner !== binding.owner || owner.inputAxes !== binding.axes) {
        controller.config = buildConfig(owner, binding.props);
        binding.owner = owner;
        binding.axes = owner.inputAxes;
        binding.stale = false;
      }
      controller.update();
    });
    return () => {
      stopUpdating();
      // Lets go of the axes a drag still in progress holds.
      inputMapping.feedAxes(controller.config, controller.input, false);
    };
  }, [klipp, controller, binding, camera]);

  // Connects in the frame the camera reaches blendThreshold, and moves to a new element while connected.
  const [connection] = useState<{ element: HTMLElement | null }>(() => ({ element: null }));
  useWhileOnScreen(
    () => {
      controller.connect(domElement, () => invalidate());
      connection.element = domElement;
      return () => {
        controller.disconnect();
        connection.element = null;
        // One more frame lets the axes see the buttons released by disconnecting.
        invalidate();
      };
    },
    { blendThreshold },
  );
  useEffect(() => {
    if (!connection.element || connection.element === domElement) return;
    controller.disconnect();
    controller.connect(domElement, () => invalidate());
    connection.element = domElement;
  }, [controller, connection, domElement, invalidate]);

  return null;
}
