import type { Vec3 } from 'math';

import type { CameraState } from '../cameraState';
import type { TargetPose } from '../targetPose';

import type { DampingConstant } from '../damping/damping';

import * as positionComposer from './positionComposer';
import type { PositionComposerParams } from './positionComposer';

export type PositionComposerOptions = Partial<PositionComposerParams>;

/** Positions the camera using depth and screen-space composition. Layers override `readTarget`. */
export class PositionComposerBody<T = TargetPose | null> implements PositionComposerParams {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;
  target: T;

  /** The record `positionComposer` works on: these settings and its history. */
  readonly store: positionComposer.PositionComposer;
  private lastTarget: T | undefined = undefined;

  constructor(target: T, options?: PositionComposerOptions) {
    this.target = target;
    this.store = positionComposer.create(options);
  }

  get cameraDistance(): number {
    return this.store.cameraDistance;
  }
  set cameraDistance(value: number) {
    this.store.cameraDistance = value;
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

  get hardLimit(): [number, number] {
    return this.store.hardLimit;
  }
  set hardLimit(value: [number, number]) {
    this.store.hardLimit = value;
  }

  get depthDeadZone(): number {
    return this.store.depthDeadZone;
  }
  set depthDeadZone(value: number) {
    this.store.depthDeadZone = value;
  }

  get maxSpeed(): number | null {
    return this.store.maxSpeed;
  }
  set maxSpeed(value: number | null) {
    this.store.maxSpeed = value;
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

  start = (from: Readonly<Partial<CameraState>>): void => positionComposer.start(this.store, from);
  reset = (): void => positionComposer.reset(this.store);
  stop = (): void => positionComposer.stop(this.store);

  update = (out: CameraState, dt: number): void => {
    const pose = this.readTarget();
    if (pose) {
      if (this.target !== this.lastTarget) positionComposer.retarget(this.store);
      this.lastTarget = this.target;
    }
    positionComposer.update(out, this.store, pose, dt);
  };

  /** This frame's target pose with its extent, or `null` when there is none. */
  protected readTarget(): TargetPose | null {
    return this.target as TargetPose | null;
  }
}
