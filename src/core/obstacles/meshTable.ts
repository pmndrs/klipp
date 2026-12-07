import { mat4, vec3, type Mat4, type Vec3, type Vec4 } from 'math';

import { castScratch, sphereIndex } from '../internal';

import * as boxTree from './boxTree';
import * as triangleTree from './triangleTree';
import type { BoxTree } from './boxTree';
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
  [sphereIndex]: BoxTree | null;
};

/** A cast's way: from `from` along `delta`, as far as `max` of it, with what comes within `reach` of it in the way. */
type Way = {
  from: Vec3;
  delta: Vec3;
  reach: number;
  max: number;
  inverseSquaredLength: number;
  /** `1 / delta` on each axis, `0` where it doesn't move. */
  slope: Vec3;
  stackNodes: Int32Array;
  stackEntries: Float64Array;
};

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
  [sphereIndex]: BoxTree | null;
};

const unitSphere: Vec4 = [0, 0, 0, 1];
const scratchPlacedInstance: Vec4 = [0, 0, 0, 0];
const scratchLow: Vec3 = [0, 0, 0];
const scratchHigh: Vec3 = [0, 0, 0];

const createWay = (): Way => ({
  from: [0, 0, 0],
  delta: [0, 0, 0],
  reach: 0,
  max: 1,
  inverseSquaredLength: 0,
  slope: [0, 0, 0],
  stackNodes: new Int32Array(boxTree.STACK_SIZE),
  stackEntries: new Float64Array(boxTree.STACK_SIZE),
});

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
    [sphereIndex]: null,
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
  table[sphereIndex] = null;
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
  table[sphereIndex] = null;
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
  return { count: 0, spheres: new Float64Array(0), all: [0, 0, 0, -1], matrices: [], [sphereIndex]: null };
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
  out[sphereIndex] = null;
  const { spheres, all } = out;
  vec3.set(scratchLow, Infinity, Infinity, Infinity);
  vec3.set(scratchHigh, -Infinity, -Infinity, -Infinity);
  for (let i = 0; i < count; i++) {
    spheres.set(triangleTree.placeSphere(scratchPlacedInstance, sphere, matrices, i * 16), i * 4);
    for (let axis = 0; axis < 3; axis++) {
      scratchLow[axis] = Math.min(scratchLow[axis], scratchPlacedInstance[axis] - scratchPlacedInstance[3]);
      scratchHigh[axis] = Math.max(scratchHigh[axis], scratchPlacedInstance[axis] + scratchPlacedInstance[3]);
    }
  }
  for (let axis = 0; axis < 3; axis++) all[axis] = (scratchLow[axis] + scratchHigh[axis]) / 2;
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
  const index = table[sphereIndex];
  if (index) {
    castIndexed(table, caster, world, index, table.spheres, null, null);
    return world.max;
  }
  const { count, spheres } = table;
  for (let i = nextInReach(world, spheres, 0, count); i < count; i = nextInReach(world, spheres, i + 1, count)) {
    castMesh(table, caster, i);
  }
  return world.max;
}

function castMesh<M>(table: MeshTable<M>, caster: MeshCaster<M>, i: number): void {
  const scratch = table[castScratch];
  const matrix = table.matrices[i]!;
  for (let k = 0; k < 16; k++) scratch.matrix[k] = matrix[k];
  const instances = table.instances[i];
  if (instances) castInstances(table, caster, table.meshes[i]!, instances);
  else castPlaced(table, caster, table.meshes[i]!, scratch.matrix);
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
  local.max = world.max;
  const { spheres, count } = instances;
  const index = instances[sphereIndex];
  if (index) {
    castIndexed(table, caster, local, index, spheres, mesh, instances);
    return;
  }
  for (let i = nextInReach(local, spheres, 0, count); i < count; i = nextInReach(local, spheres, i + 1, count)) {
    castInstance(table, caster, mesh, instances, i);
  }
}

function castInstance<M>(table: MeshTable<M>, caster: MeshCaster<M>, mesh: M, instances: MeshInstances, i: number) {
  const scratch = table[castScratch];
  const { matrices } = instances;
  for (let k = 0; k < 16; k++) scratch.instance[k] = matrices[i * 16 + k];
  castPlaced(table, caster, mesh, mat4.multiply(scratch.placed, scratch.matrix, scratch.instance));
  scratch.local.max = scratch.world.max;
}

/**
 * Casts against the spheres of `index` within reach of `way`, nearest boxes first so near touches cut off the rest:
 * the table's meshes, or the `instances` of `mesh`.
 */
function castIndexed<M>(
  table: MeshTable<M>,
  caster: MeshCaster<M>,
  way: Way,
  index: BoxTree,
  spheres: Float64Array,
  mesh: M | null,
  instances: MeshInstances | null,
): void {
  const { boxes, nodes, order } = index;
  if (nodes.length === 0) return;
  const { delta, slope, stackNodes, stackEntries } = way;
  for (let axis = 0; axis < 3; axis++) slope[axis] = delta[axis] === 0 ? 0 : 1 / delta[axis];
  let top = push(way, 0, enterBox(way, boxes, 0), 0);
  while (top > 0) {
    top--;
    if (stackEntries[top] >= way.max) continue;
    const node = stackNodes[top];
    const count = nodes[node * 2 + 1];
    if (count > 0) {
      for (let k = nodes[node * 2], end = k + count; k < end; k++) {
        const i = order[k];
        if (nextInReach(way, spheres, i, i + 1) !== i) continue;
        if (instances) castInstance(table, caster, mesh!, instances, i);
        else castMesh(table, caster, i);
      }
      continue;
    }
    const left = node + 1;
    const right = nodes[node * 2];
    const leftEntry = enterBox(way, boxes, left);
    const rightEntry = enterBox(way, boxes, right);
    if (leftEntry <= rightEntry) top = push(way, left, leftEntry, push(way, right, rightEntry, top));
    else top = push(way, right, rightEntry, push(way, left, leftEntry, top));
  }
}

function push(way: Way, node: number, entry: number, top: number): number {
  if (entry >= way.max) return top;
  way.stackNodes[top] = node;
  way.stackEntries[top] = entry;
  return top + 1;
}

/** Fraction at which `way` enters `node`'s box grown by its reach, or `Infinity` if not before its `max`. */
function enterBox(way: Way, boxes: Float32Array, node: number): number {
  const { from, slope, reach } = way;
  let near = 0;
  let far = way.max;
  for (let axis = 0; axis < 3; axis++) {
    const low = boxes[node * 6 + axis] - reach;
    const high = boxes[node * 6 + 3 + axis] + reach;
    if (slope[axis] === 0) {
      if (from[axis] < low || from[axis] > high) return Infinity;
      continue;
    }
    const t0 = (low - from[axis]) * slope[axis];
    const t1 = (high - from[axis]) * slope[axis];
    near = Math.max(near, Math.min(t0, t1));
    far = Math.min(far, Math.max(t0, t1));
    if (near > far) return Infinity;
  }
  return near;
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
