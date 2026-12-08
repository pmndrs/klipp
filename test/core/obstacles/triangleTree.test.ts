import { mat4, vec3, type Mat4, type Vec3 } from 'math';
import { describe, expect, it } from 'vitest';

import * as triangleTree from '../../../src/core/obstacles/triangleTree';

/** Seeded numbers in `[0, 1)`. */
function randomFrom(seed: number): () => number {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/** The point of triangle `abc` closest to `p`, by Voronoi regions (Ericson, Real-Time Collision Detection 5.1.5). */
function closestOnTriangle(out: Vec3, p: Vec3, a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const ab = vec3.subtract([0, 0, 0], b, a);
  const ac = vec3.subtract([0, 0, 0], c, a);
  const ap = vec3.subtract([0, 0, 0], p, a);
  const d1 = vec3.dot(ab, ap);
  const d2 = vec3.dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return vec3.copy(out, a);
  const bp = vec3.subtract([0, 0, 0], p, b);
  const d3 = vec3.dot(ab, bp);
  const d4 = vec3.dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return vec3.copy(out, b);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return vec3.scaleAndAdd(out, a, ab, d1 / (d1 - d3));
  const cp = vec3.subtract([0, 0, 0], p, c);
  const d5 = vec3.dot(ab, cp);
  const d6 = vec3.dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return vec3.copy(out, c);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return vec3.scaleAndAdd(out, a, ac, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    return vec3.scaleAndAdd(out, b, vec3.subtract([0, 0, 0], c, b), (d4 - d3) / (d4 - d3 + (d5 - d6)));
  }
  const sum = va + vb + vc;
  return vec3.scaleAndAdd(out, vec3.scaleAndAdd(out, a, ab, vb / sum), ac, vc / sum);
}

/** Scaled unevenly after a rotation, so its axes are no longer square to each other. */
function sheared(): Mat4 {
  const scaling = mat4.fromScaling(mat4.create(), [2, 0.5, 1]);
  const rotation = mat4.fromRotation(mat4.create(), 0.7, [0.3, 0.8, 0.5])!;
  const matrix = mat4.multiply(mat4.create(), scaling, rotation);
  matrix[12] = 3;
  matrix[13] = -1;
  matrix[14] = 2;
  return matrix;
}

/** Turned and scaled by `scale` alike on every axis, mirrored for a negative one, and moved. */
function turned(scale: number): Mat4 {
  const matrix = mat4.fromRotation(mat4.create(), 1.1, [0.6, -0.2, 0.7])!;
  mat4.scale(matrix, matrix, [scale, Math.abs(scale), Math.abs(scale)]);
  matrix[12] = -2;
  matrix[13] = 4;
  matrix[14] = 1;
  return matrix;
}

describe('triangleTree.sweep', () => {
  const wall: [Vec3, Vec3, Vec3] = [
    [-5, -5, 5],
    [5, -5, 5],
    [0, 5, 5],
  ];
  const edge: [Vec3, Vec3, Vec3] = [
    [0.3, -5, 5],
    [5, 0, 5],
    [0.3, 5, 5],
  ];
  const corner: [Vec3, Vec3, Vec3] = [
    [0.3, 0, 5],
    [5, -1, 5],
    [5, 1, 5],
  ];

  it('stops a radius before the face, from either side', () => {
    expect(triangleTree.sweep(...wall, [0, 0, 0], [0, 0, 10], 0.5, 1)).toBeCloseTo(0.45, 12);
    expect(triangleTree.sweep(...wall, [0, 0, 10], [0, 0, -10], 0.5, 1)).toBeCloseTo(0.45, 12);
  });

  it('touches an edge or a corner beside the way', () => {
    expect(triangleTree.sweep(...edge, [0, 0, 0], [0, 0, 10], 0.5, 1)).toBeCloseTo(0.46, 12);
    expect(triangleTree.sweep(...corner, [0, 0, 0], [0, 0, 10], 0.5, 1)).toBeCloseTo(0.46, 12);
  });

  it('returns max for what stays out of reach or lies past it', () => {
    expect(triangleTree.sweep(...edge, [-0.3, 0, 0], [0, 0, 10], 0.5, 1)).toBe(1);
    expect(triangleTree.sweep(...wall, [0, 0, 4], [10, 0, 0], 0.5, 1)).toBe(1);
    expect(triangleTree.sweep(...wall, [0, 0, 0], [0, 0, 10], 0.5, 0.3)).toBe(0.3);
  });

  it('touches at 0 from the start when the sphere already reaches the triangle', () => {
    expect(triangleTree.sweep(...wall, [0, 0, 4.8], [0, 0, 10], 0.5, 1)).toBe(0);
    expect(triangleTree.sweep(...edge, [0, 0, 5], [0, 0, 10], 0.5, 1)).toBe(0);
  });

  it('casts a ray with a radius of 0', () => {
    expect(triangleTree.sweep(...wall, [0, 0, 0], [0, 0, 10], 0, 1)).toBeCloseTo(0.5, 12);
    expect(triangleTree.sweep(...edge, [0, 0, 0], [0, 0, 10], 0, 1)).toBe(1);
  });

  it('touches where the distance to the triangle first reaches the radius', () => {
    const random = randomFrom(7);
    const point = (size: number): Vec3 => [(random() - 0.5) * size, (random() - 0.5) * size, (random() - 0.5) * size];
    const center: Vec3 = [0, 0, 0];
    const closest: Vec3 = [0, 0, 0];
    let hits = 0;
    for (let n = 0; n < 500; n++) {
      const [a, b, c] = [point(4), point(4), point(4)];
      const distanceAt = (from: Vec3, delta: Vec3, t: number) =>
        vec3.distance(closestOnTriangle(closest, vec3.scaleAndAdd(center, from, delta, t), a, b, c), center);
      const from = point(8);
      const aim = point(3);
      const delta: Vec3 = [0, 0, 0];
      for (let k = 0; k < 3; k++) delta[k] = ((a[k] + b[k] + c[k]) / 3 + aim[k] - from[k]) * 1.5;
      const radius = random() * 0.5;
      const t = triangleTree.sweep(a, b, c, from, delta, radius, 1);
      let nearest = Infinity;
      for (let step = 0; step < 200; step++) nearest = Math.min(nearest, distanceAt(from, delta, (t * step) / 200));
      if (t > 0) expect(nearest).toBeGreaterThan(radius - 1e-9);
      if (t < 1) {
        hits++;
        if (t > 0) expect(distanceAt(from, delta, t)).toBeCloseTo(radius, 9);
        else expect(distanceAt(from, delta, 0)).toBeLessThanOrEqual(radius + 1e-9);
      }
    }
    expect(hits).toBeGreaterThan(50);
  });
});

describe('triangleTree', () => {
  it('finds the first touch of all its triangles, placed by any matrix, or any touch when asked for one', () => {
    const random = randomFrom(11);
    const count = 400;
    const positions = new Float32Array(count * 9);
    for (let i = 0; i < count; i++) {
      const center = [(random() - 0.5) * 20, (random() - 0.5) * 20, (random() - 0.5) * 20];
      for (let k = 0; k < 9; k++) positions[i * 9 + k] = center[k % 3] + (random() - 0.5) * 2;
    }
    const triangles = Uint32Array.from({ length: count * 3 }, (_, i) => i);
    const tree = triangleTree.create(positions, triangles.slice());
    const [a, b, c]: Vec3[] = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
    const place = (out: Vec3, vertex: number, matrix: Mat4) =>
      vec3.transformMat4(out, vec3.fromBuffer(out, positions, vertex * 3), matrix);

    let stoppedEarly = 0;
    for (const matrix of [mat4.create(), sheared(), turned(2.5), turned(-0.4)]) {
      for (let n = 0; n < 200; n++) {
        const from: Vec3 = [(random() - 0.5) * 30, (random() - 0.5) * 30, (random() - 0.5) * 30];
        const delta: Vec3 = [(random() - 0.5) * 30, (random() - 0.5) * 30, (random() - 0.5) * 30];
        const radius = n % 4 === 0 ? 0 : random() * 0.6;
        let expected = 1;
        for (let i = 0; i < count; i++) {
          place(a, i * 3, matrix);
          place(b, i * 3 + 1, matrix);
          place(c, i * 3 + 2, matrix);
          expected = triangleTree.sweep(a, b, c, from, delta, radius, expected);
        }
        expect(triangleTree.cast(tree, matrix, from, delta, radius, 1)).toBeCloseTo(expected, 12);
        const any = triangleTree.cast(tree, matrix, from, delta, radius, 1, true);
        if (expected < 1) expect(any).toBeGreaterThanOrEqual(expected - 1e-12);
        expect(any < 1).toBe(expected < 1);
        if (any > expected + 1e-9) stoppedEarly++;
      }
    }
    expect(stoppedEarly).toBeGreaterThan(0);
  });

  it('casts against nothing in a tree without triangles', () => {
    const tree = triangleTree.create(new Float32Array(), new Uint32Array());
    expect(triangleTree.cast(tree, mat4.create(), [0, 0, 0], [0, 0, 1], 0.5, 1)).toBe(1);
  });

  it('follows its matrix changed in place between casts, also into one without an inverse and back', () => {
    const tree = triangleTree.create(new Float32Array([-5, -5, 5, 5, -5, 5, 0, 5, 5]), new Uint32Array([0, 1, 2]));
    const matrix = mat4.create();
    expect(triangleTree.cast(tree, matrix, [0, 0, 0], [0, 0, 10], 0, 1)).toBeCloseTo(0.5, 12);
    expect(triangleTree.cast(tree, matrix, [0, 0, 0], [0, 0, 10], 0.5, 1)).toBeCloseTo(0.45, 12);
    matrix[14] = 2;
    expect(triangleTree.cast(tree, matrix, [0, 0, 0], [0, 0, 10], 0, 1)).toBeCloseTo(0.7, 12);
    mat4.scale(matrix, matrix, [2, 2, 2]);
    expect(triangleTree.cast(tree, matrix, [0, 0, 0], [0, 0, 20], 0.5, 1)).toBeCloseTo(0.575, 12);
    mat4.scale(matrix, matrix, [1, 1, 0]);
    expect(triangleTree.cast(tree, matrix, [0, 0, 0], [0, 0, 20], 0, 1)).toBe(1);
    mat4.identity(matrix);
    expect(triangleTree.cast(tree, matrix, [0, 0, 0], [0, 0, 10], 0, 1)).toBeCloseTo(0.5, 12);
  });

  it('leaves out a last triangle with fewer than three vertices', () => {
    const positions = new Float32Array([-5, -5, 5, 5, -5, 5, 0, 5, 5]);
    const tree = triangleTree.create(positions, new Uint32Array([0, 1, 2, 0, 1]));
    expect(tree.triangles.length).toBe(3);
    expect(triangleTree.cast(tree, mat4.create(), [0, 0, 0], [0, 0, 10], 0, 1)).toBeCloseTo(0.5, 12);
  });

  it('places a sphere with a radius that holds it, exactly for a rotation with scale', () => {
    const rotation = mat4.fromRotation(mat4.create(), 0.8, [1, 2, 3])!;
    const matrix = mat4.scale(mat4.create(), rotation, [2, 0.5, 3]);
    matrix[12] = 1;
    matrix[13] = 2;
    matrix[14] = 3;
    const placed = triangleTree.placeSphere([0, 0, 0, 0], [1, 0, 0, 2], matrix, 0);
    const center = vec3.transformMat4([0, 0, 0], [1, 0, 0], matrix);
    for (let axis = 0; axis < 3; axis++) expect(placed[axis]).toBeCloseTo(center[axis], 12);
    expect(placed[3]).toBeCloseTo(6, 12);

    const instances = new Float32Array(32);
    instances.set(matrix, 16);
    const fromArray = triangleTree.placeSphere([0, 0, 0, 0], [1, 0, 0, 2], instances, 16);
    for (let k = 0; k < 4; k++) expect(fromArray[k]).toBeCloseTo(placed[k], 5);
  });

  it('places a sphere sheared by its matrix inside the radius it gives', () => {
    const matrix = sheared();
    const placed = triangleTree.placeSphere([0, 0, 0, 0], [1, 2, 3, 0.5], matrix, 0);
    const point: Vec3 = [0, 0, 0];
    const random = randomFrom(3);
    let farthest = 0;
    for (let n = 0; n < 2000; n++) {
      vec3.normalize(point, [random() - 0.5, random() - 0.5, random() - 0.5]);
      vec3.transformMat4(point, vec3.scaleAndAdd(point, [1, 2, 3], point, 0.5), matrix);
      farthest = Math.max(farthest, vec3.distance(point, [placed[0], placed[1], placed[2]]));
    }
    expect(placed[3]).toBeGreaterThanOrEqual(farthest);
  });
});
