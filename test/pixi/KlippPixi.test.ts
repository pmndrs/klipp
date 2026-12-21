import { Camera3D, Container3D, Matrix4, Vector3, type Camera3DOptions } from '@pixi/3d';
import { describe, expect, it, vi } from 'vitest';

import * as targetPose from '../../src/core/targetPose';
import { HardLookAtAim } from '../../src/core/aim/HardLookAtAim';
import { RotationComposerAim } from '../../src/core/aim/RotationComposerAim';
import { BlendCurves } from '../../src/core/blend/BlendCurves';
import { FollowBody } from '../../src/core/body/FollowBody';
import { HardLockToTargetBody } from '../../src/core/body/HardLockToTargetBody';
import { PositionComposerBody } from '../../src/core/body/PositionComposerBody';
import { LensExtension } from '../../src/core/extension/LensExtension';
import { VirtualCamera } from '../../src/core/VirtualCamera';
import type { VirtualCameraOptions } from '../../src/core/VirtualCameraBase';

import { KlippPixi } from '../../src/pixi/KlippPixi';

function addCamera(klipp: KlippPixi, name: string, options?: VirtualCameraOptions): VirtualCamera {
  const camera = new VirtualCamera(name, options);
  klipp.add(camera);
  return camera;
}

function poseAt(x: number, y: number, z: number) {
  const pose = targetPose.create();
  pose.position = [x, y, z];
  return pose;
}

function scene() {
  const camera = new Camera3D();
  const klipp = new KlippPixi(camera, { defaultBlend: { curve: BlendCurves.linear, time: 1 } });
  const left = addCamera(klipp, 'left', { priority: 10 });
  left.body = new HardLockToTargetBody(poseAt(-10, 0, 0));
  const right = addCamera(klipp, 'right', { priority: 0 });
  right.body = new HardLockToTargetBody(poseAt(10, 0, 0));
  return { camera, klipp, left, right };
}

describe('KlippPixi', () => {
  it('drives the camera from the winning shot, lens included, and blends to a new winner', () => {
    const { camera, klipp, right } = scene();
    right.addExtension(new LensExtension({ fov: 30 }));
    klipp.update(0.1);
    expect(camera.position.x).toBe(-10);

    right.priority = 20;
    klipp.update(0.5);
    expect(camera.position.x).toBeCloseTo(0, 5);
    klipp.update(0.5);
    expect(camera.position.x).toBe(10);
    expect(camera.fov).toBe(30);
  });

  it("starts new virtual cameras from the camera's pose and lens", () => {
    const camera = new Camera3D({ position: { x: 1, y: 2, z: 3 }, fov: 35, near: 0.5, far: 200 });
    const { state } = addCamera(new KlippPixi(camera), 'a');
    expect(state).toMatchObject({ position: [1, 2, 3], fov: 35, near: 0.5, far: 200 });
  });

  it('keeps the size of an orthographic camera, and drives it as half the height', () => {
    const camera = new Camera3D({ mode: 'orthographic', orthographicSize: 4 });
    const klipp = new KlippPixi(camera);
    klipp.setSize(800, 600);
    expect(klipp.orthographic).toBe(true);

    expect(addCamera(klipp, 'default').state.orthographicSize).toBeCloseTo(3, 10);
    klipp.update(0.1);
    expect(camera.orthographicSize).toBeCloseTo(4, 10);

    addCamera(klipp, 'zoomed', { priority: 10, initialState: { orthographicSize: 6 } });
    klipp.defaultBlend = { curve: BlendCurves.cut, time: 0 };
    klipp.update(0.1);
    expect(camera.orthographicSize).toBeCloseTo(8, 10);

    klipp.setSize(600, 600);
    klipp.update(0.1);
    expect(camera.orthographicSize).toBeCloseTo(6, 10);
  });

  it('starts new virtual cameras at the same orthographic size before and after a resize', () => {
    const klipp = new KlippPixi(new Camera3D({ mode: 'orthographic', orthographicSize: 4 }));
    klipp.setSize(0, 0);
    klipp.setSize(800, 400);
    expect(addCamera(klipp, 'before').state.orthographicSize).toBeCloseTo(2, 10);

    klipp.setSize(400, 400);
    expect(addCamera(klipp, 'after').state.orthographicSize).toBeCloseTo(2, 10);
  });

  it("a new Klipp on the same camera starts from the camera's original pose and lens, not the last shot", () => {
    const camera = new Camera3D({
      mode: 'orthographic',
      position: { x: 1, y: 2, z: 3 },
      orthographicSize: 4,
      far: 200,
    });
    const first = new KlippPixi(camera);
    first.setSize(800, 600);
    addCamera(first, 'a', { initialState: { position: [10, 20, 30], orthographicSize: 6, far: 50 } });
    first.update(0.1);
    expect(camera.position.x).toBe(10);
    expect(camera.orthographicSize).toBeCloseTo(8, 10);
    expect(camera.far).toBe(50);

    const second = new KlippPixi(camera);
    second.setSize(600, 600);
    const { state } = addCamera(second, 'b');
    expect(state).toMatchObject({ position: [1, 2, 3], far: 200 });
    expect(state.orthographicSize).toBeCloseTo(4, 10);

    expect(addCamera(first, 'c').state.orthographicSize).toBeCloseTo(3, 10);
  });

  it('follows a change of the camera mode on the next update', () => {
    const camera = new Camera3D();
    const klipp = new KlippPixi(camera);
    klipp.setSize(800, 600);
    addCamera(klipp, 'a', { initialState: { orthographicSize: 6 } });
    klipp.update(0.1);

    camera.mode = 'orthographic';
    klipp.update(0.1);
    expect(klipp.orthographic).toBe(true);
    expect(camera.orthographicSize).toBeCloseTo(8, 10);
  });

  it('a new Klipp on the same camera replaces the view offset of the last one', () => {
    const camera = new Camera3D();
    for (const left of [400, 200]) {
      const klipp = new KlippPixi(camera, { insets: { left } });
      klipp.setSize(800, 600);
      addCamera(klipp, 'a');
      klipp.update(0.1);
    }
    const center = new Vector3(0, 0, -10).applyMatrix4(camera.computeProjection(800 / 600, new Matrix4()));
    expect(center.x).toBeCloseTo(0.25, 6);
  });

  it("resets the camera's motion history on a cut, but not on a blend", () => {
    const { camera, klipp, left, right } = scene();
    klipp.update(0.1);
    const resetHistory = vi.spyOn(camera, 'resetHistory');

    right.priority = 20;
    klipp.update(0.1);
    klipp.update(1);
    expect(resetHistory).not.toHaveBeenCalled();

    klipp.defaultBlend = { curve: BlendCurves.cut, time: 0 };
    left.priority = 30;
    klipp.update(0.1);
    expect(resetHistory).toHaveBeenCalledOnce();
  });
});

