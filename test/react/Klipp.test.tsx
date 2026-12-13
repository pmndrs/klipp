import { useThree } from '@react-three/fiber';
import { create } from '@react-three/test-renderer';
import { renderHook } from '@testing-library/react';
import { useEffect, useRef } from 'react';
import { PerspectiveCamera } from 'three';
import type { Object3D } from 'three';
import { describe, expect, it, vi } from 'vitest';

import { BlendCurves } from '../../src/core/blend/BlendCurves';
import type { Obstacles } from '../../src/core/Obstacles';

import { KlippThree } from '../../src/three/KlippThree';
import { MeshObstaclesThree } from '../../src/three/obstacles/MeshObstaclesThree';

import { HardLockToTarget } from '../../src/react/body/HardLockToTarget';
import { Klipp } from '../../src/react/Klipp';
import { useKlipp } from '../../src/react/KlippContext';
import { VirtualCamera } from '../../src/react/VirtualCamera';
import { useVirtualCamera } from '../../src/react/VirtualCameraContext';

describe('Klipp / useKlipp', () => {
  it('throws when used outside a <Klipp> provider', () => {
    // no Canvas/renderer needed: this throws before touching anything r3f-specific
    expect(() => renderHook(() => useKlipp())).toThrow(/within a <Klipp> provider/);
  });

  it('provides one stable KlippThree per tree', async () => {
    const seen: KlippThree[] = [];
    let other: KlippThree | undefined;
    const scene = () => (
      <Klipp>
        <Reader onRead={(c) => seen.push(c)} />
      </Klipp>
    );

    const renderer = await create(scene());
    await renderer.update(scene());
    await create(
      <Klipp>
        <Reader onRead={(c) => (other = c)} />
      </Klipp>,
    );

    expect(seen[0]).toBeInstanceOf(KlippThree);
    expect(seen[1]).toBe(seen[0]);
    expect(other).not.toBe(seen[0]);
  });

  it('invalidates on every requestFrame', async () => {
    let core: KlippThree | undefined;
    let invalidate: ReturnType<typeof vi.spyOn> | undefined;
    function Scene() {
      const state = useThree();
      invalidate ??= vi.spyOn(state, 'invalidate');
      return (
        <Klipp>
          <Reader onRead={(c) => (core = c)} />
        </Klipp>
      );
    }

    await create(<Scene />);
    invalidate!.mockClear();
    core!.requestFrame();
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it('writes position and fov/near/far onto the r3f camera', async () => {
    let camera: PerspectiveCamera | undefined;
    function LensWriter() {
      const controller = useVirtualCamera();
      useEffect(
        () =>
          controller.setAim({
            update: (out) => {
              out.fov = 35;
              out.near = 1;
              out.far = 200;
            },
          }),
        [controller],
      );
      return null;
    }

    const renderer = await create(
      <Klipp>
        <CameraReader onRead={(c) => (camera = c)} />
        <VirtualCamera name="a" priority={10}>
          <HardLockToTarget target={[3, 4, 5]} />
          <LensWriter />
        </VirtualCamera>
      </Klipp>,
    );
    await renderer.advanceFrames(1, 0.1);

    expect(camera!.position.toArray()).toEqual([3, 4, 5]);
    expect([camera!.fov, camera!.near, camera!.far]).toEqual([35, 1, 200]);
  });

  it('sets viewOffset in canvas pixels (1280x800), skips it at zero and clears it when it returns to zero', async () => {
    let camera: PerspectiveCamera | undefined;
    function ViewOffsetWriter({ x, y }: { x: number; y: number }) {
      const controller = useVirtualCamera();
      useEffect(
        () =>
          controller.setAim({
            update: (out) => {
              out.viewOffset[0] = x;
              out.viewOffset[1] = y;
            },
          }),
        [controller, x, y],
      );
      return null;
    }
    const scene = (x: number, y: number) => (
      <Klipp>
        <CameraReader onRead={(c) => (camera = c)} />
        <VirtualCamera name="a" priority={10}>
          <ViewOffsetWriter x={x} y={y} />
        </VirtualCamera>
      </Klipp>
    );

    const renderer = await create(scene(0, 0));
    await renderer.advanceFrames(1, 0.1);
    expect(camera!.view).toBeNull();

    await renderer.update(scene(0.5, -0.3));
    await renderer.advanceFrames(1, 0.1);
    expect(camera!.view).toMatchObject({ enabled: true, offsetX: -320, offsetY: -120 });

    await renderer.update(scene(0, 0));
    await renderer.advanceFrames(1, 0.1);
    expect(camera!.view?.enabled).toBe(false);
  });

  it("takes the scene up from the camera's up, or from `up`, following both as they change", async () => {
    const camera = new PerspectiveCamera();
    camera.up.set(0, 0, 1);
    let klipp: KlippThree | undefined;
    const scene = (up?: [number, number, number]) => (
      <Klipp camera={camera} up={up}>
        <Reader onRead={(c) => (klipp = c)} />
      </Klipp>
    );

    const renderer = await create(scene());
    expect(klipp!.up).toEqual([0, 0, 1]);
    await renderer.update(scene([1, 0, 0]));
    expect(klipp!.up).toEqual([1, 0, 0]);
    camera.up.set(0, 1, 0);
    await renderer.update(scene());
    expect(klipp!.up).toEqual([0, 1, 0]);
  });

  it('passes insets and insetsDamping to the core, back to none once they are left out', async () => {
    let klipp: KlippThree | undefined;
    const scene = (insets?: { left: number }, insetsDamping?: number) => (
      <Klipp insets={insets} insetsDamping={insetsDamping}>
        <Reader onRead={(c) => (klipp = c)} />
      </Klipp>
    );

    const renderer = await create(scene({ left: 320 }, 0.5));
    expect(klipp!.insets).toEqual({ top: 0, right: 0, bottom: 0, left: 320 });
    expect(klipp!.insetsDamping).toBe(0.5);
    await renderer.update(scene());
    expect(klipp!.insets).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    expect(klipp!.insetsDamping).toBe(0);
  });

  it('passes obstacles to the core, back to none once they are left out', async () => {
    let klipp: KlippThree | undefined;
    const obstacles = new MeshObstaclesThree();
    const scene = (withObstacles: boolean) => (
      <Klipp obstacles={withObstacles ? obstacles : undefined}>
        <Reader onRead={(c) => (klipp = c)} />
      </Klipp>
    );

    const renderer = await create(scene(true));
    expect(klipp!.obstacles).toBe(obstacles);
    await renderer.update(scene(false));
    expect(klipp!.obstacles).toBeNull();
  });

  it('keeps fields set on the core when it renders again, until their props change', async () => {
    let klipp: KlippThree | undefined;
    const obstacles = new MeshObstaclesThree();
    const scene = (insetsDamping: number) => (
      <Klipp insets={{ left: 320 }} insetsDamping={insetsDamping} mode="enabled">
        <Reader onRead={(c) => (klipp = c)} />
      </Klipp>
    );

    const renderer = await create(scene(0.5));
    klipp!.mode = 'standby';
    klipp!.insetsDamping = 2;
    klipp!.setInsets({ left: 10 });
    klipp!.obstacles = obstacles;
    await renderer.update(scene(0.5));
    expect(klipp!.mode).toBe('standby');
    expect(klipp!.insetsDamping).toBe(2);
    expect(klipp!.insets.left).toBe(10);
    expect(klipp!.obstacles).toBe(obstacles);

    await renderer.update(scene(1));
    expect(klipp!.insetsDamping).toBe(1);
    expect(klipp!.mode).toBe('standby');
  });

  it('casts against and updates what an obstacles ref points to, once it is set', async () => {
    let klipp: KlippThree | undefined;
    let updates = 0;
    const ref: { current: Obstacles | null } = { current: null };
    await create(
      <Klipp obstacles={ref}>
        <Reader onRead={(c) => (klipp = c)} />
      </Klipp>,
    );
    expect(klipp!.obstacles!.cast([0, 0, 0], [0, 0, 1], 0)).toBe(1);
    expect(klipp!.obstacles!.blocks?.([0, 0, 0], [0, 0, 1], 0)).toBe(false);

    ref.current = { cast: () => 0.3, update: () => void updates++ };
    klipp!.obstacles!.update?.();
    expect(klipp!.obstacles!.cast([0, 0, 0], [0, 0, 1], 0)).toBe(0.3);
    expect(klipp!.obstacles!.blocks?.([0, 0, 0], [0, 0, 1], 0)).toBe(true);
    expect(updates).toBe(1);
  });

  it('drives an externally-supplied `camera` prop instead of the default r3f camera', async () => {
    const externalCamera = new PerspectiveCamera();
    let defaultCamera: PerspectiveCamera | undefined;

    function DefaultCameraReader() {
      defaultCamera = useThree((state) => state.camera as PerspectiveCamera);
      return null;
    }

    function Scene() {
      const targetRef = useRef<Object3D>(null);
      return (
        <Klipp camera={externalCamera}>
          <DefaultCameraReader />
          <object3D ref={targetRef} position={[3, 4, 5]} />
          <VirtualCamera name="a" priority={10}>
            <HardLockToTarget target={targetRef} />
          </VirtualCamera>
        </Klipp>
      );
    }

    const renderer = await create(<Scene />);
    await renderer.advanceFrames(1, 0.1);

    expect(externalCamera.position.x).toBeCloseTo(3, 10);
    expect(externalCamera.position.y).toBeCloseTo(4, 10);
    expect(externalCamera.position.z).toBeCloseTo(5, 10);
    expect(defaultCamera!.position.equals(externalCamera.position)).toBe(false);
  });

  it("preserves fov/near/far already configured on the camera before mount, when nothing ever writes them (real bug: they got silently reset to createCameraState()'s generic defaults)", async () => {
    const externalCamera = new PerspectiveCamera(75, 1, 1, 5000);

    const renderer = await create(
      <Klipp camera={externalCamera}>
        <VirtualCamera name="a" priority={10}>
          <HardLockToTarget target={[0, 0, 0]} />
        </VirtualCamera>
      </Klipp>,
    );
    await renderer.advanceFrames(1, 0.1);

    expect(externalCamera.fov).toBe(75);
    expect(externalCamera.near).toBe(1);
    expect(externalCamera.far).toBe(5000);
  });

  it("a NEW <Klipp> mounted later (e.g. switching demo scenes under one <Canvas>) starts from the camera's ORIGINAL pristine config, not wherever a PREVIOUS <Klipp> using the same camera last left it (real bug: switching scenes carried position over)", async () => {
    let camera: PerspectiveCamera | undefined;
    function SceneA() {
      return (
        <>
          <CameraReader onRead={(c) => (camera = c)} />
          <Klipp>
            <VirtualCamera name="a" priority={10}>
              <HardLockToTarget target={[10, 20, 30]} />
            </VirtualCamera>
          </Klipp>
        </>
      );
    }
    function SceneB() {
      return (
        <>
          <CameraReader onRead={(c) => (camera = c)} />
          <Klipp>
            <VirtualCamera name="b" priority={10} />
          </Klipp>
        </>
      );
    }

    const renderer = await create(<SceneA />);
    const pristinePosition = camera!.position.clone();

    await renderer.advanceFrames(1, 0.1);
    expect(camera!.position.equals(pristinePosition)).toBe(false); // SceneA's HardLockToTarget moved it

    await renderer.update(<SceneB />);
    await renderer.advanceFrames(1, 0.1);

    // SceneB has no Body - if it inherited SceneA's leftover position, this would still read (10,20,30)
    expect(camera!.position.equals(pristinePosition)).toBe(true);
  });

  it('clamps a large dt under frameloop="demand" only, so a blend animates after an idle gap', async () => {
    const tickDt = async (frameloop: 'always' | 'demand') => {
      let core: KlippThree | undefined;
      const renderer = await create(
        <Klipp>
          <Reader onRead={(c) => (core = c)} />
          <VirtualCamera name="a" priority={10} />
        </Klipp>,
        { frameloop },
      );
      const update = vi.spyOn(core!, 'update');
      await renderer.advanceFrames(1, 2);
      return update.mock.calls[0][0];
    };

    expect(await tickDt('demand')).toBeLessThan(1 / 29);
    expect(await tickDt('always')).toBe(2);
  });

  it('under frameloop="demand", keeps the full dt of a frame the last update asked for', async () => {
    let core: KlippThree | undefined;
    const renderer = await create(
      <Klipp>
        <Reader onRead={(c) => (core = c)} />
        <VirtualCamera name="a" priority={10} />
      </Klipp>,
      { frameloop: 'demand' },
    );
    // A frame with nothing moving, so the next one starts idle however the mount's frames ended.
    const update = vi.spyOn(core!, 'update').mockReturnValue(false);
    await renderer.advanceFrames(1, 0.05);
    update.mockClear().mockReturnValue(true);
    await renderer.advanceFrames(2, 0.05);
    expect(update.mock.calls.map(([dt]) => dt)).toEqual([1 / 30, 0.05]);
  });

  describe('mode', () => {
    it('"disabled": nothing runs - the real camera stays untouched, Klipp never ticks', async () => {
      let core: KlippThree | undefined;
      let camera: PerspectiveCamera | undefined;

      function Scene() {
        const ref = useRef<Object3D>(null);
        camera = useThree((state) => state.camera as PerspectiveCamera);
        return (
          <Klipp mode="disabled">
            <Reader onRead={(c) => (core = c)} />
            <object3D ref={ref} position={[3, 4, 5]} />
            <VirtualCamera name="a" priority={10}>
              <HardLockToTarget target={ref} />
            </VirtualCamera>
          </Klipp>
        );
      }

      const renderer = await create(<Scene />);
      const cameraBefore = camera!.position.clone();
      await renderer.advanceFrames(3, 0.1);

      expect(camera!.position.equals(cameraBefore)).toBe(true);
      expect(core!.liveCameraName).toBeNull(); // tick() never ran, so arbitration never even settled
    });

    it('"standby": Klipp keeps ticking (stays warm) but the real camera is left untouched', async () => {
      let core: KlippThree | undefined;
      let camera: PerspectiveCamera | undefined;

      function Scene() {
        const ref = useRef<Object3D>(null);
        camera = useThree((state) => state.camera as PerspectiveCamera);
        return (
          <Klipp mode="standby">
            <Reader onRead={(c) => (core = c)} />
            <object3D ref={ref} position={[3, 4, 5]} />
            <VirtualCamera name="a" priority={10}>
              <HardLockToTarget target={ref} />
            </VirtualCamera>
          </Klipp>
        );
      }

      const renderer = await create(<Scene />);
      const cameraBefore = camera!.position.clone();
      await renderer.advanceFrames(1, 0.1);

      // internal state is warm - the winning candidate settled, activeCameraState reflects the real target
      expect(core!.liveCameraName).toBe('a');
      expect(core!.activeCameraState!.position[0]).toBeCloseTo(3, 10);
      // ...but the actual r3f camera never got written to
      expect(camera!.position.equals(cameraBefore)).toBe(true);
    });

    it('"standby": still requests frames while a blend is in flight, so it actually stays warm under frameloop="demand" (real bug: it went idle instead)', async () => {
      let core: KlippThree | undefined;
      let invalidateSpy: ReturnType<typeof vi.spyOn> | undefined;

      function Scene({ bPriority }: { bPriority: number }) {
        const state = useThree();
        invalidateSpy = vi.spyOn(state, 'invalidate');
        return (
          <Klipp mode="standby">
            <Reader onRead={(c) => (core = c)} />
            <VirtualCamera name="a" priority={10}>
              <HardLockToTarget target={[0, 0, 0]} />
            </VirtualCamera>
            <VirtualCamera name="b" priority={bPriority}>
              <HardLockToTarget target={[10, 0, 0]} />
            </VirtualCamera>
          </Klipp>
        );
      }

      const renderer = await create(<Scene bPriority={5} />);
      await renderer.advanceFrames(1, 0.1); // 'a' first-ever: snaps live instantly, no blend

      await renderer.update(<Scene bPriority={30} />); // 'b' wins - blend into it starts (default 2s)
      invalidateSpy!.mockClear();
      await renderer.advanceFrames(1, 0.1); // mid-blend

      expect(core!.isBlending).toBe(true); // sanity: genuinely still blending
      expect(invalidateSpy).toHaveBeenCalled();
    });
  });

  describe('no active camera', () => {
    it("leaves the real camera alone until a VirtualCamera goes live (real bug: it snapped to tick()'s default CameraState on frame 1)", async () => {
      let camera: PerspectiveCamera | undefined;
      const scene = (active: boolean) => (
        <Klipp>
          <CameraReader onRead={(c) => (camera = c)} />
          <VirtualCamera name="a" priority={10} active={active}>
            <HardLockToTarget target={[3, 4, 5]} />
          </VirtualCamera>
        </Klipp>
      );

      const renderer = await create(scene(false));
      camera!.position.set(1, 2, 3);
      await renderer.advanceFrames(3, 0.1);
      expect(camera!.position.toArray()).toEqual([1, 2, 3]);

      await renderer.update(scene(true));
      await renderer.advanceFrames(1, 0.1);
      expect(camera!.position.toArray()).toEqual([3, 4, 5]);
    });

    it('a live camera swapping out for a higher-priority one in the same update keeps writing/blending, not frozen forever (real bug: liveCameraName briefly null from the forget(), indistinguishable from "never activated")', async () => {
      let camera: PerspectiveCamera | undefined;

      function Scene({ activeName }: { activeName: 'a' | 'b' }) {
        camera = useThree((state) => state.camera as PerspectiveCamera);
        return (
          <Klipp defaultBlend={{ curve: BlendCurves.linear, time: 1 }}>
            <VirtualCamera name="a" priority={10} active={activeName === 'a'}>
              <HardLockToTarget target={[0, 0, 0]} />
            </VirtualCamera>
            <VirtualCamera name="b" priority={20} active={activeName === 'b'}>
              <HardLockToTarget target={[10, 0, 0]} />
            </VirtualCamera>
          </Klipp>
        );
      }

      const renderer = await create(<Scene activeName="a" />);
      await renderer.advanceFrames(1, 0.1);
      expect(camera!.position.x).toBeCloseTo(0, 10); // 'a' live

      // 'a' unmounts (forgetting it as liveName) and 'b' mounts as the new winner, same commit - same
      // pattern as two <VirtualCamera>s trading places via an `active` prop flip
      await renderer.update(<Scene activeName="b" />);
      await renderer.advanceFrames(1, 0.1);

      expect(camera!.position.x).toBeGreaterThan(0); // must have actually started blending toward 'b'
    });
  });
});

it('passes defaultBlend and customBlends changes after mount to the core', async () => {
  let core: KlippThree | undefined;
  const scene = (time: number, to: string) => (
    <Klipp
      defaultBlend={{ curve: BlendCurves.linear, time }}
      customBlends={[{ from: 'a', to, blend: { curve: BlendCurves.cut, time: 0 } }]}>
      <Reader onRead={(c) => (core = c)} />
    </Klipp>
  );

  const renderer = await create(scene(1, 'b'));
  await renderer.update(scene(5, 'c'));

  expect(core!.defaultBlend).toEqual({ curve: BlendCurves.linear, time: 5 });
  expect(core!.customBlends).toEqual([{ from: 'a', to: 'c', blend: { curve: BlendCurves.cut, time: 0 } }]);
});

function Reader({ onRead }: { onRead: (core: KlippThree) => void }) {
  onRead(useKlipp());
  return null;
}

function CameraReader({ onRead }: { onRead: (camera: PerspectiveCamera) => void }) {
  onRead(useThree((state) => state.camera as PerspectiveCamera));
  return null;
}
