import { vec4, type Vec4 } from 'math';
import {
  Layers,
  type BatchedMesh,
  type BufferAttribute,
  type BufferGeometry,
  type InstancedMesh,
  type InterleavedBufferAttribute,
  type Mesh,
  type Object3D,
} from 'three';

import * as meshTable from '../../core/obstacles/meshTable';
import * as triangleTree from '../../core/obstacles/triangleTree';
import { MeshObstacles } from '../../core/obstacles/MeshObstacles';
import type { MeshCaster, MeshInstances, MeshTable } from '../../core/obstacles/meshTable';
import type { TriangleTree } from '../../core/obstacles/triangleTree';

import type { RefLike } from '../resolve/Target';

export type MeshObstaclesThreeOptions = {
  /** Objects or refs that never block, with their children, like the target itself. */
  ignore?: (Object3D | RefLike<Object3D | null>)[];
  /** Casts against each mesh in reach. By default an exact sweep through a tree of the geometry's triangles. */
  caster?: MeshCaster<Mesh>;
};

type Position = BufferAttribute | InterleavedBufferAttribute;

type CachedTree = {
  tree: TriangleTree;
  position: Position;
  index: BufferAttribute | null;
  version: number;
  start: number;
  count: number;
};

type CachedInstances = {
  instances: MeshInstances;
  matrices: InstancedMesh['instanceMatrix'];
  version: number;
  count: number;
  /** The geometry's bounding sphere they were placed from. */
  sphere: Vec4;
};

const trees = new WeakMap<BufferGeometry, CachedTree>();
const instanced = new WeakMap<InstancedMesh, CachedInstances>();
const scratchSphere: Vec4 = [0, 0, 0, 0];

/** Sweeps the sphere exactly against the triangles of the mesh's geometry, built into a tree again when they change. */
const geometryTrees = meshTable.createTreeCaster<Mesh>((mesh) =>
  mesh.geometry.attributes.position ? treeOf(mesh.geometry) : null,
);

/** `MeshObstacles` of the meshes under three.js objects, each instance of an instanced one, a skinned one at rest. */
export class MeshObstaclesThree extends MeshObstacles<Mesh> {
  /** Objects whose meshes block, with their children, hidden ones too. */
  objects: Object3D[];
  /** Objects or refs that never block, with their children. */
  ignore: (Object3D | RefLike<Object3D | null>)[];
  /** Layers an object shares to block. Its children are checked on their own. */
  readonly layers = new Layers();

  constructor(objects: Object3D[] = [], { ignore = [], caster = geometryTrees }: MeshObstaclesThreeOptions = {}) {
    super(caster);
    this.objects = objects;
    this.ignore = ignore;
  }

  protected override readScene(table: MeshTable<Mesh>): void {
    for (let i = 0; i < this.objects.length; i++) {
      // A scene read once is often read before its first render, which is where three sets world matrices.
      if (!this.autoUpdate) this.objects[i].updateWorldMatrix(true, true);
      this.readObject(table, this.objects[i]);
    }
  }

  private readObject(table: MeshTable<Mesh>, object: Object3D): void {
    if (this.ignore.length > 0 && ignores(this.ignore, object)) return;
    if (object.layers.test(this.layers) && isSolid(object)) {
      if ((object as InstancedMesh).isInstancedMesh) {
        const instances = instancesOf(object as InstancedMesh);
        if (instances) meshTable.addInstances(table, object, object.matrixWorld.elements, instances);
      } else if (boundingSphereOf(object.geometry, scratchSphere)) {
        meshTable.add(table, object, object.matrixWorld.elements, scratchSphere);
      }
    }
    const { children } = object;
    for (let i = 0; i < children.length; i++) this.readObject(table, children[i]);
  }
}

function ignores(ignore: (Object3D | RefLike<Object3D | null>)[], object: Object3D): boolean {
  for (let i = 0; i < ignore.length; i++) {
    const entry = ignore[i];
    if (('current' in entry ? entry.current : entry) === object) return true;
  }
  return false;
}

