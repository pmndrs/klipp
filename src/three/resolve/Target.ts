import {
  Box3,
  Matrix4,
  Quaternion,
  Vector3,
  type Line,
  type Mesh,
  type Object3D,
  type Points,
  type SkinnedMesh,
} from 'three';

import { isVector3Like, resolveVector3, type Vector3Like } from './resolveVector3';
import { readSlot, type TargetSlot } from './TargetRegistry';

/** A React-style ref, without depending on React. */
export type RefLike<T> = { current: T };

/** A fixed point, live object, or ref to a target object. */
export type Target = Object3D | RefLike<Object3D | null> | Vector3Like | null | undefined;

/** Resolve a target to its live object, if it has one. */
export function resolveTargetObject3D(target: Target): Object3D | null {
  if (target == null || isVector3Like(target)) return null;
  return ('current' in target ? target.current : target) ?? null;
}

const scratchWorldScale = new Vector3();
const scratchBox = new Box3();
const scratchMatrix = new Matrix4();
const scratchInverse = new Matrix4();
const subtreeBounds = new WeakMap<Object3D, Box3>();

function isGeometryObject(object: Object3D): object is Mesh | Line | Points {
  const o = object as Partial<Mesh & Line & Points>;
  return o.isMesh === true || o.isLine === true || o.isPoints === true;
}

/** Bounds of an object's own geometry in its local space, for a skinned mesh in its current pose. */
function geometryBounds(object: Mesh | Line | Points, recompute: boolean): Box3 | null {
  const skinned = object as SkinnedMesh;
  if (skinned.isSkinnedMesh && skinned.skeleton) {
    if (recompute || !skinned.boundingBox) skinned.computeBoundingBox();
    return skinned.boundingBox;
  }
  if (recompute || !object.geometry.boundingBox) object.geometry.computeBoundingBox();
  return object.geometry.boundingBox;
}

function expandBySubtree(bounds: Box3, object: Object3D, recompute: boolean): void {
  for (const child of object.children) {
    const box = isGeometryObject(child) ? geometryBounds(child, recompute) : null;
    if (box && !box.isEmpty()) {
      scratchMatrix.multiplyMatrices(scratchInverse, child.matrixWorld);
      bounds.union(scratchBox.copy(box).applyMatrix4(scratchMatrix));
    }
    expandBySubtree(bounds, child, recompute);
  }
}

/** Bounds of every geometry below `object`, in its local space. An empty result is measured again next time. */
function subtreeBoundsOf(object: Object3D, recompute: boolean): Box3 {
  let bounds = subtreeBounds.get(object);
  if (!bounds) subtreeBounds.set(object, (bounds = new Box3()));
  else if (!recompute && !bounds.isEmpty()) return bounds;
  bounds.makeEmpty();
  object.updateWorldMatrix(false, true);
  scratchInverse.copy(object.matrixWorld).invert();
  expandBySubtree(bounds, object, recompute);
  return bounds;
}

/**
 * Resolve target dimensions, using explicit size, radius, or bounds measured from its geometry, or from all
 * geometry below it. `outCenter` gets the measured box's center in the target's frame, world-scaled.
 */
export function resolveTargetSize(
  outSize: Vector3,
  target: Target,
  size?: Vector3Like,
  radius?: number,
  dynamicSize = false,
  slot?: TargetSlot | null,
  outCenter?: Vector3,
): boolean {
  outCenter?.set(0, 0, 0);
  if (size) {
    resolveVector3(outSize, size);
    return true;
  }
  if (radius !== undefined) return false;

  const object = resolveTargetObject3D(target);
  if (!object || (!isGeometryObject(object) && object.children.length === 0)) return false;
  const bounds = isGeometryObject(object) ? geometryBounds(object, dynamicSize) : subtreeBoundsOf(object, dynamicSize);
  if (!bounds || bounds.isEmpty()) return false;
  bounds.getSize(outSize);
  if (slot && readSlot(slot).valid) scratchWorldScale.fromArray(slot.scale);
  else object.getWorldScale(scratchWorldScale);
  outSize.multiply(scratchWorldScale);
  if (outCenter) bounds.getCenter(outCenter).multiply(scratchWorldScale);
  return true;
}

/** Resolve a target to a world position, from `slot` when it holds this frame's value. */
export function resolveTargetPosition(out: Vector3, target: Target, slot?: TargetSlot | null): boolean {
  if (slot && readSlot(slot).valid) {
    out.fromArray(slot.position);
    return true;
  }
  if (target == null) return false;

  if (isVector3Like(target)) {
    resolveVector3(out, target);
    return true;
  }

  const object = 'current' in target ? target.current : target;
  if (!object) return false;

  object.getWorldPosition(out);
  return true;
}

/** Resolve a target to a world rotation. Fixed points return `false`. */
export function resolveTargetRotation(out: Quaternion, target: Target, slot?: TargetSlot | null): boolean {
  if (slot && readSlot(slot).valid) {
    out.fromArray(slot.rotation);
    return true;
  }
  if (target == null) return false;
  if (isVector3Like(target)) return false;

  const object = 'current' in target ? target.current : target;
  if (!object) return false;

  object.getWorldQuaternion(out);
  return true;
}
