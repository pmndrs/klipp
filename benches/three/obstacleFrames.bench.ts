import { bench, group } from '@pmndrs/labs';
import { vec3 } from 'math';
import type { Object3D } from 'three';

import * as cameraState from '../../src/core/cameraState';
import { HardLookAtAim } from '../../src/core/aim/HardLookAtAim';
import { FollowBody } from '../../src/core/body/FollowBody';
import { DecolliderExtension } from '../../src/core/extension/DecolliderExtension';
import { DeoccluderExtension } from '../../src/core/extension/DeoccluderExtension';
import { ShotQualityEvaluatorExtension } from '../../src/core/extension/ShotQualityEvaluatorExtension';
import { ClearShot } from '../../src/core/groups/ClearShot';
import { Klipp } from '../../src/core/Klipp';
import type { Obstacles } from '../../src/core/Obstacles';
import { VirtualCamera } from '../../src/core/VirtualCamera';

import { MeshObstaclesThree } from '../../src/three/obstacles/MeshObstaclesThree';

import { makeClock, makeStillPose } from '../targets';

import { city, pillars, staticScene, terrain, type Scene } from './obstacleScenes';

/** `MeshObstaclesThree` reading the scene again every frame, as for one that moves. */
const movingScene = (objects: Object3D[]): Obstacles => new MeshObstaclesThree(objects);

/** One camera frame circling the target of `create`'s scene, with the Extensions `extend` adds. */
function cameraFrames(
  create: () => Scene,
  extend: (camera: VirtualCamera, obstacles: Obstacles) => void,
  read: (objects: Object3D[]) => Obstacles = staticScene,
) {
  return function* () {
    const { objects, target, distance, height } = create();
    const obstacles = read(objects);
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
    extend(camera, obstacles);
    const out = cameraState.create();
    for (let i = 0; i < 64; i++) camera.update(out, 1 / 60, false);
    yield () => {
      obstacles.update?.();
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

group('Camera frame with obstacles read every frame @obstacle-frames', () => {
  bench(
    'Deoccluder, example',
    cameraFrames(
      pillars,
      (camera, obstacles) => camera.addExtension(new DeoccluderExtension({ obstacles })),
      movingScene,
    ),
  );
  bench(
    'Deoccluder, city',
    cameraFrames(
      () => city(),
      (camera, obstacles) => camera.addExtension(new DeoccluderExtension({ obstacles })),
      movingScene,
    ),
  );
});

/**
 * Whole frames of a `Klipp` whose `ClearShot` picks among `count` cameras above a target walking down the city's main
 * street, each rating its view through the buildings.
 */
function clearShotFrames(count: number, read: (objects: Object3D[]) => Obstacles) {
  return function* () {
    const { objects } = city();
    const target = makeStillPose([0, 1.5, 0]);
    const clock = makeClock();
    const clearShot = new ClearShot('coverage');
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const camera = new VirtualCamera(`camera-${i}`);
      camera.setBody(new FollowBody(target, { offset: [Math.sin(angle) * 12, 10, Math.cos(angle) * 12] }));
      camera.setAim(new HardLookAtAim(target));
      camera.addExtension(new ShotQualityEvaluatorExtension({ optimalDistance: 15, nearLimit: 0, farLimit: 60 }));
      clearShot.children.add(camera);
    }
    const klipp = new Klipp({ obstacles: read(objects) });
    klipp.add(clearShot);
    klipp.update(0.016);
    yield () => {
      target.position[0] = Math.sin((clock[0] += 0.016) * 0.2) * 40;
      klipp.update(0.016);
      return klipp.shot.position[0];
    };
  };
}

group('ClearShot through the city, whole frames @obstacle-frames', () => {
  bench('4 cameras', clearShotFrames(4, staticScene));
  bench('8 cameras', clearShotFrames(8, staticScene));
  bench('8 cameras, scene read every frame', clearShotFrames(8, movingScene));
});
