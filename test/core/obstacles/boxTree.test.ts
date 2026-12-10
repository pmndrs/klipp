import { describe, expect, it } from 'vitest';

import * as boxTree from '../../../src/core/obstacles/boxTree';
import type { BoxTree } from '../../../src/core/obstacles/boxTree';

/** Unit boxes around `centers`, in the layout `fromBoxes` takes. */
function unitBoxes(centers: [number, number, number][]): Float64Array {
  const boxes = new Float64Array(centers.length * 6);
  centers.forEach(([x, y, z], i) => boxes.set([x - 0.5, y - 0.5, z - 0.5, x + 0.5, y + 0.5, z + 0.5], i * 6));
  return boxes;
}

/** The items under `node`. */
function itemsUnder(tree: BoxTree, node = 0): number[] {
  const { nodes, order } = tree;
  const count = nodes[node * 2 + 1];
  if (count > 0) return Array.from(order.subarray(nodes[node * 2], nodes[node * 2] + count));
  return [...itemsUnder(tree, node + 1), ...itemsUnder(tree, nodes[node * 2])];
}

/** Each leaf's items. */
function leaves(tree: BoxTree): number[][] {
  const out: number[][] = [];
  for (let node = 0; node < tree.nodes.length / 2; node++) {
    if (tree.nodes[node * 2 + 1] > 0) out.push(itemsUnder(tree, node));
  }
  return out;
}

const contains = (tree: BoxTree, node: number, boxes: Float64Array, item: number): boolean =>
  [0, 1, 2].every(
    (axis) =>
      tree.boxes[node * 6 + axis] <= boxes[item * 6 + axis] &&
      tree.boxes[node * 6 + 3 + axis] >= boxes[item * 6 + 3 + axis],
  );

function grid(size: number): [number, number, number][] {
  const centers: [number, number, number][] = [];
  for (let x = 0; x < size; x++) for (let z = 0; z < size; z++) centers.push([x * 3, (x * z) % 5, z * 3]);
  return centers;
}

describe('boxTree.fromBoxes', () => {
  it('holds every box once, at most four to a leaf', () => {
    const tree = boxTree.fromBoxes(unitBoxes(grid(10)), 100);
    expect(itemsUnder(tree).sort((a, b) => a - b)).toEqual(Array.from({ length: 100 }, (_, i) => i));
    for (const leaf of leaves(tree)) expect(leaf.length).toBeLessThanOrEqual(4);
  });

  it('gives every node a box around all the boxes under it', () => {
    const boxes = unitBoxes(grid(10));
    const tree = boxTree.fromBoxes(boxes, 100);
    for (let node = 0; node < tree.nodes.length / 2; node++) {
      for (const item of itemsUnder(tree, node)) expect(contains(tree, node, boxes, item)).toBe(true);
    }
  });

  it('rounds the boxes outward, so float32 never cuts into one', () => {
    const boxes = unitBoxes([
      [1e6 + 0.1, -1e6 - 0.3, 0.7],
      [1e6 + 0.2, -1e6 - 0.1, 0.9],
    ]);
    const tree = boxTree.fromBoxes(boxes, 2);
    expect(contains(tree, 0, boxes, 0)).toBe(true);
    expect(contains(tree, 0, boxes, 1)).toBe(true);
  });

  it('keeps boxes near each other in the same leaves', () => {
    const near: [number, number, number][] = [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ];
    const far = near.map(([x, y, z]): [number, number, number] => [x + 100, y, z]);
    const tree = boxTree.fromBoxes(unitBoxes([near[0], far[0], near[1], far[1], near[2], far[2], near[3], far[3]]), 8);
    for (const leaf of leaves(tree)) expect(new Set(leaf.map((item) => item % 2)).size).toBe(1);
  });

  it('splits boxes all at one point in halves', () => {
    const tree = boxTree.fromBoxes(unitBoxes(Array.from({ length: 20 }, () => [5, 5, 5])), 20);
    expect(itemsUnder(tree)).toHaveLength(20);
    for (const leaf of leaves(tree)) expect(leaf.length).toBeLessThanOrEqual(4);
  });

  it('is empty without boxes', () => {
    const tree = boxTree.fromBoxes(new Float64Array(0), 0);
    expect([tree.nodes.length, tree.order.length, tree.boxes.length]).toEqual([0, 0, 0]);
  });
});
