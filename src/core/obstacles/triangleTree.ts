import { mat4, vec3, type Mat4, type Vec3, type Vec4 } from 'math';

import { placement } from '../internal';

import * as boxTree from './boxTree';

/** Triangles of one geometry in a bounding volume hierarchy, held in flat arrays. */
export type TriangleTree = {
  /** Vertex positions, three numbers each. */
  positions: Float32Array;
  /** Vertex indices, three per triangle, the triangles of each leaf side by side. */
  triangles: Uint32Array;
  /** Box of each node: min x, y, z, then max x, y, z. */
  boxes: Float32Array;
  /** Two numbers per node: a leaf's first triangle and their count, any other node's second child and `0`. */
  nodes: Int32Array;
  readonly [placement]: Placement;
};

type Placement = {
  /** The matrix it was worked out from, `NaN` before the first cast. */
  matrix: Float64Array;
  inverse: Mat4;
  invertible: boolean;
  /** How much the tree's space stretches a sphere's radius. */
  stretch: number;
  even: boolean;
};

/** Share of an axis's squared length within which axes count as equal and square to each other. */
const EVEN_SCALE_TOLERANCE = 1e-6;

/** A tree over `triangles`, three vertex indices each into `positions`. */
export function create(positions: Float32Array, triangles: Uint16Array | Uint32Array): TriangleTree {
  const count = Math.floor(triangles.length / 3);
  const centers = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = triangles[i * 3] * 3;
    const b = triangles[i * 3 + 1] * 3;
    const c = triangles[i * 3 + 2] * 3;
    for (let axis = 0; axis < 3; axis++) {
      const low = Math.min(positions[a + axis], positions[b + axis], positions[c + axis]);
      const high = Math.max(positions[a + axis], positions[b + axis], positions[c + axis]);
      centers[i * 3 + axis] = (low + high) / 2;
    }
  }
  const { nodes, order } = boxTree.split(centers, count);
  const sorted = new Uint32Array(count * 3);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) sorted[i * 3 + k] = triangles[order[i] * 3 + k];
  }
  // A leaf's triangles lie side by side in `sorted`, so their vertices are read near each other.
  const boxes = new Float32Array(nodes.length * 3);
  for (let node = 0; node < nodes.length / 2; node++) {
    const first = nodes[node * 2];
    const end = first + nodes[node * 2 + 1];
    if (end === first) continue;
    for (let axis = 0; axis < 3; axis++) {
      let low = Infinity;
      let high = -Infinity;
      for (let i = first * 3; i < end * 3; i++) {
        const value = positions[sorted[i] * 3 + axis];
        if (value < low) low = value;
        if (value > high) high = value;
      }
      boxes[node * 6 + axis] = low;
      boxes[node * 6 + 3 + axis] = high;
    }
  }
  boxTree.enclose(boxes, nodes);
  return {
    positions,
    triangles: sorted,
    boxes,
    nodes,
    [placement]: {
      matrix: new Float64Array(16).fill(NaN),
      inverse: mat4.create(),
      invertible: false,
      stretch: 0,
      even: false,
    },
  };
}

/** What `tree` works out from `matrix`, worked out again only when the matrix changed since the last cast. */
function placementOf(tree: TriangleTree, matrix: Mat4): Placement {
  const placed = tree[placement];
  const kept = placed.matrix;
  // The translation goes first: it is what differs most often between meshes sharing a tree.
  for (let k = 12; k < 28; k++) {
    if (kept[k & 15] === matrix[k & 15]) continue;
    for (let i = 0; i < 16; i++) kept[i] = matrix[i];
    placed.invertible = mat4.invert(placed.inverse, matrix) !== null;
    if (!placed.invertible) return placed;
    placed.stretch = placeSphere(scratchBound, unitSphere, mat4.transpose(scratchTransposed, placed.inverse), 0)[3];
    placed.even = scalesEvenly(matrix);
    return placed;
  }
  return placed;
}

