import * as targetPose from '../../core/targetPose';
import { HardLockToTargetBody } from '../../core/body/HardLockToTargetBody';
import type { TargetPose } from '../../core/targetPose';

import { readTargetPose } from '../readTargetPose';

import type { Target } from '../resolve/Target';
import { targetSlot, type TargetSlot } from '../resolve/TargetRegistry';

/** Locks the camera position to an `Object3D`, ref or fixed point, optionally with damping. */
export class HardLockToTargetBodyThree extends HardLockToTargetBody<Target> {
  [targetSlot]: TargetSlot | null = null;
  private readonly pose = targetPose.create();

  protected override readTarget(): TargetPose | null {
    return readTargetPose(this.pose, this.target, false, this[targetSlot]) ? this.pose : null;
  }
}
