import { bench, group } from '@pmndrs/labs';
import { PerspectiveCamera, Vector3, type Object3D } from 'three';

import { BlendCurves } from '../../src/core/blend/BlendCurves';
import { ShotQualityEvaluatorExtension } from '../../src/core/extension/ShotQualityEvaluatorExtension';
import type { CameraManager } from '../../src/core/groups/CameraManager';
import { ClearShot } from '../../src/core/groups/ClearShot';
import { MixingCamera } from '../../src/core/groups/MixingCamera';
import { SequencerCamera } from '../../src/core/groups/SequencerCamera';
import { VirtualCamera } from '../../src/core/VirtualCamera';

import { HardLookAtAimThree } from '../../src/three/aim/HardLookAtAimThree';
import { FollowBodyThree } from '../../src/three/body/FollowBodyThree';
import { HardLockToTargetBodyThree } from '../../src/three/body/HardLockToTargetBodyThree';
import { KlippThree } from '../../src/three/KlippThree';

import { makeMovingTarget } from '../targets';

function follower(name: string, target: Object3D, angle: number): VirtualCamera {
  const camera = new VirtualCamera(name);
  camera.setBody(new FollowBodyThree(target, { offset: [Math.sin(angle) * 8, 3, Math.cos(angle) * 8], damping: 0.3 }));
  camera.setAim(new HardLookAtAimThree(target));
  return camera;
}

/** A child standing still on a ring round the target's path, rating its shot higher the nearer the target. */
function watcher(name: string, target: Object3D, angle: number): VirtualCamera {
  const camera = new VirtualCamera(name);
  camera.setBody(new HardLockToTargetBodyThree(new Vector3(Math.sin(angle) * 14, 3, Math.cos(angle) * 14)));
  camera.setAim(new HardLookAtAimThree(target));
  camera.addExtension(new ShotQualityEvaluatorExtension({ optimalDistance: 4, nearLimit: 0, farLimit: 30 }));
  return camera;
}

/** Whole frames of a `KlippThree` whose only camera is the group `create` makes, of `count` children `child` makes. */
function frames(count: number, create: (names: string[]) => CameraManager, child = follower) {
  return function* () {
    const { object, step } = makeMovingTarget();
    const names = Array.from({ length: count }, (_, i) => `camera-${i}`);
    const cameras = create(names);
    names.forEach((name, i) => cameras.children.add(child(name, object, (i / count) * Math.PI * 2)));
    const klipp = new KlippThree(new PerspectiveCamera());
    klipp.add(cameras);
    klipp.update(0.016);
    yield () => {
      step();
      klipp.update(0.016);
      return klipp.shot.position[0];
    };
  };
}

const evenly = (names: string[]) => Object.fromEntries(names.map((name) => [name, 1]));

/** A sequence that blends from one child to the next for a second each, so it is almost always blending. */
const blendingOnLoop = (names: string[]) =>
  new SequencerCamera('sequence', {
    loop: true,
    instructions: names.map((camera) => ({ camera, hold: 0, blend: { curve: BlendCurves.easeInOut, time: 1 } })),
  });

group('Group cameras, whole frames @groups', () => {
  bench(
    'MixingCamera, 2 children',
    frames(2, (names) => new MixingCamera('mix', { weights: evenly(names) })),
  );
  bench(
    'MixingCamera, 4 children',
    frames(4, (names) => new MixingCamera('mix', { weights: evenly(names) })),
  );
  bench('SequencerCamera, blending', frames(2, blendingOnLoop));
  bench(
    'ClearShot, 4 children',
    frames(4, () => new ClearShot('coverage'), watcher),
  );
  bench(
    'ClearShot, 8 children',
    frames(8, () => new ClearShot('coverage'), watcher),
  );
});
