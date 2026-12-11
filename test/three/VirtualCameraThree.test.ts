import { Object3D, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { CameraManager } from '../../src/core/groups/CameraManager';

import { HardLookAtAimThree } from '../../src/three/aim/HardLookAtAimThree';
import { FollowBodyThree } from '../../src/three/body/FollowBodyThree';
import { GroupFramingExtensionThree } from '../../src/three/extension/GroupFramingExtensionThree';
import { TargetGroup } from '../../src/three/extension/TargetGroup';
import { KlippThree } from '../../src/three/KlippThree';
import { slottedTargets, targetRegistry, targetSlot } from '../../src/three/resolve/TargetRegistry';
import {
  resolveInitialState,
  VirtualCameraThree,
  type VirtualCameraThreeOptions,
} from '../../src/three/VirtualCameraThree';

function addCamera(klipp: KlippThree, name: string, options?: VirtualCameraThreeOptions): VirtualCameraThree {
  const camera = new VirtualCameraThree(name, options);
  klipp.add(camera);
  return camera;
}

class OneChild extends CameraManager {
  protected chooseCamera(): string {
    return 'child';
  }
}

const setup = () => {
  const klipp = new KlippThree(new PerspectiveCamera());
  return { klipp, camera: addCamera(klipp, 'a', { priority: 10 }) };
};

describe('VirtualCameraThree', () => {
  it('starts from the real camera, takes initialState in three.js shorthand, and eases its pieces in from there', () => {
    const real = new PerspectiveCamera(35);
    real.position.set(0, 0, 40);
    const klipp = new KlippThree(real);
    expect(addCamera(klipp, 'plain').state.fov).toBe(35);

    const camera = addCamera(klipp, 'seeded', { initialState: { position: [0, 0, 100] } });
    expect(camera.state.position).toEqual([0, 0, 100]);
    camera.body = new FollowBodyThree(new Vector3(0, 0, 0), { offset: [0, 0, 10], damping: 0.5 });
    klipp.update(0.016);
    expect(camera.state.position[2]).toBeLessThan(100);
    expect(camera.state.position[2]).toBeGreaterThan(10);
  });

  describe('target slots', () => {
    it('shares one slot between pieces reading the same object, and none for fixed points', () => {
      const { klipp, camera } = setup();
      const player = new Object3D();
      const body = new FollowBodyThree(player);
      const aim = new HardLookAtAimThree(player);
      camera.body = body;
      camera.aim = aim;
      klipp.update(0.1);

      expect(body[targetSlot]).not.toBeNull();
      expect(aim[targetSlot]).toBe(body[targetSlot]);
      body.target = [1, 2, 3];
      klipp.update(0.1);
      expect(body[targetSlot]).toBeNull();
    });

    it('moves to the new slot when a target changes, and releases slots of removed pieces', () => {
      const { klipp, camera } = setup();
      const a = new Object3D();
      const b = new Object3D();
      const body = new FollowBodyThree(a);
      camera.body = body;
      klipp.update(0.1);

      body.target = b;
      klipp.update(0.1);
      expect(body[targetSlot]).toBe(klipp[targetRegistry].acquire(b));
      klipp[targetRegistry].release(b);
      klipp.update(0.1);
      expect(klipp[targetRegistry].has(a)).toBe(false);

      camera.body = null;
      klipp.update(0.1);
      expect(klipp[targetRegistry].has(b)).toBe(false);
    });

    it('reads a target changed in a frame update in that same frame', () => {
      const { klipp, camera } = setup();
      const a = new Object3D();
      const b = new Object3D();
      b.position.set(10, 0, 0);
      const body = new FollowBodyThree(a, { offset: [0, 0, 5] });
      camera.body = body;
      klipp.update(0.1);

      klipp.registerUpdate(() => void (body.target = b));
      klipp.update(0.1);
      expect(camera.state.position).toEqual([10, 0, 5]);
    });

    it('releases its slots when the camera is removed, and takes them again when it is added back', () => {
      const { klipp, camera } = setup();
      const player = new Object3D();
      const body = new FollowBodyThree(player);
      camera.body = body;
      klipp.update(0.1);

      klipp.remove(camera);
      klipp.update(0.1);
      expect(klipp[targetRegistry].has(player)).toBe(false);

      klipp.add(camera);
      klipp.update(0.1);
      expect(body[targetSlot]).not.toBeNull();
      expect(klipp[targetRegistry].has(player)).toBe(true);
    });

    it('releases the slots of a group swapped out', () => {
      const { klipp, camera } = setup();
      const before = new Object3D();
      const after = new Object3D();
      const extension = new GroupFramingExtensionThree(new TargetGroup([{ target: before }]));
      camera.addExtension(extension);
      klipp.update(0.1);

      extension.group = new TargetGroup([{ target: after }]);
      klipp.update(0.1);
      klipp.update(0.1);
      expect(klipp[targetRegistry].has(before)).toBe(false);
      expect([...extension[slottedTargets].slots.keys()]).toEqual([after]);
    });

    it('reads a group shared by cameras of two KlippThree with each one this frame', () => {
      const member = new Object3D();
      const group = new TargetGroup([{ target: member }]);
      const scenes = [setup(), setup()].map(({ klipp, camera }) => {
        const extension = new GroupFramingExtensionThree(group);
        camera.addExtension(extension);
        return { klipp, extension };
      });
      for (const { klipp } of scenes) klipp.update(0.1);

      member.position.set(7, 0, 0);
      member.updateMatrixWorld();
      for (const { klipp, extension } of scenes) {
        klipp.update(0.1);
        expect(group.resolveMembers(false, extension[slottedTargets].slots)[0].position).toEqual([7, 0, 0]);
      }
    });

    it('keeps group member slots while the members stay the same, even in a new array', () => {
      const { klipp, camera } = setup();
      const a = new Object3D();
      const group = new TargetGroup([{ target: a }, { target: [1, 2, 3] }]);
      const extension = new GroupFramingExtensionThree(group);
      camera.addExtension(extension);
      klipp.update(0.1);
      const slots = extension[slottedTargets].slots;
      expect([...slots.keys()]).toEqual([a]);

      group.members = [{ target: a, radius: 2 }, { target: [1, 2, 3] }];
      klipp.update(0.1);
      expect(extension[slottedTargets].slots).toBe(slots);
    });

    it('in a camera group, reads targets through the KlippThree on top, also when it joins the group first', () => {
      const klipp = new KlippThree(new PerspectiveCamera());
      const manager = new OneChild('group');
      const child = new VirtualCameraThree('child');
      const player = new Object3D();
      const body = new FollowBodyThree(player);
      child.body = body;
      manager.children.add(child);
      klipp.add(manager);
      klipp.update(0.1);
      expect(body[targetSlot]).not.toBeNull();
      expect(klipp[targetRegistry].has(player)).toBe(true);

      klipp.remove(manager);
      klipp.update(0.1);
      expect(klipp[targetRegistry].has(player)).toBe(false);
    });
  });
});

describe('resolveInitialState', () => {
  it('resolves a number shorthand of 0 like any other', () => {
    expect(resolveInitialState({ position: 0, lookAtTarget: 0 })).toEqual({
      position: [0, 0, 0],
      lookAtTarget: [0, 0, 0],
    });
  });
});
