import { quat, vec2, vec3, type Vec3 } from 'math';

import * as basis from './basis';
import * as cameraState from './cameraState';
import type { CameraMixer } from './CameraMixer';
import type { CameraState } from './cameraState';
import { attachTo, inherit, prepare, readTargets, releaseTargets, startFresh } from './internal';
import type { Insets, Klipp } from './Klipp';
import type { CameraTransitionEventMap } from './klippState';
import type { PendingStart } from './piece';
import { VirtualCameraBase, type VirtualCameraOptions } from './VirtualCameraBase';

import type { InputAxisData } from './input/axis';
import type { InputAxisOwner } from './input/InputAxisOwner';

/** Writes `out` for one frame. Return `true` when more work remains for a later frame. */
export type CameraStateWriter = (out: CameraState, dt: number) => boolean | void;

/** A Body, Aim, Extension or Noise: anything with an `update` that writes the camera state. */
export type CameraPiece = {
  update: CameraStateWriter;
  /** End the current run on disable, removal or restart. */
  deactivate?: () => void;
  /** Hold an inherited shot until the piece can consume it, even across disabled frames. */
  readonly pendingStart?: PendingStart;
  /** Start a run, optionally inheriting a snapshot of the supplied camera fields. */
  activate?: (from?: Readonly<Partial<CameraState>>) => void;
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
  /** `false` skips it, keeping its place in the camera. Enabled again, it starts over. */
  enabled?: boolean;
};

export type BodyPiece = CameraPiece;
export type AimPiece = CameraPiece;

/**
 * An Extension. `applyAfter` picks its slot: `'start'` before the Body, for the lens both frame with, `'body'` before
 * the Aim, for what depends on the Body's position, `'aim'` after both, `'finalize'` after the Noise, for what judges the
 * finished shot.
 */
export type ExtensionPiece = CameraPiece & {
  applyAfter?: ExtensionSlot;
};

export type ExtensionSlot = 'start' | 'body' | 'aim' | 'finalize';

/** Warn when a second Body or Aim replaces an existing one. */
function warnDoubleRegistration(slot: 'Body' | 'Aim', name: string): void {
  console.warn(`Virtual camera "${name}": a second ${slot} replaced the first. A camera runs one ${slot}.`);
}

const noop = (): void => {};

