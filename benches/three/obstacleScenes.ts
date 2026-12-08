import type { Vec3 } from 'math';
import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type BufferGeometry,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import type { Obstacles } from '../../src/core/Obstacles';

import { MeshObstaclesThree } from '../../src/three/obstacles/MeshObstaclesThree';

export const material = new MeshBasicMaterial();

export type Scene = {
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
export function pillars(): Scene {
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

export function city(half = 15): Scene {
  const group = new Group();
  const box = new BoxGeometry();
  for (const matrix of buildings(half)) {
    const mesh = new Mesh(box, material);
    mesh.applyMatrix4(matrix);
    group.add(mesh);
  }
  return scene(group, [0, 1.5, 3], 9, 4);
}

export function mergedCityGeometry(): BufferGeometry {
  const box = new BoxGeometry();
  return mergeGeometries(buildings().map((matrix) => box.clone().applyMatrix4(matrix)));
}

export function mergedCity(): Scene {
  return scene(new Mesh(mergedCityGeometry(), material), [0, 1.5, 3], 9, 4);
}

export function instancedCity(): Scene {
  const matrices = buildings();
  const mesh = new InstancedMesh(new BoxGeometry(), material, matrices.length);
  matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
  return scene(mesh, [0, 1.5, 3], 9, 4);
}

/** 200 by 200 units of rolling ground in `segments` squared rows of two triangles. */
export function terrainGeometry(segments = 400): BufferGeometry {
  const geometry = new PlaneGeometry(200, 200, segments, segments).rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    position.setY(i, 2 * Math.sin(position.getX(i) * 0.3) * Math.cos(position.getZ(i) * 0.3));
  }
  return geometry;
}

export function terrain(): Scene {
  return scene(new Mesh(terrainGeometry(), material), [0, 1.5, 0], 9, 2.5);
}

/** `MeshObstaclesThree` reading the scene once, with trees over its boxes. */
export function staticScene(objects: Object3D[]): Obstacles {
  const obstacles = new MeshObstaclesThree(objects);
  obstacles.autoUpdate = false;
  return obstacles;
}
