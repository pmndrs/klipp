import type { VirtualCameraBase } from '../VirtualCameraBase';

import type { DamperState, DampingConstant } from '../damping/damping';

import * as inputAxis from './axis';
import type { InputAxisAutoMove, InputAxisData, InputAxisRecentering, InputAxisSettings } from './axis';

export type InputAxisOptions = InputAxisSettings & { value?: number };

/**
 * Shapes an input value with range, wrapping, damping, recentering and `autoMove`. It keeps the data of
 * `inputAxis.create` as `store`, with its fields and methods on top, which also ask the camera's Klipp for a frame.
 */
export class InputAxis implements InputAxisData {
  /** The record `inputAxis` works on: the settings and the state of the axis. */
  readonly store: InputAxisData;
  /** The camera with the piece that has this axis, set by the camera. Changing the axis asks its Klipp for a frame. */
  camera: VirtualCameraBase | null = null;

  constructor(options?: InputAxisOptions) {
    this.store = inputAxis.create(options);
  }

  get value(): number {
    return this.store.value;
  }
  set value(value: number) {
    this.store.value = value;
  }

  get center(): number {
    return this.store.center;
  }
  set center(value: number) {
    this.store.center = value;
  }

  get range(): [number, number] | null {
    return this.store.range;
  }
  set range(value: [number, number] | null) {
    this.store.range = value;
  }

  get wrap(): boolean {
    return this.store.wrap;
  }
  set wrap(value: boolean) {
    this.store.wrap = value;
  }

  get recentering(): InputAxisRecentering {
    return this.store.recentering;
  }
  set recentering(value: InputAxisRecentering) {
    this.store.recentering = value;
  }

  get autoMove(): InputAxisAutoMove {
    return this.store.autoMove;
  }
  set autoMove(value: InputAxisAutoMove) {
    this.store.autoMove = value;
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

  get autoNormalize(): boolean {
    return this.store.autoNormalize;
  }
  set autoNormalize(value: boolean) {
    this.store.autoNormalize = value;
  }

  get held(): boolean {
    return this.store.held;
  }
  set held(value: boolean) {
    this.store.held = value;
  }

  get rawValue(): number {
    return this.store.rawValue;
  }
  set rawValue(value: number) {
    this.store.rawValue = value;
  }

  get idleTime(): number {
    return this.store.idleTime;
  }
  set idleTime(value: number) {
    this.store.idleTime = value;
  }

  get hadDelta(): boolean {
    return this.store.hadDelta;
  }
  set hadDelta(value: boolean) {
    this.store.hadDelta = value;
  }

  get pendingDelta(): number | null {
    return this.store.pendingDelta;
  }
  set pendingDelta(value: number | null) {
    this.store.pendingDelta = value;
  }

  get damper(): DamperState {
    return this.store.damper;
  }

  get easing(): boolean {
    return this.store.easing;
  }
  set easing(value: boolean) {
    this.store.easing = value;
  }

  get easeGoal(): number {
    return this.store.easeGoal;
  }
  set easeGoal(value: number) {
    this.store.easeGoal = value;
  }

  get easeDamping(): DampingConstant {
    return this.store.easeDamping;
  }
  set easeDamping(value: DampingConstant) {
    this.store.easeDamping = value;
  }

  get recenterTriggered(): boolean {
    return this.store.recenterTriggered;
  }
  set recenterTriggered(value: boolean) {
    this.store.recenterTriggered = value;
  }

  get autoMoveDirection(): number {
    return this.store.autoMoveDirection;
  }
  set autoMoveDirection(value: number) {
    this.store.autoMoveDirection = value;
  }

  get autoMoveSpeed(): number {
    return this.store.autoMoveSpeed;
  }
  set autoMoveSpeed(value: number) {
    this.store.autoMoveSpeed = value;
  }

  get holding(): boolean {
    return this.store.holding;
  }
  set holding(value: boolean) {
    this.store.holding = value;
  }

  applyDelta = (delta: number): void => {
    inputAxis.applyDelta(this.store, delta);
    this.camera?.klipp?.requestFrame();
  };

  /** Jump straight to `value`, without easing and without counting as input. */
  setValue = (value: number): void => {
    inputAxis.setValue(this.store, value);
    this.camera?.klipp?.requestFrame();
  };

  /**
   * Moves to `value` with `damping`, the short way around when the axis wraps: `0` jumps there. Input stops it where
   * it is, and recentering waits until after it.
   */
  easeTo = (value: number, damping: DampingConstant = 0): void => {
    inputAxis.easeTo(this.store, value, damping);
    this.camera?.klipp?.requestFrame();
  };

  /** Recenters now, over `recentering.time`, also while recentering is off. Input stops it where it is. */
  triggerRecentering = (): void => {
    inputAxis.triggerRecentering(this.store);
    this.camera?.klipp?.requestFrame();
  };

  /** Advance the axis with damping, recentering or `autoMove`. Returns `true` while it moves. */
  update = (dt: number): boolean => inputAxis.update(this.store, dt);

  /** Reset damping so the next update snaps to the raw value. */
  reset = (): void => {
    inputAxis.reset(this.store);
    this.camera?.klipp?.requestFrame();
  };

  /** Wrap `value` and `rawValue` back into `range`. */
  normalize = (): void => inputAxis.normalize(this.store);
}
