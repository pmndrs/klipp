import * as rotationComposer from '../../core/aim/rotationComposer';
import * as targetPose from '../../core/targetPose';
import { RotationComposerAim, type RotationComposerOptions } from '../../core/aim/RotationComposerAim';
import type { TargetPose } from '../../core/targetPose';

import { readTargetExtent } from '../readTargetExtent';
import { readTargetPose } from '../readTargetPose';

import { optionalVec3, type Vector3Like } from '../resolve/resolveVector3';
import type { Target } from '../resolve/Target';
import { targetSlot, type TargetSlot } from '../resolve/TargetRegistry';

export type RotationComposerThreeOptions = Omit<RotationComposerOptions, 'targetOffset'> & {
  /** Offset from the target, in its local space. */
  targetOffset?: Vector3Like;
  /** Target radius used when composing its visible edge. Ignored when `size` is set. */
  radius?: number;
  /** Target dimensions used when composing its visible edges. Measured automatically for meshes and groups. */
  size?: Vector3Like;
};

/** Rotates the camera to place an `Object3D`, ref or fixed point at `screenPosition`. */
export class RotationComposerAimThree extends RotationComposerAim<Target> {
  [targetSlot]: TargetSlot | null = null;
  radius?: number;
  size?: Vector3Like;

  private readonly pose = targetPose.create();
  private forceSizeRecalculation = false;

  constructor(target: Target, { targetOffset, radius, size, ...options }: RotationComposerThreeOptions = {}) {
    super(target, { ...options, targetOffset: optionalVec3(targetOffset) });
    this.radius = radius;
    this.size = size;
  }

  /** Forces the auto-detected `size` to be re-measured the next time it is read, then goes back to the cached value. */
  recalculateSize(): void {
    this.forceSizeRecalculation = true;
  }

  protected override readTarget(): TargetPose | null {
    if (!readTargetPose(this.pose, this.target, rotationComposer.needsRotation(this), this[targetSlot])) return null;
    if (rotationComposer.needsExtent(this)) {
      readTargetExtent(
        this.pose.extent,
        this.target,
        this.size,
        this.radius,
        this.forceSizeRecalculation,
        this[targetSlot],
      );
      this.forceSizeRecalculation = false;
    }
    return this.pose;
  }
}
