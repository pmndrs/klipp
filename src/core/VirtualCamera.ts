import { quat, vec2, vec3, type Quat, type Vec3 } from 'math';

import * as cameraState from './cameraState';
import type { CameraMixer } from './CameraMixer';
import type { CameraState } from './cameraState';
import { attachTo, inherit, prepare, readTargets, releaseTargets, startFresh } from './internal';
import type { Insets, Klipp } from './Klipp';
import type { CameraTransitionEventMap } from './klippState';
import { VirtualCameraBase, type VirtualCameraOptions } from './VirtualCameraBase';

import type { InputAxisData } from './input/axis';
import type { InputAxisOwner } from './input/InputAxisOwner';

/** Writes `out` for one frame. Return `true` when more work remains for a later frame. */
export type CameraStateWriter = (out: CameraState, dt: number, justActivated: boolean) => boolean | void;

/** A Body, Aim, Extension or Noise: anything with an `update` that writes the camera state. */
export type CameraPiece = {
  update: CameraStateWriter;
  /**
   * Width divided by height of the part of the viewport the insets leave free, kept up to date by the camera when the
   * piece has it.
   */
  aspect?: number;
  /** Share of the viewport's height the insets leave free, kept up to date by the camera when the piece has it. */
  freeHeight?: number;
  /** Whether the camera being driven is orthographic, kept up to date by the camera when the piece has it. */
  orthographic?: boolean;
  /** Axes an input controller can drive, by name. */
  inputAxes?: Record<string, InputAxisData>;
  /** Called when the camera becomes the active one among its siblings, before its next `update`. */
  onActivated?: () => void;
  /** The camera's Body, kept up to date by the camera when the piece has it. */
  cameraBody?: BodyPiece | null;
  /** The camera the piece is on, set by the camera when the piece has it, for methods that ask for a frame. */
  camera?: VirtualCamera | null;
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over with `justActivated`. */
  enabled?: boolean;
};

/** A Body. `primeFrom` starts it from the camera's `initialState.position`. */
export type BodyPiece = CameraPiece & { primeFrom?: (position: Vec3) => void };

/** An Aim. `primeFrom` starts it from the camera's `initialState.quaternion`. */
export type AimPiece = CameraPiece & { primeFrom?: (rotation: Quat, referenceUp: Vec3) => void };

/**
 * An Extension. `applyAfter` picks its slot: `'start'` before the Body, for the lens both frame with, `'body'` before
 * the Aim, for what depends on the Body's position, `'aim'` after both, `'finalize'` after the Noise, for what judges the
 * finished shot. `primeFrom` starts it from `initialState`.
 */
export type ExtensionPiece = CameraPiece & {
  primeFrom?: (initialState: Partial<CameraState>) => void;
  applyAfter?: ExtensionSlot;
};

export type ExtensionSlot = 'start' | 'body' | 'aim' | 'finalize';

/** Warn when a second Body or Aim replaces an existing one. */
function warnDoubleRegistration(slot: 'Body' | 'Aim', name: string): void {
  console.warn(`Virtual camera "${name}": a second ${slot} replaced the first. A camera runs one ${slot}.`);
}

const noop = (): void => {};

function setCamera(holder: object, camera: VirtualCamera, added: boolean): void {
  if (!('camera' in holder)) return;
  const owned = holder as { camera: VirtualCamera | null };
  if (added) owned.camera = camera;
  else if (owned.camera === camera) owned.camera = null;
}

/** Copies what the camera keeps as its own from frame to frame: its lens and `referenceUp`. */
function copyOwn(out: CameraState, source: CameraState): void {
  out.fov = source.fov;
  out.orthographicSize = source.orthographicSize;
  out.near = source.near;
  out.far = source.far;
  vec2.copy(out.viewOffset, source.viewOffset);
  vec3.copy(out.referenceUp, source.referenceUp);
}

