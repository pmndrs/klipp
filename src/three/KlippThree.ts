import type { Vec3 } from 'math';
import type { Camera } from 'three';

import * as cameraState from '../core/cameraState';
import type { CameraState } from '../core/cameraState';
import { readTargets, releaseTargets } from '../core/internal';
import { Klipp, type KlippOptions } from '../core/Klipp';
import type { CameraPiece, VirtualCamera } from '../core/VirtualCamera';

import {
  isOrthographicCamera,
  isPerspectiveCamera,
  readCameraState,
  writeCameraLens,
  writeCameraTransform,
} from './camera';

import { TargetRegistry, targetRegistry } from './resolve/TargetRegistry';
import { TargetSlots } from './resolve/TargetSlots';

export type KlippThreeOptions = Omit<KlippOptions, 'initialCameraState'>;

/** The original pose and lens per camera, so a later `KlippThree` on the same camera does not inherit stale state. */
const pristineCameraStates = new WeakMap<Camera, CameraState>();

function pristineStateOf(camera: Camera): CameraState {
  let pristine = pristineCameraStates.get(camera);
  if (!pristine) {
    pristine = cameraState.create();
    if (isPerspectiveCamera(camera) || isOrthographicCamera(camera)) readCameraState(pristine, camera);
    pristineCameraStates.set(camera, pristine);
  }
  return pristine;
}

/**
 * `Klipp` for three.js: reads `Object3D` targets once per frame and writes the shot to a camera. The scene `up` is the
 * camera's `up` unless set.
 */
export class KlippThree extends Klipp {
  /** Reads every target once per frame for all the pieces that follow it. */
  readonly [targetRegistry] = new TargetRegistry();
  private readonly cameraTargets = new Map<VirtualCamera, TargetSlots>();
  private _camera: Camera;

  constructor(camera: Camera, options: KlippThreeOptions = {}) {
    super({
      ...options,
      up: options.up ?? (camera.up.toArray() as Vec3),
      initialCameraState: cameraState.copy(cameraState.create(), pristineStateOf(camera)),
    });
    this._camera = camera;
    this.orthographic = isOrthographicCamera(camera);
  }

  /** The camera to drive, perspective or orthographic. New virtual cameras start from its pose and lens. */
  get camera(): Camera {
    return this._camera;
  }

  /**
   * A new camera gets the current shot on the next frame, even if the shot did not change. Its original pose and lens
   * are kept first, for a later `KlippThree` on it.
   */
  set camera(camera: Camera) {
    if (camera === this._camera) return;
    pristineStateOf(camera);
    this._camera = camera;
    this.orthographic = isOrthographicCamera(camera);
    this.requestWrite();
  }

  protected override prepareFrame(): void {
    super.prepareFrame();
    this[targetRegistry].refresh();
  }

  override [readTargets](camera: VirtualCamera, pieces: Iterable<CameraPiece>): void {
    let slots = this.cameraTargets.get(camera);
    if (!slots) {
      slots = new TargetSlots(this[targetRegistry]);
      this.cameraTargets.set(camera, slots);
    }
    slots.sync(camera, pieces);
  }

  override [releaseTargets](camera: VirtualCamera, piece?: CameraPiece): void {
    const slots = this.cameraTargets.get(camera);
    if (!slots) return;
    if (piece) {
      slots.release(piece);
    } else {
      slots.releaseAll();
      this.cameraTargets.delete(camera);
    }
  }

  protected override write(result: CameraState, transformChanged: boolean, lensChanged: boolean): void {
    const camera = this._camera;
    if (transformChanged) writeCameraTransform(camera, result);
    if (lensChanged && (isPerspectiveCamera(camera) || isOrthographicCamera(camera))) {
      // The view offset is a ratio of the viewport, and a perspective camera takes its aspect from the size given.
      const sized = this.width > 0 && this.height > 0;
      const width = sized ? this.width : isPerspectiveCamera(camera) ? camera.aspect : 1;
      writeCameraLens(camera, result, width, sized ? this.height : 1);
    }
  }
}
