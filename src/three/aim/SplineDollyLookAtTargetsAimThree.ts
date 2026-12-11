import type { Vec3 } from 'math';
import { Vector3 } from 'three';

import { SplineDollyLookAtTargetsAim } from '../../core/aim/SplineDollyLookAtTargetsAim';

import { resolveTargetPosition, type Target } from '../resolve/Target';
import { slottedTargets, type SlottedTargets } from '../resolve/TargetRegistry';

const scratchPosition = new Vector3();

/** Looks along the camera's spline dolly path, or at `Object3D`s, refs or fixed points placed along it. */
export class SplineDollyLookAtTargetsAimThree extends SplineDollyLookAtTargetsAim<Target> {
  readonly [slottedTargets]: SlottedTargets = {
    count: (): number => this.targets.length,
    at: (index: number): Target => this.targets[index].lookAt,
    slots: new Map(),
  };

  protected override readLookAt(out: Vec3, lookAt: Target): boolean {
    if (!resolveTargetPosition(scratchPosition, lookAt, this[slottedTargets].slots.get(lookAt) ?? null)) return false;
    scratchPosition.toArray(out);
    return true;
  }
}
