import { useThree } from '@react-three/fiber';
import { create } from '@react-three/test-renderer';
import { createRef, useLayoutEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { InputAxis } from '../../../src/core/input/InputAxis';
import type { InputAxisOwner } from '../../../src/core/input/InputAxisOwner';

import type { PanTiltAimThree } from '../../../src/three/aim/PanTiltAimThree';

import type { InputControllerDom } from '../../../src/dom/InputControllerDom';
import { PanTilt } from '../../../src/react/aim/PanTilt';
import { HardLockToTarget } from '../../../src/react/body/HardLockToTarget';
import { InputAxisOwnerContext } from '../../../src/react/input/InputAxisOwnerContext';
import { InputController, type InputControllerProps } from '../../../src/react/input/InputController';
import { Klipp } from '../../../src/react/Klipp';
import { VirtualCamera } from '../../../src/react/VirtualCamera';

/** Points the Canvas events at `element`, as its `eventSource` does. */
function EventSource({ element }: { element: HTMLElement }) {
  const set = useThree((state) => state.set);
  useLayoutEffect(() => set((state) => ({ events: { ...state.events, connected: element } })), [set, element]);
  return null;
}

function DomElementReader({ onRead }: { onRead: (el: HTMLElement) => void }) {
  onRead(useThree((state) => state.gl.domElement));
  return null;
}

function owner(axes: Record<string, InputAxis>): { current: InputAxisOwner | null } {
  return { current: { inputAxes: axes } };
}

describe('InputController (React wrapper)', () => {
  it('resolves axis names on the target, over any owner context, and follows name changes', async () => {
    const pan = new InputAxis();
    const tilt = new InputAxis();
    const radial = new InputAxis();
    let controller: InputControllerDom | null = null;
    const scene = (y: string) => (
      <Klipp>
        <VirtualCamera name="a" priority={10}>
          <InputAxisOwnerContext.Provider value={{ inputAxes: { pan: new InputAxis(), tilt: new InputAxis() } }}>
            <InputController
              ref={(c) => {
                controller = c;
              }}
              target={owner({ pan, tilt, radial })}
              mouseButtons={{ left: null, right: { axes: { x: 'pan', y } }, middle: null }}
            />
          </InputAxisOwnerContext.Provider>
        </VirtualCamera>
      </Klipp>
    );

    const renderer = await create(scene('tilt'));
    await renderer.advanceFrames(1, 0.05);
    expect(controller!.config.mouseButtons?.right?.axes).toEqual({ x: pan, y: tilt });
    expect(controller!.config.mouseButtons?.left).toBeNull();

    await renderer.update(scene('radial'));
    await renderer.advanceFrames(1, 0.05);
    expect(controller!.config.mouseButtons?.right?.axes.y).toBe(radial);
  });

  it('resolves axis names in modifiers, keeping the buttons a key leaves out', async () => {
    const pan = new InputAxis();
    const tilt = new InputAxis();
    let controller: InputControllerDom | null = null;

    const renderer = await create(
      <Klipp>
        <VirtualCamera name="a" priority={10}>
          <InputController
            ref={(c) => {
              controller = c;
            }}
            target={{ inputAxes: { pan, tilt } }}
            mouseButtons={{ left: { axes: { x: 'tilt' } } }}
            modifiers={{ shift: { left: { axes: { x: 'pan', y: 'tilt' } }, right: null } }}
          />
        </VirtualCamera>
      </Klipp>,
    );
    await renderer.advanceFrames(1, 0.05);

    const shift = controller!.config.modifiers?.shift;
    expect(shift?.left?.axes).toEqual({ x: pan, y: tilt });
    expect(shift?.right).toBeNull();
    expect(shift?.middle).toBeUndefined();
    expect(controller!.config.modifiers?.ctrl).toBeUndefined();
  });

  it('takes the target as an instance as well as a ref', async () => {
    const pan = new InputAxis();
    const tilt = new InputAxis();
    let controller: InputControllerDom | null = null;

    const renderer = await create(
      <Klipp>
        <VirtualCamera name="a" priority={10}>
          <InputController
            ref={(c) => {
              controller = c;
            }}
            target={{ inputAxes: { pan, tilt } }}
            mouseButtons={{ left: null, right: { axes: { x: 'pan', y: 'tilt' } }, middle: null }}
          />
        </VirtualCamera>
      </Klipp>,
    );
    await renderer.advanceFrames(1, 0.05);

    expect(controller!.config.mouseButtons?.right?.axes).toEqual({ x: pan, y: tilt });
  });

  it('with no target prop, resolves inputAxes from the nearest InputAxisOwnerContext instead', async () => {
    const pan = new InputAxis();
    const tilt = new InputAxis();
    let controller: InputControllerDom | null = null;

    const scene = (
      <Klipp>
        <VirtualCamera name="a" priority={10}>
          <InputAxisOwnerContext.Provider value={{ inputAxes: { pan, tilt } }}>
            <InputController
              ref={(c) => {
                controller = c;
              }}
              mouseButtons={{ left: null, right: { axes: { x: 'pan', y: 'tilt' } }, middle: null }}
            />
          </InputAxisOwnerContext.Provider>
        </VirtualCamera>
      </Klipp>
    );

    const renderer = await create(scene);
    await renderer.advanceFrames(1, 0.05);

    expect(controller!.config.mouseButtons?.right?.axes.x).toBe(pan);
    expect(controller!.config.mouseButtons?.right?.axes.y).toBe(tilt);
  });

  it('resolves a source that names only one axis', async () => {
    const pan = new InputAxis();
    let controller: InputControllerDom | null = null;

    const renderer = await create(
      <Klipp>
        <VirtualCamera name="a" priority={10}>
          <InputController
            ref={(c) => {
              controller = c;
            }}
            target={owner({ pan, tilt: new InputAxis() })}
            mouseButtons={{ right: { axes: { x: 'pan' } } }}
          />
        </VirtualCamera>
      </Klipp>,
    );
    await renderer.advanceFrames(1, 0.05);

    expect(controller!.config.mouseButtons?.right?.axes).toEqual({ x: pan, y: undefined });
  });

  it('a source with no axis name of that kind on the target resolves to null, with a dev warning', async () => {
    const target = owner({ pan: new InputAxis(), tilt: new InputAxis() });
    let controller: InputControllerDom | null = null;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const scene = (
      <Klipp>
        <VirtualCamera name="a" priority={10}>
          <InputController
            ref={(c) => {
              controller = c;
            }}
            target={target}
            mouseButtons={{ left: null, right: { axes: { x: 'pan', y: 'nonexistent' } }, middle: null }}
          />
        </VirtualCamera>
      </Klipp>
    );

    const renderer = await create(scene);
    await renderer.advanceFrames(1, 0.05);

    expect(controller!.config.mouseButtons?.right).toBeNull();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('nonexistent'));
  });

  it("resolves a source's zoomAxis by name, and keeps the source without it when the name is missing", async () => {
    const pan = new InputAxis();
    const zoom = new InputAxis();
    let controller: InputControllerDom | null = null;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const scene = (zoomAxis: string) => (
      <Klipp>
        <VirtualCamera name="a" priority={10}>
          <InputController
            ref={(c) => {
              controller = c;
            }}
            target={owner({ pan, zoom })}
            mouseButtons={{ right: { axes: { x: 'pan' }, zoomAxis } }}
          />
        </VirtualCamera>
      </Klipp>
    );

    const renderer = await create(scene('zoom'));
    await renderer.advanceFrames(1, 0.05);
    expect(controller!.config.mouseButtons?.right?.zoomAxis).toBe(zoom);

    await renderer.update(scene('nonexistent'));
    await renderer.advanceFrames(1, 0.05);
    expect(controller!.config.mouseButtons?.right).toMatchObject({ axes: { x: pan }, zoomAxis: undefined });
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('nonexistent'));
  });

  it('disconnects when unmounted', async () => {
    let controller: InputControllerDom | null = null;
    const scene = (mounted: boolean) => (
      <Klipp>
        <VirtualCamera name="a" priority={10}>
          {mounted && (
            <InputController
              ref={(c) => {
                if (c) controller = c;
              }}
              target={owner({ pan: new InputAxis(), tilt: new InputAxis() })}
              mouseButtons={{ left: { axes: { x: 'pan', y: 'tilt' } }, right: null, middle: null }}
            />
          )}
        </VirtualCamera>
      </Klipp>
    );

    const renderer = await create(scene(true));
    await renderer.advanceFrames(1, 0.05);
    const disconnect = vi.spyOn(controller!, 'disconnect');

    await renderer.update(scene(false));

    expect(disconnect).toHaveBeenCalled();
  });

  it('listens on domElement when given, else on the Canvas eventSource, else on the canvas', async () => {
    let controller: InputControllerDom | null = null;
    let canvas: HTMLElement | undefined;
    const own = document.createElement('div');
    const source = document.createElement('div');
    const scene = (domElement?: HTMLElement, eventSource?: HTMLElement) => (
      <Klipp>
        <DomElementReader onRead={(el) => (canvas = el)} />
        {eventSource && <EventSource element={eventSource} />}
        <VirtualCamera name="a" priority={10}>
          <InputController
            ref={(c) => {
              if (c) controller = c;
            }}
            domElement={domElement}
            target={owner({ pan: new InputAxis() })}
            mouseButtons={{ left: { axes: { x: 'pan' } }, right: null, middle: null }}
          />
        </VirtualCamera>
      </Klipp>
    );

    const renderer = await create(scene());
    await renderer.advanceFrames(1, 0.05);
    const connect = vi.spyOn(controller!, 'connect');
    await renderer.update(scene(own));
    expect(connect).toHaveBeenLastCalledWith(own, expect.any(Function));

    await renderer.update(scene());
    expect(connect).toHaveBeenLastCalledWith(canvas, expect.any(Function));

    await renderer.update(scene(undefined, source));
    expect(connect).toHaveBeenLastCalledWith(source, expect.any(Function));

    const wrapper = document.createElement('div');
    wrapper.appendChild(document.createElement('div')).appendChild(canvas!);
    await renderer.update(scene(undefined, wrapper));
    expect(connect).toHaveBeenLastCalledWith(canvas, expect.any(Function));
  });

  it('connects once its camera has blendThreshold of the shot, by default once the blend into it finishes', async () => {
    const connectsAt = async (blendThreshold?: number) => {
      let controller: InputControllerDom | null = null;
      const scene = (priority: number) => (
        <Klipp>
          <VirtualCamera name="orbital" priority={priority}>
            <InputController
              ref={(c) => {
                controller = c;
              }}
              target={owner({ pan: new InputAxis(), tilt: new InputAxis() })}
              blendThreshold={blendThreshold}
              mouseButtons={{ left: { axes: { x: 'pan', y: 'tilt' } }, right: null, middle: null }}
            />
          </VirtualCamera>
          <VirtualCamera name="other" priority={5}>
            <HardLockToTarget target={[0, 0, 0]} />
          </VirtualCamera>
        </Klipp>
      );
      const renderer = await create(scene(1));
      await renderer.advanceFrames(1, 0.05);
      const connect = vi.spyOn(controller!, 'connect');

      await renderer.update(scene(10)); // a 2 s blend into it starts
      await renderer.advanceFrames(1, 0.5);
      const midBlend = connect.mock.calls.length;
      await renderer.advanceFrames(1, 2);
      return [midBlend, connect.mock.calls.length];
    };

    expect(await connectsAt()).toEqual([0, 1]);
    expect(await connectsAt(0)).toEqual([1, 1]);
    expect(await connectsAt(0.1)).toEqual([1, 1]);
    expect(await connectsAt(0.5)).toEqual([0, 1]);
  });

  it('keeps options set through its ref when it renders again, until their props change', async () => {
    const ref = createRef<InputControllerDom>();
    const scene = (lockTouchAxis: boolean) => (
      <Klipp>
        <VirtualCamera name="a">
          <InputController ref={ref} enabled lockTouchAxis={lockTouchAxis} />
        </VirtualCamera>
      </Klipp>
    );

    const renderer = await create(scene(false));
    const controller = ref.current!;
    controller.enabled = false;
    controller.inputSystem.lockTouchAxis = true;
    await renderer.update(scene(false));
    expect(controller.enabled).toBe(false);
    expect(controller.inputSystem.lockTouchAxis).toBe(true);

    controller.inputSystem.lockTouchAxis = false;
    await renderer.update(scene(true));
    expect(controller.inputSystem.lockTouchAxis).toBe(true);
  });

  it('passes its options to the controller and its InputSystem, enabled by default', async () => {
    let controller: InputControllerDom | null = null;
    const area = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 };
    const scene = (enabled?: boolean) => (
      <Klipp>
        <VirtualCamera name="a" priority={10}>
          <InputController
            ref={(c) => {
              controller = c;
            }}
            target={owner({ pan: new InputAxis(), tilt: new InputAxis() })}
            mouseButtons={{ left: { axes: { x: 'pan', y: 'tilt' } }, right: null, middle: null }}
            suppressContextMenu
            interactiveArea={area}
            lockTouchAxis
            pointerLock
            enabled={enabled}
          />
        </VirtualCamera>
      </Klipp>
    );

    const renderer = await create(scene());
    await renderer.advanceFrames(1, 0.05);
    expect(controller!.enabled).toBe(true);
    expect(controller!.inputSystem).toMatchObject({
      suppressContextMenu: true,
      interactiveArea: area,
      lockTouchAxis: true,
      pointerLock: true,
    });

    await renderer.update(scene(false));
    expect(controller!.enabled).toBe(false);
  });

  const look = { left: { axes: { x: 'pan' } } };
  it.each([
    ['it unmounts', null],
    ['its mapping goes', {}],
    ['its target changes', { mouseButtons: look, target: owner({ pan: new InputAxis() }) }],
  ])('lets go of the axes when %s during a drag', async (_, next) => {
    const pan = new InputAxis();
    const target = owner({ pan });
    let domElement: HTMLElement | undefined;
    const scene = (props: InputControllerProps | null) => (
      <Klipp>
        <DomElementReader onRead={(el) => (domElement = el)} />
        <VirtualCamera name="a" priority={10}>
          {props && <InputController target={target} {...props} />}
        </VirtualCamera>
      </Klipp>
    );

    const renderer = await create(scene({ mouseButtons: look }));
    await renderer.advanceFrames(1, 0.05);
    const pointer = (type: string, x: number) =>
      domElement!.dispatchEvent(
        new PointerEvent(type, { pointerId: 1, clientX: x, buttons: 1, bubbles: true, pointerType: 'mouse' }),
      );
    pointer('pointerdown', 0);
    pointer('pointermove', 20);
    await renderer.advanceFrames(1, 0.05);
    expect(pan.held).toBe(true);

    await renderer.update(scene(next));
    await renderer.advanceFrames(1, 0.05);
    expect(pan.held).toBe(false);
  });

  it('enabled=false does not affect connect/disconnect - InputSystem still listens, drained deltas just never reach the axes', async () => {
    const pan = new InputAxis();
    const tilt = new InputAxis();
    const target = owner({ pan, tilt });
    let controller: InputControllerDom | null = null;
    let domElement: HTMLElement | undefined;

    const scene = (
      <Klipp>
        <DomElementReader onRead={(el) => (domElement = el)} />
        <VirtualCamera name="a" priority={10}>
          <InputController
            ref={(c) => {
              controller = c;
            }}
            target={target}
            mouseButtons={{ left: { axes: { x: 'pan', y: 'tilt' } }, right: null, middle: null }}
            enabled={false}
          />
        </VirtualCamera>
      </Klipp>
    );

    const renderer = await create(scene);
    await renderer.advanceFrames(1, 0.05);

    const el = domElement!;
    el.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 1,
        clientX: 0,
        clientY: 0,
        buttons: 1,
        bubbles: true,
        pointerType: 'mouse',
      }),
    );
    el.dispatchEvent(
      new PointerEvent('pointermove', {
        pointerId: 1,
        clientX: 20,
        clientY: 0,
        buttons: 1,
        bubbles: true,
        pointerType: 'mouse',
      }),
    );
    await renderer.advanceFrames(1, 0.05);

    // proves InputSystem actually received/buffered the event (connect() ran) - if it hadn't connected
    // at all, input would show 0 too, same as pan.value, and this test wouldn't tell them apart
    expect(controller!.input.leftDx).toBeCloseTo(20, 5);
    expect(pan.value).toBe(0); // ...but enabled=false kept it from ever reaching the axis
  });

  it("with no owner around it, drives the camera's own axes, even from before the Aim and across an Aim swap", async () => {
    let controller: InputControllerDom | null = null;
    let aim: PanTiltAimThree | null = null;
    const scene = (key: string) => (
      <Klipp>
        <VirtualCamera name="a" priority={10}>
          <InputController
            ref={(c) => {
              controller = c;
            }}
            mouseButtons={{ left: { axes: { x: 'pan', y: 'tilt' } }, right: null, middle: null }}
          />
          <PanTilt
            key={key}
            ref={(a) => {
              aim = a;
            }}
          />
        </VirtualCamera>
      </Klipp>
    );

    const renderer = await create(scene('first'));
    await renderer.advanceFrames(1, 0.05);
    expect(controller!.config.mouseButtons?.left?.axes).toEqual({ x: aim!.pan, y: aim!.tilt });

    const first = aim!;
    await renderer.update(scene('second'));
    await renderer.advanceFrames(1, 0.05);
    expect(aim).not.toBe(first);
    expect(controller!.config.mouseButtons?.left?.axes.x).toBe(aim!.pan);
  });

  it('resolves the single-axis sources by name too', async () => {
    const radial = new InputAxis();
    let controller: InputControllerDom | null = null;
    const renderer = await create(
      <Klipp>
        <VirtualCamera name="a" priority={10}>
          <InputController
            ref={(c) => {
              controller = c;
            }}
            target={owner({ radial })}
            wheel={{ axis: 'radial', gain: 0.01 }}
            wheelX={{ axis: 'radial', gain: 0.02 }}
            pinch={{ axis: 'radial', invert: true }}
            twist={{ axis: 'radial', gain: 0.5 }}
          />
        </VirtualCamera>
      </Klipp>,
    );
    await renderer.advanceFrames(1, 0.05);

    expect(controller!.config.wheel).toEqual({ axis: radial, gain: 0.01, invert: undefined });
    expect(controller!.config.pinch).toEqual({ axis: radial, gain: undefined, invert: true });
    expect(controller!.config.wheelX).toEqual({ axis: radial, gain: 0.02, invert: undefined });
    expect(controller!.config.twist).toEqual({ axis: radial, gain: 0.5, invert: undefined });
  });
});
