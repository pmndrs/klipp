// Not exported from the package: what only cameras and the mixers they are in call on each other.

/** Connect a camera to a mixer, or disconnect it with `null`. Called again when the mixer's root changes. */
export const attachTo = Symbol('attachTo');
/** The mixer a camera is in. */
export const parent = Symbol('parent');
/** The group whose children a mixer holds, or `null` for `Klipp`. */
export const owner = Symbol('owner');
/** The `Klipp` at the top of a mixer's tree, or `null` while it is not in one. */
export const root = Symbol('root');
/** Re-attach every camera in a mixer, after its root changed. */
export const rootChanged = Symbol('rootChanged');
/** Register a raw state in a mixer's arbitration. Returns a function that unregisters it. */
export const register = Symbol('register');
export const setPriority = Symbol('setPriority');
export const setHints = Symbol('setHints');
/** Make a camera the active one of a mixer that leaves the choice to `setActive`. */
export const setActive = Symbol('setActive');
/** Call a listener at the end of every `Klipp.update`. Returns a function that stops. */
export const subscribeFrameEnd = Symbol('subscribeFrameEnd');
/** Call a listener whenever a `Klipp` turns `'disabled'` or back. Returns a function that stops. */
export const subscribeDisabled = Symbol('subscribeDisabled');
/** Advance a mixer's arbitration and blend, without running any camera. */
export const advance = Symbol('advance');
/** Warn when another camera in a mixer already has this camera's name. */
export const checkName = Symbol('checkName');
/** Run a mixer's cameras for one frame: the active one, and the others as their `standbyUpdate` says. */
export const runCameras = Symbol('runCameras');
/** Pass the viewport size, insets, projection and scene up on to a camera's pieces. */
export const prepare = Symbol('prepare');
/** The insets the shot of a `Klipp` has this frame, on their way to `insets` with `insetsDamping`. */
export const currentInsets = Symbol('currentInsets');
/** Run a camera's pieces for one frame. */
export const run = Symbol('run');
/** Skip a camera this frame, keeping the time for its next run. */
export const skip = Symbol('skip');
/** Keep a camera turned off in a mixer's shot until the blend away from it ends. Returns `false` when it can go now. */
export const leave = Symbol('leave');
/** Make a camera that was leaving a mixer's shot take part again. */
export const rejoin = Symbol('rejoin');
/** Tell a camera that was leaving that it is out of the shot, so it stops running. */
export const left = Symbol('left');
/** Start a camera, or every camera in a mixer, fresh on the next run, like a first activation. */
export const startFresh = Symbol('startFresh');
/** Whether a camera has run since it last started fresh, so its state holds a shot of its own. */
export const started = Symbol('started');
/** The cameras a mixer holds, taking part or not. */
export const members = Symbol('members');
/** Have the `Klipp` on top read the targets of a camera's pieces for this frame, where its integration does that. */
export const readTargets = Symbol('readTargets');
/** Have the `Klipp` let go of what it holds for one of a camera's pieces, or for all of them. */
export const releaseTargets = Symbol('releaseTargets');
/** Start a camera fresh from a shot, for `BlendHints.inheritPosition`. */
export const inherit = Symbol('inherit');
/** A mesh table's working data for the cast in progress. */
export const castScratch = Symbol('castScratch');
/** A tree over the boxes of a mesh table or of instances, kept while they stay as they are. */
export const boxIndex = Symbol('boxIndex');
/** What a triangle tree last worked out from the matrix placing it, kept while the matrix stays the same. */
export const placement = Symbol('placement');
