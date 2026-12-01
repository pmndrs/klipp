import { mat4, vec3, type Mat4, type Vec3, type Vec4 } from 'math';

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
};

const LEAF_SIZE = 4;
/** Depth from which nodes split at the median, which keeps the tree within the traversal stack. */
const MEDIAN_SPLIT_DEPTH = 40;
const STACK_SIZE = 128;
/** Share of an axis's squared length within which axes count as equal and square to each other. */
const EVEN_SCALE_TOLERANCE = 1e-6;

/** A tree over `triangles`, three vertex indices each into `positions`. */
export function create(positions: Float32Array, triangles: Uint32Array): TriangleTree {
  const count = Math.floor(triangles.length / 3);
  const bounds = new Float32Array(count * 6);
  const centers = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = triangles[i * 3] * 3;
    const b = triangles[i * 3 + 1] * 3;
    const c = triangles[i * 3 + 2] * 3;
    for (let axis = 0; axis < 3; axis++) {
      const low = Math.min(positions[a + axis], positions[b + axis], positions[c + axis]);
      const high = Math.max(positions[a + axis], positions[b + axis], positions[c + axis]);
      bounds[i * 6 + axis] = low;
      bounds[i * 6 + 3 + axis] = high;
      centers[i * 3 + axis] = (low + high) / 2;
    }
  }
  // Centers move with `order`, so every pass over a node reads them in sequence.
  const order = new Uint32Array(count);
  for (let i = 0; i < count; i++) order[i] = i;
  const nodes = new Int32Array(Math.max(2 * count - 1, 0) * 2);
  const size = count > 0 ? build(nodes, order, centers, 0, 0, count, 0) : 0;

  // Children come after their parent, so going backwards every node finds its children's boxes ready.
  const boxes = new Float32Array(size * 6);
  for (let node = size - 1; node >= 0; node--) {
    const first = nodes[node * 2];
    const end = first + nodes[node * 2 + 1];
    for (let axis = 0; axis < 3; axis++) {
      let low: number;
      let high: number;
      if (end > first) {
        low = Infinity;
        high = -Infinity;
        for (let i = first; i < end; i++) {
          low = Math.min(low, bounds[order[i] * 6 + axis]);
          high = Math.max(high, bounds[order[i] * 6 + 3 + axis]);
        }
      } else {
        low = Math.min(boxes[(node + 1) * 6 + axis], boxes[first * 6 + axis]);
        high = Math.max(boxes[(node + 1) * 6 + 3 + axis], boxes[first * 6 + 3 + axis]);
      }
      boxes[node * 6 + axis] = low;
      boxes[node * 6 + 3 + axis] = high;
    }
  }

  const sorted = new Uint32Array(count * 3);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) sorted[i * 3 + k] = triangles[order[i] * 3 + k];
  }
  return { positions, triangles: sorted, boxes, nodes: nodes.slice(0, size * 2) };
}

