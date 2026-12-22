import type { Camera3D, Container3D } from '@pixi/3d';

import * as cameraState from '../core/cameraState';
import * as targetPose from '../core/targetPose';
import type { CameraState } from '../core/cameraState';
import { Klipp, type KlippOptions } from '../core/Klipp';
import type { TargetPose } from '../core/targetPose';

import { readCameraState, writeCameraLens, writeCameraTransform } from './camera';
import { readTargetPose } from './readTargetPose';

export type KlippPixiOptions = Omit<KlippOptions, 'initialCameraState'>;

/** `halfWidth` is the camera's own orthographic size, which `state` can't hold without the viewport's aspect. */
type PristineCamera = { state: CameraState; halfWidth: number };

/** The original pose and lens per camera, so a later `KlippPixi` on the same camera does not inherit stale state. */
const pristineCameras = new WeakMap<Camera3D, PristineCamera>();

function pristineOf(camera: Camera3D): PristineCamera {
  let pristine = pristineCameras.get(camera);
  if (!pristine) {
    pristine = { state: readCameraState(cameraState.create(), camera), halfWidth: camera.orthographicSize };
    pristineCameras.set(camera, pristine);
  }
  return pristine;
}

/**
 * `Klipp` for PixiJS 3D: writes the shot to a `Camera3D`, and keeps the poses of the `Container3D`s that core pieces
 * follow up to date.
 */
export class KlippPixi extends Klipp {
  /** The camera to drive, perspective or orthographic. New virtual cameras start from its pose and lens. */
  readonly camera: Camera3D;

  private readonly poses = new Map<Container3D, TargetPose>();
  /** `null` once `setSize` has converted it. */
  private initialHalfWidth: number | null;

  constructor(camera: Camera3D, options: KlippPixiOptions = {}) {
    const { state, halfWidth } = pristineOf(camera);
    // A copy, since `setSize` changes it for this `KlippPixi` only.
    super({ ...options, initialCameraState: cameraState.copy(cameraState.create(), state) });
    this.camera = camera;
    this.orthographic = camera.mode === 'orthographic';
    this.initialHalfWidth = halfWidth;
    // Effects that read motion, like motion blur, would smear the jump.
    this.addEventListener('cut', () => camera.resetHistory());
  }

  /**
   * The first size also sets the orthographic size new virtual cameras start with, so set the real one before adding
   * them. Later sizes leave it alone, so cameras added after a resize match the ones added before it.
   */
  override setSize(width: number, height: number): void {
    super.setSize(width, height);
    if (this.initialHalfWidth === null || !(width > 0 && height > 0)) return;
    this.initialCameraState.orthographicSize = this.initialHalfWidth * (height / width);
    this.initialHalfWidth = null;
  }

  /**
   * The world pose of `container`, for any piece that takes a `TargetPose`. Every `update` reads it again before the
   * cameras run, until `untrack` or until the container is destroyed. A tracked container always gets the same pose.
   */
  track(container: Container3D): TargetPose {
    let pose = this.poses.get(container);
    if (!pose) {
      pose = targetPose.create();
      readTargetPose(pose, container);
      this.poses.set(container, pose);
    }
    return pose;
  }

  /** Stops reading `container`. Pieces that still use its pose stay with the last one. */
  untrack(container: Container3D): void {
    this.poses.delete(container);
  }

  protected override prepareFrame(): void {
    super.prepareFrame();
    this.orthographic = this.camera.mode === 'orthographic';
    this.poses.forEach(this.refreshPose);
  }

  protected override write(result: CameraState, transformChanged: boolean, lensChanged: boolean): void {
    if (transformChanged) writeCameraTransform(this.camera, result);
    if (lensChanged) writeCameraLens(this.camera, result, this.width, this.height);
  }

  private readonly refreshPose = (pose: TargetPose, container: Container3D): void => {
    // A destroyed container has lost its parent, so its world pose would jump to its local one.
    if (container.destroyed) this.poses.delete(container);
    else readTargetPose(pose, container);
  };
}
