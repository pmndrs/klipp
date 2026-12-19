import type { VirtualCameraBase } from '../VirtualCameraBase';

import type { DamperState, DampingConstant } from '../damping/damping';

import * as inputAxis from './axis';
import type { InputAxisAutoMove, InputAxisData, InputAxisRecentering, InputAxisSettings } from './axis';

export type InputAxisOptions = (InputAxisSettings & { value?: number }) | { state: InputAxisData };

/** Shapes an input value with range, wrapping, damping, recentering and `autoMove`. */
export class InputAxis implements InputAxisData {
  readonly state: InputAxisData;
  /** The camera with the piece that has this axis, set by the camera. Changing the axis asks its Klipp for a frame. */
  camera: VirtualCameraBase | null = null;

  constructor(options: InputAxisOptions = {}) {
    this.state = 'state' in options ? options.state : inputAxis.create(options);
  }

  get value(): number {
    return this.state.value;
  }
  set value(value: number) {
    this.state.value = value;
  }

  get center(): number {
    return this.state.center;
  }
  set center(value: number) {
    this.state.center = value;
  }

  get range(): [number, number] | null {
    return this.state.range;
  }
  set range(value: [number, number] | null) {
    this.state.range = value;
  }

  get wrap(): boolean {
    return this.state.wrap;
  }
  set wrap(value: boolean) {
    this.state.wrap = value;
  }

  get recentering(): InputAxisRecentering {
    return this.state.recentering;
  }
  set recentering(value: InputAxisRecentering) {
    this.state.recentering = value;
  }

  get autoMove(): InputAxisAutoMove {
    return this.state.autoMove;
  }
  set autoMove(value: InputAxisAutoMove) {
    this.state.autoMove = value;
  }

  get damping(): DampingConstant {
    return this.state.damping;
  }
  set damping(value: DampingConstant) {
    this.state.damping = value;
  }

  get maxSpeed(): number {
    return this.state.maxSpeed;
  }
  set maxSpeed(value: number) {
    this.state.maxSpeed = value;
  }

  get autoNormalize(): boolean {
    return this.state.autoNormalize;
  }
  set autoNormalize(value: boolean) {
    this.state.autoNormalize = value;
  }

  get held(): boolean {
    return this.state.held;
  }
  set held(value: boolean) {
    this.state.held = value;
  }

  get rawValue(): number {
    return this.state.rawValue;
  }
  set rawValue(value: number) {
    this.state.rawValue = value;
  }

  get idleTime(): number {
    return this.state.idleTime;
  }
  set idleTime(value: number) {
    this.state.idleTime = value;
  }

  get hadDelta(): boolean {
    return this.state.hadDelta;
  }
  set hadDelta(value: boolean) {
    this.state.hadDelta = value;
  }

  get damper(): DamperState {
    return this.state.damper;
  }

  get easing(): boolean {
    return this.state.easing;
  }
  set easing(value: boolean) {
    this.state.easing = value;
  }

  get easeGoal(): number {
    return this.state.easeGoal;
  }
  set easeGoal(value: number) {
    this.state.easeGoal = value;
  }

  get easeDamping(): DampingConstant {
    return this.state.easeDamping;
  }
  set easeDamping(value: DampingConstant) {
    this.state.easeDamping = value;
  }

  get recenterTriggered(): boolean {
    return this.state.recenterTriggered;
  }
  set recenterTriggered(value: boolean) {
    this.state.recenterTriggered = value;
  }

  get autoMoveDirection(): number {
    return this.state.autoMoveDirection;
  }
  set autoMoveDirection(value: number) {
    this.state.autoMoveDirection = value;
  }

  get autoMoveSpeed(): number {
    return this.state.autoMoveSpeed;
  }
  set autoMoveSpeed(value: number) {
    this.state.autoMoveSpeed = value;
  }

  get holding(): boolean {
    return this.state.holding;
  }
  set holding(value: boolean) {
    this.state.holding = value;
  }

  applyDelta = (delta: number): void => {
    inputAxis.applyDelta(this.state, delta);
    this.camera?.klipp?.requestFrame();
  };

  /** Jump straight to `value`, without easing and without counting as input. */
  setValue = (value: number): void => {
    inputAxis.setValue(this.state, value);
    this.camera?.klipp?.requestFrame();
  };

  /**
   * Moves to `value` with `damping`, the short way around when the axis wraps: `0` jumps there. Input stops it where
   * it is, and recentering waits until after it.
   */
  easeTo = (value: number, damping: DampingConstant = 0): void => {
    inputAxis.easeTo(this.state, value, damping);
    this.camera?.klipp?.requestFrame();
  };

  /** Recenters now, over `recentering.time`, also while recentering is off. Input stops it where it is. */
  triggerRecentering = (): void => {
    inputAxis.triggerRecentering(this.state);
    this.camera?.klipp?.requestFrame();
  };

  /** Advance the axis with damping, recentering or `autoMove`. Returns `true` while it moves. */
  update = (dt: number): boolean => inputAxis.update(this.state, dt);

  /** Reset damping so the next update snaps to the raw value. */
  reset = (): void => {
    inputAxis.reset(this.state);
    this.camera?.klipp?.requestFrame();
  };

  /** Wrap `value` and `rawValue` back into `range`. */
  normalize = (): void => inputAxis.normalize(this.state);
}