const scratchTransposed = mat4.create();
const scratchLocalFrom: Vec3 = [0, 0, 0];
const scratchLocalDelta: Vec3 = [0, 0, 0];
const scratchSlope: Vec3 = [0, 0, 0];
const scratchVertexA: Vec3 = [0, 0, 0];
const scratchVertexB: Vec3 = [0, 0, 0];
const scratchVertexC: Vec3 = [0, 0, 0];
const scratchStackNodes = new Int32Array(boxTree.STACK_SIZE);
const scratchStackEntries = new Float64Array(boxTree.STACK_SIZE);
const unitSphere: Vec4 = [0, 0, 0, 1];
const scratchBound: Vec4 = [0, 0, 0, 0];
let reach = 0;

/**
 * Fraction of `delta` below `max` at which a sphere of `radius` moving from `from` first touches a triangle of `tree`
 * placed by `matrix`, or `max` without one. With `anyTouch` it stops at the first touch it finds.
 */
export function cast(
  tree: TriangleTree,
  matrix: Mat4,
  from: Vec3,
  delta: Vec3,
  radius: number,
  max: number,
  anyTouch = false,
): number {
  const { positions, triangles, boxes, nodes } = tree;
  if (nodes.length === 0) return max;
  const { inverse, invertible, stretch, even } = placementOf(tree, matrix);
  if (!invertible) return max;
  vec3.transformMat4(scratchLocalFrom, from, inverse);
  mat4.multiply3x3Vec(scratchLocalDelta, inverse, delta);
  for (let axis = 0; axis < 3; axis++) {
    scratchSlope[axis] = scratchLocalDelta[axis] === 0 ? 0 : 1 / scratchLocalDelta[axis];
  }
  // In the tree's space the sphere is an ellipsoid, which this radius holds.
  reach = radius * stretch;
  // An even scale keeps the sphere round in the tree's space, where the triangles can be swept as they are.
  const sweepFrom = even ? scratchLocalFrom : from;
  const sweepDelta = even ? scratchLocalDelta : delta;
  const sweepRadius = even ? reach : radius;

  let best = max;
  let top = push(0, enter(boxes, 0, best), best, 0);
  while (top > 0) {
    top--;
    if (scratchStackEntries[top] >= best) continue;
    const node = scratchStackNodes[top];
    const count = nodes[node * 2 + 1];
    if (count > 0) {
      for (let i = nodes[node * 2], end = i + count; i < end; i++) {
        place(scratchVertexA, positions, triangles[i * 3], even ? null : matrix);
        place(scratchVertexB, positions, triangles[i * 3 + 1], even ? null : matrix);
        place(scratchVertexC, positions, triangles[i * 3 + 2], even ? null : matrix);
        best = sweep(scratchVertexA, scratchVertexB, scratchVertexC, sweepFrom, sweepDelta, sweepRadius, best);
      }
      if (anyTouch && best < max) return best;
      continue;
    }
    const left = node + 1;
    const right = nodes[node * 2];
    const leftEntry = enter(boxes, left, best);
    const rightEntry = enter(boxes, right, best);
    // The nearer child goes on top, so it is searched first and can cut the other one off.
    if (leftEntry <= rightEntry) top = push(left, leftEntry, best, push(right, rightEntry, best, top));
    else top = push(right, rightEntry, best, push(left, leftEntry, best, top));
  }
  return best;
}

function push(node: number, entry: number, best: number, top: number): number {
  if (entry >= best) return top;
  scratchStackNodes[top] = node;
  scratchStackEntries[top] = entry;
  return top + 1;
}

/** Fraction at which the local move enters `node`'s box grown by `reach`, or `Infinity` if not before `max`. */
function enter(boxes: Float32Array, node: number, max: number): number {
  let near = 0;
  let far = max;
  for (let axis = 0; axis < 3; axis++) {
    const low = boxes[node * 6 + axis] - reach;
    const high = boxes[node * 6 + 3 + axis] + reach;
    if (scratchSlope[axis] === 0) {
      if (scratchLocalFrom[axis] < low || scratchLocalFrom[axis] > high) return Infinity;
      continue;
    }
    const t0 = (low - scratchLocalFrom[axis]) * scratchSlope[axis];
    const t1 = (high - scratchLocalFrom[axis]) * scratchSlope[axis];
    near = Math.max(near, Math.min(t0, t1));
    far = Math.min(far, Math.max(t0, t1));
    if (near > far) return Infinity;
  }
  return near;
}

