import { quat, type Quat, type Vec3 } from 'math';

// Shared across modules, so never an `out`.
export const forward: Vec3 = [0, 0, -1];
export const back: Vec3 = [0, 0, 1];
export const right: Vec3 = [1, 0, 0];
export const up: Vec3 = [0, 1, 0];

/** The rotation that turns `up` onto `sceneUp`: the frame of a scene whose up is `sceneUp`. */
export const upFrame = (out: Quat, sceneUp: Vec3): Quat => quat.rotationTo(out, up, sceneUp);
