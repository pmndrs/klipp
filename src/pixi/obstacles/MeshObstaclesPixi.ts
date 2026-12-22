import { getAttributeData, Matrix4, Mesh3D, type Container3D, type Geometry3D } from '@pixi/3d';
import { box3, type Box3 } from 'math/shapes';

import * as meshTable from '../../core/obstacles/meshTable';
import * as triangleTree from '../../core/obstacles/triangleTree';
import { MeshObstacles } from '../../core/obstacles/MeshObstacles';
import type { MeshCaster, MeshTable } from '../../core/obstacles/meshTable';
import type { TriangleTree } from '../../core/obstacles/triangleTree';

export type MeshObstaclesPixiOptions = {
  /** Containers that never block, with their children, like the target itself. */
  ignore?: Container3D[];
  /** Casts against each mesh in reach. By default an exact sweep through a tree of the geometry's triangles. */
  caster?: MeshCaster<Mesh3D>;
};

/** A geometry's triangles as last read, read again after its `update` event or once it draws other indices. */
type Shape = {
  changed: boolean;
  /** Positions as floats, three per vertex, whatever the geometry stores. */
  vertices: Float32Array;
  vertexCount: number;
  indices: ArrayLike<number> | null;
  indexCount: number;
  box: Box3;
  tree: TriangleTree | null;
};

const shapes = new WeakMap<Geometry3D, Shape>();

/** Sweeps the sphere exactly against the triangles of the mesh's geometry, built into a tree again when they change. */
const geometryTrees = meshTable.createTreeCaster<Mesh3D>((mesh) => {
  const shape = shapeOf(mesh.geometry);
  return shape ? (shape.tree ??= triangleTree.create(shape.vertices, trianglesOf(shape))) : null;
});

/** `MeshObstacles` of the `Mesh3D`s under PixiJS 3D containers, a skinned one at rest. */
export class MeshObstaclesPixi extends MeshObstacles<Mesh3D> {
  /** Containers whose meshes block, with their children, hidden ones too. */
  objects: Container3D[];
  /** Containers that never block, with their children. */
  ignore: Container3D[];
  /** Bit mask a mesh's `layers` shares a bit with to block, as for `View3D.raycastAll`. Every layer by default. */
  layers = -1;
  /** The meshes' world matrices, one per row of the table, which keeps the arrays. */
  private readonly worlds: Matrix4[] = [];

  constructor(objects: Container3D[] = [], { ignore = [], caster = geometryTrees }: MeshObstaclesPixiOptions = {}) {
    super(caster);
    this.objects = objects;
    this.ignore = ignore;
  }

  protected override readScene(table: MeshTable<Mesh3D>): void {
    for (let i = 0; i < this.objects.length; i++) this.readContainer(table, this.objects[i]);
  }

  private readContainer(table: MeshTable<Mesh3D>, container: Container3D): void {
    if (container.destroyed || this.ignore.includes(container)) return;
    // A billboard turns to the camera as it draws, which its world matrix leaves out.
    if (container instanceof Mesh3D && (container.layers & this.layers) !== 0 && container.billboardMode === 'none') {
      const shape = shapeOf(container.geometry);
      if (shape) {
        // Worked out here, since PixiJS keeps the cached one only for what it draws.
        const world = (this.worlds[table.count] ??= new Matrix4());
        meshTable.add(table, container, container.getGlobalTransform(world).elements, shape.box);
      }
    }
    const { children } = container;
    for (let i = 0; i < children.length; i++) this.readContainer(table, children[i]);
  }
}

/** `geometry`'s triangles, or `null` for one that draws none. */
function shapeOf(geometry: Geometry3D): Shape | null {
  if (geometry.topology !== 'triangle-list' || !geometry.attributes.aPosition) return null;
  let shape = shapes.get(geometry);
  if (!shape) {
    const created: Shape = {
      changed: true,
      vertices: new Float32Array(0),
      vertexCount: 0,
      indices: null,
      indexCount: 0,
      box: box3.create(),
      tree: null,
    };
    // Fired when a vertex buffer gets new data or `update()`, and so by edits that PixiJS draws.
    geometry.on('update', () => {
      created.changed = true;
    });
    shapes.set(geometry, created);
    shape = created;
  }
  const indices = geometry.indexBuffer?.data ?? null;
  // PixiJS draws only the first `indexCount` indices of a dynamic geometry.
  const indexCount = geometry.dynamic ? geometry.indexCount : 0;
  if (shape.changed || shape.indices !== indices || shape.indexCount !== indexCount) {
    read(shape, geometry, indices, indexCount);
  }
  return shape;
}

function read(shape: Shape, geometry: Geometry3D, indices: ArrayLike<number> | null, indexCount: number): void {
  const { vertexCount } = geometry;
  if (shape.vertices.length < vertexCount * 3) shape.vertices = new Float32Array(vertexCount * 3);
  if (vertexCount > 0) getAttributeData(geometry, 'aPosition', 3, shape.vertices);
  const { box, vertices } = shape;
  box3.empty(box);
  for (let i = 0; i < vertexCount * 3; i += 3) {
    box[0] = Math.min(box[0], vertices[i]);
    box[1] = Math.min(box[1], vertices[i + 1]);
    box[2] = Math.min(box[2], vertices[i + 2]);
    box[3] = Math.max(box[3], vertices[i]);
    box[4] = Math.max(box[4], vertices[i + 1]);
    box[5] = Math.max(box[5], vertices[i + 2]);
  }
  shape.vertexCount = vertexCount;
  shape.indices = indices;
  shape.indexCount = indexCount;
  shape.tree = null;
  shape.changed = false;
}

function trianglesOf({ indices, indexCount, vertexCount }: Shape): Uint16Array | Uint32Array {
  const count = indices ? Math.min(indices.length, indexCount || Infinity) : vertexCount;
  const length = Math.floor(count / 3) * 3;
  if (indices instanceof Uint16Array || indices instanceof Uint32Array) return indices.subarray(0, length);
  const triangles = new Uint32Array(length);
  for (let i = 0; i < length; i++) triangles[i] = indices ? indices[i] : i;
  return triangles;
}
