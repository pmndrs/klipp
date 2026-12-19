import { mat4, type Mat4, type Vec3 } from 'math';
import type { Box3 } from 'math/shapes';
import { describe, expect, it, vi } from 'vitest';

import * as boxTree from '../../../src/core/obstacles/boxTree';
import * as meshTable from '../../../src/core/obstacles/meshTable';
import * as triangleTree from '../../../src/core/obstacles/triangleTree';
import type { MeshCaster } from '../../../src/core/obstacles/meshTable';
import type { TriangleTree } from '../../../src/core/obstacles/triangleTree';

type TestMesh = { tree: TriangleTree };

/** A 10 by 10 square across z = 0. */
const square = (): TestMesh => ({
  tree: triangleTree.create(
    new Float32Array([-5, -5, 0, 5, -5, 0, 5, 5, 0, -5, 5, 0]),
    new Uint32Array([0, 1, 2, 0, 2, 3]),
  ),
});
const squareBox: Box3 = [-5, -5, 0, 5, 5, 0];
const caster = meshTable.createTreeCaster<TestMesh>((mesh) => mesh.tree);
const at = (x: number, y: number, z: number): Mat4 => mat4.fromTranslation(mat4.create(), [x, y, z]);

describe('meshTable', () => {
  it('keeps the nearest touch of the meshes it holds', () => {
    const table = meshTable.create<TestMesh>();
    meshTable.add(table, square(), at(0, 0, 5), squareBox);
    meshTable.add(table, square(), at(0, 0, 3), squareBox);
    expect(meshTable.cast(table, caster, [0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.3, 12);
    expect(meshTable.cast(table, caster, [0, 0, 0], [0, 0, 10], 0.5)).toBeCloseTo(0.25, 12);
  });

  it('casts independently through a copy of an indexed mesh and its instances', () => {
    const table = meshTable.create<TestMesh>();
    const instances = meshTable.placeInstances(meshTable.createInstances(), squareBox, at(0, 0, 3), 1);
    meshTable.addInstances(table, square(), at(0, 0, 2), instances);
    table.boxIndex = boxTree.fromBoxes(table.boxes, table.count);
    instances.boxIndex = boxTree.fromBoxes(instances.boxes, instances.count);
    const cast = (scene: meshTable.MeshTable<TestMesh>) => meshTable.cast(scene, caster, [0, 0, 0], [0, 0, 10], 0);
    expect(cast(table)).toBeCloseTo(0.5);

    const copy = structuredClone(table);
    expect(copy.boxIndex).toEqual(table.boxIndex);
    expect(copy.instances[0]?.boxIndex).toEqual(instances.boxIndex);
    meshTable.clear(table);
    expect(cast(copy)).toBeCloseTo(0.5);
    expect(cast(table)).toBe(1);
  });

  it('hands only the meshes in reach to the caster, with their world matrix', () => {
    const table = meshTable.create<TestMesh>();
    const near = square();
    meshTable.add(table, near, at(0, 0, 5), squareBox);
    meshTable.add(table, square(), at(50, 0, 5), squareBox);
    const cast = vi.fn<MeshCaster<TestMesh>['cast']>(() => 0.4);
    expect(meshTable.cast(table, { cast }, [0, 0, 0], [0, 0, 10], 0.5)).toBe(0.4);
    expect(cast).toHaveBeenCalledOnce();
    expect(cast).toHaveBeenCalledWith(near, at(0, 0, 5), [0, 0, 0], [0, 0, 10], 0.5, 1, false);
  });

  it('stops at the first touch it finds when asked only whether anything blocks the way', () => {
    const table = meshTable.create<TestMesh>();
    meshTable.add(table, square(), at(0, 0, 3), squareBox);
    meshTable.add(table, square(), at(0, 0, 5), squareBox);
    const cast = vi.fn<MeshCaster<TestMesh>['cast']>(() => 0.6);
    expect(meshTable.cast(table, { cast }, [0, 0, 0], [0, 0, 10], 0)).toBe(0.6);
    expect(cast).toHaveBeenCalledTimes(2);
    cast.mockClear();
    expect(meshTable.blocks(table, { cast }, [0, 0, 0], [0, 0, 10], 0)).toBe(true);
    expect(cast).toHaveBeenCalledOnce();
    expect(cast).toHaveBeenCalledWith(expect.anything(), at(0, 0, 3), [0, 0, 0], [0, 0, 10], 0, 1, true);
    expect(meshTable.blocks(table, caster, [0, 0, 0], [0, 0, 10], 0)).toBe(true);
    expect(meshTable.blocks(table, caster, [0, 0, 0], [0, 0, 2], 0.5)).toBe(false);
  });

  it('leaves out a mesh whose box stays out of reach, however near its middle', () => {
    const table = meshTable.create<TestMesh>();
    meshTable.add(table, square(), at(0, 0, 1), squareBox);
    const cast = vi.fn<MeshCaster<TestMesh>['cast']>(() => 1);
    meshTable.cast(table, { cast }, [-10, 0, 0], [10, 0, 0], 0.5);
    expect(cast).not.toHaveBeenCalled();
    meshTable.cast(table, { cast }, [-10, 0, 0.6], [10, 0, 0.6], 0.5);
    expect(cast).toHaveBeenCalledOnce();
  });

  it('keeps the array of each matrix, read when a cast reaches the mesh', () => {
    const table = meshTable.create<TestMesh>();
    const matrix = at(0, 0, 5);
    meshTable.add(table, square(), matrix, squareBox);
    expect(table.matrices[0]).toBe(matrix);
    matrix[14] = 4;
    expect(meshTable.cast(table, caster, [0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.4, 12);
  });

  it('casts against the instances in reach, in their mesh scaled unevenly', () => {
    const table = meshTable.create<TestMesh>();
    const matrices = new Float32Array(32);
    matrices.set(at(50, 0, 0));
    matrices.set(at(0, 0, 25), 16);
    const instances = meshTable.placeInstances(meshTable.createInstances(), squareBox, matrices, 2);
    const mesh = square();
    meshTable.addInstances(table, mesh, mat4.fromScaling(mat4.create(), [1, 1, 0.2]), instances);
    expect(meshTable.cast(table, caster, [0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.5, 9);
    expect(meshTable.cast(table, caster, [0, 0, 0], [0, 0, 10], 0.5)).toBeCloseTo(0.45, 9);

    const cast = vi.fn<MeshCaster<TestMesh>['cast']>(() => 1);
    meshTable.cast(table, { cast }, [0, 0, 0], [0, 0, 10], 0.5);
    expect(cast).toHaveBeenCalledOnce();
  });

  it('casts the same through trees over its boxes as one box at a time', () => {
    let seed = 3;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const between = (size: number) => (random() - 0.5) * size;
    const placed = (): Mat4 => {
      const matrix = mat4.fromRotation(mat4.create(), random() * 6, [random(), random() + 0.1, random()])!;
      mat4.scale(matrix, matrix, [0.2 + random(), 0.2 + random(), 0.2 + random()]);
      matrix[12] = between(80);
      matrix[13] = between(20);
      matrix[14] = between(80);
      return matrix;
    };
    const table = meshTable.create<TestMesh>();
    const mesh = square();
    for (let i = 0; i < 300; i++) meshTable.add(table, mesh, placed(), squareBox);
    const matrices = new Float32Array(200 * 16);
    for (let i = 0; i < 200; i++) matrices.set(placed(), i * 16);
    const instances = meshTable.placeInstances(meshTable.createInstances(), squareBox, matrices, 200);
    meshTable.addInstances(table, mesh, placed(), instances);
    const casts = Array.from({ length: 400 }, () => ({
      from: [between(80), between(20), between(80)] as Vec3,
      to: [between(80), between(20), between(80)] as Vec3,
      radius: random(),
    }));
    const castAll = () => casts.map(({ from, to, radius }) => meshTable.cast(table, caster, from, to, radius));
    const blockedAll = () => casts.map(({ from, to, radius }) => meshTable.blocks(table, caster, from, to, radius));

    const oneByOne = castAll();
    expect(blockedAll()).toEqual(oneByOne.map((fraction) => fraction < 1));
    table.boxIndex = boxTree.fromBoxes(table.boxes, table.count);
    instances.boxIndex = boxTree.fromBoxes(instances.boxes, instances.count);
    expect(castAll()).toEqual(oneByOne);
    expect(blockedAll()).toEqual(oneByOne.map((fraction) => fraction < 1));
    expect(oneByOne.filter((fraction) => fraction < 1).length).toBeGreaterThan(100);
  });

  it('drops the trees over its boxes once they change', () => {
    const table = meshTable.create<TestMesh>();
    meshTable.add(table, square(), at(0, 0, 5), squareBox);
    const index = () => boxTree.fromBoxes(table.boxes, table.count);
    table.boxIndex = index();
    meshTable.add(table, square(), at(0, 0, 3), squareBox);
    expect(table.boxIndex).toBeNull();
    table.boxIndex = index();
    meshTable.clear(table);
    expect(table.boxIndex).toBeNull();

    const instances = meshTable.placeInstances(meshTable.createInstances(), squareBox, at(0, 0, 5), 1);
    instances.boxIndex = boxTree.fromBoxes(instances.boxes, instances.count);
    meshTable.placeInstances(instances, squareBox, at(0, 0, 3), 1);
    expect(instances.boxIndex).toBeNull();
  });

  it('places instances with a box holding them all, in the arrays it already has', () => {
    const matrices = new Float32Array(32);
    matrices.set(mat4.fromRotationTranslationScale(mat4.create(), [0, 0, 0, 1], [-10, 0, 0], [2, 2, 2]));
    matrices.set(mat4.fromRotationTranslationScale(mat4.create(), [0, 0, 0, 1], [10, 0, 0], [2, 2, 2]), 16);
    const unit: Box3 = [-1, -1, -1, 1, 1, 1];
    const instances = meshTable.placeInstances(meshTable.createInstances(), unit, matrices, 2);
    expect(Array.from(instances.boxes)).toEqual([-12, -2, -2, -8, 2, 2, 8, -2, -2, 12, 2, 2]);
    expect(instances.all).toEqual([-12, -2, -2, 12, 2, 2]);

    const { boxes } = instances;
    meshTable.placeInstances(instances, unit, matrices, 1);
    expect(instances.boxes).toBe(boxes);
    expect(instances.all).toEqual([-12, -2, -2, -8, 2, 2]);
  });

  it('holds a turned mesh in the box around its turned corners', () => {
    const table = meshTable.create<TestMesh>();
    const matrix = mat4.fromRotationTranslationScale(
      mat4.create(),
      [0, 0, Math.SQRT1_2, Math.SQRT1_2],
      [1, 2, 3],
      [2, 1, 1],
    );
    meshTable.add(table, square(), matrix, [-1, -1, -1, 1, 1, 1]);
    expect(Array.from(table.boxes.subarray(0, 6))).toEqual([0, 0, 2, 2, 4, 4].map((value) => expect.closeTo(value, 9)));
  });

  it('lets go of what it held when cleared', () => {
    const table = meshTable.create<TestMesh>();
    meshTable.add(table, square(), at(0, 0, 5), squareBox);
    meshTable.clear(table);
    expect(table.count).toBe(0);
    expect(table.meshes[0]).toBeNull();
    expect(meshTable.cast(table, caster, [0, 0, 0], [0, 0, 10], 0)).toBe(1);
  });

  it('grows past the meshes it starts with room for', () => {
    const table = meshTable.create<TestMesh>();
    for (let i = 0; i < 100; i++) meshTable.add(table, square(), at(i * 20, 0, 5), squareBox);
    expect(table.count).toBe(100);
    expect(meshTable.cast(table, caster, [1980, 0, 0], [1980, 0, 10], 0)).toBeCloseTo(0.5, 12);
  });

  it('skips a mesh with nothing to hit and instances with none drawn', () => {
    const table = meshTable.create<TestMesh>();
    meshTable.add(table, square(), at(0, 0, 5), [1, 1, 1, -1, -1, -1]);
    meshTable.addInstances(table, square(), at(0, 0, 5), meshTable.createInstances());
    expect(table.count).toBe(0);
  });

  it('finds nothing without a way to go, or along a way it cannot measure', () => {
    const table = meshTable.create<TestMesh>();
    meshTable.add(table, square(), at(0, 0, 5), squareBox);
    expect(meshTable.cast(table, caster, [0, 0, 5], [0, 0, 5], 0.5)).toBe(1);
    expect(meshTable.cast(table, caster, [0, 0, 0], [0, 0, NaN], 0.5)).toBe(1);
    expect(meshTable.cast(table, caster, [NaN, 0, 0], [0, 0, 10], 0.5)).toBe(1);
  });

  it('casts a ray for a radius below 0 or not a number', () => {
    const table = meshTable.create<TestMesh>();
    meshTable.add(table, square(), at(0, 0, 5), squareBox);
    expect(meshTable.cast(table, caster, [0, 0, 0], [0, 0, 10], -1)).toBeCloseTo(0.5, 12);
    expect(meshTable.cast(table, caster, [0, 0, 0], [0, 0, 10], NaN)).toBeCloseTo(0.5, 12);
  });
});
