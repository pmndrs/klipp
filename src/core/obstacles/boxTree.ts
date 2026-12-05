/** Boxes in a bounding volume hierarchy, held in flat arrays. */
export type BoxTree = {
  /** Box of each node: min x, y, z, then max x, y, z. */
  boxes: Float32Array;
  /** Two numbers per node: a leaf's first item in `order` and their count, any other node's second child and `0`. */
  nodes: Int32Array;
  /** The items, leaf by leaf. */
  order: Uint32Array;
};

const LEAF_SIZE = 4;
/** Depth from which nodes split at the median, which keeps the tree within the traversal stack. */
const MEDIAN_SPLIT_DEPTH = 40;
export const STACK_SIZE = 128;
/** Share of a coordinate a sphere's box grows by, past where float32 rounds it. */
const FLOAT32_MARGIN = 2 ** -20;

/** A tree over `count` boxes in `bounds` (min x, y, z, then max x, y, z each), split by `centers` (x, y, z each). */
export function create(bounds: Float32Array, centers: Float32Array, count: number): BoxTree {
  const { nodes, order } = split(centers, count);
  const boxes = new Float32Array(nodes.length * 3);
  for (let node = 0; node < nodes.length / 2; node++) {
    const first = nodes[node * 2];
    const end = first + nodes[node * 2 + 1];
    if (end === first) continue;
    for (let axis = 0; axis < 3; axis++) {
      let low = Infinity;
      let high = -Infinity;
      for (let i = first; i < end; i++) {
        low = Math.min(low, bounds[order[i] * 6 + axis]);
        high = Math.max(high, bounds[order[i] * 6 + 3 + axis]);
      }
      boxes[node * 6 + axis] = low;
      boxes[node * 6 + 3 + axis] = high;
    }
  }
  enclose(boxes, nodes);
  return { boxes, nodes, order };
}

/** The nodes of a tree over `count` items split by `centers` (x, y, z each), and the items leaf by leaf. */
export function split(centers: Float32Array, count: number): { nodes: Int32Array; order: Uint32Array } {
  // Centers move with `order`, so every pass over a node reads them in sequence.
  const order = new Uint32Array(count);
  for (let i = 0; i < count; i++) order[i] = i;
  const nodes = new Int32Array(Math.max(2 * count - 1, 0) * 2);
  const size = count > 0 ? build(nodes, order, centers, 0, 0, count, 0) : 0;
  return { nodes: nodes.slice(0, size * 2), order };
}

/** Fills the box of every node that isn't a leaf with its children's, once the leaves' are in `boxes`. */
export function enclose(boxes: Float32Array, nodes: Int32Array): void {
  // Children come after their parent, so going backwards every node finds its children's boxes ready.
  for (let node = nodes.length / 2 - 1; node >= 0; node--) {
    if (nodes[node * 2 + 1] > 0) continue;
    const second = nodes[node * 2];
    for (let axis = 0; axis < 3; axis++) {
      boxes[node * 6 + axis] = Math.min(boxes[(node + 1) * 6 + axis], boxes[second * 6 + axis]);
      boxes[node * 6 + 3 + axis] = Math.max(boxes[(node + 1) * 6 + 3 + axis], boxes[second * 6 + 3 + axis]);
    }
  }
}

/** A tree over `count` spheres in `spheres` (x, y, z, radius), each box rounded outward to hold its sphere. */
export function fromSpheres(spheres: Float64Array, count: number): BoxTree {
  const bounds = new Float32Array(count * 6);
  const centers = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const radius = spheres[i * 4 + 3];
    for (let axis = 0; axis < 3; axis++) {
      const center = spheres[i * 4 + axis];
      const reach = radius + (Math.abs(center) + radius) * FLOAT32_MARGIN;
      bounds[i * 6 + axis] = center - reach;
      bounds[i * 6 + 3 + axis] = center + reach;
      centers[i * 3 + axis] = center;
    }
  }
  return create(bounds, centers, count);
}

/** Builds the subtree of the items from `start` to `end` of `order` at `node`. Returns the node after it. */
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

/** Moves the items centered below `split` along `axis` first. Returns where the rest begin. */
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
  while (true) {
    while (i <= j && centers[i * 3 + axis] < split) i++;
    while (i <= j && centers[j * 3 + axis] >= split) j--;
    if (i >= j) return i;
    swap(order, centers, i++, j--);
  }
}

/** Puts the item with the `nth` center along `axis` at `nth`, nearer ones before it and farther ones after. */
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
