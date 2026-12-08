import { mat4, vec3, type Mat4, type Vec3, type Vec4 } from 'math';
import { box3, type Box3 } from 'math/shapes';

import { boxIndex, castScratch } from '../internal';

import * as boxTree from './boxTree';
import * as triangleTree from './triangleTree';
import type { BoxTree } from './boxTree';
import type { TriangleTree } from './triangleTree';

/** Casts against one mesh, `M` being what the integration knows the mesh by. */
export type MeshCaster<M> = {
  /**
   * How far a sphere of `radius` gets from `from` to `to` before touching `mesh` placed by `matrix`, valid only during
   * the call: `1` all the way. `max` is the nearest touch found so far, past which nothing counts. With `anyTouch` any
   * touch below `max` will do, so it can stop at the first one it finds.
   */
  cast(mesh: M, matrix: Mat4, from: Vec3, to: Vec3, radius: number, max: number, anyTouch: boolean): number;
  /** Does now what the first `cast` against `mesh` would set up. */
  prepare?(mesh: M): void;
};

/** The instances of one mesh, in the mesh's own space. */
export type MeshInstances = {
  count: number;
  /** A box holding each instance: min x, y, z, then max x, y, z. */
  boxes: Float64Array;
  /** A box holding them all. */
  all: Box3;
  /** The instances' matrices, 16 numbers each. */
  matrices: ArrayLike<number>;
  [boxIndex]: BoxTree | null;
};

/** A cast's way: from `from` along `delta`, as far as `max` of it, with what comes within `reach` of it in the way. */
type Way = {
  from: Vec3;
  delta: Vec3;
  reach: number;
  max: number;
  /** `1 / delta` on each axis, `0` where it doesn't move. */
  slope: Vec3;
  stackNodes: Int32Array;
  stackEntries: Float64Array;
};

