import * as basis from './basis';
import * as klippState from './klippState';
import type { CameraState } from './cameraState';
import { EventDispatcher } from './EventDispatcher';
import {
  advance,
  attachTo,
  checkName,
  currentInsets,
  leave,
  left,
  members,
  owner,
  parent,
  prepare,
  register,
  rejoin,
  root,
  rootChanged,
  run,
  runCameras,
  setActive,
  setHints,
  setPriority,
  skip,
  startFresh,
} from './internal';
import type { Insets, Klipp } from './Klipp';
import type {
  CameraSelection,
  CameraTransitionEventMap,
  KlippParams,
  KlippState,
  VirtualCameraConfig,
} from './klippState';
import type { VirtualCameraBase } from './VirtualCameraBase';

import * as blend from './blend/blend';
import type { BlendDefinition, CustomBlend } from './blend/BlendDefinition';
import type { BlendHints } from './blend/BlendHints';

const noInsets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** Holds virtual cameras, picks the active one and blends between them: `Klipp`, and the children of a group. */
export class CameraMixer extends EventDispatcher<CameraTransitionEventMap> implements KlippParams {
  declare defaultBlend: BlendDefinition;
  declare customBlends: CustomBlend[];

  readonly state: KlippState;
  private readonly blendParams: KlippParams;

  protected readonly cameras = new Set<VirtualCameraBase>();
  /** Cameras turned off that stay in the shot until the blend away from them ends. */
  private readonly leaving = new Set<VirtualCameraBase>();
  private readonly activeCameraListeners = new Set<() => void>();
  private readonly liveCameraListeners = new Set<() => void>();
  private draining = false;
  private roundRobinTurn = 0;
  /** Whether this frame's output follows cameras other than the active one: blending, or about to. */
  private followsOthers = false;

  constructor(selection: CameraSelection, settings?: Partial<KlippParams>) {
    super();
    this.state = klippState.create(selection);
    Object.assign(this, klippState.createParams(settings));
    this.blendParams = { defaultBlend: this.defaultBlend, customBlends: [] };
  }

  /** Name of the winning camera, the one the shot heads to. */
  get activeCameraName(): string | null {
    return this.state.activeName;
  }

  isActive(name: string): boolean {
    return this.state.activeName === name;
  }

  /** Subscribe to active camera changes. */
  subscribeActiveCamera = (listener: () => void): (() => void) => {
    this.activeCameraListeners.add(listener);
    return () => this.activeCameraListeners.delete(listener);
  };

  /** The active camera's own state, before blending. */
  get activeCameraState(): CameraState | null {
    return this.state.activeName !== null ? this.state.cameras.get(this.state.activeName)!.state : null;
  }

  /** Name of the camera fully on screen, once the blend into it has finished. */
  get liveCameraName(): string | null {
    return this.state.blend.liveName;
  }

  isLive(name: string): boolean {
    return this.state.blend.liveName === name;
  }

  /** Subscribe to live camera changes. */
  subscribeLiveCamera = (listener: () => void): (() => void) => {
    this.liveCameraListeners.add(listener);
    return () => this.liveCameraListeners.delete(listener);
  };

  /** Share of the camera named `name` in this mixer's output, from `0` to `1`. */
  weightOf(name: string): number {
    return blend.weightOf(this.state.blend, name);
  }

  get isBlending(): boolean {
    return this.state.blend.transition.active;
  }

  [root](): Klipp | null {
    return null;
  }

  [owner](): VirtualCameraBase | null {
    return null;
  }

  /** Register a camera and return an unregister callback. */
  [register](config: VirtualCameraConfig): () => void {
    const camera = klippState.register(this.state, config);
    this.drainEvents();
    this[root]()?.requestFrame();
    return () => {
      klippState.unregister(this.state, camera);
      this.drainEvents();
      this[root]()?.requestFrame();
    };
  }

  /** Update a candidate priority without restarting the current blend. */
  [setPriority](name: string, priority: number): void {
    klippState.setPriority(this.state, name, priority);
    this.drainEvents();
    this[root]()?.requestFrame();
  }

  /** Update candidate hints in place. */
  [setHints](name: string, hints: BlendHints): void {
    klippState.setHints(this.state, name, hints);
  }

  [leave](camera: VirtualCameraBase): boolean {
    // When it can go now, unregistering it drains the events and asks for the frame.
    if (!this[root]() || !klippState.leave(this.state, camera.name)) return false;
    this.leaving.add(camera);
    this.drainEvents();
    this[root]()?.requestFrame();
    return true;
  }

  [rejoin](camera: VirtualCameraBase): void {
    this.leaving.delete(camera);
    klippState.rejoin(this.state, camera.name);
    this.drainEvents();
    this[root]()?.requestFrame();
  }

  [setActive](name: string | null): void {
    klippState.setActive(this.state, name);
    this.drainEvents();
  }

