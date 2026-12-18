import type { Quat, Vec3 } from 'math';

import type { CameraState } from '../cameraState';
import { pieceState } from '../piece';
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
  declare orbitStyle: OrbitStyle;
  declare radius: number;
  declare orbits: Orbits;
  declare splineCurvature: number;
  declare targetOffset: Vec3;
  declare bindingMode: BindingMode;
  declare damping: DampingConstant;
  declare rotationDamping: DampingConstant;
  declare maxSpeed: number | null;
  declare recenteringTarget: RecenteringTarget;

  readonly horizontal = new InputAxis();
  readonly vertical = new InputAxis();
  readonly radial = new InputAxis();
  /** What `orbitFollow` works on, with the three axes above as its axes. */
  readonly state = {
    ...orbitFollow.createState(),
    horizontal: this.horizontal,
    vertical: this.vertical,
    radial: this.radial,
  };
  readonly [pieceState] = this.state;
  readonly inputAxes = { horizontal: this.horizontal, vertical: this.vertical, radial: this.radial };
  /** The camera this Body is on, set by the camera. */
  camera: VirtualCamera | null = null;
  private lastTarget: T | undefined = undefined;

  constructor(target: T, options?: OrbitFollowOptions) {
    this.target = target;
    Object.assign(this, orbitFollow.createParams(options));
    const defaults = orbitFollow.createAxisSettings();
    for (const name of ['horizontal', 'vertical', 'radial'] as const) {
      applyAxisSettings(this[name], defaults[name], options?.[name]);
      this[name].setValue(this[name].center);
    }
  }

  start = (from: Readonly<Partial<CameraState>>): void => orbitFollow.start(this.state, from);
  reset = (): void => orbitFollow.reset(this.state);
  stop = (): void => orbitFollow.stop(this.state);

  private resolveTarget(): TargetPose | null {
    if (this.target !== this.lastTarget) {
      this.lastTarget = this.target;
      orbitFollow.retarget(this.state);
    }
    return this.readTarget();
  }

  update = (out: CameraState, dt: number): boolean => {
    return orbitFollow.update(out, this, this.resolveTarget(), dt, out.referenceUp);
  };

  /** Moves the camera toward `position`'s direction around the target, keeping the zoom. */
  setFromPosition(position: Vec3, { damping = 0 }: EaseOptions = noOptions): void {
    const pose = this.resolveTarget();
    if (pose) orbitFollow.setFromPosition(this, pose, position, damping);
    this.camera?.klipp?.requestFrame();
  }

  /** Moves the camera around the target until it looks along `rotation`'s forward, keeping the zoom. */
  setFromRotation(rotation: Quat, { damping = 0 }: EaseOptions = noOptions): void {
    const pose = this.resolveTarget();
    if (pose) orbitFollow.setFromRotation(this, pose, rotation, damping);
    this.camera?.klipp?.requestFrame();
  }

  /** Camera forward from the axes alone, unaffected by damping and Noise. `flatten` keeps it level. */
  forward(out: Vec3, flatten = false): Vec3 {
    return orbitFollow.forward(out, this, flatten);
  }

  /** This frame's target pose, or `null` when there is none. */
  protected readTarget(): TargetPose | null {
    return this.target as TargetPose | null;
  }
}