type CastScratch = {
  to: Vec3;
  anyTouch: boolean;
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
 * The meshes of a scene, read by an integration: their world boxes side by side for casts to go through, the rest only
 * looked at for the meshes in reach.
 */
export type MeshTable<M> = {
  count: number;
  /** A world box holding each mesh: min x, y, z, then max x, y, z. */
  boxes: Float64Array;
  /** The array each mesh keeps its world matrix in, 16 numbers. */
  matrices: (ArrayLike<number> | null)[];
  meshes: (M | null)[];
  /** Each mesh's instances, `null` for a mesh drawn once. */
  instances: (MeshInstances | null)[];
  /** What the cast in progress works with, kept per table so a caster can cast against another one meanwhile. */
  readonly [castScratch]: CastScratch;
  [boxIndex]: BoxTree | null;
};

const unitSphere: Vec4 = [0, 0, 0, 1];

const createWay = (): Way => ({
  from: [0, 0, 0],
  delta: [0, 0, 0],
  reach: 0,
  max: 1,
  slope: [0, 0, 0],
  stackNodes: new Int32Array(boxTree.STACK_SIZE),
  stackEntries: new Float64Array(boxTree.STACK_SIZE),
});

export function create<M>(): MeshTable<M> {
  return {
    count: 0,
    boxes: new Float64Array(64 * 6),
    matrices: [],
    meshes: [],
    instances: [],
    [castScratch]: {
      to: [0, 0, 0],
      anyTouch: false,
      world: createWay(),
      local: createWay(),
      matrix: mat4.create(),
      inverse: mat4.create(),
      transposed: mat4.create(),
      instance: mat4.create(),
      placed: mat4.create(),
      sphere: [0, 0, 0, 0],
    },
    [boxIndex]: null,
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
  table[boxIndex] = null;
}

/**
 * Adds `mesh`, drawn once by the world matrix in `matrix` and held by `box` in its own space. The table keeps `matrix`
 * itself, read when a cast reaches the mesh.
 */
export function add<M>(table: MeshTable<M>, mesh: M, matrix: ArrayLike<number>, box: Box3): void {
  insert(table, mesh, matrix, box, null);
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
  box: Box3,
  instances: MeshInstances | null,
): void {
  if (!(box[0] <= box[3] && box[1] <= box[4] && box[2] <= box[5])) return;
  table[boxIndex] = null;
  const index = table.count++;
  if (table.boxes.length < table.count * 6) {
    const boxes = new Float64Array(table.boxes.length * 2);
    boxes.set(table.boxes);
    table.boxes = boxes;
  }
  placeBox(table.boxes, index * 6, box, matrix, 0);
  table.matrices[index] = matrix;
  table.meshes[index] = mesh;
  table.instances[index] = instances;
}

export function createInstances(): MeshInstances {
  return { count: 0, boxes: new Float64Array(0), all: box3.empty(box3.create()), matrices: [], [boxIndex]: null };
}

/**
 * Places `count` instances of a mesh held by `box` by `matrices` (16 numbers each) into `out`, with a box holding them
 * all. Call it again when the instances move.
 */
export function placeInstances(
  out: MeshInstances,
  box: Box3,
  matrices: ArrayLike<number>,
  count: number,
): MeshInstances {
  if (out.boxes.length < count * 6) out.boxes = new Float64Array(count * 6);
  out.count = count;
  out.matrices = matrices;
  out[boxIndex] = null;
  const { boxes, all } = out;
  box3.empty(all);
  for (let i = 0; i < count; i++) {
    placeBox(boxes, i * 6, box, matrices, i * 16);
    for (let axis = 0; axis < 3; axis++) {
      all[axis] = Math.min(all[axis], boxes[i * 6 + axis]);
      all[axis + 3] = Math.max(all[axis + 3], boxes[i * 6 + axis + 3]);
    }
  }
  return out;
}

/** Writes `box` placed by the matrix at `offset` in `m` to `out` at `at`, as a box holding it. */
function placeBox(out: Float64Array, at: number, box: Box3, m: ArrayLike<number>, offset: number): void {
  const x = (box[0] + box[3]) / 2;
  const y = (box[1] + box[4]) / 2;
  const z = (box[2] + box[5]) / 2;
  const halfX = (box[3] - box[0]) / 2;
  const halfY = (box[4] - box[1]) / 2;
  const halfZ = (box[5] - box[2]) / 2;
  for (let axis = 0; axis < 3; axis++) {
    const a = m[offset + axis];
    const b = m[offset + 4 + axis];
    const c = m[offset + 8 + axis];
    const center = a * x + b * y + c * z + m[offset + 12 + axis];
    const half = Math.abs(a) * halfX + Math.abs(b) * halfY + Math.abs(c) * halfZ;
    out[at + axis] = center - half;
    out[at + 3 + axis] = center + half;
  }
}

/** How far a sphere of `radius` gets from `from` to `to` among `table`'s meshes: `1` all the way. */
export function cast<M>(table: MeshTable<M>, caster: MeshCaster<M>, from: Vec3, to: Vec3, radius: number): number {
  return castTable(table, caster, from, to, radius, false);
}

/** Whether a sphere of `radius` touches any of `table`'s meshes from `from` to `to`, ending at the first touch. */
export function blocks<M>(table: MeshTable<M>, caster: MeshCaster<M>, from: Vec3, to: Vec3, radius: number): boolean {
  return castTable(table, caster, from, to, radius, true) < 1;
}

function castTable<M>(
  table: MeshTable<M>,
  caster: MeshCaster<M>,
  from: Vec3,
  to: Vec3,
  radius: number,
  anyTouch: boolean,
): number {
  const scratch = table[castScratch];
  scratch.anyTouch = anyTouch;
  const { world } = scratch;
  vec3.subtract(world.delta, to, from);
  if (!(vec3.squaredLength(world.delta) > 0)) return 1;
  vec3.copy(world.from, from);
  vec3.copy(scratch.to, to);
  setSlope(world);
  world.reach = radius > 0 ? radius : 0;
  world.max = 1;
  const index = table[boxIndex];
  if (index) {
    castIndexed(table, caster, world, index, table.boxes, null, null);
    return world.max;
  }
  const { count, boxes } = table;
  for (let i = nextInReach(world, boxes, 0, count); i < count; i = nextInReach(world, boxes, i + 1, count)) {
    castMesh(table, caster, i);
    if (foundAnyTouch(scratch)) break;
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

/** Tests the instances in the mesh's own space, where their boxes stay put while the mesh moves. */
function castInstances<M>(table: MeshTable<M>, caster: MeshCaster<M>, mesh: M, instances: MeshInstances): void {
  const scratch = table[castScratch];
  const { world, local, matrix, inverse } = scratch;
  if (!mat4.invert(inverse, matrix)) return;
  vec3.transformMat4(local.from, world.from, inverse);
  mat4.multiply3x3Vec(local.delta, inverse, world.delta);
  const stretch = triangleTree.placeSphere(scratch.sphere, unitSphere, mat4.transpose(scratch.transposed, inverse), 0);
  setSlope(local);
  local.reach = world.reach * stretch[3];
  local.max = world.max;
  const { boxes, count } = instances;
  const index = instances[boxIndex];
  if (index) {
    castIndexed(table, caster, local, index, boxes, mesh, instances);
    return;
  }
  for (let i = nextInReach(local, boxes, 0, count); i < count; i = nextInReach(local, boxes, i + 1, count)) {
    castInstance(table, caster, mesh, instances, i);
    if (foundAnyTouch(scratch)) return;
  }
}

function foundAnyTouch(scratch: CastScratch): boolean {
  return scratch.anyTouch && scratch.world.max < 1;
}

function castInstance<M>(table: MeshTable<M>, caster: MeshCaster<M>, mesh: M, instances: MeshInstances, i: number) {
  const scratch = table[castScratch];
  const { matrices } = instances;
  for (let k = 0; k < 16; k++) scratch.instance[k] = matrices[i * 16 + k];
  castPlaced(table, caster, mesh, mat4.multiply(scratch.placed, scratch.matrix, scratch.instance));
  scratch.local.max = scratch.world.max;
}

/**
 * Casts against the `items` of `index` within reach of `way`, nearest boxes first so near touches cut off the rest: the
 * table's meshes, or the `instances` of `mesh`.
 */
function castIndexed<M>(
  table: MeshTable<M>,
  caster: MeshCaster<M>,
  way: Way,
  index: BoxTree,
  items: Float64Array,
  mesh: M | null,
  instances: MeshInstances | null,
): void {
  const { boxes, nodes, order } = index;
  if (nodes.length === 0) return;
  const scratch = table[castScratch];
  const { stackNodes, stackEntries } = way;
  let top = push(way, 0, enterBox(way, boxes, 0), 0);
  while (top > 0) {
    top--;
    if (stackEntries[top] >= way.max) continue;
    const node = stackNodes[top];
    const count = nodes[node * 2 + 1];
    if (count > 0) {
      for (let k = nodes[node * 2], end = k + count; k < end; k++) {
        const i = order[k];
        if (enterBox(way, items, i) === Infinity) continue;
        if (instances) castInstance(table, caster, mesh!, instances, i);
        else castMesh(table, caster, i);
        if (foundAnyTouch(scratch)) return;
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

function setSlope(way: Way): void {
  for (let axis = 0; axis < 3; axis++) way.slope[axis] = way.delta[axis] === 0 ? 0 : 1 / way.delta[axis];
}

/** Fraction at which `way` enters box `i` in `boxes` grown by its reach, or `Infinity` if not before its `max`. */
function enterBox(way: Way, boxes: Float32Array | Float64Array, i: number): number {
  const { from, slope, reach } = way;
  let near = 0;
  let far = way.max;
  for (let axis = 0; axis < 3; axis++) {
    const low = boxes[i * 6 + axis] - reach;
    const high = boxes[i * 6 + 3 + axis] + reach;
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
  const { world, to, anyTouch } = table[castScratch];
  world.max = Math.min(world.max, caster.cast(mesh, matrix, world.from, to, world.reach, world.max, anyTouch));
}

/** The first of the boxes from `start` to `end` in `boxes` within reach of `way`, or `end`. */
function nextInReach(way: Way, boxes: Float64Array, start: number, end: number): number {
  const { from, delta, reach, max } = way;
  const lowX = Math.min(from[0], from[0] + delta[0] * max) - reach;
  const lowY = Math.min(from[1], from[1] + delta[1] * max) - reach;
  const lowZ = Math.min(from[2], from[2] + delta[2] * max) - reach;
  const highX = Math.max(from[0], from[0] + delta[0] * max) + reach;
  const highY = Math.max(from[1], from[1] + delta[1] * max) + reach;
  const highZ = Math.max(from[2], from[2] + delta[2] * max) + reach;
  for (let i = start; i < end; i++) {
    // Most boxes lie wide of the box around the way, which rules them out before the exact test.
    if (
      boxes[i * 6] > highX ||
      boxes[i * 6 + 1] > highY ||
      boxes[i * 6 + 2] > highZ ||
      boxes[i * 6 + 3] < lowX ||
      boxes[i * 6 + 4] < lowY ||
      boxes[i * 6 + 5] < lowZ
    ) {
      continue;
    }
    if (enterBox(way, boxes, i) !== Infinity) return i;
  }
  return end;
}

/** A caster sweeping the sphere exactly against both sides of the triangles in the tree `treeOf` gives for a mesh. */
export function createTreeCaster<M>(treeOf: (mesh: M) => TriangleTree | null): MeshCaster<M> {
  const delta: Vec3 = [0, 0, 0];
  return {
    cast: (mesh, matrix, from, to, radius, max, anyTouch) => {
      const tree = treeOf(mesh);
      return tree ? triangleTree.cast(tree, matrix, from, vec3.subtract(delta, to, from), radius, max, anyTouch) : 1;
    },
    prepare: (mesh) => {
      treeOf(mesh);
    },
  };
}
