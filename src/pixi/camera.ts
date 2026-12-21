import type { Camera3D } from '@pixi/3d';

import type { CameraState } from '../core/cameraState';

/** Read a camera's transform and lens into `out`, except for `orthographicSize`, which needs the viewport's aspect. */
export function readCameraState(out: CameraState, camera: Camera3D): CameraState {
  camera.position.toArray(out.position);
  camera.quaternion.toArray(out.quaternion);
  out.fov = camera.fov;
  out.near = camera.near;
  out.far = camera.far;
  // PixiJS measures it in fractions of the image, with +y down. Klipp measures it in NDC, with +y up.
  out.viewOffset[0] = camera.viewOffset.x * 2;
  out.viewOffset[1] = camera.viewOffset.y * -2;
  return out;
}

/** Write a camera state's position and rotation to a camera. */
export function writeCameraTransform(camera: Camera3D, state: CameraState): void {
  camera.position.fromArray(state.position);
  camera.quaternion.fromArray(state.quaternion);
}

/** Write a camera state's lens and view offset to a camera. An orthographic size needs the viewport size. */
export function writeCameraLens(
  camera: Camera3D,
  state: CameraState,
  viewportWidth: number,
  viewportHeight: number,
): void {
  if (camera.mode === 'perspective') {
    camera.fov = state.fov;
  } else if (viewportWidth > 0 && viewportHeight > 0) {
    // Half the view's width in PixiJS, half its height in Klipp.
    camera.orthographicSize = state.orthographicSize * (viewportWidth / viewportHeight);
  }
  camera.near = state.near;
  camera.far = state.far;
  camera.viewOffset.set(state.viewOffset[0] / 2, state.viewOffset[1] / -2);
}
