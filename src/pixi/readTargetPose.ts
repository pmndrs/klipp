import { Matrix4, Quaternion, Vector3, type Container3D } from '@pixi/3d';

import type { TargetPose } from '../core/targetPose';

const scratchWorld = new Matrix4();
const scratchPosition = new Vector3();
const scratchRotation = new Quaternion();
const scratchScale = new Vector3();

/** Read a container's current world position and rotation into `out`. */
export function readTargetPose(out: TargetPose, container: Container3D): void {
  container.getGlobalTransform(scratchWorld).decompose(scratchPosition, scratchRotation, scratchScale);
  scratchPosition.toArray(out.position);
  // At a scale of 0 the rotation is NaN, which damping would never recover from, so the last one stays.
  if (scratchScale.x === 0 || scratchScale.y === 0 || scratchScale.z === 0) return;
  scratchRotation.toArray(out.rotation);
  out.hasRotation = true;
}
