import { vec3, type Vec3 } from 'math';

import * as targetPose from '../targetPose';
import type { CameraState } from '../cameraState';
import type { TargetPose } from '../targetPose';

import type { DampingConstant } from '../damping/damping';

import * as rotationComposer from './rotationComposer';
import type { RotationComposerParams } from './rotationComposer';

export type RotationComposerOptions = Partial<RotationComposerParams>;

/** Rotates the camera to place a target at `screenPosition`. Layers override `readTarget`. */
export class RotationComposerAim<T = TargetPose | null> implements RotationComposerParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;
  target: T;

  /** The record `rotationComposer` works on: these settings and its history. */
  readonly store: rotationComposer.RotationComposer;
  private lastTarget: T | undefined = undefined;
  private lastLookAt: 'target' | 'body' | undefined = undefined;
  private readonly bodyPose = targetPose.create();

  constructor(target: T, options?: RotationComposerOptions) {
    this.target = target;
    this.store = rotationComposer.create(options);
  }

  get lookAt(): 'target' | 'body' {
    return this.store.lookAt;
  }
  set lookAt(value: 'target' | 'body') {
    this.store.lookAt = value;
  }

  get screenPosition(): [number, number] {
    return this.store.screenPosition;
  }
  set screenPosition(value: [number, number]) {
    this.store.screenPosition = value;
  }

  get aspect(): number {
    return this.store.aspect;
  }
  set aspect(value: number) {
    this.store.aspect = value;
  }

  get freeHeight(): number {
    return this.store.freeHeight;
  }
  set freeHeight(value: number) {
    this.store.freeHeight = value;
  }

  get orthographic(): boolean {
    return this.store.orthographic;
  }
  set orthographic(value: boolean) {
    this.store.orthographic = value;
  }

  get deadZone(): [number, number] {
    return this.store.deadZone;
  }
  set deadZone(value: [number, number]) {
    this.store.deadZone = value;
  }

  get damping(): DampingConstant {
    return this.store.damping;
  }
  set damping(value: DampingConstant) {
    this.store.damping = value;
  }

  get maxSpeed(): number | null {
    return this.store.maxSpeed;
  }
  set maxSpeed(value: number | null) {
    this.store.maxSpeed = value;
  }

  get hardLimit(): [number, number] {
    return this.store.hardLimit;
  }
  set hardLimit(value: [number, number]) {
    this.store.hardLimit = value;
  }

  get targetOffset(): Vec3 {
    return this.store.targetOffset;
  }
  set targetOffset(value: Vec3) {
    this.store.targetOffset = value;
  }

  get lookaheadTime(): number {
    return this.store.lookaheadTime;
  }
  set lookaheadTime(value: number) {
    this.store.lookaheadTime = value;
  }

  get lookaheadSmoothing(): number {
    return this.store.lookaheadSmoothing;
  }
  set lookaheadSmoothing(value: number) {
    this.store.lookaheadSmoothing = value;
  }

  get lookaheadIgnoreY(): boolean {
    return this.store.lookaheadIgnoreY;
  }
  set lookaheadIgnoreY(value: boolean) {
    this.store.lookaheadIgnoreY = value;
  }

  start = (from: Readonly<Partial<CameraState>>): void => rotationComposer.start(this.store, from);
  reset = (): void => rotationComposer.reset(this.store);
  stop = (): void => rotationComposer.stop(this.store);

  update = (out: CameraState, dt: number): void => {
    const pose = this.lookAt === 'body' ? this.readBodyTarget(out) : this.readTarget();
    if (pose) {
      if (this.target !== this.lastTarget || this.lookAt !== this.lastLookAt) rotationComposer.retarget(this.store);
      this.lastTarget = this.target;
      this.lastLookAt = this.lookAt;
    }
    rotationComposer.update(out, this.store, pose, dt);
  };

  /** The Body's tracked point, with rotation and extent from `target` when it resolves. */
  private readBodyTarget(out: CameraState): TargetPose | null {
    if (!out.hasTarget) return null;
    const own = this.target == null ? null : this.readTarget();
    if (own) targetPose.copy(this.bodyPose, own);
    else {
      this.bodyPose.hasRotation = false;
      this.bodyPose.extent.radius = 0;
      this.bodyPose.extent.hasSize = false;
    }
    vec3.copy(this.bodyPose.position, out.target);
    return this.bodyPose;
  }

  /** This frame's target pose with its extent, or `null` when there is none. */
  protected readTarget(): TargetPose | null {
    return this.target as TargetPose | null;
  }
}
