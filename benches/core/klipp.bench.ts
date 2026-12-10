import { bench, group } from '@pmndrs/labs';
import { vec3 } from 'math';

import * as cameraState from '../../src/core/cameraState';
import * as groupFraming from '../../src/core/extension/groupFraming';
import { HardLookAtAim } from '../../src/core/aim/HardLookAtAim';
import { RotationComposerAim } from '../../src/core/aim/RotationComposerAim';
import { FollowBody } from '../../src/core/body/FollowBody';
import { HardLockToTargetBody } from '../../src/core/body/HardLockToTargetBody';
import { GroupFramingExtension } from '../../src/core/extension/GroupFramingExtension';
import { advance, register, setPriority } from '../../src/core/internal';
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
  function makeCoreWithCameras(count: number): { core: Klipp; names: string[] } {
    const core = new Klipp();
    const names = Array.from({ length: count }, (_, i) => `cam-${i}`);
    names.forEach((name, i) => {
      const state = cameraState.create();
      vec3.set(state.position, i, 0, 0);
      core[register]({ name, priority: i, state });
    });
    return { core, names };
  }

  bench('one camera, no blend', function* () {
    const { core } = makeCoreWithCameras(1);
    yield () => core[advance](0.016).position[0];
  });

  // A 2 s blend to a new winner every second, so it always blends, mostly out of a blend cut short.
  bench('always blending, a new winner every second among 10 cameras', function* () {
    const { core, names } = makeCoreWithCameras(10);
    let frame = 0;
    yield () => {
      if (++frame % 60 === 0) core[setPriority](names[(frame / 60) % names.length], 10 + frame);
      return core[advance](0.016).position[0];
    };
  });

  // Picking the winner goes through every camera, so it grows with their number.
  for (const count of [10, 50]) {
    bench(`setPriority every frame among ${count} cameras`, function* () {
      const { core, names } = makeCoreWithCameras(count);
      let frame = 0;
      yield () => {
        core[setPriority](names[0], ++frame % 2 === 0 ? 0 : 100);
        return core[advance](0.016).position[0];
      };
    });
  }
});
