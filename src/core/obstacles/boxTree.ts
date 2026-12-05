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
  const codes = new Uint32Array(count);
  encode(codes, centers, count);
  const order = new Uint32Array(count);
  for (let i = 0; i < count; i++) order[i] = i;
  sortByCode(codes, order);
  const nodes = new Int32Array(Math.max(2 * count - 1, 0) * 2);
  const size = count > 0 ? build(nodes, codes, 0, 0, count) : 0;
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

/** Values per axis in a Morton code: 10 bits each, interleaved into 30. */
const GRID = 1024;

/**
 * Writes the Morton code of each center to `codes`: its cell in a grid over all centers, the bits of x, y and z
 * interleaved, so nearby centers get nearby codes. One scale for all axes keeps a flat mesh's splits across it.
 */
function encode(codes: Uint32Array, centers: Float32Array, count: number): void {
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < count; i++) {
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
  const extent = Math.max(maxX - minX, maxY - minY, maxZ - minZ);
  const scale = extent > 0 ? (GRID - 1) / extent : 0;
  for (let i = 0; i < count; i++) {
    const x = spread(Math.floor((centers[i * 3] - minX) * scale));
    const y = spread(Math.floor((centers[i * 3 + 1] - minY) * scale));
    const z = spread(Math.floor((centers[i * 3 + 2] - minZ) * scale));
    codes[i] = (x << 2) | (y << 1) | z;
  }
}

/** The 10 bits of `value` with two zero bits after each. */
function spread(value: number): number {
  value = (value | (value << 16)) & 0x030000ff;
  value = (value | (value << 8)) & 0x0300f00f;
  value = (value | (value << 4)) & 0x030c30c3;
  return (value | (value << 2)) & 0x09249249;
}

/** Sorts `codes` and `order` with them by code, 10 bits a pass. */
function sortByCode(codes: Uint32Array, order: Uint32Array): void {
  const count = codes.length;
  let keys: Uint32Array = codes;
  let items: Uint32Array = order;
  let nextKeys: Uint32Array = new Uint32Array(count);
  let nextItems: Uint32Array = new Uint32Array(count);
  const starts = new Uint32Array(GRID);
  for (let shift = 0; shift < 30; shift += 10) {
    starts.fill(0);
    for (let i = 0; i < count; i++) starts[(keys[i] >>> shift) & (GRID - 1)]++;
    let total = 0;
    for (let digit = 0; digit < GRID; digit++) {
      const size = starts[digit];
      starts[digit] = total;
      total += size;
    }
    for (let i = 0; i < count; i++) {
      const at = starts[(keys[i] >>> shift) & (GRID - 1)]++;
      nextKeys[at] = keys[i];
      nextItems[at] = items[i];
    }
    const sortedKeys = nextKeys;
    nextKeys = keys;
    keys = sortedKeys;
    const sortedItems = nextItems;
    nextItems = items;
    items = sortedItems;
  }
  // Three passes leave the sorted values in the spare arrays.
  codes.set(keys);
  order.set(items);
}

/** Builds the subtree of the items from `start` to `end`, sorted by `codes`, at `node`. Returns the node after it. */
function build(nodes: Int32Array, codes: Uint32Array, node: number, start: number, end: number): number {
  if (end - start <= LEAF_SIZE) {
    nodes[node * 2] = start;
    nodes[node * 2 + 1] = end - start;
    return node + 1;
  }
  const first = codes[start];
  const last = codes[end - 1];
  let mid = (start + end) >> 1;
  if (first !== last) {
    // The items differ first at this bit: those without it come first.
    const bit = 1 << (31 - Math.clz32(first ^ last));
    let low = start;
    let high = end - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (codes[middle] & bit) high = middle;
      else low = middle + 1;
    }
    mid = low;
  }
  const right = build(nodes, codes, node + 1, start, mid);
  nodes[node * 2] = right;
  return build(nodes, codes, right, mid, end);
}
