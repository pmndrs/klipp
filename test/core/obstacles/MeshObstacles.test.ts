import { mat4, type Mat4 } from 'math';
import type { Box3 } from 'math/shapes';
import { describe, expect, it, vi } from 'vitest';

import * as meshTable from '../../../src/core/obstacles/meshTable';
import * as triangleTree from '../../../src/core/obstacles/triangleTree';
import { boxIndex } from '../../../src/core/internal';
import { Klipp } from '../../../src/core/Klipp';
import { MeshObstacles } from '../../../src/core/obstacles/MeshObstacles';
import type { MeshCaster, MeshTable } from '../../../src/core/obstacles/meshTable';
import type { TriangleTree } from '../../../src/core/obstacles/triangleTree';

type TestMesh = { tree: TriangleTree; matrix: Mat4 };

/** A 10 by 10 square across z = 0, placed at `z`. */
const square = (z: number): TestMesh => ({
  tree: triangleTree.create(
    new Float32Array([-5, -5, 0, 5, -5, 0, 5, 5, 0, -5, 5, 0]),
    new Uint32Array([0, 1, 2, 0, 2, 3]),
  ),
  matrix: mat4.fromTranslation(mat4.create(), [0, 0, z]),
});
const squareBox: Box3 = [-5, -5, 0, 5, 5, 0];

/** A scene of squares, counting how often it is read. */
class Squares extends MeshObstacles<TestMesh> {
  readonly meshes: TestMesh[];
  reads = 0;

  constructor(meshes: TestMesh[], caster: MeshCaster<TestMesh> = meshTable.createTreeCaster((mesh) => mesh.tree)) {
    super(caster);
    this.meshes = meshes;
  }

  protected override readScene(table: MeshTable<TestMesh>): void {
    this.reads++;
    for (const mesh of this.meshes) meshTable.add(table, mesh, mesh.matrix, squareBox);
  }
}

describe('MeshObstacles', () => {
  it('reads the scene at the first cast of each frame of the Klipp it belongs to', () => {
    const obstacles = new Squares([square(5)]);
    const klipp = new Klipp({ obstacles });
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.5, 12);
    obstacles.meshes.push(square(3));
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.5, 12);
    expect(obstacles.reads).toBe(1);

    klipp.update(0.016);
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.3, 12);
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.3, 12);
    expect(obstacles.reads).toBe(2);
  });

  it('tells whether anything blocks the way, from the scene read the same way as for a cast', () => {
    const obstacles = new Squares([square(5)]);
    expect(obstacles.blocks([0, 0, 0], [0, 0, 10], 0)).toBe(true);
    expect(obstacles.blocks([0, 0, 0], [0, 0, 4], 0.5)).toBe(false);
    obstacles.meshes.push(square(3));
    obstacles.update();
    expect(obstacles.blocks([0, 0, 0], [0, 0, 4], 0)).toBe(true);
    expect(obstacles.reads).toBe(2);
  });

  it('reads the scene again when asked to', () => {
    const obstacles = new Squares([square(5)]);
    obstacles.cast([0, 0, 0], [0, 0, 10], 0);
    obstacles.meshes.push(square(3));
    obstacles.update();
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.3, 12);
  });

  it('without autoUpdate, reads the scene once and again only when it needs an update', () => {
    const obstacles = new Squares([square(5)]);
    const klipp = new Klipp({ obstacles });
    obstacles.autoUpdate = false;
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.5, 12);
    obstacles.meshes.push(square(3));
    klipp.update(0.016);
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.5, 12);
    expect(obstacles.reads).toBe(1);

    obstacles.needsUpdate = true;
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.3, 12);
    expect(obstacles.reads).toBe(2);
  });

  it('without autoUpdate, keeps a tree over the boxes of a scene with many meshes', () => {
    const few = new Squares([square(5)]);
    few.autoUpdate = false;
    few.cast([0, 0, 0], [0, 0, 10], 0);
    expect(few.table[boxIndex]).toBeNull();

    const many = new Squares(Array.from({ length: 64 }, (_, i) => square(5 + i)));
    many.autoUpdate = false;
    expect(many.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.5, 12);
    expect(many.table[boxIndex]).not.toBeNull();
    many.autoUpdate = true;
    many.update();
    many.cast([0, 0, 0], [0, 0, 10], 0);
    expect(many.table[boxIndex]).toBeNull();
  });

  it('reads the scene and prepares the caster for each of its meshes', () => {
    const meshes = [square(5), square(8)];
    const prepare = vi.fn<NonNullable<MeshCaster<TestMesh>['prepare']>>();
    const obstacles = new Squares(meshes, { cast: () => 1, prepare });
    obstacles.prepare();
    expect(prepare.mock.calls).toEqual([[meshes[0]], [meshes[1]]]);
    expect(obstacles.reads).toBe(1);
  });
});
