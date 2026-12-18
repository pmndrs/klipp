import { vec3, type Vec3 } from 'math';

import type { CameraState } from '../cameraState';
import { dataSchema } from '../dataSchema';
import { defineSettings } from '../piece';

import { lookRotation } from './lookRotation';

export type HardLookAtParams = {
  /** Looks at the aim's own `target`, or at the point the Body tracks (`'body'`). */
  lookAt: 'target' | 'body';
};

export const { create, createParams } = /* @__PURE__ */ defineSettings<HardLookAtParams>(() => ({
  lookAt: 'target',
}));
export const schema = /* @__PURE__ */ dataSchema(create, undefined, { lookAt: ['target', 'body'] });

/** Rotates `out` so `targetPosition` is dead-center. */
export function update(out: CameraState, targetPosition: Vec3): void {
  lookRotation(out.quaternion, out.position, targetPosition, out.referenceUp, out.quaternion);
  vec3.copy(out.lookAtTarget, targetPosition);
  out.hasLookAtTarget = true;
}