describe('KlippPixi - insets', () => {
  // An 800x600 viewport with a panel on the left and a drawer at the bottom leaves 600x300 free around NDC [0.25, 0.5].
  const insets = { left: 200, bottom: 300 };
  const modes: Camera3DOptions[] = [{ fov: 50 }, { mode: 'orthographic', orthographicSize: 4 }];

  /** Where `point` shows in the free part once `shot` drives a camera, `±1` at its edges. */
  function inFreePart(options: Camera3DOptions, shot: VirtualCamera, point: Vector3): [number, number] {
    const camera = new Camera3D(options);
    const klipp = new KlippPixi(camera, { insets });
    klipp.setSize(800, 600);
    klipp.add(shot);
    for (let i = 0; i < 5; i++) klipp.update(0.1);

    const view = new Matrix4().getInverse(camera.getGlobalTransform());
    const projection = camera.computeProjection(800 / 600, new Matrix4());
    const ndc = point.clone().applyMatrix4(view).applyMatrix4(projection);
    return [(ndc.x - 0.25) / 0.75, (ndc.y - 0.5) / 0.5];
  }

  it("put a composer's target at its screenPosition in the free part", () => {
    for (const options of modes) {
      const target = poseAt(2, 1, -10);
      const point = new Vector3(2, 1, -10);

      const turning = new VirtualCamera('turning');
      turning.aim = new RotationComposerAim(target, { screenPosition: [0.3, 0.2] });
      const turned = inFreePart(options, turning, point);
      expect(turned[0]).toBeCloseTo(0.3, 5);
      expect(turned[1]).toBeCloseTo(0.2, 5);

      const moving = new VirtualCamera('moving');
      moving.body = new PositionComposerBody(target, { cameraDistance: 10, screenPosition: [-0.4, 0.3] });
      const moved = inFreePart(options, moving, point);
      expect(moved[0]).toBeCloseTo(-0.4, 5);
      expect(moved[1]).toBeCloseTo(0.3, 5);
    }
  });
});

describe('KlippPixi - track', () => {
  function follow() {
    const parent = new Container3D();
    const player = new Container3D({ position: { x: 1, y: 0, z: 0 } });
    parent.addChild(player);

    const camera = new Camera3D();
    const klipp = new KlippPixi(camera);
    const target = klipp.track(player);
    const shot = addCamera(klipp, 'follow');
    shot.body = new FollowBody(target, { offset: [0, 3, 8], damping: 0 });
    shot.aim = new HardLookAtAim(target);
    return { parent, player, camera, klipp, target };
  }

  it('gives pieces the world pose of the container in the same frame it moved', () => {
    const { parent, camera, klipp } = follow();
    parent.position.x = 10;
    klipp.update(0.1);
    expect(camera.position.toArray()).toEqual([11, 3, 8]);
  });

  it('reads the pose right away, and shares it between every piece that tracks the container', () => {
    const { player, klipp, target } = follow();
    expect(target.position).toEqual([1, 0, 0]);
    expect(klipp.track(player)).toBe(target);
  });

  it('stops reading after untrack', () => {
    const { player, camera, klipp } = follow();
    klipp.update(0.1);
    klipp.untrack(player);
    player.position.x = 50;
    klipp.update(0.1);
    expect(camera.position.x).toBe(1);
  });

  it('keeps the last pose of a destroyed container, which no longer has its parent', () => {
    const { parent, player, camera, klipp } = follow();
    parent.position.x = 10;
    klipp.update(0.1);
    player.destroy();
    klipp.update(0.1);
    expect(camera.position.x).toBe(11);
  });
});
