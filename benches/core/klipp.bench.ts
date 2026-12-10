import { bench, group } from '@pmndrs/labs';
import { vec3 } from 'math';

import * as cameraState from '../../src/core/cameraState';
import * as groupFraming from '../../src/core/extension/groupFraming';
import { HardLookAtAim } from '../../src/core/aim/HardLookAtAim';
import { RotationComposerAim } from '../../src/core/aim/RotationComposerAim';
import { FollowBody } from '../../src/core/body/FollowBody';
import { HardLockToTargetBody } from '../../src/core/body/HardLockToTargetBody';
import { GroupFramingExtension } from '../../src/core/extension/GroupFramingExtension';
import { advance, register } from '../../src/core/internal';
import { Klipp } from '../../src/core/Klipp';
import { BasicMultiChannelPerlinNoise } from '../../src/core/noise/BasicMultiChannelPerlinNoise';
import { VirtualCamera } from '../../src/core/VirtualCamera';

import { makeMovingPose } from '../targets';

group('VirtualCamera.update @controller', () => {
  bench('minimal: HardLockToTarget + HardLookAt', function* () {
    const { pose, step } = makeMovingPose();
    const controller = new VirtualCamera('minimal');
    controller.setBody(new HardLockToTargetBody(pose, { damping: 0.5 }));
    controller.setAim(new HardLookAtAim(pose));
    const out = cameraState.create();
    yield () => {
      step();
      controller.update(out, 0.016, false);
      return out.position[0];
    };
  });

  bench('full: Follow + RotationComposer + GroupFraming + Perlin (like FocusReproScene)', function* () {
    const { pose, step } = makeMovingPose();
    const controller = new VirtualCamera('full');
    const member = groupFraming.createMember();
    member.position = pose.position;
    member.extent.radius = 1.5;
    controller.setBody(new FollowBody(pose, { offset: [0, 3, 12], damping: 0.5 }));
    controller.setAim({
      update: new RotationComposerAim(pose, {
        screenPosition: [0, 0],
        aspect: 16 / 9,
        deadZone: [0.15, 0.15],
        damping: 0.5,
      }).update,
    });
    controller.addExtension({
      update: new GroupFramingExtension([member], {
        padding: 40,
        aspect: 1920 / 1080,
        damping: 0.5,
      }).update,
    });
    controller.addNoise({
      update: new BasicMultiChannelPerlinNoise({
        positionAmplitude: [0.1, 0.1, 0.1],
        positionFrequency: [1, 1, 1],
        rotationAmplitude: [2, 2, 2],
        rotationFrequency: [1, 1, 1],
        amplitudeGain: 1,
        frequencyGain: 1,
        seed: 7,
        amplitudeDamping: 0.5,
      }).update,
    });
    const out = cameraState.create();
    yield () => {
      step();
      controller.update(out, 0.016, false);
      return out.position[0];
    };
  });
});

/** Picking the camera and blending only: the cameras' states are fixed and no pieces run. */
group('Klipp.tick @core', () => {
  function makeCoreWithCameras(count: number): Klipp {
    const core = new Klipp();
    for (let i = 0; i < count; i++) {
      const state = cameraState.create();
      vec3.set(state.position, i, 0, 0);
      core[register]({ name: `cam-${i}`, priority: i, state });
    }
    return core;
  }

  bench('1 registered camera', function* () {
    const core = makeCoreWithCameras(1);
    yield () => core[advance](0.016).position[0];
  });

  bench('10 registered cameras', function* () {
    const core = makeCoreWithCameras(10);
    yield () => core[advance](0.016).position[0];
  });

  bench('50 registered cameras', function* () {
    const core = makeCoreWithCameras(50);
    yield () => core[advance](0.016).position[0];
  });
});