  /** Add a virtual camera, moving it from wherever it was. Returns a function that removes it. */
  add(camera: VirtualCameraBase): () => void {
    if (camera[parent] !== this) {
      camera[parent]?.remove(camera);
      this[checkName](camera);
      this.cameras.add(camera);
      camera[attachTo](this);
    }
    return () => this.remove(camera);
  }

  /** Remove a virtual camera. It leaves the arbitration, and the shot blends to the next winner. */
  remove(camera: VirtualCameraBase): void {
    if (!this.cameras.delete(camera)) return;
    this.leaving.delete(camera);
    camera[attachTo](null);
  }

  [checkName](camera: VirtualCameraBase): void {
    for (const other of this.cameras) {
      if (other !== camera && other.name === camera.name) {
        console.warn(
          `Two virtual cameras are named "${camera.name}". Names must be unique: blends and events use them.`,
        );
        return;
      }
    }
  }

  [rootChanged](): void {
    for (const camera of this.cameras) camera[attachTo](this);
  }

  [startFresh](): void {
    for (const camera of this.cameras) camera[startFresh]();
  }

  get [members](): ReadonlySet<VirtualCameraBase> {
    return this.cameras;
  }

  /** Returns `true` while one of the cameras moves. */
  [runCameras](dt: number): boolean {
    const klipp = this[root]();
    const width = klipp?.width ?? 0;
    const height = klipp?.height ?? 0;
    const insets = klipp?.[currentInsets] ?? noInsets;
    const orthographic = klipp?.orthographic ?? false;
    const up = klipp?.up ?? basis.up;

    this.followsOthers = this.state.blend.transition.active || this.state.blend.liveName !== this.state.activeName;
    let roundRobinCount = 0;
    for (const camera of this.cameras) {
      if (this.takesPart(camera) && !this.runsEveryFrame(camera) && camera.standbyUpdate === 'roundRobin') {
        roundRobinCount++;
      }
    }
    const turn = roundRobinCount > 0 ? this.roundRobinTurn++ % roundRobinCount : -1;

    let stillInFlight = false;
    let roundRobinIndex = 0;
    for (const camera of this.cameras) {
      if (!this.takesPart(camera)) continue;
      const skips =
        !this.runsEveryFrame(camera) &&
        (camera.standbyUpdate === 'never' || (camera.standbyUpdate === 'roundRobin' && roundRobinIndex++ !== turn));
      if (skips) {
        camera[skip](dt);
        continue;
      }
      camera[prepare](width, height, insets, orthographic, up);
      if (camera[run](dt)) stillInFlight = true;
    }
    return stillInFlight;
  }

  /** Lets the cameras that were leaving go once the shot no longer holds them. */
  private letGo(): void {
    for (const camera of this.leaving) {
      if (klippState.holdsShot(this.state, camera.name)) continue;
      this.leaving.delete(camera);
      camera[left]();
    }
  }

  private takesPart(camera: VirtualCameraBase): boolean {
    return camera.active || (this.leaving.size > 0 && this.leaving.has(camera));
  }

  /** Whether `camera` runs every frame, whatever its `standbyUpdate`: the output heads to it or follows it. */
  protected runsEveryFrame(camera: VirtualCameraBase): boolean {
    const name = camera.name;
    return name === this.state.activeName || (this.followsOthers && blend.holds(this.state.blend, name));
  }

  /** Advance the blend and return the reusable output state. */
  [advance](dt: number): CameraState {
    // Editing the blend list during a transition must not replace its custom curve.
    const { activeName, customBlendFromName } = this.state;
    if (activeName !== null && activeName !== blend.targetName(this.state.blend)) {
      this.blendParams.defaultBlend = blend.resolveDefinition(
        this.customBlends,
        customBlendFromName,
        activeName,
        this.defaultBlend,
      );
    }
    const result = klippState.tick(this.state, this.blendParams, dt, this[root]()?.up ?? basis.up);
    this.drainEvents();
    if (this.leaving.size > 0) this.letGo();
    return result;
  }

  /** Notify subscribers and listeners of buffered events, including ones raised while notifying. */
  private drainEvents(): void {
    const events = this.state.events;
    if (this.draining || events.length === 0) return;
    this.draining = true;
    let i = 0;
    try {
      for (; i < events.length; i++) {
        const event = events[i];
        if (event.type === 'activeCameraChanged') for (const listener of this.activeCameraListeners) listener();
        else if (event.type === 'liveCameraChanged') for (const listener of this.liveCameraListeners) listener();
        else this.dispatchEvent(event);
      }
    } finally {
      // A throwing listener drops only the events delivered so far, the rest wait for the next drain.
      if (i >= events.length) events.length = 0;
      else events.splice(0, i + 1);
      this.draining = false;
    }
  }
}
