import { bench, group } from '@pmndrs/labs';
import { mat3, quat, vec3 } from 'math';

import * as cameraState from '../../src/core/cameraState';
import * as groupFraming from '../../src/core/extension/groupFraming';
import { SplineDollyBody } from '../../src/core/body/SplineDollyBody';
import { ConfinerExtension } from '../../src/core/extension/ConfinerExtension';
import { FollowZoomExtension } from '../../src/core/extension/FollowZoomExtension';
import { GroupFramingExtension } from '../../src/core/extension/GroupFramingExtension';
import { LensExtension } from '../../src/core/extension/LensExtension';
import { RecomposerExtension } from '../../src/core/extension/RecomposerExtension';
import { SplineRollExtension } from '../../src/core/extension/SplineRollExtension';
import { BasicMultiChannelPerlinNoise } from '../../src/core/noise/BasicMultiChannelPerlinNoise';

import { makeClock, makeMovingPose, makeTrackSpline } from '../targets';

group('Noise/Extension.update @noise', () => {
  bench('BasicMultiChannelPerlin', function* () {
    const perlin = new BasicMultiChannelPerlinNoise({
      positionAmplitude: [0.4, 0.4, 0.4],
      positionFrequency: [1, 1, 1],
      rotationAmplitude: [4, 4, 4],
      rotationFrequency: [1, 1, 1],
      amplitudeGain: 1,
      frequencyGain: 1,
      seed: 42,
      amplitudeDamping: 0.5,
    });
    const out = cameraState.create();
    yield () => {
      perlin.update(out, 0.016, false);
      return out.position[0];
    };
  });

  bench('Confiner (box, slowing near the edge)', function* () {
    const confiner = new ConfinerExtension([-5, 0, -5, 5, 5, 5], { slowingDistance: 1 });
    const out = cameraState.create();
    const clock = makeClock();
    yield () => {
      const t = (clock[0] += 0.016);
      vec3.set(out.position, Math.sin(t) * 8, 3, Math.cos(t) * 8);
      confiner.update(out);
      return out.position[0];
    };
  });

  bench('Confiner (oriented box, slowing near the edge)', function* () {
    const rotation = mat3.fromQuat(mat3.create(), quat.setAxisAngle([0, 0, 0, 1], [0, 1, 0], Math.PI / 6));
    const confiner = new ConfinerExtension(
      { center: [0, 2.5, 0], halfExtents: [5, 2.5, 5], rotation },
      { slowingDistance: 1 },
    );
    const out = cameraState.create();
    const clock = makeClock();
    yield () => {
      const t = (clock[0] += 0.016);
      vec3.set(out.position, Math.sin(t) * 8, 3, Math.cos(t) * 8);
      confiner.update(out);
      return out.position[0];
    };
  });

  bench('FollowZoom (damped)', function* () {
    const { pose, step } = makeMovingPose();
    const zoom = new FollowZoomExtension(pose, { width: 4, damping: 0.5 });
    const out = cameraState.create();
    vec3.set(out.position, 0, 2, 15);
    yield () => {
      step();
      zoom.update(out, 0.016, false);
      return out.fov;
    };
  });

  bench('Lens (damped, zoom axis moving)', function* () {
    const lens = new LensExtension({ fov: 40, fovDamping: 0.5, zoom: { damping: 0.2 } });
    const out = cameraState.create();
    const clock = makeClock();
    yield () => {
      lens.zoom.applyDelta(Math.sin((clock[0] += 0.016) * 3) * 0.01);
      lens.update(out, 0.016, false);
      return out.fov;
    };
  });

  bench('Recomposer (tilt, pan, dutch and zoom)', function* () {
    const recomposer = new RecomposerExtension({ tilt: 5, pan: 10, dutch: 3, zoomScale: 0.9 });
    const out = cameraState.create();
    yield () => {
      recomposer.update(out);
      return out.quaternion[0];
    };
  });

  bench('GroupFraming (single member)', function* () {
    const member = groupFraming.createMember();
    member.extent.radius = 1;
    const extension = new GroupFramingExtension([member], {
      padding: 40,
      aspect: 1920 / 1080,
      damping: 0.5,
    });
    const out = cameraState.create();
    yield () => {
      extension.update(out, 0.016, false);
      return out.position[2];
    };
  });

  bench('SplineRoll (3 points)', function* () {
    const dolly = new SplineDollyBody({
      spline: makeTrackSpline(8),
      automaticDolly: { method: 'fixedSpeed', speed: 0.1 },
    });
    const roll = new SplineRollExtension({
      points: [
        { position: 0.1, roll: 20 },
        { position: 0.4, roll: -30 },
        { position: 0.7, roll: 0 },
      ],
    });
    roll.cameraBody = dolly;
    const out = cameraState.create();
    yield () => {
      // A camera starts every frame from its own up, so the roll never turns it twice.
      vec3.set(out.referenceUp, 0, 1, 0);
      dolly.update(out, 0.016, false);
      roll.update(out);
      return out.referenceUp[0];
    };
  });

  bench('SplineRoll (30 points, knot units, splineOffset)', function* () {
    const dolly = new SplineDollyBody({
      spline: makeTrackSpline(32),
      positionUnits: 'knot',
      splineOffset: [0, 0.8, 0],
      automaticDolly: { method: 'fixedSpeed', speed: 1 },
    });
    const roll = new SplineRollExtension({
      points: Array.from({ length: 30 }, (_, i) => ({ position: i + 0.5, roll: 30 * Math.sin(i) })),
      easing: 0.5,
    });
    roll.cameraBody = dolly;
    const out = cameraState.create();
    yield () => {
      // A camera starts every frame from its own up, so the roll never turns it twice.
      vec3.set(out.referenceUp, 0, 1, 0);
      dolly.update(out, 0.016, false);
      roll.update(out);
      return out.referenceUp[0];
    };
  });
});
