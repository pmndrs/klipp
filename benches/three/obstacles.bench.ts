import { bench, group } from '@pmndrs/labs';
import { vec3, type Vec3 } from 'math';
import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  TorusKnotGeometry,
  type BufferGeometry,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import * as cameraState from '../../src/core/cameraState';
import * as deoccluder from '../../src/core/extension/deoccluder';
import * as triangleTree from '../../src/core/obstacles/triangleTree';
import { DecolliderExtension } from '../../src/core/extension/DecolliderExtension';
import { DeoccluderExtension } from '../../src/core/extension/DeoccluderExtension';
import { ShotQualityEvaluatorExtension } from '../../src/core/extension/ShotQualityEvaluatorExtension';
import type { Obstacles } from '../../src/core/Obstacles';
import { combineObstacles } from '../../src/core/obstacles/combineObstacles';
import { VirtualCamera } from '../../src/core/VirtualCamera';

import { MeshObstaclesThree } from '../../src/three/obstacles/MeshObstaclesThree';

const { cameraRadius, minimumDistanceFromTarget } = deoccluder.createParams();
const material = new MeshBasicMaterial();

type Scene = {
  objects: Object3D[];
  /** Where the camera looks, so where the casts start from. */
  target: Vec3;
  /** Distance and height of the cameras around `target`. */
  distance: number;
  height: number;
};

function scene(object: Object3D, target: Vec3, distance: number, height: number): Scene {
  object.updateMatrixWorld(true);
  return { objects: [object], target, distance, height };
}

/** Six pillars and two walls around the target, as in the example. */
function pillars(): Scene {
  const group = new Group();
  const pillar = new CylinderGeometry(0.35, 0.35, 4, 16);
  const wall = new BoxGeometry(4, 3, 0.3);
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + 0.3;
    const mesh = new Mesh(pillar, material);
    mesh.position.set(Math.sin(angle) * 4.5, 2, Math.cos(angle) * 4.5);
    group.add(mesh);
  }
  for (const angle of [Math.PI * 0.55, Math.PI * 1.45]) {
    const mesh = new Mesh(wall, material);
    mesh.position.set(Math.sin(angle) * 6.5, 1.5, Math.cos(angle) * 6.5);
    mesh.rotation.y = angle;
    group.add(mesh);
  }
  return scene(group, [0, 1.5, 0], 8, 3.5);
}

/** Matrices of buildings of seeded random size in a grid `half` blocks each way, with two streets through the middle. */
function buildings(half = 15): Matrix4[] {
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const matrices: Matrix4[] = [];
  for (let x = -half; x < half; x++) {
    for (let z = -half; z < half; z++) {
      if (x === 0 || z === 0) continue;
      const height = 3 + random() * 17;
      const scale = new Matrix4().makeScale(2 + random() * 2, height, 2 + random() * 2);
      matrices.push(scale.setPosition(x * 6, height / 2, z * 6));
    }
  }
  return matrices;
}

function city(half = 15): Scene {
  const group = new Group();
  const box = new BoxGeometry();
  for (const matrix of buildings(half)) {
    const mesh = new Mesh(box, material);
    mesh.applyMatrix4(matrix);
    group.add(mesh);
  }
  return scene(group, [0, 1.5, 3], 9, 4);
}

function mergedCityGeometry(): BufferGeometry {
  const box = new BoxGeometry();
  return mergeGeometries(buildings().map((matrix) => box.clone().applyMatrix4(matrix)));
}

function mergedCity(): Scene {
  return scene(new Mesh(mergedCityGeometry(), material), [0, 1.5, 3], 9, 4);
}

function instancedCity(): Scene {
  const matrices = buildings();
  const mesh = new InstancedMesh(new BoxGeometry(), material, matrices.length);
  matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
  return scene(mesh, [0, 1.5, 3], 9, 4);
}

/** 200 by 200 units of rolling ground in `segments` squared rows of two triangles. */
function terrainGeometry(segments = 400): BufferGeometry {
  const geometry = new PlaneGeometry(200, 200, segments, segments).rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    position.setY(i, 2 * Math.sin(position.getX(i) * 0.3) * Math.cos(position.getZ(i) * 0.3));
  }
  return geometry;
}

function terrain(): Scene {
  return scene(new Mesh(terrainGeometry(), material), [0, 1.5, 0], 9, 2.5);
}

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

/** `MeshObstaclesThree` reading the scene once, with trees over its boxes. */
function staticScene(objects: Object3D[]): Obstacles {
  const obstacles = new MeshObstaclesThree(objects);
  obstacles.autoUpdate = false;
  return obstacles;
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

/** One camera frame circling the target of `create`'s static scene, with the Extensions `extend` adds. */
function cameraFrames(create: () => Scene, extend: (camera: VirtualCamera, obstacles: Obstacles) => void) {
  return function* () {
    const { objects, target, distance, height } = create();
    const camera = new VirtualCamera('circling');
    let angle = 0;
    camera.body = {
      update: (out) => {
        angle += 0.01;
        vec3.set(out.position, target[0] + Math.sin(angle) * distance, height, target[2] + Math.cos(angle) * distance);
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
  group(`Camera frame with obstacles, ${name} @obstacles`, () => {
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

group('Camera frame into obstacles, example @obstacles', () => {
  bench(
    'Decollider',
    cameraFrames(intoWalls, (camera, obstacles) => {
      camera.addExtension(new DecolliderExtension({ obstacles }));
    }),
  );
});

/** The terrain with the camera circling low enough to go under its hills part of the way. */
const lowOverTerrain = (): Scene => ({ ...terrain(), height: 1 });

group('Camera frame with terrain, 320k triangles @obstacles', () => {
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

/** `triangles` in a seeded random order, as in a mesh whose triangles follow no pattern in space. */
function shuffled(triangles: Uint32Array): Uint32Array {
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = triangles.length / 3 - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    for (let k = 0; k < 3; k++) {
      const kept = triangles[i * 3 + k];
      triangles[i * 3 + k] = triangles[j * 3 + k];
      triangles[j * 3 + k] = kept;
    }
  }
  return triangles;
}

type Triangles = { positions: Float32Array; triangles: Uint32Array };

const trianglesOf = (geometry: BufferGeometry, order = (triangles: Uint32Array) => triangles): Triangles => ({
  positions: geometry.attributes.position.array as Float32Array,
  triangles: order(Uint32Array.from(geometry.index!.array)),
});

const geometries: [string, () => Triangles][] = [
  ['10k triangles (city merged)', () => trianglesOf(mergedCityGeometry())],
  ['205k triangles (torus knot)', () => trianglesOf(new TorusKnotGeometry(1, 0.3, 1600, 64))],
  ['320k triangles (terrain)', () => trianglesOf(terrainGeometry())],
  ['1M triangles (terrain)', () => trianglesOf(terrainGeometry(707))],
  ['1M triangles in random order (terrain)', () => trianglesOf(terrainGeometry(707), shuffled)],
];

group('Tree build @obstacles', () => {
  for (const [name, create] of geometries) {
    bench(`triangleTree, ${name}`, function* () {
      const { positions, triangles } = create();
      yield () => triangleTree.create(positions, triangles);
    });
  }
});

group('Prepare @obstacles', () => {
  bench('MeshObstaclesThree.prepare, 1M triangles (terrain) changed', function* () {
    const mesh = new Mesh(terrainGeometry(707), material);
    const obstacles = new MeshObstaclesThree([mesh]);
    yield () => {
      mesh.geometry.index!.needsUpdate = true;
      obstacles.prepare();
      return obstacles.table.count;
    };
  });
});
