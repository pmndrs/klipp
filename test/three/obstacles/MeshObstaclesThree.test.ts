import {
  Bone,
  BoxGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Skeleton,
  SkinnedMesh,
} from 'three';
import { describe, expect, it, vi } from 'vitest';

import type { MeshCaster } from '../../../src/core/obstacles/meshTable';

import { MeshObstaclesThree } from '../../../src/three/obstacles/MeshObstaclesThree';

/** A box of `size` at `position`, ready to be hit. */
function box(size: [number, number, number], position: [number, number, number]): Mesh {
  const mesh = new Mesh(new BoxGeometry(...size), new MeshBasicMaterial());
  mesh.position.set(...position);
  mesh.updateMatrixWorld();
  return mesh;
}

const wall = () => box([10, 10, 0.2], [0, 0, 5]);

describe('MeshObstaclesThree', () => {
  it('casts a ray to the first face it meets, as a share of the way', () => {
    const obstacles = new MeshObstaclesThree([wall()]);
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.49, 9);
    expect(obstacles.cast([0, 0, 0], [0, 0, 4], 0)).toBe(1);
  });

  it("stops a sphere's center a radius before the face, from both sides", () => {
    const obstacles = new MeshObstaclesThree([wall()]);
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0.5)).toBeCloseTo(0.44, 9);
    expect(obstacles.cast([0, 0, 10], [0, 0, 0], 0.5)).toBeCloseTo(0.44, 9);
  });

  it('gets a sphere that starts on a face nowhere, whichever way it goes', () => {
    const obstacles = new MeshObstaclesThree([wall()]);
    expect(obstacles.cast([0, 0, 4.7], [0, 0, 0], 0.5)).toBe(0);
    expect(obstacles.cast([0, 0, 4.7], [0, 0, 10], 0.5)).toBe(0);
  });

  it('touches an edge beside the line, within the radius', () => {
    const pole = box([0.1, 10, 0.1], [0.5, 0, 5]);
    const obstacles = new MeshObstaclesThree([pole]);
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBe(1);
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0.5)).toBeCloseTo((4.95 - Math.sqrt(0.5 ** 2 - 0.45 ** 2)) / 10, 9);
  });

  it('follows scale and rotation', () => {
    const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
    mesh.position.set(0, 0, 5);
    mesh.rotation.set(0, 0, Math.PI / 2);
    mesh.scale.set(10, 10, 0.2);
    mesh.updateMatrixWorld();
    expect(new MeshObstaclesThree([mesh]).cast([0, 0, 0], [0, 0, 10], 0.5)).toBeCloseTo(0.44, 9);
  });

  it('blocks from inside a mesh', () => {
    const room = box([2, 2, 2], [0, 0, 0]);
    expect(new MeshObstaclesThree([room]).cast([0, 0, 0], [0, 0, 10], 0.5)).toBeCloseTo(0.05, 9);
  });

  it('passes ignored objects with their children, and objects off its layers', () => {
    const blocking = wall();
    const parent = new Group();
    parent.add(blocking);
    parent.updateMatrixWorld(true);
    expect(new MeshObstaclesThree([parent]).cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.49, 9);
    expect(new MeshObstaclesThree([parent], { ignore: [parent] }).cast([0, 0, 0], [0, 0, 10], 0)).toBe(1);
    expect(new MeshObstaclesThree([parent], { ignore: [{ current: parent }] }).cast([0, 0, 0], [0, 0, 10], 0)).toBe(1);

    const obstacles = new MeshObstaclesThree([parent]);
    obstacles.layers.set(1);
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBe(1);
    blocking.layers.enable(1);
    obstacles.update();
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.49, 9);
  });

  it('reads a scene read once where it stands, before three has set its world matrices', () => {
    const parent = new Group();
    const mesh = new Mesh(new BoxGeometry(10, 10, 0.2), new MeshBasicMaterial());
    parent.add(mesh);
    parent.position.set(0, 0, 2);
    mesh.position.set(0, 0, 3);
    const obstacles = new MeshObstaclesThree([parent]);
    obstacles.autoUpdate = false;
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.49, 9);
  });

  it('blocks with hidden objects too, like a hidden, simplified collision world', () => {
    const collider = new Group();
    collider.add(wall());
    collider.visible = false;
    collider.updateMatrixWorld(true);
    expect(new MeshObstaclesThree([collider]).cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.49, 9);
  });

  it('blocks with the rest shape of a skinned mesh, wherever its bones are', () => {
    const bone = new Bone();
    const mesh = new SkinnedMesh(new BoxGeometry(10, 10, 0.2), new MeshBasicMaterial());
    mesh.add(bone);
    mesh.position.set(0, 0, 5);
    mesh.bind(new Skeleton([bone]));
    bone.position.set(50, 0, 0);
    mesh.updateMatrixWorld(true);
    expect(new MeshObstaclesThree([mesh]).cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.49, 9);
  });

  it('casts against every instance of an instanced mesh, where they are when read', () => {
    const mesh = new InstancedMesh(new BoxGeometry(10, 10, 0.2), new MeshBasicMaterial(), 2);
    mesh.setMatrixAt(0, new Matrix4().makeTranslation(50, 0, 0));
    mesh.setMatrixAt(1, new Matrix4().makeTranslation(0, 0, 5));
    mesh.updateMatrixWorld();
    const obstacles = new MeshObstaclesThree([mesh]);
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.49, 9);

    mesh.setMatrixAt(0, new Matrix4().makeTranslation(0, 0, 3));
    mesh.instanceMatrix.needsUpdate = true;
    obstacles.update();
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.29, 9);
  });

  it('follows an instanced mesh scaled unevenly', () => {
    const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), 1);
    mesh.setMatrixAt(0, new Matrix4().makeTranslation(0, 0, 25));
    mesh.scale.set(10, 10, 0.2);
    mesh.updateMatrixWorld();
    const obstacles = new MeshObstaclesThree([mesh]);
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.49, 9);
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0.5)).toBeCloseTo(0.44, 9);
  });

  it('builds the tree again when the geometry changes', () => {
    const mesh = wall();
    const obstacles = new MeshObstaclesThree([mesh]);
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.49, 9);
    mesh.geometry.translate(0, 0, 2);
    obstacles.update();
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.69, 6);
  });

  it('follows vertices moved in place, past where the geometry was', () => {
    const mesh = wall();
    const obstacles = new MeshObstaclesThree([mesh]);
    expect(obstacles.cast([20, 0, 0], [20, 0, 10], 0)).toBe(1);
    const position = mesh.geometry.attributes.position;
    for (let i = 0; i < position.count; i++) position.setX(i, position.getX(i) + 20);
    position.needsUpdate = true;
    obstacles.update();
    expect(obstacles.cast([20, 0, 0], [20, 0, 10], 0)).toBeCloseTo(0.49, 9);
  });

  it('prepares the caster for every mesh the next cast could reach', () => {
    const blocking = wall();
    const ignored = wall();
    const prepare = vi.fn<NonNullable<MeshCaster<Mesh>['prepare']>>();
    const obstacles = new MeshObstaclesThree([blocking, ignored], {
      ignore: [ignored],
      caster: { cast: () => 1, prepare },
    });
    obstacles.prepare();
    expect(prepare.mock.calls).toEqual([[blocking]]);
  });

  it('hands each mesh in reach to its caster with its world matrix', () => {
    const near = wall();
    const far = box([1, 1, 1], [50, 0, 5]);
    const cast = vi.fn<MeshCaster<Mesh>['cast']>(() => 0.3);
    const obstacles = new MeshObstaclesThree([near, far], { caster: { cast } });
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0.5)).toBe(0.3);
    expect(cast).toHaveBeenCalledOnce();
    expect(cast).toHaveBeenCalledWith(near, near.matrixWorld.elements, [0, 0, 0], [0, 0, 10], 0.5, 1, false);
  });

  it('lets a caster hand meshes on to the default one', () => {
    const passable = box([10, 10, 0.2], [0, 0, 3]);
    const obstacles = new MeshObstaclesThree([passable, wall()]);
    const fallback = obstacles.caster;
    obstacles.caster = { cast: (mesh, ...rest) => (mesh === passable ? 1 : fallback.cast(mesh, ...rest)) };
    expect(obstacles.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.49, 9);
  });

  it('finds nothing without objects or without a way to go', () => {
    expect(new MeshObstaclesThree().cast([0, 0, 0], [0, 0, 10], 0.5)).toBe(1);
    expect(new MeshObstaclesThree([wall()]).cast([0, 0, 5], [0, 0, 5], 0.5)).toBe(1);
  });
});
