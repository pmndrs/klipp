import { bench, group } from '@pmndrs/labs';
import { vec3, type Vec3 } from 'math';
import { BoxGeometry, Group, Mesh, type Object3D } from 'three';

import * as deoccluder from '../../src/core/extension/deoccluder';
import type { Obstacles } from '../../src/core/Obstacles';
import { combineObstacles } from '../../src/core/obstacles/combineObstacles';

import { MeshObstaclesThree } from '../../src/three/obstacles/MeshObstaclesThree';

import { city, instancedCity, material, mergedCity, pillars, staticScene, terrain, type Scene } from './obstacleScenes';

const { cameraRadius, minimumDistanceFromTarget } = deoccluder.createParams();

/** 64 casts around the target, each from where `Deoccluder` starts to a camera. */
function castsAround({ target, distance, height }: Scene): { from: Vec3; to: Vec3 }[] {
  return Array.from({ length: 64 }, (_, i) => {
    const angle = (i / 64) * Math.PI * 2;
    const to: Vec3 = [target[0] + Math.sin(angle) * distance, height, target[2] + Math.cos(angle) * distance];
    const way = vec3.normalize([0, 0, 0], vec3.subtract([0, 0, 0], to, target));
    return { from: vec3.scaleAndAdd([0, 0, 0], target, way, minimumDistanceFromTarget + cameraRadius), to };
  });
}

/** Casts around `create`'s scene one at a time, with its trees built in setup. */
function casting(create: () => Scene, obstaclesOf: (objects: Object3D[]) => Obstacles, radius = cameraRadius) {
  return function* () {
    const scene = create();
    const obstacles = obstaclesOf(scene.objects);
    const casts = castsAround(scene);
    for (const { from, to } of casts) obstacles.cast(from, to, radius);
    let i = 0;
    yield () => {
      const cast = casts[i++ % casts.length];
      return obstacles.cast(cast.from, cast.to, radius);
    };
  };
}

/** Asks around `create`'s scene whether anything is in the way, through `blocks` where the obstacles have it. */
function blocking(create: () => Scene, obstaclesOf: (objects: Object3D[]) => Obstacles, radius = cameraRadius) {
  return function* () {
    const scene = create();
    const obstacles = obstaclesOf(scene.objects);
    const casts = castsAround(scene);
    const blocked = (from: Vec3, to: Vec3) =>
      obstacles.blocks ? obstacles.blocks(from, to, radius) : obstacles.cast(from, to, radius) < 1;
    for (const { from, to } of casts) blocked(from, to);
    let i = 0;
    yield () => {
      const cast = casts[i++ % casts.length];
      return blocked(cast.from, cast.to);
    };
  };
}

const scenes: [string, () => Scene][] = [
  ['8 meshes, 400 triangles (example)', pillars],
  ['841 meshes, 10k triangles (city)', () => city()],
  ['9801 meshes, 118k triangles (big city)', () => city(50)],
  ['1 mesh, 10k triangles (city merged)', mergedCity],
  ['841 instances, 10k triangles (city instanced)', instancedCity],
  ['1 mesh, 320k triangles (terrain)', terrain],
];

/** `MeshObstaclesThree` reading the scene before every cast, as the first cast of a frame does. */
function readingEachCast(objects: Object3D[]): Obstacles {
  const obstacles = new MeshObstaclesThree(objects);
  return {
    cast: (from, to, radius) => {
      obstacles.update();
      return obstacles.cast(from, to, radius);
    },
  };
}

for (const [name, create] of scenes) {
  group(`Obstacles.cast, ${name} @obstacles`, () => {
    bench('MeshObstaclesThree, read and cast', casting(create, readingEachCast));
    bench(
      'MeshObstaclesThree, cast',
      casting(create, (objects) => new MeshObstaclesThree(objects)),
    );
    bench('MeshObstaclesThree, cast in a static scene', casting(create, staticScene));
    bench(
      'MeshObstaclesThree, cast a ray',
      casting(create, (objects) => new MeshObstaclesThree(objects), 0),
    );
    bench(
      'MeshObstaclesThree, blocks',
      blocking(create, (objects) => new MeshObstaclesThree(objects)),
    );
    bench('MeshObstaclesThree, blocks in a static scene', blocking(create, staticScene));
    bench('MeshObstaclesThree, blocks a ray in a static scene', blocking(create, staticScene, 0));
  });
}

/** Cars in the two streets of the city, as a world before the city's. */
function carsAndCity(): Scene {
  const cars = new Group();
  const car = new BoxGeometry(1.8, 1.5, 4);
  for (let i = -12; i <= 12; i++) {
    const along = new Mesh(car, material);
    along.position.set(1.5, 0.75, i * 5 + 2);
    const across = new Mesh(car, material);
    across.position.set(i * 5 - 2, 0.75, -1.5);
    across.rotation.y = Math.PI / 2;
    cars.add(along, across);
  }
  cars.updateMatrixWorld(true);
  const town = city();
  return { ...town, objects: [cars, ...town.objects] };
}

/** Each of `objects` as its own static world. */
const worlds = (objects: Object3D[]): Obstacles[] => objects.map((object) => staticScene([object]));

group('Two worlds, 841 meshes and 50 cars @obstacles', () => {
  bench(
    'combineObstacles, cars first',
    casting(carsAndCity, (objects) => combineObstacles(worlds(objects))),
  );
});
