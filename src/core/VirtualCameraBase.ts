import { vec3, type Vec3 } from 'math';

import * as cameraState from './cameraState';
import type { CameraMixer } from './CameraMixer';
import type { CameraState } from './cameraState';
import { EventDispatcher } from './EventDispatcher';
import {
  attachTo,
  checkName,
  inherit,
  leave,
  left,
  owner,
  parent,
  prepare,
  register,
  rejoin,
  replay,
  root,
  run,
  setHints,
  setPriority,
  skip,
  startFresh,
  started,
  subscribeDisabled,
  subscribeFrameEnd,
} from './internal';
import type { Insets, Klipp } from './Klipp';
import type { CameraTransitionEventMap } from './klippState';

import { BlendHints } from './blend/BlendHints';

/** How a camera updates while another one is on screen: every frame, one camera per frame in turn, or not at all. */
export type StandbyUpdate = 'always' | 'roundRobin' | 'never';

export type VirtualCameraOptions = {
  /** The active camera with the highest priority is on screen. */
  priority?: number;
  /** Whether this camera takes part in arbitration and updates. */
  active?: boolean;
  /** Blend hints for transitions involving this camera. */
  hints?: BlendHints;
  /** Starting pose and lens, applied over the `Klipp`'s `initialCameraState` when first added. */
  initialState?: Partial<CameraState>;
  /** How this camera updates while another one is on screen. */
  standbyUpdate?: StandbyUpdate;
};

export type WhileOnScreenOptions = {
  /** Share of the shot this camera needs to count as on screen, from `0` to `1`. */
  blendThreshold?: number;
};

type ScreenWatcher = { start: () => () => void; threshold: number; stop: (() => void) | null };

/**
 * A shot `Klipp` or a group can pick: its name, priority, state and place in the arbitration. `update` writes the state.
 * `TEventMap` adds a subclass's own events to the transition events.
 */
export class VirtualCameraBase<
  TEventMap extends CameraTransitionEventMap = CameraTransitionEventMap,