/** A shot built from pieces: one Body, one Aim, Noises, and Extensions in the `applyAfter` slots around them. */
export class VirtualCamera<TEventMap extends CameraTransitionEventMap = CameraTransitionEventMap>
  extends VirtualCameraBase<TEventMap>
  implements InputAxisOwner
{
  /** Every piece, in no particular order. */
  protected readonly pieces = new Set<CameraPiece>();
  /** The `Klipp` that read the targets of the pieces, to let go of them once the camera leaves it. */
  private targetsReadBy: Klipp | null = null;
  /** Width divided by height of the part of the viewport the insets leave free. */
  protected aspect = 1;
  /** Share of the viewport's height the insets leave free. */
  protected freeHeight = 1;

  private _body: BodyPiece | null = null;
  private _aim: AimPiece | null = null;
  private removeBody: () => void = noop;
  private removeAim: () => void = noop;
  private readonly extensions = new Map<ExtensionPiece, () => void>();
  private readonly noises = new Map<CameraPiece, () => void>();
  /** Pieces skipped while disabled, to start over once enabled. */
  private readonly paused = new Set<CameraPiece>();
  private _inputAxes: Record<string, InputAxisData> | null = null;
  private hasRaw = false;
  private readonly raw = cameraState.create();
  private readonly rawOwn = cameraState.create();
  private sceneUp: Vec3 | null = null;

  constructor(name: string, options?: VirtualCameraOptions) {
    super(name, options);
    (this as VirtualCamera).addEventListener('activated', () => {
      for (const piece of this.pieces) piece.onActivated?.();
    });
  }

  /** Every input axis of this camera's pieces, by name. A new object whenever the pieces change. */
  get inputAxes(): Record<string, InputAxisData> {
    return (this._inputAxes ??= this.collectInputAxes());
  }

  get body(): BodyPiece | null {
    return this._body;
  }

  /** Replace the Body. */
  set body(body: BodyPiece | null) {
    this.removeBody();
    this.setBody(body);
  }

  get aim(): AimPiece | null {
    return this._aim;
  }

  /** Replace the Aim. */
  set aim(aim: AimPiece | null) {
    this.removeAim();
    this.setAim(aim);
  }

  /** Add the Body. A second one replaces it with a warning. Returns a function that removes it, unless replaced. */
  setBody(body: BodyPiece | null): () => void {
    if (body && body === this._body) return this.removeBody;
    if (this._body) {
      if (body) warnDoubleRegistration('Body', this.name);
      this.removePiece(this._body);
    }
    this._body = body;
    if (!body) return (this.removeBody = noop);
    // A new Body starts without the targets of the last one.
    this.raw.hasTarget = this.raw.hasLookAtTarget = false;
    this.addPiece(body);
    // initialState only shapes the first activation.
    if (!this.hasRun && this.initialState?.position) body.primeFrom?.(this.state.position);
    const remove = () => {
      if (this.removeBody !== remove) return;
      this.removePiece(body);
      this._body = null;
      this.removeBody = noop;
    };
    return (this.removeBody = remove);
  }

  /** Add the Aim. Like `setBody`, a second one replaces it with a warning. */
  setAim(aim: AimPiece | null): () => void {
    if (aim && aim === this._aim) return this.removeAim;
    if (this._aim) {
      if (aim) warnDoubleRegistration('Aim', this.name);
      this.removePiece(this._aim);
    }
    this._aim = aim;
    if (!aim) return (this.removeAim = noop);
    this.raw.hasLookAtTarget = false;
    this.addPiece(aim);
    if (!this.hasRun && this.initialState?.quaternion) aim.primeFrom?.(this.state.quaternion, this.state.referenceUp);
    const remove = () => {
      if (this.removeAim !== remove) return;
      this.removePiece(aim);
      this._aim = null;
      this.removeAim = noop;
    };
    return (this.removeAim = remove);
  }

  /** Add an Extension. They run in the order added, slot by slot. Returns a function that removes it. */
  addExtension(extension: ExtensionPiece): () => void {
    const current = this.extensions.get(extension);
    if (current) return current;
    const remove = this.addLayer(this.extensions, extension);
    if (!this.hasRun && this.initialState) extension.primeFrom?.(this.initialState);
    return remove;
  }

  /** Add a Noise. They run in the order added, after every Extension. Returns a function that removes it. */
  addNoise(noise: CameraPiece): () => void {
    return this.noises.get(noise) ?? this.addLayer(this.noises, noise);
  }

  override [attachTo](mixer: CameraMixer | null): void {
    super[attachTo](mixer);
    if (this.targetsReadBy && this.targetsReadBy !== this.klipp) {
      this.targetsReadBy[releaseTargets](this);
      this.targetsReadBy = null;
    }
    // An Aim set before the camera joined was primed without the scene up.
    if (mixer && !this.hasRun && this.initialState?.quaternion) {
      this._aim?.primeFrom?.(this.state.quaternion, this.state.referenceUp);
    }
  }

  /**
   * Pass the projection, and the part of the viewport the insets leave free once known, on to pieces that frame by
   * them. Keep the scene up.
   */
  override [prepare](width: number, height: number, insets: Readonly<Insets>, orthographic: boolean, up: Vec3): void {
    super[prepare](width, height, insets, orthographic, up);
    this.sceneUp = up;
    const freeWidth = width - insets.left - insets.right;
    const freeHeight = height - insets.top - insets.bottom;
    const sized = freeWidth > 0 && freeHeight > 0 && height > 0;
    if (sized) {
      this.aspect = freeWidth / freeHeight;
      this.freeHeight = freeHeight / height;
    }
    for (const piece of this.pieces) {
      if ('orthographic' in piece) piece.orthographic = orthographic;
      if (sized && 'aspect' in piece) piece.aspect = this.aspect;
      if (sized && 'freeHeight' in piece) piece.freeHeight = this.freeHeight;
    }
    this.targetsReadBy = this.klipp;
    this.targetsReadBy?.[readTargets](this, this.pieces);
  }

  /** Starts over from the position and rotation of `shot`, with each piece primed from it, Extensions from its lens too. */
  override [inherit](shot: CameraState): void {
    for (const out of [this.state, this.raw]) {
      vec3.copy(out.position, shot.position);
      quat.copy(out.quaternion, shot.quaternion);
    }
    this._body?.primeFrom?.(this.state.position);
    this._aim?.primeFrom?.(this.state.quaternion, this.state.referenceUp);
    for (const extension of this.extensions.keys()) extension.primeFrom?.(shot);
    this[startFresh]();
  }

  /** Called when a piece is removed, for layers that hold per-piece resources. */
  protected removePiece(piece: CameraPiece): void {
    this.pieces.delete(piece);
    this.extensions.delete(piece);
    this.noises.delete(piece);
    this.paused.delete(piece);
    this.targetsReadBy?.[releaseTargets](this, piece);
    this.claim(piece, false);
    this._inputAxes = null;
    this.klipp?.requestFrame();
  }

  private addLayer<T extends CameraPiece>(layers: Map<T, () => void>, piece: T): () => void {
    const remove = () => {
      if (layers.get(piece) === remove) this.removePiece(piece);
    };
    layers.set(piece, remove);
    this.addPiece(piece);
    return remove;
  }

  private addPiece(piece: CameraPiece): void {
    this.pieces.add(piece);
    this.claim(piece, true);
    this._inputAxes = null;
    this.klipp?.requestFrame();
  }

  /** Points `piece` and its axes at this camera, or back at none unless another camera has taken them since. */
  private claim(piece: CameraPiece, added: boolean): void {
    setCamera(piece, this, added);
    for (const axis of Object.values(piece.inputAxes ?? {})) setCamera(axis, this, added);
  }

  private runExtensions(slot: ExtensionSlot, out: CameraState, dt: number, justActivated: boolean): boolean {
    let stillInFlight = false;
    for (const extension of this.extensions.keys()) {
      if ((extension.applyAfter ?? 'aim') !== slot) continue;
      if (this.runEnabled(extension, out, dt, justActivated)) stillInFlight = true;
    }
    return stillInFlight;
  }

  private runEnabled(piece: CameraPiece, out: CameraState, dt: number, justActivated: boolean): boolean {
    if ('cameraBody' in piece) piece.cameraBody = this._body;
    if (piece.enabled === false) {
      this.paused.add(piece);
      return false;
    }
    const resumed = this.paused.size > 0 && this.paused.delete(piece);
    return piece.update(out, dt, justActivated || resumed) === true;
  }

  private collectInputAxes(): Record<string, InputAxisData> {
    const axes: Record<string, InputAxisData> = {};
    for (const piece of this.pieces) {
      if (!piece.inputAxes) continue;
      for (const name in piece.inputAxes) {
        if (name in axes) {
          console.warn(
            `Virtual camera "${this.name}": two pieces have an input axis named "${name}". Using the first.`,
          );
        } else {
          axes[name] = piece.inputAxes[name];
        }
      }
    }
    return axes;
  }

  /**
   * Run every piece against `out` once, in slot order. What Extensions and Noises change doesn't carry over: the next
   * frame starts from the state the Body and Aim left, with the camera's own lens and `referenceUp`.
   */
  override update = (out: CameraState, dt: number, justActivated: boolean): boolean => {
    // Keep `=== true` semantics: some pieces return a real boolean even when typed as void.
    let stillInFlight = false;
    if (this.hasRaw) cameraState.copy(out, this.raw);
    if (this.sceneUp && !this.initialState?.referenceUp) vec3.copy(out.referenceUp, this.sceneUp);
    copyOwn(this.rawOwn, out);
    quat.identity(out.rotationDampingBypass);
    out.shotQuality = 1;
    if (this.runExtensions('start', out, dt, justActivated)) stillInFlight = true;
    if (this._body && this.runEnabled(this._body, out, dt, justActivated)) stillInFlight = true;
    if (this.runExtensions('body', out, dt, justActivated)) stillInFlight = true;
    if (this._aim && this.runEnabled(this._aim, out, dt, justActivated)) stillInFlight = true;
    cameraState.copy(this.raw, out);
    this.hasRaw = true;
    copyOwn(this.raw, this.rawOwn);
    if (this.runExtensions('aim', out, dt, justActivated)) stillInFlight = true;
    for (const noise of this.noises.keys()) {
      if (this.runEnabled(noise, out, dt, justActivated)) stillInFlight = true;
    }
    if (this.runExtensions('finalize', out, dt, justActivated)) stillInFlight = true;
    return stillInFlight;
  };
}
