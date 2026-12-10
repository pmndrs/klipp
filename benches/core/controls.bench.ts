import { bench, group } from '@pmndrs/labs';
import { mat3, quat } from 'math';

import { HardLookAtAim } from '../../src/core/aim/HardLookAtAim';
import { OrbitFollowBody } from '../../src/core/body/OrbitFollowBody';
import { KlippControls, type KlippControlsOptions } from '../../src/core/controls/KlippControls';
import { prepare, run } from '../../src/core/internal';
import { Klipp } from '../../src/core/Klipp';
import { VirtualCamera } from '../../src/core/VirtualCamera';

import { makeClock, makeMovingPose } from '../targets';

type Input = { orbit?: boolean; zoom?: boolean; pan?: boolean };

/** One camera's frame on its own: the pieces and the state it leaves, without arbitration or the three.js write. */
function cameraFrame(camera: VirtualCamera, step: () => void, orthographic: boolean) {
  const klipp = new Klipp();
  klipp.add(camera);
  return () => {
    step();
    camera[prepare](1920, 1080, klipp.insets, orthographic, klipp.up);
    camera[run](0.016);
    return camera.state.position[0];
  };
}

/** A KlippControls on a moving target, with input on the chosen axes every frame. */
function controls(input: Input, options: KlippControlsOptions = {}, orthographic = false) {
  const { pose, step } = makeMovingPose();
  const camera = new KlippControls('controls', {
    target: pose,
    minDistance: 2,
    maxDistance: 40,
    initialState: { orthographicSize: 5 },
    ...options,
  });
  const clock = makeClock();
  return cameraFrame(
    camera,
    () => {
      const t = (clock[0] += 0.016);
      step();
      if (input.orbit) {
        camera.horizontal.applyDelta(0.5);
        camera.vertical.applyDelta(Math.sin(t) * 0.5);
      }
      if (input.zoom) camera.zoom.applyDelta(Math.sin(t * 0.7) * 0.01);
      if (input.pan) {
        camera.panX.applyDelta(Math.cos(t) * 3);
        camera.panY.applyDelta(Math.sin(t) * 3);
      }
    },
    orthographic,
  );
}

const damped = { damping: 0.2 };

group('KlippControls, one camera frame @controls', () => {
  bench('OrbitFollow + HardLookAt by hand, orbit and zoom input', function* () {
    const { pose, step } = makeMovingPose();
    const camera = new VirtualCamera('orbit');
    const body = new OrbitFollowBody(pose);
    camera.body = body;
    camera.aim = new HardLookAtAim(pose);
    const clock = makeClock();
    yield cameraFrame(
      camera,
      () => {
        const t = (clock[0] += 0.016);
        step();
        body.horizontal.applyDelta(0.5);
        body.vertical.applyDelta(Math.sin(t) * 0.5);
        body.radial.applyDelta(Math.sin(t * 0.7) * 0.01);
      },
      false,
    );
  });

  bench('idle, moving target', function* () {
    yield controls({});
  });

  bench('orbit input', function* () {
    yield controls({ orbit: true });
  });

  bench('orbit and zoom input', function* () {
    yield controls({ orbit: true, zoom: true });
  });

  bench('orbit, zoom and pan input', function* () {
    yield controls({ orbit: true, zoom: true, pan: true });
  });

  bench('orbit, zoom and pan input, every axis damped, lockToTarget', function* () {
    yield controls(
      { orbit: true, zoom: true, pan: true },
      {
        horizontal: damped,
        vertical: damped,
        zoom: damped,
        pan: damped,
        orbit: { damping: 0.3, rotationDamping: 0.3, bindingMode: 'lockToTarget' },
      },
    );
  });

  bench('orbit, zoom and pan input, orthographic', function* () {
    yield controls({ orbit: true, zoom: true, pan: true }, {}, true);
  });

  bench('orbit, zoom and pan input, oriented panBounds', function* () {
    const rotation = mat3.fromQuat(mat3.create(), quat.setAxisAngle([0, 0, 0, 1], [0, 1, 0], Math.PI / 6));
    yield controls(
      { orbit: true, zoom: true, pan: true },
      { panBounds: { center: [0, 2, 0], halfExtents: [8, 2, 8], rotation } },
    );
  });

  bench('orbit, zoom and pan input, threeRing', function* () {
    yield controls({ orbit: true, zoom: true, pan: true }, { orbit: { orbitStyle: 'threeRing' } });
  });
});
