import { bench, group } from '@pmndrs/labs';
import { vec3 } from 'math';

import * as cameraState from '../../src/core/cameraState';
import { DecolliderExtension } from '../../src/core/extension/DecolliderExtension';
import { DeoccluderExtension } from '../../src/core/extension/DeoccluderExtension';
import { ShotQualityEvaluatorExtension } from '../../src/core/extension/ShotQualityEvaluatorExtension';
import type { Obstacles } from '../../src/core/Obstacles';
import { VirtualCamera } from '../../src/core/VirtualCamera';

import { makeClock } from '../targets';

import { city, pillars, staticScene, terrain, type Scene } from './obstacleScenes';

/** One camera frame circling the target of `create`'s static scene, with the Extensions `extend` adds. */
function cameraFrames(create: () => Scene, extend: (camera: VirtualCamera, obstacles: Obstacles) => void) {
  return function* () {
    const { objects, target, distance, height } = create();
    const camera = new VirtualCamera('circling');
    const angle = makeClock();
    camera.body = {
      update: (out) => {
        const a = (angle[0] += 0.01);
        vec3.set(out.position, target[0] + Math.sin(a) * distance, height, target[2] + Math.cos(a) * distance);
      },
    };
    camera.aim = {
      update: (out) => {
        vec3.copy(out.lookAtTarget, target);
        out.hasLookAtTarget = true;
      },
    };
    extend(camera, staticScene(objects));
    const out = cameraState.create();
    for (let i = 0; i < 64; i++) camera.update(out, 1 / 60, false);
    yield () => {
      camera.update(out, 1 / 60, false);
      return out.shotQuality;
    };
  };
}

const frameScenes: [string, () => Scene][] = [
  ['example', pillars],
  ['city', () => city()],
];

for (const [name, create] of frameScenes) {
  group(`Camera frame with obstacles, ${name} @obstacle-frames`, () => {
    bench(
      'Decollider',
      cameraFrames(create, (camera, obstacles) => {
        camera.addExtension(new DecolliderExtension({ obstacles }));
      }),
    );
    bench(
      'Deoccluder',
      cameraFrames(create, (camera, obstacles) => {
        camera.addExtension(new DeoccluderExtension({ obstacles }));
      }),
    );
    bench(
      'ShotQualityEvaluator',
      cameraFrames(create, (camera, obstacles) => {
        camera.addExtension(new ShotQualityEvaluatorExtension({ obstacles, optimalDistance: 8 }));
      }),
    );
    bench(
      'Deoccluder and ShotQualityEvaluator',
      cameraFrames(create, (camera, obstacles) => {
        camera.addExtension(new DeoccluderExtension({ obstacles }));
        camera.addExtension(new ShotQualityEvaluatorExtension({ obstacles, optimalDistance: 8 }));
      }),
    );
  });
}

/** The example with the camera circling through its walls, so it runs into them and moves back out. */
const intoWalls = (): Scene => ({ ...pillars(), distance: 6.5, height: 2 });

group('Camera frame into obstacles, example @obstacle-frames', () => {
  bench(
    'Decollider',
    cameraFrames(intoWalls, (camera, obstacles) => {
      camera.addExtension(new DecolliderExtension({ obstacles }));
    }),
  );
});

/** The terrain with the camera circling low enough to go under its hills part of the way. */
const lowOverTerrain = (): Scene => ({ ...terrain(), height: 1 });

group('Camera frame with terrain, 320k triangles @obstacle-frames', () => {
  bench(
    'Decollider, terrain',
    cameraFrames(lowOverTerrain, (camera, terrain) => {
      camera.addExtension(new DecolliderExtension({ terrain }));
    }),
  );
  bench(
    'Decollider, terrain also as obstacles',
    cameraFrames(lowOverTerrain, (camera, terrain) => {
      camera.addExtension(new DecolliderExtension({ obstacles: terrain, terrain }));
    }),
  );
});
