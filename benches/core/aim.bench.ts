import { bench, group } from '@pmndrs/labs';
import { vec3 } from 'math';

import * as cameraState from '../../src/core/cameraState';
import { HardLookAtAim } from '../../src/core/aim/HardLookAtAim';
import { PanTiltAim } from '../../src/core/aim/PanTiltAim';
import { RotationComposerAim } from '../../src/core/aim/RotationComposerAim';
import { SplineDollyLookAtTargetsAim } from '../../src/core/aim/SplineDollyLookAtTargetsAim';
import { SplineDollyBody } from '../../src/core/body/SplineDollyBody';

import { makeClock, makeMovingPose, makeStillPose, makeTrackSpline } from '../targets';

const composed = {
  screenPosition: [0, 0] as [number, number],
  aspect: 16 / 9,
  deadZone: [0.2, 0.2] as [number, number],
  damping: 0.5,
  hardLimit: [0.4, 0.4] as [number, number],
};

group('Aim.update @aim', () => {
  bench('HardLookAt', function* () {
    const { pose, step } = makeMovingPose();
    const aim = new HardLookAtAim(pose);
    const out = cameraState.create();
    vec3.set(out.position, 0, 2, 15);
    yield () => {
      step();
      aim.update(out);
      return out.quaternion[0];
    };
  });

  bench('PanTilt (relative to the target, both axes moving)', function* () {
    const { pose, step } = makeMovingPose();
    const aim = new PanTiltAim(pose, { pan: { damping: 0.2 }, tilt: { damping: 0.2 } });
    const out = cameraState.create();
    const clock = makeClock();
    yield () => {
      const t = (clock[0] += 0.016);
      step();
      aim.pan.applyDelta(0.5);
      aim.tilt.applyDelta(Math.sin(t) * 0.5);
      aim.update(out, 0.016);
      return out.quaternion[0];
    };
  });

  bench('RotationComposer (deadZone + hardLimit)', function* () {
    const { pose, step } = makeMovingPose();
    const aim = new RotationComposerAim(pose, composed);
    const out = cameraState.create();
    vec3.set(out.position, 0, 2, 15);
    yield () => {
      step();
      aim.update(out, 0.016, false);
      return out.quaternion[0];
    };
  });

  bench('RotationComposer (deadZone + hardLimit, orthographic)', function* () {
    const { pose, step } = makeMovingPose();
    const aim = new RotationComposerAim(pose, { ...composed, orthographic: true });
    const out = cameraState.create();
    out.orthographicSize = 5;
    vec3.set(out.position, 0, 2, 15);
    yield () => {
      step();
      aim.update(out, 0.016, false);
      return out.quaternion[0];
    };
  });

  bench('RotationComposer (deadZone + hardLimit + lookahead)', function* () {
    const { pose, step } = makeMovingPose();
    const aim = new RotationComposerAim(pose, {
      ...composed,
      targetOffset: [0, 0, 0],
      lookaheadTime: 0.3,
      lookaheadSmoothing: 1,
    });
    const out = cameraState.create();
    vec3.set(out.position, 0, 2, 15);
    yield () => {
      step();
      aim.update(out, 0.016, false);
      return out.quaternion[0];
    };
  });

  // Where a live camera spends most frames: both dampers return early.
  bench('RotationComposer (damped, converged on a still target)', function* () {
    const aim = new RotationComposerAim(makeStillPose([0, 2, -20]), {
      screenPosition: [0, 0],
      aspect: 16 / 9,
      deadZone: [0, 0],
      damping: 0.5,
    });
    const out = cameraState.create();
    vec3.set(out.position, 0, 2, 15);
    aim.update(out, 0.016, true);
    yield () => {
      aim.update(out, 0.016, false);
      return out.quaternion[0];
    };
  });

  for (const withTargets of [false, true]) {
    bench(`SplineDollyLookAtTargets (${withTargets ? '3 targets' : 'along the path'})`, function* () {
      const { pose, step } = makeMovingPose();
      const dolly = new SplineDollyBody({
        spline: makeTrackSpline(8),
        positionUnits: 'knot',
        automaticDolly: { method: 'fixedSpeed', speed: 1 },
      });
      const aim = new SplineDollyLookAtTargetsAim({
        targets: withTargets
          ? [
              { position: 0, lookAt: pose.position },
              { position: 3, lookAt: [0, 1, 0] },
              { position: 6, lookAt: [20, 2, 5] },
            ]
          : [],
        easing: 0.6,
      });
      aim.cameraBody = dolly;
      const out = cameraState.create();
      yield () => {
        step();
        dolly.update(out, 0.016, false);
        aim.update(out, 0.016, false);
        return out.quaternion[0];
      };
    });
  }
});
