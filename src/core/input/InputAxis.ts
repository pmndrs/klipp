import type { VirtualCameraBase } from '../VirtualCameraBase';

import type { DamperState, DampingConstant } from '../damping/damping';

import * as inputAxis from './axis';
import type { InputAxisAutoMove, InputAxisData, InputAxisRecentering, InputAxisSettings } from './axis';

export type InputAxisOptions = InputAxisSettings & { value?: number };

/**
 * Shapes an input value with range, wrapping, damping, recentering and `autoMove`. It is the data of
 * `inputAxis.create` with methods on it, which also ask the camera's Klipp for a frame.
 */
export class InputAxis implements InputAxisData {
  declare value: number;
  declare center: number;
  declare range: [number, number] | null;
  declare wrap: boolean;
  declare recentering: InputAxisRecentering;
  declare autoMove: InputAxisAutoMove;
  declare damping: DampingConstant;
  declare maxSpeed: number | null;
  declare autoNormalize: boolean;
  declare held: boolean;
  declare rawValue: number;
  declare idleTime: number;
  declare hadDelta: boolean;
  declare pendingDelta: number | null;
  declare readonly damper: DamperState;
  declare easing: boolean;
  declare easeGoal: number;
  declare easeDamping: DampingConstant;
  declare recenterTriggered: boolean;
  declare autoMoveDirection: number;
  declare autoMoveSpeed: number;
  declare holding: boolean;
  /** The camera with the piece that has this axis, set by the camera. Changing the axis asks its Klipp for a frame. */
  camera: VirtualCameraBase | null = null;

  constructor(options?: InputAxisOptions) {
    Object.assign(this, inputAxis.create(options));
  }

  applyDelta = (delta: number): void => {
    inputAxis.applyDelta(this, delta);
    this.camera?.klipp?.requestFrame();
  };

  /** Jump straight to `value`, without easing and without counting as input. */
  setValue = (value: number): void => {
    inputAxis.setValue(this, value);
    this.camera?.klipp?.requestFrame();
  };

  /**
   * Moves to `value` with `damping`, the short way around when the axis wraps: `0` jumps there. Input stops it where
   * it is, and recentering waits until after it.
   */
  easeTo = (value: number, damping: DampingConstant = 0): void => {
    inputAxis.easeTo(this, value, damping);
    this.camera?.klipp?.requestFrame();
  };

  /** Recenters now, over `recentering.time`, also while recentering is off. Input stops it where it is. */
  triggerRecentering = (): void => {
    inputAxis.triggerRecentering(this);
    this.camera?.klipp?.requestFrame();
  };

  /** Advance the axis with damping, recentering or `autoMove`. Returns `true` while it moves. */
  update = (dt: number): boolean => inputAxis.update(this, dt);

  /** Reset damping so the next update snaps to the raw value. */
  reset = (): void => {
    inputAxis.reset(this);
    this.camera?.klipp?.requestFrame();
  };

  /** Wrap `value` and `rawValue` back into `range`. */
  normalize = (): void => inputAxis.normalize(this);
}
