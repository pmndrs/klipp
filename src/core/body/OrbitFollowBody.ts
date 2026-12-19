import type { Quat, Vec3 } from 'math';

import type { CameraState } from '../cameraState';
import type { TargetPose } from '../targetPose';
import type { VirtualCamera } from '../VirtualCamera';

import type { DampingConstant } from '../damping/damping';
import { applyAxisSettings } from '../input/applyAxisSettings';
import type { EaseOptions, InputAxisSettings } from '../input/axis';
import { InputAxis } from '../input/InputAxis';
import type { InputAxisOwner } from '../input/InputAxisOwner';

import * as orbitFollow from './orbitFollow';
import type { BindingMode } from './BindingMode';
import type { OrbitFollowParams, OrbitStyle, RecenteringTarget } from './orbitFollow';
import type { Orbits } from './threeRing';

const noOptions: EaseOptions = {};

export type OrbitFollowOptions = Partial<OrbitFollowParams> & {
  horizontal?: InputAxisSettings;
  vertical?: InputAxisSettings;
  radial?: InputAxisSettings;
};

/**
 * Orbits a target on a sphere or through three rings, driven by three `InputAxis`: `horizontal`, `vertical` and `radial`.
 * Layers override `readTarget`.
 */
export class OrbitFollowBody<T = TargetPose | null> implements OrbitFollowParams, InputAxisOwner {
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled = true;
  target: T;

  readonly horizontal = new InputAxis();
  readonly vertical = new InputAxis();
  readonly radial = new InputAxis();
  /** The record `orbitFollow` works on: these settings and its history, with the records of the three axes above. */
  readonly store: orbitFollow.OrbitFollow;
  readonly inputAxes = { horizontal: this.horizontal, vertical: this.vertical, radial: this.radial };
  /** The camera this Body is on, set by the camera. */
  camera: VirtualCamera | null = null;
  private lastTarget: T | undefined = undefined;

  constructor(target: T, options?: OrbitFollowOptions) {
    this.target = target;
    this.store = {
      ...orbitFollow.create(options),
      horizontal: this.horizontal.store,
      vertical: this.vertical.store,
      radial: this.radial.store,
    };
    const defaults = orbitFollow.createAxisSettings();
    for (const name of ['horizontal', 'vertical', 'radial'] as const) {
      applyAxisSettings(this[name], defaults[name], options?.[name]);
      this[name].setValue(this[name].center);
    }
  }

  get orbitStyle(): OrbitStyle {
    return this.store.orbitStyle;
  }
  set orbitStyle(value: OrbitStyle) {
    this.store.orbitStyle = value;
  }

  get radius(): number {
    return this.store.radius;
  }
  set radius(value: number) {
    this.store.radius = value;
  }

  get orbits(): Orbits {
    return this.store.orbits;
  }
  set orbits(value: Orbits) {
    this.store.orbits = value;
  }

  get splineCurvature(): number {
    return this.store.splineCurvature;
  }
  set splineCurvature(value: number) {
    this.store.splineCurvature = value;
  }

  get targetOffset(): Vec3 {
    return this.store.targetOffset;
  }
  set targetOffset(value: Vec3) {
    this.store.targetOffset = value;
  }

  get bindingMode(): BindingMode {
    return this.store.bindingMode;
  }
  set bindingMode(value: BindingMode) {
    this.store.bindingMode = value;
  }

  get damping(): DampingConstant {
    return this.store.damping;
  }
  set damping(value: DampingConstant) {
    this.store.damping = value;
  }

  get rotationDamping(): DampingConstant {
    return this.store.rotationDamping;
  }
  set rotationDamping(value: DampingConstant) {
    this.store.rotationDamping = value;
  }

  get maxSpeed(): number | null {
    return this.store.maxSpeed;
  }
  set maxSpeed(value: number | null) {
    this.store.maxSpeed = value;
  }

  get recenteringTarget(): RecenteringTarget {
    return this.store.recenteringTarget;
  }
  set recenteringTarget(value: RecenteringTarget) {
    this.store.recenteringTarget = value;
  }

  start = (from: Readonly<Partial<CameraState>>): void => orbitFollow.start(this.store, from);
  reset = (): void => orbitFollow.reset(this.store);
  stop = (): void => orbitFollow.stop(this.store);

  private resolveTarget(): TargetPose | null {
    if (this.target !== this.lastTarget) {
      this.lastTarget = this.target;
      orbitFollow.retarget(this.store);
    }
    return this.readTarget();
  }

  update = (out: CameraState, dt: number): boolean => {
    return orbitFollow.update(out, this.store, this.resolveTarget(), dt, out.referenceUp);
  };

  /** Moves the camera toward `position`'s direction around the target, keeping the zoom. */
  setFromPosition(position: Vec3, { damping = 0 }: EaseOptions = noOptions): void {
    const pose = this.resolveTarget();
    if (pose) orbitFollow.setFromPosition(this.store, pose, position, damping);
    this.camera?.klipp?.requestFrame();
  }

  /** Moves the camera around the target until it looks along `rotation`'s forward, keeping the zoom. */
  setFromRotation(rotation: Quat, { damping = 0 }: EaseOptions = noOptions): void {
    const pose = this.resolveTarget();
    if (pose) orbitFollow.setFromRotation(this.store, pose, rotation, damping);
    this.camera?.klipp?.requestFrame();
  }

  /** Camera forward from the axes alone, unaffected by damping and Noise. `flatten` keeps it level. */
  forward(out: Vec3, flatten = false): Vec3 {
    return orbitFollow.forward(out, this.store, flatten);
  }

  /** This frame's target pose, or `null` when there is none. */
  protected readTarget(): TargetPose | null {
    return this.target as TargetPose | null;
  }
}