function isSolid(object: Object3D): object is Mesh {
  return (object as Mesh).isMesh === true && (object as BatchedMesh).isBatchedMesh !== true;
}

/** Writes `geometry`'s bounding sphere to `out`. Returns `false` for a geometry with nothing to hit. */
function boundingSphereOf(geometry: BufferGeometry, out: Vec4): boolean {
  if (!geometry.attributes.position) return false;
  if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
  const { center, radius } = geometry.boundingSphere!;
  out[0] = center.x;
  out[1] = center.y;
  out[2] = center.z;
  out[3] = radius;
  return radius >= 0;
}

/** `mesh`'s instances, placed again when they move or the geometry's bounding sphere changes. */
function instancesOf(mesh: InstancedMesh): MeshInstances | null {
  const { geometry, instanceMatrix, count } = mesh;
  if (count === 0 || !boundingSphereOf(geometry, scratchSphere)) return null;
  let cached = instanced.get(mesh);
  if (
    cached &&
    cached.matrices === instanceMatrix &&
    cached.version === instanceMatrix.version &&
    cached.count === count &&
    vec4.exactEquals(cached.sphere, scratchSphere)
  ) {
    return cached.instances;
  }
  if (!cached) {
    cached = {
      instances: meshTable.createInstances(),
      matrices: instanceMatrix,
      version: 0,
      count: 0,
      sphere: [0, 0, 0, 0],
    };
    instanced.set(mesh, cached);
  }
  meshTable.placeInstances(cached.instances, scratchSphere, instanceMatrix.array, count);
  cached.matrices = instanceMatrix;
  cached.version = instanceMatrix.version;
  cached.count = count;
  vec4.copy(cached.sphere, scratchSphere);
  return cached.instances;
}

/** The tree of `geometry`'s triangles in its draw range, built again when they change. */
function treeOf(geometry: BufferGeometry): TriangleTree {
  const position = geometry.attributes.position as Position;
  const { index } = geometry;
  const { start, count } = geometry.drawRange;
  const version = versionOf(position) + (index ? index.version : 0);
  const cached = trees.get(geometry);
  if (
    cached &&
    cached.position === position &&
    cached.index === index &&
    cached.version === version &&
    cached.start === start &&
    cached.count === count
  ) {
    return cached.tree;
  }
  const tree = triangleTree.create(positionsOf(position), trianglesOf(position, index, start, count));
  trees.set(geometry, { tree, position, index, version, start, count });
  return tree;
}

function versionOf(position: Position): number {
  return (position as InterleavedBufferAttribute).isInterleavedBufferAttribute
    ? (position as InterleavedBufferAttribute).data.version
    : (position as BufferAttribute).version;
}

function positionsOf(position: Position): Float32Array {
  const { array } = position;
  if (
    !(position as InterleavedBufferAttribute).isInterleavedBufferAttribute &&
    !position.normalized &&
    position.itemSize === 3 &&
    array instanceof Float32Array
  ) {
    return array;
  }
  const positions = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    positions[i * 3] = position.getX(i);
    positions[i * 3 + 1] = position.getY(i);
    positions[i * 3 + 2] = position.getZ(i);
  }
  return positions;
}

function trianglesOf(
  position: Position,
  index: BufferAttribute | null,
  start: number,
  count: number,
): Uint16Array | Uint32Array {
  const first = Math.max(0, start);
  const end = Math.min(index ? index.count : position.count, start + count);
  const length = Math.max(0, Math.floor((end - first) / 3) * 3);
  const array = index?.array;
  if (array instanceof Uint16Array || array instanceof Uint32Array) return array.subarray(first, first + length);
  const triangles = new Uint32Array(length);
  if (array) triangles.set(array.subarray(first, first + length));
  else for (let i = 0; i < length; i++) triangles[i] = first + i;
  return triangles;
}
