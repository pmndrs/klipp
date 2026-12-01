import { mat4, vec3, type Mat4, type Vec3, type Vec4 } from 'math';

import { castScratch } from '../internal';

import * as triangleTree from './triangleTree';
import type { TriangleTree } from './triangleTree';

/** Casts against one mesh, `M` being what the integration knows the mesh by. */
export type MeshCaster<M> = {
  /**
   * How far a sphere of `radius` gets from `from` to `to` before touching `mesh` placed by `matrix`, valid only during
   * the call: `1` all the way. `max` is the nearest touch found so far, past which nothing counts.
   */
  cast(mesh: M, matrix: Mat4, from: Vec3, to: Vec3, radius: number, max: number): number;
  /** Does now what the first `cast` against `mesh` would set up. */
  prepare?(mesh: M): void;
};

/** The instances of one mesh, in the mesh's own space. */
export type MeshInstances = {
  count: number;
  /** x, y, z and radius of a sphere holding each instance. */
  spheres: Float64Array;
  /** A sphere holding them all. */
  all: Vec4;
  /** The instances' matrices, 16 numbers each. */
  matrices: ArrayLike<number>;
};

/** A cast's way: from `from` along `delta`, as far as `max` of it, with what comes within `reach` of it in the way. */
type Way = { from: Vec3; delta: Vec3; reach: number; max: number; inverseSquaredLength: number };

type CastScratch = {
  to: Vec3;
  world: Way;
  local: Way;
  matrix: Mat4;
  inverse: Mat4;
  transposed: Mat4;
  instance: Mat4;
  placed: Mat4;
  sphere: Vec4;
};

/**
 * The meshes of a scene, read by an integration: their world spheres side by side for casts to go through, the rest
 * only looked at for the meshes in reach.
 */
export type MeshTable<M> = {
  count: number;
  /** x, y, z and radius of a world sphere holding each mesh. */
  spheres: Float64Array;
  /** The array each mesh keeps its world matrix in, 16 numbers. */
  matrices: (ArrayLike<number> | null)[];
  meshes: (M | null)[];
  /** Each mesh's instances, `null` for a mesh drawn once. */
  instances: (MeshInstances | null)[];
  /** What the cast in progress works with, kept per table so a caster can cast against another one meanwhile. */
  readonly [castScratch]: CastScratch;
};

const unitSphere: Vec4 = [0, 0, 0, 1];
const placedInstance: Vec4 = [0, 0, 0, 0];
const low: Vec3 = [0, 0, 0];
const high: Vec3 = [0, 0, 0];

const createWay = (): Way => ({ from: [0, 0, 0], delta: [0, 0, 0], reach: 0, max: 1, inverseSquaredLength: 0 });

export function create<M>(): MeshTable<M> {
  return {
    count: 0,
    spheres: new Float64Array(64 * 4),
    matrices: [],
    meshes: [],
    instances: [],
    [castScratch]: {
      to: [0, 0, 0],
      world: createWay(),
      local: createWay(),
      matrix: mat4.create(),
      inverse: mat4.create(),
      transposed: mat4.create(),
      instance: mat4.create(),
      placed: mat4.create(),
      sphere: [0, 0, 0, 0],
    },
  };
}

/** Empties `table` for the next read, letting go of what it held. */
export function clear<M>(table: MeshTable<M>): void {
  for (let i = 0; i < table.count; i++) {
    table.matrices[i] = null;
    table.meshes[i] = null;
    table.instances[i] = null;
  }
  table.count = 0;
}

/**
 * Adds `mesh`, drawn once by the world matrix in `matrix` and held by `sphere` (x, y, z, radius) in its own space. The
 * table keeps `matrix` itself, read when a cast reaches the mesh.
 */
export function add<M>(table: MeshTable<M>, mesh: M, matrix: ArrayLike<number>, sphere: Vec4): void {
  insert(table, mesh, matrix, sphere, null);
}

/** Adds `mesh`, drawn as `instances` placed by the matrix in `matrix`. */
export function addInstances<M>(
  table: MeshTable<M>,
  mesh: M,
  matrix: ArrayLike<number>,
  instances: MeshInstances,
): void {
  if (instances.count > 0) insert(table, mesh, matrix, instances.all, instances);
}

function insert<M>(
  table: MeshTable<M>,
  mesh: M,
  matrix: ArrayLike<number>,
  sphere: Vec4,
  instances: MeshInstances | null,
): void {
  if (sphere[3] < 0) return;
  const index = table.count++;
  if (table.spheres.length < table.count * 4) {
    const spheres = new Float64Array(table.spheres.length * 2);
    spheres.set(table.spheres);
    table.spheres = spheres;
  }
  const placed = triangleTree.placeSphere(table[castScratch].sphere, sphere, matrix, 0);
  const { spheres } = table;
  for (let k = 0; k < 4; k++) spheres[index * 4 + k] = placed[k];
  table.matrices[index] = matrix;
  table.meshes[index] = mesh;
  table.instances[index] = instances;
}

export function createInstances(): MeshInstances {
  return { count: 0, spheres: new Float64Array(0), all: [0, 0, 0, -1], matrices: [] };
}

/**
 * Places `count` instances of a mesh held by `sphere` by `matrices` (16 numbers each) into `out`, with a sphere holding
 * them all. Call it again when the instances move.
 */