> extends EventDispatcher<TEventMap> {
  /** This camera's own state, written by `update` every frame. */
  readonly state: CameraState;
  /** How this camera updates while another one is on screen. */
  standbyUpdate: StandbyUpdate;

  protected readonly initialState: Partial<CameraState> | undefined;
  protected hasRun = false;

  private _name: string;
  private _priority: number;
  private _hints: BlendHints;
  private _active: boolean;
  private _parent: CameraMixer | null = null;
  private seeded = false;
  private stopTracking: (() => void) | null = null;
  private unregister: (() => void) | null = null;
  private justActivated = true;
  private skippedTime = 0;
  private readonly screenWatchers = new Set<ScreenWatcher>();
  private stopWatchingScreen: (() => void) | null = null;
  private checkingScreen = false;
  private screenChanged = false;

  constructor(name: string, options: VirtualCameraOptions = {}) {
    super();
    this._name = name;
    this._priority = options.priority ?? 0;
    this._hints = options.hints ?? BlendHints.none;
    this._active = options.active ?? true;
    this.standbyUpdate = options.standbyUpdate ?? 'roundRobin';
    this.initialState = options.initialState;
    // Also applied now, so pieces set before the camera is added can prime from it.
    this.state = cameraState.merge(cameraState.create(), options.initialState ?? {});
  }

  /** The `Klipp` at the top, whether this camera is in it directly or in a group. */
  get klipp(): Klipp | null {
    return this._parent?.[root]() ?? null;
  }

  get [parent](): CameraMixer | null {
    return this._parent;
  }

  get name(): string {
    return this._name;
  }

  /** Renaming a registered camera registers it again under the new name. */
  set name(name: string) {
    if (name === this._name) return;
    this._name = name;
    this._parent?.[checkName](this);
    if (this.leaving) this.release();
    else if (this.unregister) {
      this.unregister();
      this.unregister = this._parent![register](this.registration());
    }
  }

  get priority(): number {
    return this._priority;
  }

  set priority(priority: number) {
    this._priority = priority;
    if (this.unregister) this._parent![setPriority](this._name, priority);
  }

  get hints(): BlendHints {
    return this._hints;
  }

  set hints(hints: BlendHints) {
    this._hints = hints;
    if (this.unregister) this._parent![setHints](this._name, hints);
  }

  /**
   * Whether this camera takes part. Turned off on screen, it keeps moving until the blend away from it ends. Turned
   * back on after that, it starts fresh, like a first activation.
   */
  get active(): boolean {
    return this._active;
  }

  set active(active: boolean) {
    if (active === this._active) return;
    this._active = active;
    this.syncRegistration();
  }

  /** Join `mixer`'s arbitration, or leave it with `null`. Only the mixers' `add` and `remove` call this. */
  [attachTo](mixer: CameraMixer | null): void {
    this.stopTracking?.();
    this.stopTracking = null;
    this._parent = mixer;
    if (mixer) {
      this.seed();
      this.stopTracking = this.trackEvents(mixer);
    }
    this.syncRegistration();
    if (this.screenWatchers.size > 0) this.watchScreen();
  }

  /** Share of this camera in the shot its `Klipp` writes, from `0` to `1`, through every group it is in. */
  get screenWeight(): number {
    let weight = 1;
    let name = this._name;
    for (let mixer = this._parent; mixer;) {
      weight *= mixer.weightOf(name);
      const group = mixer[owner]();
      if (!group) return mixer[root]() === mixer ? weight : 0;
      name = group.name;
      mixer = group[parent];
    }
    return 0;
  }

  /**
   * Calls `start` while this camera is on screen, and the function it returns once it leaves. On screen means its
   * share of the shot is at least `blendThreshold`, as it blends in and as it blends out, and its `Klipp` is not
   * `'disabled'`. Returns a function that stops.
   */
  whileOnScreen(start: () => () => void, { blendThreshold = 1 }: WhileOnScreenOptions = {}): () => void {
    const watcher: ScreenWatcher = { start, threshold: blendThreshold, stop: null };
    this.screenWatchers.add(watcher);
    if (this.screenWatchers.size === 1) this.watchScreen();
    else this.checkScreen();
    return () => {
      if (!this.screenWatchers.delete(watcher)) return;
      if (this.screenWatchers.size === 0) {
        this.stopWatchingScreen?.();
        this.stopWatchingScreen = null;
      }
      const stop = watcher.stop;
      watcher.stop = null;
      stop?.();
    };
  }

  /** Whether this camera wins the arbitration of every mixer up to its `Klipp`. */
  protected isActiveOnScreen(): boolean {
    let name = this._name;
    for (let mixer = this._parent; mixer;) {
      if (!mixer.isActive(name)) return false;
      const group = mixer[owner]();
      if (!group) return mixer[root]() === mixer;
      name = group.name;
      mixer = group[parent];
    }
    return false;
  }

  // Subscribes to every mixer up to the root, so a camera added later or moved to another group keeps working.
  private watchScreen(): void {
    this.stopWatchingScreen?.();
    const unsubscribes: (() => void)[] = [];
    for (let mixer = this._parent; mixer; mixer = mixer[owner]()?.[parent] ?? null) {
      unsubscribes.push(mixer.subscribeActiveCamera(this.checkScreen), mixer.subscribeLiveCamera(this.checkScreen));
    }
    const klipp = this.klipp;
    if (klipp) {
      unsubscribes.push(klipp[subscribeFrameEnd](this.checkScreen), klipp[subscribeDisabled](this.checkScreen));
    }
    this.stopWatchingScreen = () => {
      for (const unsubscribe of unsubscribes) unsubscribe();
    };
    this.checkScreen();
  }

  private readonly checkScreen = (): void => {
    // A start or stop that changes the arbitration checks again once it returns, instead of nesting.
    if (this.checkingScreen) {
      this.screenChanged = true;
      return;
    }
    this.checkingScreen = true;
    try {
      do {
        this.screenChanged = false;
        const weight = this.screenWeight;
        const shown = (weight > 0 || this.isActiveOnScreen()) && this.klipp?.mode !== 'disabled';
        for (const watcher of this.screenWatchers) {
          const onScreen = shown && weight >= watcher.threshold;
          if (onScreen && !watcher.stop) watcher.stop = watcher.start();
          else if (!onScreen && watcher.stop) {
            const stop = watcher.stop;
            watcher.stop = null;
            stop();
          }
        }
      } while (this.screenChanged);
    } finally {
      this.checkingScreen = false;
    }
  };

  /**
   * Called by the mixer before the frame, with the viewport size, the insets the shot has, the projection being driven
   * and the scene up.
   */
  [prepare](_width: number, _height: number, _insets: Readonly<Insets>, _orthographic: boolean, _up: Vec3): void {}

  /** Run `update` for one frame, if registered. Returns `true` while it is still moving. Called by the mixer. */
  [run](dt: number): boolean {
    if (!this.unregister) return false;
    const stillInFlight = this.update(this.state, dt + this.skippedTime, this.justActivated);
    this.skippedTime = 0;
    this.justActivated = false;
    this.hasRun = true;
    return stillInFlight;
  }

  /** Skip this frame, adding its time to the next run. Called by the mixer for cameras in standby. */
  [skip](dt: number): void {
    if (this.unregister) this.skippedTime += dt;
  }

  [startFresh](): void {
    this.justActivated = true;
    this.skippedTime = 0;
  }

  get [started](): boolean {
    return !this.justActivated;
  }

  /** Play from the start. Only a group has something to play. */
  [replay](): void {}

  /** Start from `shot`, the output of the mixer this camera just became active in. A group ignores it. */
  [inherit](_shot: CameraState): void {}

  /** Writes `out` for one frame. Returns `true` while it is still moving. */
  update = (_out: CameraState, _dt: number, _justActivated: boolean): boolean => false;

  // The root's initialCameraState is known only once there is a Klipp at the top.
  private seed(): void {
    const klipp = this.klipp;
    if (this.seeded || !klipp) return;
    cameraState.copy(this.state, klipp.initialCameraState);
    vec3.copy(this.state.referenceUp, klipp.up);
    if (this.initialState) cameraState.merge(this.state, this.initialState);
    this.seeded = true;
  }

  private registration() {
    return { name: this._name, priority: this._priority, state: this.state, hints: this._hints };
  }

  /** Turned off, but still registered until the blend away from it ends. */
  private get leaving(): boolean {
    return this.unregister !== null && !this._active;
  }

  [left](): void {
    if (this.leaving) this.release();
  }

  private syncRegistration(): void {
    const mixer = this._parent;
    if (mixer && this._active) {
      if (this.unregister) {
        mixer[rejoin](this);
      } else {
        this.unregister = mixer[register](this.registration());
        this[startFresh]();
      }
    } else if (this.unregister && !mixer?.[leave](this)) {
      this.release();
    }
  }

  private release(): void {
    this.unregister?.();
    this.unregister = null;
    this.stopped();
  }

  /** Called once the camera stops taking part, turned off or removed from its mixer, so it stops running. */
  protected stopped(): void {}

  /** Re-dispatch events for this camera only when it participates in the transition. */
  private trackEvents(mixer: CameraMixer): () => void {
    // Every event map has the transition events, but TypeScript can't see that through the generic.
    const camera = this as VirtualCameraBase;
    const onActivated = (event: CameraTransitionEventMap['activated']) => {
      if (event.incoming !== this.name) return;
      // On activation, before this camera runs again: the mixer's output is still the shot on screen.
      if ((this._hints & BlendHints.inheritPosition) !== 0 && mixer.state.blend.hasEverActivated) {
        this[inherit](mixer.state.blend.output);
      }
      camera.dispatchEvent({ type: 'activated', ...event });
    };
    const onDeactivated = (event: CameraTransitionEventMap['deactivated']) => {
      if (event.outgoing === this.name) camera.dispatchEvent({ type: 'deactivated', ...event });
    };
    const onBlendCreated = (event: CameraTransitionEventMap['blendCreated']) => {
      if (event.incoming === this.name || event.outgoing === this.name) {
        camera.dispatchEvent({ type: 'blendCreated', ...event });
      }
    };
    const onBlendFinished = (event: CameraTransitionEventMap['blendFinished']) => {
      if (event.incoming === this.name) camera.dispatchEvent({ type: 'blendFinished', ...event });
    };
    const onCut = (event: CameraTransitionEventMap['cut']) => {
      if (event.incoming === this.name || event.outgoing === this.name) {
        camera.dispatchEvent({ type: 'cut', ...event });
      }
    };
    mixer.addEventListener('activated', onActivated);
    mixer.addEventListener('deactivated', onDeactivated);
    mixer.addEventListener('blendCreated', onBlendCreated);
    mixer.addEventListener('blendFinished', onBlendFinished);
    mixer.addEventListener('cut', onCut);
    return () => {
      mixer.removeEventListener('activated', onActivated);
      mixer.removeEventListener('deactivated', onDeactivated);
      mixer.removeEventListener('blendCreated', onBlendCreated);
      mixer.removeEventListener('blendFinished', onBlendFinished);
      mixer.removeEventListener('cut', onCut);
    };
  }
}