function place(out: Vec3, positions: Float32Array, vertex: number, matrix: Mat4 | null): Vec3 {
  vec3.fromBuffer(out, positions, vertex * 3);
  return matrix ? vec3.transformMat4(out, out, matrix) : out;
}

/** Whether `m` turns and scales every axis alike, so spheres stay spheres, up to float32 precision. */
function scalesEvenly(m: Mat4): boolean {
  const aa = m[0] * m[0] + m[1] * m[1] + m[2] * m[2];
  const bb = m[4] * m[4] + m[5] * m[5] + m[6] * m[6];
  const cc = m[8] * m[8] + m[9] * m[9] + m[10] * m[10];
  const tolerance = EVEN_SCALE_TOLERANCE * aa;
  return (
    Math.abs(aa - bb) <= tolerance &&
    Math.abs(aa - cc) <= tolerance &&
    Math.abs(m[0] * m[4] + m[1] * m[5] + m[2] * m[6]) <= tolerance &&
    Math.abs(m[0] * m[8] + m[1] * m[9] + m[2] * m[10]) <= tolerance &&
    Math.abs(m[4] * m[8] + m[5] * m[9] + m[6] * m[10]) <= tolerance
  );
}

/**
 * `sphere` (x, y, z, radius) placed by the matrix at `offset` in `m`, written to `out` with a radius that holds the
 * placed sphere: exact for a rotation with scale.
 */
export function placeSphere(out: Vec4, sphere: Vec4, m: ArrayLike<number>, offset: number): Vec4 {
  const x = sphere[0];
  const y = sphere[1];
  const z = sphere[2];
  const ax = m[offset];
  const ay = m[offset + 1];
  const az = m[offset + 2];
  const bx = m[offset + 4];
  const by = m[offset + 5];
  const bz = m[offset + 6];
  const cx = m[offset + 8];
  const cy = m[offset + 9];
  const cz = m[offset + 10];
  // Gershgorin's bound on the axes' dot products: the longest axis when they are square to each other.
  const ab = Math.abs(ax * bx + ay * by + az * bz);
  const ac = Math.abs(ax * cx + ay * cy + az * cz);
  const bc = Math.abs(bx * cx + by * cy + bz * cz);
  const aa = ax * ax + ay * ay + az * az + ab + ac;
  const bb = bx * bx + by * by + bz * bz + ab + bc;
  const cc = cx * cx + cy * cy + cz * cz + ac + bc;
  out[0] = ax * x + bx * y + cx * z + m[offset + 12];
  out[1] = ay * x + by * y + cy * z + m[offset + 13];
  out[2] = az * x + bz * y + cz * z + m[offset + 14];
  out[3] = sphere[3] * Math.sqrt(Math.max(aa, bb, cc));
  return out;
}

const scratchEdge1: Vec3 = [0, 0, 0];
const scratchEdge2: Vec3 = [0, 0, 0];
const scratchNormal: Vec3 = [0, 0, 0];
const scratchOffset: Vec3 = [0, 0, 0];
const scratchContact: Vec3 = [0, 0, 0];
const scratchSide: Vec3 = [0, 0, 0];
const scratchAcross: Vec3 = [0, 0, 0];
const scratchMotion: Vec3 = [0, 0, 0];

/**
 * Fraction of `delta` below `max` at which a sphere of `radius` moving from `from` first touches triangle `abc`, from
 * either side, or `max` if it doesn't. `0` when it touches from the start.
 */
