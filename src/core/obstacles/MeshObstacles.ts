import type { Vec3 } from 'math';

import type { Obstacles } from '../Obstacles';

import * as meshTable from './meshTable';
import type { MeshCaster, MeshTable } from './meshTable';

/**
 * Obstacles from the meshes of a scene, which an integration reads into `table` at the first cast of each Klipp frame.
 * Each mesh whose bounding sphere reaches the way goes to `caster`.
 */
export class MeshObstacles<M> implements Obstacles {
  /** Casts against each mesh in reach, and each instance of an instanced mesh with its own matrix. */
  caster: MeshCaster<M>;
  /** The scene as last read. */
  readonly table: MeshTable<M> = meshTable.create<M>();
  private stale = true;

  constructor(caster: MeshCaster<M>) {
    this.caster = caster;
  }

  cast = (from: Vec3, to: Vec3, radius: number): number => {
    if (this.stale) this.read();
    return meshTable.cast(this.table, this.caster, from, to, radius);
  };

  /** Reads the scene again at the next cast. `Klipp` calls it at the start of each frame. */
  update(): void {
    this.stale = true;
  }

  /** Reads the scene and does now what the first casts would set up for its meshes, like building their trees. */
  prepare(): void {
    this.read();
    const { table } = this;
    for (let i = 0; i < table.count; i++) this.caster.prepare?.(table.meshes[i]!);
  }

  /** Where an integration adds its scene's meshes to `table`, with `meshTable.add` and `meshTable.addInstances`. */
  protected readScene(_table: MeshTable<M>): void {}

  private read(): void {
    meshTable.clear(this.table);
    this.readScene(this.table);
    this.stale = false;
  }
}