// Pieces that hold their own inheritance can take a snapshot even while disabled.
function needsSnapshot(piece: CameraPiece): boolean {
  return piece.enabled === false && !!piece.activate && !piece.pendingStart;
}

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
  private readonly extensions = new Set<ExtensionPiece>();
  private readonly noises = new Set<CameraPiece>();
  private readonly running = new Set<CameraPiece>();
  private readonly deferredStarts = new Map<CameraPiece, Readonly<Partial<CameraState>>>();
  private _inputAxes: Record<string, InputAxisData> | null = null;
  private readonly inherited = cameraState.create();
  private readonly raw = cameraState.create();
  private hasRaw = false;
  private readonly rawOwn = cameraState.create();
  private sceneUp: Vec3 | null = null;

  constructor(name: string, options?: VirtualCameraOptions) {
    super(name, options);
    (this as VirtualCamera).addEventListener('activated', () => {
      for (const piece of this.pieces) {
        if (piece.enabled !== false) piece.onActivated?.();
      }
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
    if (body === this._body) return;
    this.removeBody();
    this.setBody(body);
  }

  get aim(): AimPiece | null {
    return this._aim;
  }

  /** Replace the Aim. */
  set aim(aim: AimPiece | null) {
    if (aim === this._aim) return;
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
    this.addPiece(body);
    return (this.removeBody = () => {
      if (this._body !== body) return;
      this.removePiece(body);
      this._body = null;
      this.removeBody = noop;
    });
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
    this.addPiece(aim);
    return (this.removeAim = () => {
      if (this._aim !== aim) return;
      this.removePiece(aim);
      this._aim = null;
      this.removeAim = noop;
    });
  }

  /** Add an Extension. They run in the order added, slot by slot. Returns a function that removes it. */
  addExtension(extension: ExtensionPiece): () => void {
    this.addPiece(extension);
    this.extensions.add(extension);
    return () => this.removePiece(extension);
  }

  /** Add a Noise. They run in the order added, after every Extension. Returns a function that removes it. */
  addNoise(noise: CameraPiece): () => void {
    this.addPiece(noise);
    this.noises.add(noise);
    return () => this.removePiece(noise);
  }

  override [attachTo](mixer: CameraMixer | null): void {
    super[attachTo](mixer);
    if (this.targetsReadBy && this.targetsReadBy !== this.klipp) {
      this.targetsReadBy[releaseTargets](this);
      this.targetsReadBy = null;
    }
  }

  override [startFresh](): void {
    super[startFresh]();
    if (this.hasRaw) this.activatePieces();
    else if (
      this._aim &&
      this.initialState?.quaternion &&
      !this.initialState.referenceUp &&
      !vec3.exactEquals(this.state.referenceUp, basis.up)
    ) {
      // An Aim attached before the camera joined did not yet know the scene up.
      this.begin(this._aim, { quaternion: [...this.state.quaternion], referenceUp: [...this.state.referenceUp] });
    }
  }

  private begin(piece: CameraPiece, from?: Readonly<Partial<CameraState>>): void {
    this.end(piece);
    this.deferredStarts.delete(piece);
    if (piece.enabled === false) {
      if (piece.pendingStart) piece.pendingStart.capture(from);
      else if (from && piece.activate) this.deferredStarts.set(piece, from);
      return;
    }
    this.running.add(piece);
    piece.activate?.(from);
  }

  private end(piece: CameraPiece): void {
    if (this.running.delete(piece)) piece.deactivate?.();
  }

  protected override stopped(): void {
    for (const piece of this.pieces) this.end(piece);
    this.deferredStarts.clear();
  }

  private activatePieces(from?: CameraState): void {
    let snapshot: CameraState | undefined;
    for (const piece of this.pieces) {
      // The mixer reuses its shot. All disabled pieces can wait on the same copy.
      if (from && needsSnapshot(piece)) snapshot ??= cameraState.copy(this.inherited, from);
      this.begin(piece, snapshot ?? from);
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
      if ('cameraBody' in piece) piece.cameraBody = this._body;
      if (sized && 'aspect' in piece) piece.aspect = this.aspect;
      if (sized && 'freeHeight' in piece) piece.freeHeight = this.freeHeight;
    }
    this.targetsReadBy = this.klipp;
    this.targetsReadBy?.[readTargets](this, this.pieces);
  }

  /** The camera keeps its own lens while its pieces may inherit lens fields. */
  override [inherit](shot: CameraState): void {
    vec3.copy(this.state.position, shot.position);
    vec3.copy(this.raw.position, shot.position);
    quat.copy(this.state.quaternion, shot.quaternion);
    quat.copy(this.raw.quaternion, shot.quaternion);
    super[startFresh]();
    this.activatePieces(shot);
  }

  /** Called when a piece is removed, for layers that hold per-piece resources. */
  protected removePiece(piece: CameraPiece): void {
    this.pieces.delete(piece);
    this.extensions.delete(piece);
    this.noises.delete(piece);
    this.deferredStarts.delete(piece);
    this.end(piece);
    this.targetsReadBy?.[releaseTargets](this, piece);
    this.claim(piece, false);
    this._inputAxes = null;
    this.klipp?.requestFrame();
  }

  private addPiece(piece: CameraPiece): void {
    if (this.pieces.has(piece)) return;
    this.pieces.add(piece);
    this.claim(piece, true);
    let from = this.hasRaw ? undefined : this.initialState;
    if (piece === this._aim && from?.quaternion) from = { ...from, referenceUp: this.state.referenceUp };
    this.begin(piece, from && needsSnapshot(piece) ? structuredClone(from) : from);
    this._inputAxes = null;
    this.klipp?.requestFrame();
  }

  /** Points `piece` and its axes at this camera, or back at none unless another camera has taken them since. */
  private claim(piece: CameraPiece, added: boolean): void {
    setCamera(piece, this, added);
    for (const axis of Object.values(piece.inputAxes ?? {})) setCamera(axis, this, added);
  }

  private runExtensions(slot: ExtensionSlot, out: CameraState, dt: number): boolean {
    let stillInFlight = false;
    for (const extension of this.extensions) {
      if ((extension.applyAfter ?? 'aim') !== slot) continue;
      if (this.runEnabled(extension, out, dt)) stillInFlight = true;
    }
    return stillInFlight;
  }

  private runEnabled(piece: CameraPiece, out: CameraState, dt: number): boolean {
    if (piece.enabled === false) {
      this.end(piece);
      return false;
    }
    if (!this.running.has(piece)) {
      this.begin(piece, piece.pendingStart?.read() ?? this.deferredStarts.get(piece));
    }
    return piece.update(out, dt) === true;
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
  override update = (out: CameraState, dt: number): boolean => {
    // Keep `=== true` semantics: some pieces return a real boolean even when typed as void.
    let stillInFlight = false;
    if (this.hasRaw) cameraState.copy(out, this.raw);
    if (this.sceneUp && !this.initialState?.referenceUp) vec3.copy(out.referenceUp, this.sceneUp);
    copyOwn(this.rawOwn, out);
    // Only targets published this frame are usable by later pieces.
    out.hasTarget = false;
    out.hasLookAtTarget = false;
    quat.identity(out.rotationDampingBypass);
    out.shotQuality = 1;
    if (this.runExtensions('start', out, dt)) stillInFlight = true;
    if (this._body && this.runEnabled(this._body, out, dt)) stillInFlight = true;
    if (this.runExtensions('body', out, dt)) stillInFlight = true;
    if (this._aim && this.runEnabled(this._aim, out, dt)) stillInFlight = true;
    cameraState.copy(this.raw, out);
    this.hasRaw = true;
    copyOwn(this.raw, this.rawOwn);
    if (this.runExtensions('aim', out, dt)) stillInFlight = true;
    for (const noise of this.noises) {
      if (this.runEnabled(noise, out, dt)) stillInFlight = true;
    }
    if (this.runExtensions('finalize', out, dt)) stillInFlight = true;
    return stillInFlight;
  };
}
