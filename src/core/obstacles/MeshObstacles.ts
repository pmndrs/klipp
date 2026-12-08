import type { Vec3 } from 'math';

import { boxIndex } from '../internal';
import type { Obstacles } from '../Obstacles';

import * as boxTree from './boxTree';
import * as meshTable from './meshTable';
import type { MeshCaster, MeshTable } from './meshTable';

/** Fewer boxes than this are quicker to go through one by one than through a tree. */
const MIN_INDEXED_BOXES = 64;

/**
 * Obstacles from the meshes of a scene, which an integration reads into `table` at the first cast that needs it. Each
 * mesh whose bounding box reaches the way goes to `caster`.
 */
export class MeshObstacles<M> implements Obstacles {
  /** Casts against each mesh in reach, and each instance of an instanced mesh with its own matrix. */
  caster: MeshCaster<M>;
  /** The scene as last read. */
  readonly table: MeshTable<M> = meshTable.create<M>();
  /** Read the scene again every frame. Turn it off for a scene that stays put, and set `needsUpdate` as it changes. */
  autoUpdate = true;
  /** Read the scene again at the next cast. */
  needsUpdate = true;
  private indexed = false;

  constructor(caster: MeshCaster<M>) {
    this.caster = caster;
  }

  cast = (from: Vec3, to: Vec3, radius: number): number => {
    this.ready();
    return meshTable.cast(this.table, this.caster, from, to, radius);
  };

  blocks = (from: Vec3, to: Vec3, radius: number): boolean => {
    this.ready();
    return meshTable.blocks(this.table, this.caster, from, to, radius);
  };

  /** Called by `Klipp` at the start of each frame: sets `needsUpdate` with `autoUpdate`. */
  update(): void {
    if (this.autoUpdate) this.needsUpdate = true;
  }

  /** Reads the scene and does now what the first casts would set up for its meshes, like building their trees. */
  prepare(): void {
    this.read();
    if (!this.autoUpdate) this.index();
    const { table } = this;
    for (let i = 0; i < table.count; i++) this.caster.prepare?.(table.meshes[i]!);
  }

  /** Where an integration adds its scene's meshes to `table`, with `meshTable.add` and `meshTable.addInstances`. */
  protected readScene(_table: MeshTable<M>): void {}

  private ready(): void {
    if (this.needsUpdate) this.read();
    if (!this.autoUpdate && !this.indexed) this.index();
  }

  private read(): void {
    meshTable.clear(this.table);
    this.readScene(this.table);
    this.needsUpdate = false;
    this.indexed = false;
  }

  /** Trees over the boxes, which pay off in a scene read once: casts skip what is out of reach in a few steps. */
  private index(): void {
    const { table } = this;
    if (table.count >= MIN_INDEXED_BOXES) table[boxIndex] = boxTree.fromBoxes(table.boxes, table.count);
    for (let i = 0; i < table.count; i++) {
      const instances = table.instances[i];
      if (instances && !instances[boxIndex] && instances.count >= MIN_INDEXED_BOXES) {
        instances[boxIndex] = boxTree.fromBoxes(instances.boxes, instances.count);
      }
    }
    this.indexed = true;
  }
}
