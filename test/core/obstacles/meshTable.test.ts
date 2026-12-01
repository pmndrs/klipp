import { mat4, type Mat4, type Vec4 } from 'math';
import { describe, expect, it, vi } from 'vitest';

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
const squareSphere: Vec4 = [0, 0, 0, 5 * Math.SQRT2];
const caster = meshTable.createTreeCaster<TestMesh>((mesh) => mesh.tree);
const at = (x: number, y: number, z: number): Mat4 => mat4.fromTranslation(mat4.create(), [x, y, z]);

describe('meshTable', () => {
  it('keeps the nearest touch of the meshes it holds', () => {
    const table = meshTable.create<TestMesh>();
    meshTable.add(table, square(), at(0, 0, 5), squareSphere);
    meshTable.add(table, square(), at(0, 0, 3), squareSphere);
    expect(meshTable.cast(table, caster, [0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.3, 12);
    expect(meshTable.cast(table, caster, [0, 0, 0], [0, 0, 10], 0.5)).toBeCloseTo(0.25, 12);
  });

  it('hands only the meshes in reach to the caster, with their world matrix', () => {
    const table = meshTable.create<TestMesh>();
    const near = square();
    meshTable.add(table, near, at(0, 0, 5), squareSphere);
    meshTable.add(table, square(), at(50, 0, 5), squareSphere);
    const cast = vi.fn<MeshCaster<TestMesh>['cast']>(() => 0.4);
    expect(meshTable.cast(table, { cast }, [0, 0, 0], [0, 0, 10], 0.5)).toBe(0.4);
    expect(cast).toHaveBeenCalledOnce();
    expect(cast).toHaveBeenCalledWith(near, at(0, 0, 5), [0, 0, 0], [0, 0, 10], 0.5, 1);
  });

  it('keeps the array of each matrix, read when a cast reaches the mesh', () => {
    const table = meshTable.create<TestMesh>();
    const matrix = at(0, 0, 5);
    meshTable.add(table, square(), matrix, squareSphere);
    expect(table.matrices[0]).toBe(matrix);
    matrix[14] = 4;
    expect(meshTable.cast(table, caster, [0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.4, 12);
  });

  it('casts against the instances in reach, in their mesh scaled unevenly', () => {
    const table = meshTable.create<TestMesh>();
    const matrices = new Float32Array(32);
    matrices.set(at(50, 0, 0));
    matrices.set(at(0, 0, 25), 16);
    const instances = meshTable.placeInstances(meshTable.createInstances(), squareSphere, matrices, 2);
    const mesh = square();
    meshTable.addInstances(table, mesh, mat4.fromScaling(mat4.create(), [1, 1, 0.2]), instances);
    expect(meshTable.cast(table, caster, [0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.5, 9);
    expect(meshTable.cast(table, caster, [0, 0, 0], [0, 0, 10], 0.5)).toBeCloseTo(0.45, 9);

    const cast = vi.fn<MeshCaster<TestMesh>['cast']>(() => 1);
    meshTable.cast(table, { cast }, [0, 0, 0], [0, 0, 10], 0.5);
    expect(cast).toHaveBeenCalledOnce();
  });

  it('places instances with a sphere holding them all, in the arrays it already has', () => {
    const matrices = new Float32Array(32);
    matrices.set(mat4.fromRotationTranslationScale(mat4.create(), [0, 0, 0, 1], [-10, 0, 0], [2, 2, 2]));
    matrices.set(mat4.fromRotationTranslationScale(mat4.create(), [0, 0, 0, 1], [10, 0, 0], [2, 2, 2]), 16);
    const instances = meshTable.placeInstances(meshTable.createInstances(), [0, 0, 0, 1], matrices, 2);
    expect(Array.from(instances.spheres)).toEqual([-10, 0, 0, 2, 10, 0, 0, 2]);
    expect(instances.all).toEqual([0, 0, 0, 12]);

    const { spheres } = instances;
    meshTable.placeInstances(instances, [0, 0, 0, 1], matrices, 1);
    expect(instances.spheres).toBe(spheres);
    expect(instances.all).toEqual([-10, 0, 0, 2]);
  });

  it('lets go of what it held when cleared', () => {
    const table = meshTable.create<TestMesh>();
    meshTable.add(table, square(), at(0, 0, 5), squareSphere);
    meshTable.clear(table);
    expect(table.count).toBe(0);
    expect(table.meshes[0]).toBeNull();
    expect(meshTable.cast(table, caster, [0, 0, 0], [0, 0, 10], 0)).toBe(1);
  });

  it('grows past the meshes it starts with room for', () => {
    const table = meshTable.create<TestMesh>();
    for (let i = 0; i < 100; i++) meshTable.add(table, square(), at(i * 20, 0, 5), squareSphere);
    expect(table.count).toBe(100);
    expect(meshTable.cast(table, caster, [1980, 0, 0], [1980, 0, 10], 0)).toBeCloseTo(0.5, 12);
  });

  it('skips a mesh with nothing to hit and instances with none drawn', () => {
    const table = meshTable.create<TestMesh>();
    meshTable.add(table, square(), at(0, 0, 5), [0, 0, 0, -1]);
    meshTable.addInstances(table, square(), at(0, 0, 5), meshTable.createInstances());
    expect(table.count).toBe(0);
  });

  it('finds nothing without a way to go, or along a way it cannot measure', () => {
    const table = meshTable.create<TestMesh>();
    meshTable.add(table, square(), at(0, 0, 5), squareSphere);
    expect(meshTable.cast(table, caster, [0, 0, 5], [0, 0, 5], 0.5)).toBe(1);
    expect(meshTable.cast(table, caster, [0, 0, 0], [0, 0, NaN], 0.5)).toBe(1);
    expect(meshTable.cast(table, caster, [NaN, 0, 0], [0, 0, 10], 0.5)).toBe(1);
  });

  it('casts a ray for a radius below 0 or not a number', () => {
    const table = meshTable.create<TestMesh>();
    meshTable.add(table, square(), at(0, 0, 5), squareSphere);
    expect(meshTable.cast(table, caster, [0, 0, 0], [0, 0, 10], -1)).toBeCloseTo(0.5, 12);
    expect(meshTable.cast(table, caster, [0, 0, 0], [0, 0, 10], NaN)).toBeCloseTo(0.5, 12);
  });
});
