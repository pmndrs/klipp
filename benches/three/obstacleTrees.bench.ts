import { bench, group } from '@pmndrs/labs';
import { Mesh, TorusKnotGeometry, type BufferGeometry } from 'three';

import * as triangleTree from '../../src/core/obstacles/triangleTree';

import { MeshObstaclesThree } from '../../src/three/obstacles/MeshObstaclesThree';

import { material, mergedCityGeometry, terrainGeometry } from './obstacleScenes';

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

group('Tree build @obstacle-trees', () => {
  for (const [name, create] of geometries) {
    bench(`triangleTree, ${name}`, function* () {
      const { positions, triangles } = create();
      yield () => triangleTree.create(positions, triangles);
    });
  }
});

group('Prepare @obstacle-trees', () => {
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
