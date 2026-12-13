import { useThree } from '@react-three/fiber';
import { create } from '@react-three/test-renderer';
import { createRef, type ReactNode } from 'react';
import { Object3D } from 'three';
import { describe, expect, it } from 'vitest';

import type { VirtualCamera } from '../../../src/core/VirtualCamera';

import { OrbitFollowHelperThree } from '../../../src/three/body/OrbitFollowHelperThree';
import type { KlippControlsThree } from '../../../src/three/controls/KlippControlsThree';
import type { KlippThree } from '../../../src/three/KlippThree';

import { KlippControls, type KlippControlsProps } from '../../../src/react/controls/KlippControls';
import { Klipp } from '../../../src/react/Klipp';
import { useKlipp } from '../../../src/react/KlippContext';
import { useVirtualCamera } from '../../../src/react/VirtualCameraContext';

function SceneReader({ onRead }: { onRead: (core: KlippThree, element: HTMLElement) => void }) {
  onRead(
    useKlipp(),
    useThree((state) => state.gl.domElement),
  );
  return null;
}

function CameraReader({ onRead }: { onRead: (camera: VirtualCamera) => void }) {
  onRead(useVirtualCamera());
  return null;
}

async function mount(props: Partial<KlippControlsProps>, children?: ReactNode) {
  const ref = createRef<KlippControlsThree>();
  let core: KlippThree | undefined;
  let element: HTMLElement | undefined;
  const scene = (next: Partial<KlippControlsProps>) => (
    <Klipp>
      <SceneReader onRead={(c, e) => ((core = c), (element = e))} />
      <KlippControls name="orbit" priority={10} ref={ref} {...next}>
        {children}
      </KlippControls>
    </Klipp>
  );
  const renderer = await create(scene(props));
  await renderer.advanceFrames(1, 0.05);
  return {
    renderer,
    controls: ref.current!,
    get core() {
      return core!;
    },
    get element() {
      return element!;
    },
    update: (next: Partial<KlippControlsProps>) => renderer.update(scene(next)),
  };
}

describe('KlippControls', () => {
  it('registers a camera that orbits its target at `distance`', async () => {
    const target = new Object3D();
    target.position.set(3, 0, 0);
    target.updateMatrixWorld();
    const mounted = await mount({ target, distance: 5 });
    const { position } = mounted.core.activeCameraState!;
    expect(position[0]).toBeCloseTo(3, 9);
    expect(position[2]).toBeCloseTo(5, 9);
  });

  it('passes every prop to the same camera, on mount and when props change', async () => {
    const mounted = await mount({
      distance: 4,
      minDistance: 1,
      orbit: { damping: 0.5 },
      zoom: { damping: 0.3 },
      pan: { damping: 0.2 },
      panBounds: [-1, -1, -1, 1, 1, 1],
      panSlowingDistance: 0.5,
      infinityDolly: true,
      panLock: { y: true },
    });
    const { controls } = mounted;
    expect(controls).toMatchObject({
      distance: 4,
      minDistance: 1,
      maxDistance: Infinity,
      panSlowingDistance: 0.5,
      infinityDolly: true,
    });
    expect(controls.panBounds).toEqual([-1, -1, -1, 1, 1, 1]);
    expect(controls.panLock).toEqual({ y: true });
    expect(controls.orbit.damping).toBe(0.5);
    expect(controls.zoom.damping).toBe(0.3);
    expect([controls.panX.damping, controls.panY.damping]).toEqual([0.2, 0.2]);

    const target = new Object3D();
    await mounted.update({
      target,
      distance: 8,
      maxDistance: 20,
      orbit: { bindingMode: 'lockToTarget', targetOffset: [0, 1, 0] },
      horizontal: { center: 45 },
    });
    expect(mounted.controls).toBe(controls);
    expect(controls).toMatchObject({
      target,
      distance: 8,
      minDistance: 0,
      maxDistance: 20,
      panSlowingDistance: 0,
      infinityDolly: false,
    });
    expect(controls.panBounds).toBeNull();
    expect(controls.panLock).toEqual({});
    expect(controls.orbit).toMatchObject({ damping: 0, bindingMode: 'lockToTarget', targetOffset: [0, 1, 0] });
    expect(controls.horizontal.center).toBe(45);
    expect(controls.zoom.damping).toBe(0);
  });

  it('keeps fields set through its ref when it renders again, until their props change', async () => {
    const target = new Object3D();
    const props = () => ({ target, distance: 8, orbit: { damping: 0.5 }, horizontal: { damping: 0.2 } });
    const mounted = await mount(props());
    const { controls } = mounted;
    controls.distance = 20;
    controls.orbit.damping = 2;
    controls.horizontal.damping = 3;
    controls.standbyUpdate = 'never';
    await mounted.update(props());
    expect(controls.distance).toBe(20);
    expect(controls.orbit.damping).toBe(2);
    expect(controls.horizontal.damping).toBe(3);
    expect(controls.standbyUpdate).toBe('never');

    await mounted.update({ ...props(), distance: 5, orbit: { damping: 0.1 } });
    expect(controls.distance).toBe(5);
    expect(controls.orbit.damping).toBe(0.1);
    expect(controls.horizontal.damping).toBe(3);
  });

  it('is the camera its children add pieces to', async () => {
    let camera: VirtualCamera | undefined;
    const mounted = await mount({}, <CameraReader onRead={(c) => (camera = c)} />);
    expect(camera).toBe(mounted.controls);
  });

  it('zooms with the wheel by default, and not once `wheel` is null', async () => {
    const mounted = await mount({});
    const { controls, element, renderer } = mounted;
    element.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true }));
    await renderer.advanceFrames(1, 0.05);
    expect(controls.zoom.value).toBeCloseTo(0.1, 9);

    await mounted.update({ wheel: null });
    await renderer.advanceFrames(1, 0.05);
    element.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true }));
    await renderer.advanceFrames(1, 0.05);
    expect(controls.zoom.value).toBeCloseTo(0.1, 9);
  });

  it('keeps the right-click menu off for panning, unless suppressContextMenu is false', async () => {
    const mounted = await mount({});
    const menu = () => new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    const first = menu();
    mounted.element.dispatchEvent(first);
    expect(first.defaultPrevented).toBe(true);

    await mounted.update({ suppressContextMenu: false });
    const second = menu();
    mounted.element.dispatchEvent(second);
    expect(second.defaultPrevented).toBe(false);
  });

  it('draws the orbit with `debug`', async () => {
    const mounted = await mount({ debug: true });
    const helper = mounted.renderer.scene.findAll((node) => node.instance instanceof OrbitFollowHelperThree);
    expect(helper).toHaveLength(1);
  });
});

describe('KlippControls.Events', () => {
  it('calls its callbacks for the events of its KlippControls', async () => {
    const calls: string[] = [];
    const mounted = await mount(
      {},
      <KlippControls.Events
        onControlStart={() => calls.push('controlStart')}
        onControlEnd={() => calls.push('controlEnd')}
        onWake={() => calls.push('wake')}
        onRest={() => calls.push('rest')}
      />,
    );
    mounted.controls.horizontal.setValue(40);
    await mounted.renderer.advanceFrames(2, 0.05);
    expect(calls).toEqual(['wake', 'rest']);
  });

  it('throws outside a <KlippControls>', async () => {
    await expect(create(<Klipp>{<KlippControls.Events />}</Klipp>)).rejects.toThrow(
      /must be used within a <KlippControls>/,
    );
  });
});
