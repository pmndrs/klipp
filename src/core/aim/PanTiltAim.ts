import { vec3, type Quat, type Vec3 } from 'math';

import type { CameraState } from '../cameraState';
import type { TargetPose } from '../targetPose';
import type { VirtualCamera } from '../VirtualCamera';

import type { DampingConstant } from '../damping/damping';
import { applyAxisSettings } from '../input/applyAxisSettings';
import type { EaseOptions, InputAxisSettings } from '../input/axis';
import { InputAxis } from '../input/InputAxis';
import type { InputAxisOwner } from '../input/InputAxisOwner';

import * as panTilt from './panTilt';

export type PanTiltOptions = { pan?: InputAxisSettings; tilt?: InputAxisSettings };

const noOptions: EaseOptions = {};

/** Rotation from two `InputAxis`: `pan` (yaw) and `tilt` (pitch), relative to an optional target's rotation. */
export class PanTiltAim<T = TargetPose | null> implements InputAxisOwner {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;
  readonly pan = new InputAxis();
  readonly tilt = new InputAxis();
  /** The record `panTilt` works on, with the records of the two axes above. */
  readonly store: panTilt.PanTiltState = { ...panTilt.create(), pan: this.pan.store, tilt: this.tilt.store };
  readonly inputAxes = { pan: this.pan, tilt: this.tilt };
  /** The camera this Aim is on, set by the camera. */
  camera: VirtualCamera | null = null;

  /** Makes `pan` and `tilt` relative to this target's rotation. */
  target: T;

  private readonly lookRequest = { pending: false, point: [0, 0, 0] as Vec3, damping: 0 as DampingConstant };

  constructor(target: T = null as T, options?: PanTiltOptions) {
    this.target = target;
    const defaults = panTilt.createAxisSettings();
    for (const name of ['pan', 'tilt'] as const) {
      applyAxisSettings(this[name], defaults[name], options?.[name]);
      this[name].setValue(this[name].center);
    }
  }

  start = (from: Readonly<Partial<CameraState>>): void => panTilt.start(this.store, from);
  reset = (): void => panTilt.reset(this.store);
  stop = (): void => panTilt.stop(this.store);

  update = (out: CameraState, dt: number): boolean => {
    const target = this.targetRotation();
    const request = this.lookRequest;
    if (request.pending) {
      request.pending = false;
      panTilt.lookAt(this.store, target, out.position, request.point, out.referenceUp, request.damping);
    }
    return panTilt.update(out, this.store, target, dt);
  };

  /** Moves `pan` and `tilt` toward `rotation`, around the last frame's `referenceUp`. */
  setFromRotation(rotation: Quat, { damping = 0 }: EaseOptions = noOptions): void {
    this.lookRequest.pending = false;
    const up = this.store.hasInitialRotation && this.camera ? this.camera.state.referenceUp : this.store.referenceUp;
    panTilt.setFromRotation(this.store, this.targetRotation(), rotation, up, damping);
    this.camera?.klipp?.requestFrame();
  }

  /** Turns the camera to look at `point`, from where the camera is on the next frame. */
  lookAt(point: Vec3, { damping = 0 }: EaseOptions = noOptions): void {
    const request = this.lookRequest;
    vec3.copy(request.point, point);
    request.damping = damping;
    request.pending = true;
    this.camera?.klipp?.requestFrame();
  }

  /** Camera forward from the axes alone, unaffected by Noise and impulses. `flatten` keeps it level. */
  forward(out: Vec3, flatten = false): Vec3 {
    return panTilt.forward(out, this.store, flatten);
  }

  /** This frame's target pose, or `null` when there is none. Only its rotation is read. */
  protected readTarget(): TargetPose | null {
    return this.target as TargetPose | null;
  }

  protected targetRotation(): Quat | null {
    const pose = this.readTarget();
    return pose?.hasRotation ? pose.rotation : null;
  }
}
