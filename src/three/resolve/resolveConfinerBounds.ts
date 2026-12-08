import type { Box3 as Box3Math, OBB3, Sphere as SphereMath } from 'math/shapes';
import type { Box3, Sphere } from 'three';
import type { OBB } from 'three/addons/math/OBB.js';

import type { ConfinerBounds } from '../../core/extension/confiner';

/** A three.js `Box3`, `Sphere` or `OBB`, or core bounds. */
export type ConfinerBoundsThree = Box3 | Sphere | OBB | ConfinerBounds | null;

/** Where `resolveConfinerBounds` writes three.js bounds, so they are read every frame without allocating. */
export type ConfinerBoundsScratch = { box: Box3Math; sphere: SphereMath; orientedBox: OBB3 };

export const createConfinerBoundsScratch = (): ConfinerBoundsScratch => ({
  box: [0, 0, 0, 0, 0, 0],
  sphere: { center: [0, 0, 0], radius: 0 },
  orientedBox: { center: [0, 0, 0], halfExtents: [0, 0, 0], rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
});

/** `bounds` as core bounds, copied into `scratch` when they are a three.js `Box3`, `Sphere` or `OBB`. */
export function resolveConfinerBounds(
  scratch: ConfinerBoundsScratch,
  bounds: Box3 | Sphere | Box3Math | SphereMath,
): Box3Math | SphereMath;
export function resolveConfinerBounds(
  scratch: ConfinerBoundsScratch,
  bounds: ConfinerBoundsThree,
): ConfinerBounds | null;
export function resolveConfinerBounds(
  scratch: ConfinerBoundsScratch,
  bounds: ConfinerBoundsThree,
): ConfinerBounds | null {
  if (bounds && 'isBox3' in bounds) {
    const { min, max } = bounds;
    const { box } = scratch;
    box[0] = min.x;
    box[1] = min.y;
    box[2] = min.z;
    box[3] = max.x;
    box[4] = max.y;
    box[5] = max.z;
    return box;
  }
  if (bounds && 'isSphere' in bounds) {
    bounds.center.toArray(scratch.sphere.center);
    scratch.sphere.radius = bounds.radius;
    return scratch.sphere;
  }
  if (bounds && 'halfSize' in bounds) {
    const { orientedBox } = scratch;
    bounds.center.toArray(orientedBox.center);
    bounds.halfSize.toArray(orientedBox.halfExtents);
    bounds.rotation.toArray(orientedBox.rotation);
    return orientedBox;
  }
  return bounds;
}
