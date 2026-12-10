import { bench, group } from '@pmndrs/labs';

import { HardLookAtAim } from '../../src/core/aim/HardLookAtAim';
import { BlendCurves } from '../../src/core/blend/BlendCurves';
import { FollowBody } from '../../src/core/body/FollowBody';
import { HardLockToTargetBody } from '../../src/core/body/HardLockToTargetBody';
import { ShotQualityEvaluatorExtension } from '../../src/core/extension/ShotQualityEvaluatorExtension';
import type { CameraManager } from '../../src/core/groups/CameraManager';
import { ClearShot } from '../../src/core/groups/ClearShot';
import { MixingCamera } from '../../src/core/groups/MixingCamera';
import { SequencerCamera } from '../../src/core/groups/SequencerCamera';
import { Klipp } from '../../src/core/Klipp';
import type { TargetPose } from '../../src/core/targetPose';
import { VirtualCamera } from '../../src/core/VirtualCamera';

import { makeMovingPose, makeStillPose } from '../targets';

function follower(name: string, target: TargetPose, angle: number): VirtualCamera {
  const camera = new VirtualCamera(name);
  camera.setBody(new FollowBody(target, { offset: [Math.sin(angle) * 8, 3, Math.cos(angle) * 8], damping: 0.3 }));
  camera.setAim(new HardLookAtAim(target));
  return camera;
}

/** A child standing still on a ring round the target's path, rating its shot higher the nearer the target. */
function watcher(name: string, target: TargetPose, angle: number): VirtualCamera {
  const camera = new VirtualCamera(name);
  camera.setBody(new HardLockToTargetBody(makeStillPose([Math.sin(angle) * 14, 3, Math.cos(angle) * 14])));
  camera.setAim(new HardLookAtAim(target));
  camera.addExtension(new ShotQualityEvaluatorExtension({ optimalDistance: 4, nearLimit: 0, farLimit: 30 }));
  return camera;
}

/** Whole frames of a `Klipp` whose only camera is the group `create` makes, of `count` children `child` makes. */
function frames(count: number, create: (names: string[]) => CameraManager, child = follower) {
  return function* () {
    const { pose, step } = makeMovingPose();
    const names = Array.from({ length: count }, (_, i) => `camera-${i}`);
    const cameras = create(names);
    names.forEach((name, i) => cameras.children.add(child(name, pose, (i / count) * Math.PI * 2)));
    const klipp = new Klipp();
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