export function placeInstances(
  out: MeshInstances,
  sphere: Vec4,
  matrices: ArrayLike<number>,
  count: number,
): MeshInstances {
  if (out.spheres.length < count * 4) out.spheres = new Float64Array(count * 4);
  out.count = count;
  out.matrices = matrices;
  const { spheres, all } = out;
  vec3.set(low, Infinity, Infinity, Infinity);
  vec3.set(high, -Infinity, -Infinity, -Infinity);
  for (let i = 0; i < count; i++) {
    spheres.set(triangleTree.placeSphere(placedInstance, sphere, matrices, i * 16), i * 4);
    for (let axis = 0; axis < 3; axis++) {
      low[axis] = Math.min(low[axis], placedInstance[axis] - placedInstance[3]);
      high[axis] = Math.max(high[axis], placedInstance[axis] + placedInstance[3]);
    }
  }
  for (let axis = 0; axis < 3; axis++) all[axis] = (low[axis] + high[axis]) / 2;
  all[3] = count > 0 ? 0 : -1;
  for (let i = 0; i < count; i++) {
    const distance = Math.hypot(spheres[i * 4] - all[0], spheres[i * 4 + 1] - all[1], spheres[i * 4 + 2] - all[2]);
    all[3] = Math.max(all[3], distance + spheres[i * 4 + 3]);
  }
  return out;
}

/** How far a sphere of `radius` gets from `from` to `to` among `table`'s meshes: `1` all the way. */
export function cast<M>(table: MeshTable<M>, caster: MeshCaster<M>, from: Vec3, to: Vec3, radius: number): number {
  const scratch = table[castScratch];
  const { world } = scratch;
  vec3.subtract(world.delta, to, from);
  const squaredLength = vec3.squaredLength(world.delta);
  if (squaredLength === 0) return 1;
  world.inverseSquaredLength = 1 / squaredLength;
  vec3.copy(world.from, from);
  vec3.copy(scratch.to, to);
  world.reach = radius > 0 ? radius : 0;
  world.max = 1;
  const { count, spheres } = table;
  for (let i = nextInReach(world, spheres, 0, count); i < count; i = nextInReach(world, spheres, i + 1, count)) {
    const matrix = table.matrices[i]!;
    for (let k = 0; k < 16; k++) scratch.matrix[k] = matrix[k];
    const instances = table.instances[i];
    if (instances) castInstances(table, caster, table.meshes[i]!, instances);
    else castPlaced(table, caster, table.meshes[i]!, scratch.matrix);
  }
  return world.max;
}

/** Tests the instances in the mesh's own space, where their spheres stay put while the mesh moves. */
function castInstances<M>(table: MeshTable<M>, caster: MeshCaster<M>, mesh: M, instances: MeshInstances): void {
  const scratch = table[castScratch];
  const { world, local, matrix, inverse } = scratch;
  if (!mat4.invert(inverse, matrix)) return;
  vec3.transformMat4(local.from, world.from, inverse);
  mat4.multiply3x3Vec(local.delta, inverse, world.delta);
  const stretch = triangleTree.placeSphere(scratch.sphere, unitSphere, mat4.transpose(scratch.transposed, inverse), 0);
  local.reach = world.reach * stretch[3];
  local.inverseSquaredLength = 1 / vec3.squaredLength(local.delta);
  const { spheres, matrices, count } = instances;
  local.max = world.max;
  for (let i = nextInReach(local, spheres, 0, count); i < count; i = nextInReach(local, spheres, i + 1, count)) {
    for (let k = 0; k < 16; k++) scratch.instance[k] = matrices[i * 16 + k];
    castPlaced(table, caster, mesh, mat4.multiply(scratch.placed, matrix, scratch.instance));
    local.max = world.max;
  }
}

function castPlaced<M>(table: MeshTable<M>, caster: MeshCaster<M>, mesh: M, matrix: Mat4): void {
  const { world, to } = table[castScratch];
  world.max = Math.min(world.max, caster.cast(mesh, matrix, world.from, to, world.reach, world.max));
}

/** The first of the spheres from `start` to `end` in `spheres` (x, y, z, radius) within reach of `way`, or `end`. */
function nextInReach(way: Way, spheres: Float64Array, start: number, end: number): number {
  const { from, delta, reach, max, inverseSquaredLength } = way;
  const fromX = from[0];
  const fromY = from[1];
  const fromZ = from[2];
  const deltaX = delta[0];
  const deltaY = delta[1];
  const deltaZ = delta[2];
  for (let i = start; i < end; i++) {
    const x = spheres[i * 4] - fromX;
    const y = spheres[i * 4 + 1] - fromY;
    const z = spheres[i * 4 + 2] - fromZ;
    let along = (x * deltaX + y * deltaY + z * deltaZ) * inverseSquaredLength;
    along = along < 0 ? 0 : along > max ? max : along;
    const dx = x - deltaX * along;
    const dy = y - deltaY * along;
    const dz = z - deltaZ * along;
    const within = spheres[i * 4 + 3] + reach;
    if (dx * dx + dy * dy + dz * dz <= within * within) return i;
  }
  return end;
}

/** A caster sweeping the sphere exactly against both sides of the triangles in the tree `treeOf` gives for a mesh. */
export function createTreeCaster<M>(treeOf: (mesh: M) => TriangleTree | null): MeshCaster<M> {
  const delta: Vec3 = [0, 0, 0];
  return {
    cast: (mesh, matrix, from, to, radius, max) => {
      const tree = treeOf(mesh);
      return tree ? triangleTree.cast(tree, matrix, from, vec3.subtract(delta, to, from), radius, max) : 1;
    },
    prepare: (mesh) => {
      treeOf(mesh);
    },
  };
}
