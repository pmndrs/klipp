import { Quaternion, Vector3 } from 'three';

import type { TargetExtent } from '../core/targetExtent';

import type { Vector3Like } from './resolve/resolveVector3';
import { resolveTargetRotation, resolveTargetSize, type Target } from './resolve/Target';
import type { TargetSlot } from './resolve/TargetRegistry';

const scratchSize = new Vector3();
const scratchRotation = new Quaternion();

/**
 * Resolve how far a target reaches: an explicit `size`, else `radius`, else the bounds of its geometry or of all
 * geometry below it. `dynamicSize` re-measures instead of using the cached bounds. `outCenter` as in `resolveTargetSize`.
 */
export function readTargetExtent(
  out: TargetExtent,
  target: Target,
  size: Vector3Like | undefined,
  radius: number | undefined,
  dynamicSize: boolean,
  slot: TargetSlot | null = null,
  outCenter?: Vector3,
): TargetExtent {
  out.hasSize = false;
  if (radius !== undefined && !size) {
    out.radius = radius;
    outCenter?.set(0, 0, 0);
    return out;
  }
  out.radius = 0;
  if (!resolveTargetSize(scratchSize, target, size, radius, dynamicSize, slot, outCenter)) return out;

  out.hasSize = true;
  scratchSize.toArray(out.size);
  if (resolveTargetRotation(scratchRotation, target, slot)) scratchRotation.toArray(out.rotation);
  else scratchRotation.identity().toArray(out.rotation);
  return out;
}
