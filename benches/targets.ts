import { quat, vec3, type Vec3 } from 'math';
import { BoxGeometry, Mesh, MeshBasicMaterial, Object3D } from 'three';

import * as spline from '../src/core/spline';
import * as targetPose from '../src/core/targetPose';
import type { Spline } from '../src/core/spline';
import type { TargetPose } from '../src/core/targetPose';

const up: Vec3 = [0, 1, 0];

/** A wavy ring of `knots` points round the origin, for spline dolly benches. */
export function makeTrack(knots: number): [number, number, number][] {
  return Array.from({ length: knots }, (_, i) => {
    const angle = (i / knots) * Math.PI * 2;
    return [Math.cos(angle) * 12, 2 + Math.sin(angle * 3), Math.sin(angle) * 12];
  });
}

/** `makeTrack` as a closed `Spline`. */
export const makeTrackSpline = (knots: number): Spline => spline.create(makeTrack(knots), { closed: true });

/** Time for a bench to advance, in a typed array, since a `let` holding a double allocates on every write. */
export const makeClock = (): Float64Array => new Float64Array(1);

/** A `TargetPose` that moves and turns a little on every call, so damped pieces never settle. */
export function makeMovingPose(size?: Vec3): { pose: TargetPose; step: () => void } {
  const pose = targetPose.create();
  pose.hasRotation = true;
  if (size) {
    pose.extent.hasSize = true;
    vec3.copy(pose.extent.size, size);
  }
  const clock = makeClock();
  return {
    pose,
    step: () => {
      const t = (clock[0] += 0.016);
      vec3.set(pose.position, Math.sin(t) * 10, 2, Math.cos(t) * 10);
      quat.setAxisAngle(pose.rotation, up, t * 0.3);
      if (size) quat.copy(pose.extent.rotation, pose.rotation);
    },
  };
}

/** A `TargetPose` standing still at `position`. */
export function makeStillPose(position: Vec3): TargetPose {
  const pose = targetPose.create();
  vec3.copy(pose.position, position);
  return pose;
}

/** An `Object3D` that moves a little on every call, so damped pieces never settle. */
export function makeMovingTarget(): { object: Object3D; step: () => void } {
  return moving(new Object3D());
}

/** `makeMovingTarget` as a `Mesh`, so composers measure its size from the geometry. */
export function makeMovingMeshTarget(): { object: Mesh; step: () => void } {
  return moving(new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial()));
}

function moving<O extends Object3D>(object: O): { object: O; step: () => void } {
  const clock = makeClock();
  return {
    object,
    step: () => {
      const t = (clock[0] += 0.016);
      object.position.set(Math.sin(t) * 10, 2, Math.cos(t) * 10);
      object.rotation.set(0, t * 0.3, 0);
      object.updateMatrixWorld(true);
    },
  };
}

/** A target `depth` levels below a moving root. Matrices are left stale, as in a real frame before render. */
export function makeNestedTarget(depth: number): { object: Object3D; step: () => void } {
  const root = new Object3D();
  let leaf = root;
  for (let d = 0; d < depth; d++) {
    const child = new Object3D();
    child.position.set(0.1, 0.2, 0);
    child.rotation.set(0, 0.1, 0);
    leaf.add(child);
    leaf = child;
  }
  const clock = makeClock();
  return {
    object: leaf,
    step: () => {
      const t = (clock[0] += 0.016);
      root.position.set(Math.sin(t) * 10, 2, Math.cos(t) * 10);
    },
  };
}