/** Builds the subtree of the triangles from `start` to `end` of `order` at `node`. Returns the node after it. */
function build(
  nodes: Int32Array,
  order: Uint32Array,
  centers: Float32Array,
  node: number,
  start: number,
  end: number,
  depth: number,
): number {
  if (end - start <= LEAF_SIZE) {
    nodes[node * 2] = start;
    nodes[node * 2 + 1] = end - start;
    return node + 1;
  }
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = start; i < end; i++) {
    const x = centers[i * 3];
    const y = centers[i * 3 + 1];
    const z = centers[i * 3 + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const axis = maxX - minX >= maxY - minY && maxX - minX >= maxZ - minZ ? 0 : maxY - minY >= maxZ - minZ ? 1 : 2;
  const low = axis === 0 ? minX : axis === 1 ? minY : minZ;
  const high = axis === 0 ? maxX : axis === 1 ? maxY : maxZ;
  let mid = (start + end) >> 1;
  if (high > low) {
    const split = depth < MEDIAN_SPLIT_DEPTH ? partition(order, centers, axis, start, end, (low + high) / 2) : start;
    if (split > start && split < end) mid = split;
    else select(order, centers, axis, start, end, mid);
  }
  const right = build(nodes, order, centers, node + 1, start, mid, depth + 1);
  nodes[node * 2] = right;
  return build(nodes, order, centers, right, mid, end, depth + 1);
}

/** Moves the triangles centered below `split` along `axis` first. Returns where the rest begin. */
function partition(
  order: Uint32Array,
  centers: Float32Array,
  axis: number,
  start: number,
  end: number,
  split: number,
): number {
  let i = start;
  let j = end - 1;
  while (i <= j) {
    if (centers[i * 3 + axis] < split) i++;
    else swap(order, centers, i, j--);
  }
  return i;
}

/** Puts the triangle with the `nth` center along `axis` at `nth`, nearer ones before it and farther ones after. */
function select(order: Uint32Array, centers: Float32Array, axis: number, start: number, end: number, nth: number) {
  let low = start;
  let high = end - 1;
  while (low < high) {
    const pivot = centers[((low + high) >> 1) * 3 + axis];
    let i = low;
    let j = high;
    while (i <= j) {
      while (centers[i * 3 + axis] < pivot) i++;
      while (centers[j * 3 + axis] > pivot) j--;
      if (i <= j) swap(order, centers, i++, j--);
    }
    if (nth <= j) high = j;
    else if (nth >= i) low = i;
    else return;
  }
}

function swap(order: Uint32Array, centers: Float32Array, i: number, j: number): void {
  const kept = order[i];
  order[i] = order[j];
  order[j] = kept;
  for (let k = i * 3, l = j * 3, end = k + 3; k < end; k++, l++) {
    const center = centers[k];
    centers[k] = centers[l];
    centers[l] = center;
  }
}

const inverse = mat4.create();
const transposed = mat4.create();
const localFrom: Vec3 = [0, 0, 0];
const localDelta: Vec3 = [0, 0, 0];
const slope: Vec3 = [0, 0, 0];
const vertexA: Vec3 = [0, 0, 0];
const vertexB: Vec3 = [0, 0, 0];
const vertexC: Vec3 = [0, 0, 0];
const stackNodes = new Int32Array(STACK_SIZE);
const stackEntries = new Float64Array(STACK_SIZE);
const unitSphere: Vec4 = [0, 0, 0, 1];
const bound: Vec4 = [0, 0, 0, 0];
let reach = 0;

/**
 * Fraction of `delta` below `max` at which a sphere of `radius` moving from `from` first touches a triangle of `tree`
 * placed by `matrix`, or `max` without one.
 */
export function cast(tree: TriangleTree, matrix: Mat4, from: Vec3, delta: Vec3, radius: number, max: number): number {
  const { positions, triangles, boxes, nodes } = tree;
  if (nodes.length === 0 || !mat4.invert(inverse, matrix)) return max;
  vec3.transformMat4(localFrom, from, inverse);
  mat4.multiply3x3Vec(localDelta, inverse, delta);
  for (let axis = 0; axis < 3; axis++) slope[axis] = localDelta[axis] === 0 ? 0 : 1 / localDelta[axis];
  // In the tree's space the sphere is an ellipsoid, which this radius holds.
  reach = radius * placeSphere(bound, unitSphere, mat4.transpose(transposed, inverse), 0)[3];
  // An even scale keeps the sphere round in the tree's space, where the triangles can be swept as they are.
  const even = scalesEvenly(matrix);
  const sweepFrom = even ? localFrom : from;
  const sweepDelta = even ? localDelta : delta;
  const sweepRadius = even ? reach : radius;

  let best = max;
  let top = push(0, enter(boxes, 0, best), best, 0);
  while (top > 0) {
    top--;
    if (stackEntries[top] >= best) continue;
    const node = stackNodes[top];
    const count = nodes[node * 2 + 1];
    if (count > 0) {
      for (let i = nodes[node * 2], end = i + count; i < end; i++) {
        place(vertexA, positions, triangles[i * 3], even ? null : matrix);
        place(vertexB, positions, triangles[i * 3 + 1], even ? null : matrix);
        place(vertexC, positions, triangles[i * 3 + 2], even ? null : matrix);
        best = sweep(vertexA, vertexB, vertexC, sweepFrom, sweepDelta, sweepRadius, best);
      }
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
  stackNodes[top] = node;
  stackEntries[top] = entry;
  return top + 1;
}

/** Fraction at which the local move enters `node`'s box grown by `reach`, or `Infinity` if not before `max`. */
function enter(boxes: Float32Array, node: number, max: number): number {
  let near = 0;
  let far = max;
  for (let axis = 0; axis < 3; axis++) {
    const low = boxes[node * 6 + axis] - reach;
    const high = boxes[node * 6 + 3 + axis] + reach;
    if (slope[axis] === 0) {
      if (localFrom[axis] < low || localFrom[axis] > high) return Infinity;
      continue;
    }
    const t0 = (low - localFrom[axis]) * slope[axis];
    const t1 = (high - localFrom[axis]) * slope[axis];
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

const edge1: Vec3 = [0, 0, 0];
const edge2: Vec3 = [0, 0, 0];
const normal: Vec3 = [0, 0, 0];
const offset: Vec3 = [0, 0, 0];
const contact: Vec3 = [0, 0, 0];
const side: Vec3 = [0, 0, 0];
const across: Vec3 = [0, 0, 0];
const motion: Vec3 = [0, 0, 0];

/**
 * Fraction of `delta` below `max` at which a sphere of `radius` moving from `from` first touches triangle `abc`, from
 * either side, or `max` if it doesn't. `0` when it touches from the start.
 */
export function sweep(a: Vec3, b: Vec3, c: Vec3, from: Vec3, delta: Vec3, radius: number, max: number): number {
  vec3.subtract(edge1, b, a);
  vec3.subtract(edge2, c, a);
  const area = vec3.length(vec3.cross(normal, edge1, edge2));
  if (area > 0) {
    vec3.scale(normal, normal, 1 / area);
    const distance = vec3.dot(normal, vec3.subtract(offset, from, a));
    const approach = vec3.dot(normal, delta);
    let t = 0;
    if (Math.abs(distance) > radius) {
      // Nothing of the triangle comes within reach before its plane does.
      if (distance * approach >= 0) return max;
      t = (Math.abs(distance) - radius) / Math.abs(approach);
      if (t >= max) return max;
    }
    vec3.scaleAndAdd(contact, from, delta, t);
    vec3.scaleAndAdd(contact, contact, normal, -(distance + approach * t));
    if (inside(contact, a)) return t;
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

/** Whether `point` on the plane of the triangle from `a` along `edge1` and `edge2` lies inside it. */
function inside(point: Vec3, a: Vec3): boolean {
  vec3.subtract(offset, point, a);
  const d00 = vec3.dot(edge1, edge1);
  const d01 = vec3.dot(edge1, edge2);
  const d11 = vec3.dot(edge2, edge2);
  const d20 = vec3.dot(offset, edge1);
  const d21 = vec3.dot(offset, edge2);
  const v = d11 * d20 - d01 * d21;
  const w = d00 * d21 - d01 * d20;
  return v >= 0 && w >= 0 && v + w <= d00 * d11 - d01 * d01;
}

/** First touch with the segment from `p` to `q`, from the moving center's distance to its line. */
function sweepEdge(p: Vec3, q: Vec3, from: Vec3, delta: Vec3, radius: number, max: number): number {
  vec3.subtract(side, q, p);
  vec3.subtract(offset, from, p);
  vec3.cross(across, offset, side);
  vec3.cross(motion, delta, side);
  const length = vec3.dot(side, side);
  const a = vec3.dot(motion, motion);
  const b = vec3.dot(across, motion);
  const c = vec3.dot(across, across) - radius * radius * length;
  let t = 0;
  if (c > 0) {
    if (a === 0 || b >= 0) return max;
    const discriminant = b * b - a * c;
    if (discriminant < 0) return max;
    t = (-b - Math.sqrt(discriminant)) / a;
    if (t >= max) return max;
  }
  const along = (vec3.dot(offset, side) + t * vec3.dot(delta, side)) / length;
  return along >= 0 && along <= 1 ? t : max;
}

/** First touch with point `p`. */
function sweepPoint(p: Vec3, from: Vec3, delta: Vec3, radius: number, max: number): number {
  vec3.subtract(offset, from, p);
  const c = vec3.dot(offset, offset) - radius * radius;
  if (c <= 0) return 0;
  const b = vec3.dot(offset, delta);
  if (b >= 0) return max;
  const a = vec3.dot(delta, delta);
  const discriminant = b * b - a * c;
  if (discriminant < 0) return max;
  const t = (-b - Math.sqrt(discriminant)) / a;
  return t < max ? t : max;
}