export function sweep(a: Vec3, b: Vec3, c: Vec3, from: Vec3, delta: Vec3, radius: number, max: number): number {
  vec3.subtract(scratchEdge1, b, a);
  vec3.subtract(scratchEdge2, c, a);
  const area = vec3.length(vec3.cross(scratchNormal, scratchEdge1, scratchEdge2));
  if (area > 0) {
    vec3.scale(scratchNormal, scratchNormal, 1 / area);
    const distance = vec3.dot(scratchNormal, vec3.subtract(scratchOffset, from, a));
    const approach = vec3.dot(scratchNormal, delta);
    let t = 0;
    if (Math.abs(distance) > radius) {
      // Nothing of the triangle comes within reach before its plane does.
      if (distance * approach >= 0) return max;
      t = (Math.abs(distance) - radius) / Math.abs(approach);
      if (t >= max) return max;
    }
    vec3.scaleAndAdd(scratchContact, from, delta, t);
    vec3.scaleAndAdd(scratchContact, scratchContact, scratchNormal, -(distance + approach * t));
    if (inside(scratchContact, a)) return t;
  }
  if (radius === 0) return max;
  let first = max;
  first = sweepEdge(a, b, from, delta, radius, first);
  first = sweepEdge(b, c, from, delta, radius, first);
  first = sweepEdge(c, a, from, delta, radius, first);
  first = sweepPoint(a, from, delta, radius, first);
  first = sweepPoint(b, from, delta, radius, first);
  return sweepPoint(c, from, delta, radius, first);
}

/** Whether `point` on the plane of the triangle from `a` along `scratchEdge1` and `scratchEdge2` lies inside it. */
function inside(point: Vec3, a: Vec3): boolean {
  vec3.subtract(scratchOffset, point, a);
  const d00 = vec3.dot(scratchEdge1, scratchEdge1);
  const d01 = vec3.dot(scratchEdge1, scratchEdge2);
  const d11 = vec3.dot(scratchEdge2, scratchEdge2);
  const d20 = vec3.dot(scratchOffset, scratchEdge1);
  const d21 = vec3.dot(scratchOffset, scratchEdge2);
  const v = d11 * d20 - d01 * d21;
  const w = d00 * d21 - d01 * d20;
  return v >= 0 && w >= 0 && v + w <= d00 * d11 - d01 * d01;
}

/** First touch with the segment from `p` to `q`, from the moving center's distance to its line. */
function sweepEdge(p: Vec3, q: Vec3, from: Vec3, delta: Vec3, radius: number, max: number): number {
  vec3.subtract(scratchSide, q, p);
  vec3.subtract(scratchOffset, from, p);
  vec3.cross(scratchAcross, scratchOffset, scratchSide);
  vec3.cross(scratchMotion, delta, scratchSide);
  const length = vec3.dot(scratchSide, scratchSide);
  const a = vec3.dot(scratchMotion, scratchMotion);
  const b = vec3.dot(scratchAcross, scratchMotion);
  const c = vec3.dot(scratchAcross, scratchAcross) - radius * radius * length;
  let t = 0;
  if (c > 0) {
    if (a === 0 || b >= 0) return max;
    const discriminant = b * b - a * c;
    if (discriminant < 0) return max;
    t = (-b - Math.sqrt(discriminant)) / a;
    if (t >= max) return max;
  }
  const along = (vec3.dot(scratchOffset, scratchSide) + t * vec3.dot(delta, scratchSide)) / length;
  return along >= 0 && along <= 1 ? t : max;
}

/** First touch with point `p`. */
function sweepPoint(p: Vec3, from: Vec3, delta: Vec3, radius: number, max: number): number {
  vec3.subtract(scratchOffset, from, p);
  const c = vec3.dot(scratchOffset, scratchOffset) - radius * radius;
  if (c <= 0) return 0;
  const b = vec3.dot(scratchOffset, delta);
  if (b >= 0) return max;
  const a = vec3.dot(delta, delta);
  const discriminant = b * b - a * c;
  if (discriminant < 0) return max;
  const t = (-b - Math.sqrt(discriminant)) / a;
  return t < max ? t : max;
}
