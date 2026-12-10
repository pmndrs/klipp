import { bench, group } from '@pmndrs/labs';

import * as cameraState from '../../src/core/cameraState';
import { FollowBody } from '../../src/core/body/FollowBody';
import { HardLockToTargetBody } from '../../src/core/body/HardLockToTargetBody';
import { OrbitFollowBody } from '../../src/core/body/OrbitFollowBody';
import { PositionComposerBody } from '../../src/core/body/PositionComposerBody';
import { SplineDollyBody } from '../../src/core/body/SplineDollyBody';

import { makeClock, makeMovingPose, makeTrackSpline } from '../targets';

const composed = {
  cameraDistance: 10,
  screenPosition: [0, 0] as [number, number],
  aspect: 16 / 9,
  deadZone: [0.2, 0.2] as [number, number],
  damping: 0.5,
  hardLimit: [0.4, 0.4] as [number, number],
};

group('Body.update @body', () => {
  bench('HardLockToTarget', function* () {
    const { pose, step } = makeMovingPose();
    const body = new HardLockToTargetBody(pose, { damping: 0.5 });
    const out = cameraState.create();
    yield () => {
      step();
      body.update(out, 0.016, false);
      return out.position[0];
    };
  });

  bench('Follow (lockToTarget binding)', function* () {
    const { pose, step } = makeMovingPose();
    const body = new FollowBody(pose, { offset: [0, 3, 8], damping: 0.5 });
    const out = cameraState.create();
    yield () => {
      step();
      body.update(out, 0.016, false);
      return out.position[0];
    };
  });

  bench('Follow (no damping)', function* () {
    const { pose, step } = makeMovingPose();
    const body = new FollowBody(pose, { offset: [0, 3, 8] });
    const out = cameraState.create();
    yield () => {
      step();
      body.update(out, 0.016, false);
      return out.position[0];
    };
  });

  bench('OrbitFollow (damping, axis moving)', function* () {
    const { pose, step } = makeMovingPose();
    const body = new OrbitFollowBody(pose, { damping: 0.5 });
    const out = cameraState.create();
    yield () => {
      step();
      body.horizontal.applyDelta(0.5);
      body.update(out, 0.016, false);
      return out.position[0];
    };
  });

  bench('OrbitFollow (threeRing, damping, axis moving)', function* () {
    const { pose, step } = makeMovingPose();
    const body = new OrbitFollowBody(pose, { orbitStyle: 'threeRing', damping: 0.5 });
    const out = cameraState.create();
    yield () => {
      step();
      body.horizontal.applyDelta(0.5);
      body.vertical.applyDelta(Math.sin(body.horizontal.value) * 0.5);
      body.update(out, 0.016, false);
      return out.position[0];
    };
  });

  bench('PositionComposer (deadZone + hardLimit)', function* () {
    const { pose, step } = makeMovingPose();
    const body = new PositionComposerBody(pose, composed);
    const out = cameraState.create();
    yield () => {
      step();
      body.update(out, 0.016, false);
      return out.position[0];
    };
  });

  bench('PositionComposer (deadZone + hardLimit, orthographic)', function* () {
    const { pose, step } = makeMovingPose();
    const body = new PositionComposerBody(pose, { ...composed, orthographic: true });
    const out = cameraState.create();
    out.orthographicSize = 5;
    yield () => {
      step();
      body.update(out, 0.016, false);
      return out.position[0];
    };
  });

  bench('PositionComposer (deadZone + hardLimit + lookahead)', function* () {
    const { pose, step } = makeMovingPose();
    const body = new PositionComposerBody(pose, {
      ...composed,
      depthDeadZone: 0,
      lookaheadTime: 0.3,
      lookaheadSmoothing: 1,
    });
    const out = cameraState.create();
    yield () => {
      step();
      body.update(out, 0.016, false);
      return out.position[0];
    };
  });

  bench('PositionComposer (radius extent)', function* () {
    const { pose, step } = makeMovingPose();
    pose.extent.radius = 1.5;
    const body = new PositionComposerBody(pose, composed);
    const out = cameraState.create();
    yield () => {
      step();
      body.update(out, 0.016, false);
      return out.position[0];
    };
  });

  bench('PositionComposer (size extent, rotating box)', function* () {
    const { pose, step } = makeMovingPose([2, 2, 2]);
    const body = new PositionComposerBody(pose, composed);
    const out = cameraState.create();
    yield () => {
      step();
      body.update(out, 0.016, false);
      return out.position[0];
    };
  });

  bench('SplineDolly (position, damping)', function* () {
    const body = new SplineDollyBody({ spline: makeTrackSpline(8), damping: 0.5 });
    const out = cameraState.create();
    const clock = makeClock();
    yield () => {
      body.position = (clock[0] += 0.016) * 0.1;
      body.update(out, 0.016, false);
      return out.position[0];
    };
  });

  bench('SplineDolly (duration, loop, splineOffset)', function* () {
    const body = new SplineDollyBody({
      spline: makeTrackSpline(8),
      damping: 0.5,
      splineOffset: [1, 0.5, 0],
      automaticDolly: { method: 'duration', from: 0, to: 1, duration: 5, loop: 'loop' },
    });
    const out = cameraState.create();
    yield () => {
      body.update(out, 0.016, false);
      return out.position[0];
    };
  });

  for (const knots of [8, 50]) {
    bench(`SplineDolly (nearestPointToTarget, ${knots} knots)`, function* () {
      const { pose, step } = makeMovingPose();
      const body = new SplineDollyBody({
        target: pose,
        spline: makeTrackSpline(knots),
        damping: 0.5,
        automaticDolly: { method: 'nearestPointToTarget' },
      });
      const out = cameraState.create();
      yield () => {
        step();
        body.update(out, 0.016, false);
        return out.position[0];
      };
    });
  }
});
