import {
  Bone,
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Line,
  Mesh,
  Object3D,
  Points,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from 'three';
import { describe, expect, it, vi } from 'vitest';

import { resolveTargetPosition, resolveTargetRotation, resolveTargetSize } from '../../../src/three/resolve/Target';

const unresolved = [null, undefined, { current: null }];

describe('resolveTargetPosition', () => {
  it('resolves every target form to a world position', () => {
    const parent = new Object3D();
    parent.position.set(10, 0, 0);
    const child = new Object3D();
    child.position.set(1, 2, 3);
    parent.add(child);

    const cases = [
      [new Vector3(1, 2, 3), [1, 2, 3]],
      [child, [11, 2, 3]],
      [{ current: child }, [11, 2, 3]],
      [
        [1, 2, 3],
        [1, 2, 3],
      ],
      [5, [5, 5, 5]],
    ] as const;

    for (const [target, expected] of cases) {
      const out = new Vector3();
      expect(resolveTargetPosition(out, target)).toBe(true);
      expect(out.toArray()).toEqual(expected);
    }
  });

  it('returns false and leaves "out" untouched for null, undefined or an empty ref', () => {
    for (const target of unresolved) {
      const out = new Vector3(9, 9, 9);
      expect(resolveTargetPosition(out, target)).toBe(false);
      expect(out.toArray()).toEqual([9, 9, 9]);
    }
  });
});

describe('resolveTargetSize', () => {
  it('reads the world-scaled bounding box of a Mesh, SkinnedMesh, Line or Points (real gap: Line and Points have no isMesh)', () => {
    const scaled = new Mesh(new BoxGeometry(2, 4, 6));
    scaled.scale.set(2, 1, 0.5);
    const lineGeometry = new BufferGeometry().setFromPoints([new Vector3(-1, 0, 0), new Vector3(1, 2, 3)]);
    const cases = [
      [new Mesh(new BoxGeometry(2, 4, 6)), [2, 4, 6]],
      [scaled, [4, 4, 3]],
      [new SkinnedMesh(new BoxGeometry(2, 4, 6)), [2, 4, 6]],
      [new Line(lineGeometry), [2, 2, 3]],
      [new Points(lineGeometry), [2, 2, 3]],
    ] as const;

    for (const [object, [x, y, z]] of cases) {
      const out = new Vector3();
      expect(resolveTargetSize(out, object)).toBe(true);
      expect(out.x).toBeCloseTo(x, 5);
      expect(out.y).toBeCloseTo(y, 5);
      expect(out.z).toBeCloseTo(z, 5);
    }
  });

  it('prefers an explicit size, and returns false without geometry or when only a radius is given', () => {
    const mesh = new Mesh(new BoxGeometry(2, 2, 2));
    const out = new Vector3(9, 9, 9);

    expect(resolveTargetSize(out, new Object3D())).toBe(false);
    expect(resolveTargetSize(out, mesh, undefined, 5)).toBe(false);
    expect(out.toArray()).toEqual([9, 9, 9]);

    expect(resolveTargetSize(out, mesh, [10, 20, 30])).toBe(true);
    expect(out.toArray()).toEqual([10, 20, 30]);
  });

  it('caches the first bounding box, unless dynamicSize recomputes it every call', () => {
    // a raw vertex edit is the one change three.js never syncs into boundingBox, like a SkinnedMesh pose
    const deformedWidth = (dynamicSize: boolean) => {
      const mesh = new Mesh(new BoxGeometry(2, 2, 2));
      const out = new Vector3();
      resolveTargetSize(out, mesh, undefined, undefined, dynamicSize);
      const position = mesh.geometry.attributes.position;
      position.setX(0, position.getX(0) * 10);
      position.needsUpdate = true;
      resolveTargetSize(out, mesh, undefined, undefined, dynamicSize);
      return out.x;
    };

    expect(deformedWidth(false)).toBeCloseTo(2, 5);
    expect(deformedWidth(true)).toBeGreaterThan(5);
  });

  it('gives the center of a box that sits off the origin', () => {
    const mesh = new Mesh(new BoxGeometry(2, 2, 2).translate(0, 1, 0));
    mesh.scale.set(1, 3, 1);
    const center = new Vector3();
    expect(resolveTargetSize(new Vector3(), mesh, undefined, undefined, false, null, center)).toBe(true);
    expect(center.toArray()).toEqual([0, 3, 0]);

    expect(resolveTargetSize(new Vector3(), mesh, [1, 1, 1], undefined, false, null, center)).toBe(true);
    expect(center.toArray()).toEqual([0, 0, 0]);
  });

  it('measures a Group from all geometry below it, in its own frame, until dynamicSize re-measures it', () => {
    const group = new Group();
    group.scale.setScalar(2);
    group.rotation.y = Math.PI / 2;
    const side = new Mesh(new BoxGeometry(2, 2, 2));
    side.position.set(3, 0, 0);
    const holder = new Object3D();
    holder.position.set(0, 1, 0);
    const lying = new Mesh(new BoxGeometry(2, 4, 2));
    lying.rotation.z = Math.PI / 2;
    holder.add(lying);
    group.add(side, holder);

    const measure = (dynamicSize: boolean) => {
      const size = new Vector3();
      const center = new Vector3();
      expect(resolveTargetSize(size, group, undefined, undefined, dynamicSize, null, center)).toBe(true);
      return [...size.toArray(), ...center.toArray()].map((value) => Math.round(value * 1e6) / 1e6);
    };

    expect(measure(false)).toEqual([12, 6, 4, 2, 1, 0]);
    side.position.set(5, 0, 0);
    expect(measure(false)).toEqual([12, 6, 4, 2, 1, 0]);
    expect(measure(true)).toEqual([16, 6, 4, 4, 1, 0]);
  });

  it('skips an object with nothing below it, and measures a Mesh added to it later', () => {
    const group = new Group();
    const updateWorldMatrix = vi.spyOn(group, 'updateWorldMatrix');
    const size = new Vector3();

    expect(resolveTargetSize(size, group)).toBe(false);
    expect(updateWorldMatrix).not.toHaveBeenCalled();

    group.add(new Mesh(new BoxGeometry(2, 2, 2)));
    expect(resolveTargetSize(size, group)).toBe(true);
    expect(size.toArray()).toEqual([2, 2, 2]);
  });

  it('measures a skinned mesh in its current pose', () => {
    const geometry = new BoxGeometry(2, 2, 2);
    const count = geometry.attributes.position.count;
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(new Array<number>(count * 4).fill(0), 4));
    geometry.setAttribute(
      'skinWeight',
      new Float32BufferAttribute(
        Array.from({ length: count * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0)),
        4,
      ),
    );
    const bone = new Bone();
    const mesh = new SkinnedMesh(geometry);
    mesh.add(bone);
    mesh.bind(new Skeleton([bone]));
    bone.scale.set(1, 3, 1);
    mesh.updateMatrixWorld(true);

    const size = new Vector3();
    expect(resolveTargetSize(size, mesh, undefined, undefined, true)).toBe(true);
    expect(size.y).toBeCloseTo(6, 5);
  });
});

describe('resolveTargetRotation', () => {
  it('resolves an Object3D or a ref to it to its world rotation', () => {
    const parent = new Object3D();
    parent.rotation.set(0, Math.PI / 2, 0);
    const child = new Object3D();
    child.rotation.set(0, Math.PI / 4, 0);
    parent.add(child);
    const expected = new Quaternion().setFromEuler(child.rotation).premultiply(parent.quaternion);

    for (const target of [child, { current: child }]) {
      const out = new Quaternion();
      expect(resolveTargetRotation(out, target)).toBe(true);
      expect(out.angleTo(expected)).toBeLessThan(1e-6);
    }
  });

  it('returns false and leaves "out" untouched for points, null, undefined or an empty ref', () => {
    for (const target of [new Vector3(1, 2, 3), [1, 2, 3] as const, 5, ...unresolved]) {
      const out = new Quaternion(1, 2, 3, 4);
      expect(resolveTargetRotation(out, target)).toBe(false);
      expect(out.toArray()).toEqual([1, 2, 3, 4]);
    }
  });
});
