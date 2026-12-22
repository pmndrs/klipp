import { Container3D, CubeGeometry, Geometry3D, Mesh3D } from '@pixi/3d';
import { describe, expect, it, vi } from 'vitest';

import type { MeshCaster } from '../../../src/core/obstacles/meshTable';

import { MeshObstaclesPixi } from '../../../src/pixi/obstacles/MeshObstaclesPixi';

/** A box of `size` at `position`, ready to be hit. */
function box([width, height, depth]: [number, number, number], [x, y, z]: [number, number, number]): Mesh3D {
  return new Mesh3D({ geometry: new CubeGeometry({ width, height, depth }), position: { x, y, z } });
}

const wall = () => box([10, 10, 0.2], [0, 0, 5]);

/** Squares 10 wide facing the z axis, one at each of `depths`. */
function squares(depths: number[], options: { dynamic?: boolean; interleave?: boolean } = {}): Geometry3D {
  const positions = new Float32Array(depths.flatMap((z) => [-5, -5, z, 5, -5, z, 5, 5, z, -5, 5, z]));
  const indices = new Uint16Array(depths.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((index) => index + i * 4)));
  const normals = new Float32Array(depths.flatMap(() => [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]));
  return new Geometry3D({ positions, normals, indices, ...options });
}

describe('MeshObstaclesPixi', () => {
  it('casts a ray to the first face it meets, as a share of the way', () => {
    const obstacles = new MeshObstaclesPixi([wall()]);
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.49, 6);
    expect(obstacles.cast([0, 0, 0], [0, 0, 4], 0)).toBe(1);
  });

  it("stops a sphere's center a radius before the face, from both sides", () => {
    const obstacles = new MeshObstaclesPixi([wall()]);
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0.5)).toBeCloseTo(0.44, 6);
    expect(obstacles.cast([0, 0, 10], [0, 0, 0], 0.5)).toBeCloseTo(0.44, 6);
  });

  it('follows scale and rotation', () => {
    const mesh = new Mesh3D({
      geometry: new CubeGeometry({ width: 1, height: 1, depth: 1 }),
      position: { x: 0, y: 0, z: 5 },
      rotation: { x: 0, y: 0, z: Math.PI / 2 },
      scale: { x: 10, y: 10, z: 0.2 },
    });
    expect(new MeshObstaclesPixi([mesh]).cast([0, 0, 0], [0, 0, 10], 0.5)).toBeCloseTo(0.44, 6);
  });

  it('reads a scene where it stands, before PixiJS has drawn it', () => {
    const parent = new Container3D({ position: { x: 0, y: 0, z: 2 } });
    const mesh = box([10, 10, 0.2], [0, 0, 3]);
    parent.addChild(mesh);
    const obstacles = new MeshObstaclesPixi([parent]);
    obstacles.autoUpdate = false;
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.49, 6);
  });

  it('follows a mesh that moves, read again each frame', () => {
    const mesh = wall();
    const obstacles = new MeshObstaclesPixi([mesh]);
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.49, 6);
    mesh.position.z = 3;
    obstacles.update();
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.29, 6);
  });

  it('passes ignored containers with their children, and meshes off its layers', () => {
    const blocking = wall();
    const parent = new Container3D();
    parent.addChild(blocking);
    expect(new MeshObstaclesPixi([parent]).cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.49, 6);
    expect(new MeshObstaclesPixi([parent], { ignore: [parent] }).cast([0, 0, 0], [0, 0, 10], 0)).toBe(1);

    const obstacles = new MeshObstaclesPixi([parent]);
    obstacles.layers = 1 << 1;
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBe(1);
    blocking.layers |= 1 << 1;
    obstacles.update();
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.49, 6);
  });

  it('blocks with hidden containers too, like a hidden, simplified collision world', () => {
    const collider = new Container3D({ visible: false });
    collider.addChild(wall());
    expect(new MeshObstaclesPixi([collider]).cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.49, 6);
  });

  it('leaves out billboards and destroyed meshes', () => {
    const billboard = wall();
    billboard.billboardMode = 'spherical';
    expect(new MeshObstaclesPixi([billboard]).cast([0, 0, 0], [0, 0, 10], 0)).toBe(1);

    const mesh = wall();
    const obstacles = new MeshObstaclesPixi([mesh]);
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.49, 6);
    mesh.destroy();
    obstacles.update();
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBe(1);
  });

  it('builds the tree again when the geometry gets new positions', () => {
    const mesh = wall();
    const obstacles = new MeshObstaclesPixi([mesh]);
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.49, 6);
    const moved = Float32Array.from(mesh.geometry.positions, (value, i) => (i % 3 === 2 ? value + 2 : value));
    mesh.geometry.positions = moved;
    obstacles.update();
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.69, 6);
  });

  it('follows vertices moved in place once their buffer is updated, past where the geometry was', () => {
    const mesh = wall();
    const obstacles = new MeshObstaclesPixi([mesh]);
    expect(obstacles.cast([20, 0, 0], [20, 0, 10], 0)).toBe(1);
    const { positions } = mesh.geometry;
    for (let i = 0; i < positions.length; i += 3) positions[i] += 20;
    mesh.geometry.attributes.aPosition.buffer.update();
    obstacles.update();
    expect(obstacles.cast([20, 0, 0], [20, 0, 10], 0)).toBeCloseTo(0.49, 6);
  });

  it('reads positions however the geometry stores them', () => {
    const mesh = new Mesh3D({ geometry: squares([5], { interleave: true }) });
    expect(new MeshObstaclesPixi([mesh]).cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.5, 6);
  });

  it('casts against the indices PixiJS draws', () => {
    const geometry = squares([5, 3], { dynamic: true });
    const obstacles = new MeshObstaclesPixi([new Mesh3D({ geometry })]);
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.3, 6);
    geometry.indexCount = 6;
    obstacles.update();
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.5, 6);
  });

  it('prepares the caster for every mesh the next cast could reach', () => {
    const blocking = wall();
    const ignored = wall();
    const prepare = vi.fn<NonNullable<MeshCaster<Mesh3D>['prepare']>>();
    const obstacles = new MeshObstaclesPixi([blocking, ignored], {
      ignore: [ignored],
      caster: { cast: () => 1, prepare },
    });
    obstacles.prepare();
    expect(prepare.mock.calls).toEqual([[blocking]]);
  });

  it('hands each mesh in reach to its caster with its world matrix', () => {
    const near = wall();
    const far = box([1, 1, 1], [50, 0, 5]);
    const cast = vi.fn<MeshCaster<Mesh3D>['cast']>(() => 0.3);
    const obstacles = new MeshObstaclesPixi([near, far], { caster: { cast } });
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0.5)).toBe(0.3);
    expect(cast).toHaveBeenCalledOnce();
    expect(cast).toHaveBeenCalledWith(near, expect.anything(), [0, 0, 0], [0, 0, 10], 0.5, 1, false);
    expect(Array.from(cast.mock.calls[0][1])).toEqual(Array.from(near.getGlobalTransform().elements));
  });

  it('lets a caster hand meshes on to the default one', () => {
    const passable = box([10, 10, 0.2], [0, 0, 3]);
    const obstacles = new MeshObstaclesPixi([passable, wall()]);
    const fallback = obstacles.caster;
    obstacles.caster = { cast: (mesh, ...rest) => (mesh === passable ? 1 : fallback.cast(mesh, ...rest)) };
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.49, 6);
  });

  it('finds nothing without objects or without a way to go', () => {
    expect(new MeshObstaclesPixi().cast([0, 0, 0], [0, 0, 10], 0.5)).toBe(1);
    expect(new MeshObstaclesPixi([wall()]).cast([0, 0, 5], [0, 0, 5], 0.5)).toBe(1);
  });
});
