# Changelog

All notable changes to `@pmndrs/klipp` are listed here. Versions follow [semver](https://semver.org); while the version is `0.x`, minor releases can include breaking changes, and those are called out first.

## 0.21.0 - Unreleased

### ⚠️ Breaking Changes

- Import `lerpCameraState` from `@pmndrs/klipp` and call `lerpCameraState(out, a, b, t)` in place of `cameraState.lerp(out, a, b, t)`. Using `cameraState` alone no longer brings in blending code. ([#227](https://github.com/pmndrs/klipp/pull/227))
- The React groups `Aim`, `Body`, `Extension` and `Noise` are read-only ES module namespaces. To add your own components, copy the group first, for example `const MyBody = { ...Body, CustomFollow }`. ([#227](https://github.com/pmndrs/klipp/pull/227))
- `inputMapping.feedAxes` takes a list as its first argument, where it keeps the axes it holds between calls: `feedAxes(held, config, input, enabled)`. `inputMapping.release(held)` lets go of them. ([#224](https://github.com/pmndrs/klipp/pull/224))
- Pass the field and time to `impulseListener.update(out, params, field.state, field.clock())`. Remove `field` from `ImpulseListenerParams` and replace `impulses.now()` with `field.clock()` or your simulation time in seconds. The class and React APIs still accept `field`. ([#228](https://github.com/pmndrs/klipp/pull/228))
- Create obstacle state with `decollider.createState()`, `deoccluder.createState()` or `shotQualityEvaluator.createState()` if you previously built it by hand. Each state now owns the vectors it needs during obstacle queries. ([#228](https://github.com/pmndrs/klipp/pull/228))
- The axes in orbit, pan/tilt and lens state are plain data. Replace `state.pan.applyDelta(5)` with `inputAxis.applyDelta(state.pan, 5)` or use `aim.pan.applyDelta(5)` on the class. ([#229](https://github.com/pmndrs/klipp/pull/229))
- Replace `state.stateOf(name)` with `state.cameras.get(name)?.state`. Blend settings now live directly on `transition`. For a custom curve, pass it to `blend.tick(state, dt, cameras, up, curve)`. `BlendDriver` and `Klipp` do this for you. ([#229](https://github.com/pmndrs/klipp/pull/229))
- For custom impulse shapes, pass the same array of functions as the last argument to `impulses.generate`, `impulses.sample` and `impulseListener.update`. Events store the index or a built-in shape name. `ImpulseField` manages the array for you. ([#229](https://github.com/pmndrs/klipp/pull/229))
- Replace `basicMultiChannelPerlin.createState(seed, amplitudeGain)` with `basicMultiChannelPerlin.createState()` and pass `{ seed, amplitudeGain }` to `basicMultiChannelPerlin.createParams()`. The default seed is `0` for the core functions and random for the class and React component. The shared noise field changes the shake for existing seeds. ([#229](https://github.com/pmndrs/klipp/pull/229))
- The first `hold` of a `SequencerCamera` starts once the blend into the sequence has finished, so a sequence you blend into lasts longer by that blend. If you made the first `hold` longer to make up for it, shorten it. ([#234](https://github.com/pmndrs/klipp/pull/234))

### ✨ New Features

- [PixiJS 3D](https://pmndrs.github.io/klipp/docs/getting-started/pixijs-3d): `KlippPixi` from `@pmndrs/klipp/pixi` drives a `Camera3D`, and its `track()` turns a `Container3D` into a target for the core pieces. `MeshObstaclesPixi` casts against the scene's `Mesh3D`s. ([#231](https://github.com/pmndrs/klipp/pull/231))
- [Coding agents](https://pmndrs.github.io/klipp/docs/getting-started/ai-agents): the package ships a `klipp` skill, and its `AGENTS.md` says what every docs page is about. ([#232](https://github.com/pmndrs/klipp/pull/232), [#233](https://github.com/pmndrs/klipp/pull/233))

### ⚡ Performance

- Klipp depends on the stable [`math`](https://github.com/pmndrs/math) 0.2, so an app that uses it too bundles one copy. ([#232](https://github.com/pmndrs/klipp/pull/232))
- Vite and webpack can now drop unused functions and React components when you use `follow.createParams()` or `<Body.Follow />`. With esbuild, use named imports such as `import { Follow } from '@pmndrs/klipp/react'` to omit other components. ([#227](https://github.com/pmndrs/klipp/pull/227))

### 🐛 Bug Fixes

- Mesh tables and triangle trees keep their indexes and working data through `structuredClone()`, so casts work on the copy. ([#229](https://github.com/pmndrs/klipp/pull/229))
- Updating another camera inside an impulse shape, obstacle query or pan bounds reader no longer changes the first camera's shot. ([#228](https://github.com/pmndrs/klipp/pull/228))
- Editing a group's first cut or a `KlippThree` instance's initial shot no longer affects another instance. ([#228](https://github.com/pmndrs/klipp/pull/228))
- A new Body or Aim no longer starts with the targets of the one it replaces. Calling `update` on a `VirtualCamera` directly no longer accumulates noise. ([#226](https://github.com/pmndrs/klipp/pull/226))
- A removal callback only removes the piece it registered. Reattaching the same piece makes the old callback harmless. ([#226](https://github.com/pmndrs/klipp/pull/226))
- With `lockToTargetOnAssign`, inspecting an orbit before its first update no longer locks the target rotation early. ([#226](https://github.com/pmndrs/klipp/pull/226))
- A disabled `SplineDolly` with `SplineRoll` and a `splineOffset` stays in place instead of drifting away. ([#226](https://github.com/pmndrs/klipp/pull/226))
- An axis no longer stays held, without recentering or following `easeTo`, when its `InputController` gets another mapping or `target` during a drag. ([#224](https://github.com/pmndrs/klipp/pull/224))
- An `InputController` lets go only of the axes it holds itself, not those another controller or `held = true` in your code holds. ([#224](https://github.com/pmndrs/klipp/pull/224))
- A `ClearShot` that cuts between its children waits with the cut until the blend into or out of the group has finished, instead of making the shot jump. ([#235](https://github.com/pmndrs/klipp/pull/235))
- A `SequencerCamera` stays on its step during the blend away from it, instead of moving on and making the shot jump. ([#234](https://github.com/pmndrs/klipp/pull/234))
- The first `hold` of a `SequencerCamera` no longer includes time from before its shot appeared, like the wait off screen. With `standbyUpdate: 'never'`, a cut to the sequence could skip its first steps. ([#237](https://github.com/pmndrs/klipp/pull/237))
- A `SequencerCamera` or `ClearShot` inside another group starts over each time that group becomes the active camera, like it does on its own. ([#236](https://github.com/pmndrs/klipp/pull/236))
- A `SequencerCamera` warns in the console about a step whose `camera` names none of its active children. ([#234](https://github.com/pmndrs/klipp/pull/234))

## [0.20.1](https://github.com/pmndrs/klipp/releases/tag/v0.20.1) - 2026-12-15

### 🐛 Bug Fixes

- A blend whose target camera is removed while another one takes over in the same frame goes on at the speed it had, instead of stopping for a frame. That is what happens when a React component with a `key` mounts again for a new target. ([#221](https://github.com/pmndrs/klipp/pull/221))
- A blend from a camera that was removed can be cut short without the shot jumping to the camera it was heading to. ([#221](https://github.com/pmndrs/klipp/pull/221))
- `OrbitFollow` keeps its radius while it has no target, so a camera turned on again during the blend away from it goes on from where it was instead of jumping out. ([#221](https://github.com/pmndrs/klipp/pull/221))

## [0.20.0](https://github.com/pmndrs/klipp/releases/tag/v0.20.0) - 2026-12-14 - Line of Sight

This release keeps the camera clear of the scene: `Deoccluder`, `Decollider`, `ShotQualityEvaluator` and `ClearShot`, casting against your physics engine or the meshes of the scene. Blends also follow cameras that move and stay smooth when cut short.

### ⚠️ Breaking Changes

- `InputSystem.mouse` holds the buttons as `MouseButtons` bitmasks in `held`, `pressed` and `released`, in place of the `buttons` sets. ([#184](https://github.com/pmndrs/klipp/pull/184))
- `KlippControls` no longer takes `orbitStyle`, `orbits` and `splineCurvature` in `orbit`: it orbits on a sphere. ([#211](https://github.com/pmndrs/klipp/pull/211))
- `ImpulseField`'s `generate` and `sample`, `ImpulseListenerNoise`'s `update` and `impulseListener.update` no longer take `now`: impulses play by the field's `clock`. ([#213](https://github.com/pmndrs/klipp/pull/213))
- `TargetRegistry`, `TargetSlot`, `RegisteredTarget`, `KlippThree.targets`, the `targetSlot` of pieces, the `targetSlots` and `slotOf` of `TargetGroup` and the `targetSlots`, `targetAt` and `targetCount` of `SplineDollyLookAtTargetsAimThree` are no longer public. A custom piece reads its target with `readTargetPose`. ([#208](https://github.com/pmndrs/klipp/pull/208), [#212](https://github.com/pmndrs/klipp/pull/212))
- `blend.tick` takes a function that gives each camera's state by name, in place of `targetState`, and `BlendTransition` lists the cameras it blends from in `sources`, in place of `fromNames`, `fromWeights` and `fromCount`. ([#213](https://github.com/pmndrs/klipp/pull/213))
- `AngleContinuity` holds a `turn` as well: `{ delta: NaN, turn: [0, 0, 0, 1] }`. ([#213](https://github.com/pmndrs/klipp/pull/213))
- `RotationComposerState.damper` is a `Vector3DamperState`. ([#213](https://github.com/pmndrs/klipp/pull/213))
- `InputSystem.wheel` has `preventPageScrollX` and `preventPageScrollY` in place of `preventPageScroll`. ([#214](https://github.com/pmndrs/klipp/pull/214))

### ✨ New Features

- [`Deoccluder`](https://pmndrs.github.io/klipp/docs/extension/deoccluder) moves the camera in front of obstacles between it and its target. ([#186](https://github.com/pmndrs/klipp/pull/186))
- [`Decollider`](https://pmndrs.github.io/klipp/docs/extension/decollider) keeps the camera out of obstacles and above its `terrain`. ([#197](https://github.com/pmndrs/klipp/pull/197))
- [`ShotQualityEvaluator`](https://pmndrs.github.io/klipp/docs/extension/shot-quality-evaluator) rates the shot lower while the target is hidden or out of view, and higher near `optimalDistance`. ([#188](https://github.com/pmndrs/klipp/pull/188))
- [`ClearShot`](https://pmndrs.github.io/klipp/docs/groups/clear-shot) shows the child camera with the best `shotQuality`. ([#196](https://github.com/pmndrs/klipp/pull/196))
- [Obstacles](https://pmndrs.github.io/klipp/docs/advanced/obstacles): `klipp.obstacles`, or `<Klipp obstacles>`, is the collision world these pieces cast against. Wrap your physics engine, or use the meshes of the scene through `MeshObstaclesThree`, `<MeshObstacles>` in React or `MeshObstacles` in the core. `combineObstacles` joins several. ([#186](https://github.com/pmndrs/klipp/pull/186), [#191](https://github.com/pmndrs/klipp/pull/191), [#192](https://github.com/pmndrs/klipp/pull/192), [#198](https://github.com/pmndrs/klipp/pull/198))
- Extensions with `applyAfter: 'finalize'` run after the Noise. ([#188](https://github.com/pmndrs/klipp/pull/188))
- `enabled` on every Body, Aim, Extension and Noise turns it off while it keeps its place in the camera. ([#212](https://github.com/pmndrs/klipp/pull/212))
- [`Confiner`](https://pmndrs.github.io/klipp/docs/extension/confiner) and `panBounds` of `KlippControls` take an oriented box, `{ center, halfExtents, rotation }`, or a three.js `OBB`. ([#199](https://github.com/pmndrs/klipp/pull/199))
- A `Group` target, like a loaded model, is measured from all its meshes, so `GroupFraming`, `PositionComposer` and `RotationComposer` frame it without a `radius` or `size`. ([#211](https://github.com/pmndrs/klipp/pull/211))
- `<InputController>` and `<KlippControls>` listen on the Canvas `eventSource`, or on the element given as `domElement`. ([#208](https://github.com/pmndrs/klipp/pull/208))
- [`InputController`](https://pmndrs.github.io/klipp/docs/input/input-controller), `KlippControls` and `connectControls` map `wheelX`, for scrolling sideways, and `twist`, for a two-finger twist, onto an axis. The page keeps scrolling up and down over the canvas until `wheel` is mapped, and sideways until `wheelX` is. ([#212](https://github.com/pmndrs/klipp/pull/212), [#214](https://github.com/pmndrs/klipp/pull/214))
- `clock` on [`ImpulseField`](https://pmndrs.github.io/klipp/docs/impulse/introduction) is the time impulses play by, so they pause and slow down with your game. ([#213](https://github.com/pmndrs/klipp/pull/213))

### ⚡ Performance

- A camera frame in three.js takes about 7% less time, and mouse input 20-50% less. ([#184](https://github.com/pmndrs/klipp/pull/184))
- Targets are read only when a camera uses them, and pieces skip the damping and lookahead they don't use: `Follow` and `OrbitFollow` take about 30% less time, `KlippControls`, `PositionComposer` and `RotationComposer` 15-25%. ([#189](https://github.com/pmndrs/klipp/pull/189))
- Input axes and `SplineDollyLookAtTargets` allocate less memory every frame. ([#204](https://github.com/pmndrs/klipp/pull/204))

### 🐛 Bug Fixes

- A blend follows the camera it leaves until it ends, instead of starting from where that camera stood, so a blend between two cameras chasing a car keeps the car in view. So does a blend cut short, and one away from a camera turned off with `active`. ([#213](https://github.com/pmndrs/klipp/pull/213))
- Blends turn smoothly when cut short, between cameras looking at different subjects, and to or from a camera looking straight down. A blend has a `lookAtTarget` only when both cameras have one. ([#203](https://github.com/pmndrs/klipp/pull/203), [#213](https://github.com/pmndrs/klipp/pull/213))
- `RotationComposer` keeps the horizon level with the target off center and while it damps a turn, and so does `CameraOffset`. ([#213](https://github.com/pmndrs/klipp/pull/213))
- A component keeps the fields set through its `ref` when it renders again, until their props change. ([#215](https://github.com/pmndrs/klipp/pull/215))
- `maxSpeed` caps the camera's speed instead of each axis on its own, which let it move up to 1.7× faster on a diagonal. ([#212](https://github.com/pmndrs/klipp/pull/212))
- `PanTilt` aims exactly at a tilted target instead of a few degrees off. ([#212](https://github.com/pmndrs/klipp/pull/212))
- `PositionComposer` keeps `cameraDistance` while the target is in its dead zone, and places the target at `screenPosition` while it dollies. ([#211](https://github.com/pmndrs/klipp/pull/211))
- `GroupFraming` keeps the whole group in the frame with a `screenPosition`, and frames a model with its origin at its base around its geometry. ([#211](https://github.com/pmndrs/klipp/pull/211))
- A `SkinnedMesh` target is measured in its current pose. ([#211](https://github.com/pmndrs/klipp/pull/211))
- A blend ends when its `time` is up, also with a custom curve that stops short of 1. ([#202](https://github.com/pmndrs/klipp/pull/202))
- A `SequencerCamera` keeps its pace when it loops, and moves on with on-demand rendering. ([#196](https://github.com/pmndrs/klipp/pull/196), [#202](https://github.com/pmndrs/klipp/pull/202))
- In three.js, a target moved in a `registerUpdate` callback is followed in the same frame. ([#189](https://github.com/pmndrs/klipp/pull/189))
- With `frameloop="demand"`, blends and damping keep real time below 30 fps. ([#208](https://github.com/pmndrs/klipp/pull/208))
- No camera is on screen while its `Klipp` is `'disabled'`, so it takes no input until it is enabled. ([#211](https://github.com/pmndrs/klipp/pull/211))
- A drag ends when the controls stop, when the button is released outside the canvas and when the tab loses focus, and Safari on iOS no longer selects text during one. ([#206](https://github.com/pmndrs/klipp/pull/206))
- Ctrl + mouse wheel zooms at most 10% a notch instead of 2.7×. ([#206](https://github.com/pmndrs/klipp/pull/206))
- A pen, like Apple Pencil, drives the camera as a mouse. ([#211](https://github.com/pmndrs/klipp/pull/211))
- Vectors, quaternions and curves from another copy of three.js are read as such. ([#208](https://github.com/pmndrs/klipp/pull/208))

## [0.19.0](https://github.com/pmndrs/klipp/releases/tag/v0.19.0) - 2026-11-25 - Full Control

This release focuses on KlippControls: an endless dolly, pan locks, a turntable autoMove, events, stop() and more mouse and trackpad shortcuts. It also adds insets, so the shot stays clear of UI covering part of the canvas, a scene up for z-up scenes from Blender or CAD, banked spline paths and a zoom axis on Lens.

### ⚠️ Breaking Changes

- `sphericalPosition` and `cylindricalPosition` arc around the target of either camera. A camera without one, like a `HardLockToTarget` mount, now arcs around the other's instead of moving straight.
- `mixing.mix(out, state, params, cameras)` takes a `MixingState` from `mixing.createState()`.
- `spline.create`, `createSpline` and `toSpline` take `{ closed }` as options instead of a boolean.
- `debugZones.groupFramingPaddingBox(out, params, lens, distance)` takes the `GroupFraming` settings and the camera's lens.

### ✨ New Features

- [Scene up](https://pmndrs.github.io/klipp/docs/api/klipp#up): `up` on `Klipp` for `z`-up scenes from Blender or CAD. `KlippThree` and `<Klipp>` take it from the camera.
- [Insets](https://pmndrs.github.io/klipp/docs/api/klipp#insets): `klipp.setInsets` frames the shot in the part of the canvas not covered by UI, like a side panel or a drawer. In React, `<Klipp insets>`.
- [`KlippControls`](https://pmndrs.github.io/klipp/docs/controls/klipp-controls):
  - `infinityDolly` keeps zooming past the distance limits.
  - `panLock` pans along chosen axes only, like on the ground.
  - `stop()` stops every move.
  - [Events](https://pmndrs.github.io/klipp/docs/controls/klipp-controls#events): `controlStart`, `controlEnd`, `wake` and `rest`, in React through `<KlippControls.Events>`.
  - Zoom with the middle button or Ctrl-drag, pan with Shift- or Meta-drag.
- [`autoMove`](https://pmndrs.github.io/klipp/docs/input/input-axis#auto-move) on `InputAxis` moves an axis on its own after a while without input, like a turntable.
- [`modifiers`](https://pmndrs.github.io/klipp/docs/input/input-controller#modifier-keys) on `InputController` map mouse buttons differently while a key is held.
- [`zoom`](https://pmndrs.github.io/klipp/docs/extension/lens#zoom) axis on `Lens` magnifies the view with the wheel or a pinch, and `zoomAxis` on a drag turns the camera slower while zoomed in.
- [`SplineRoll`](https://pmndrs.github.io/klipp/docs/extension/spline-roll) banks a `SplineDolly` path like a roller coaster.
- [`SplineDolly`](https://pmndrs.github.io/klipp/docs/body/spline-dolly): `tension` sharpens the turns at knots, and `remaining()` tells how far the camera still has to go.
- [`BlendHints.inheritPosition`](https://pmndrs.github.io/klipp/docs/blending/introduction#blend-hints) starts a camera from the shot on screen.
- `recentering` and `autoMove` settings take only the fields you change.
- A piece that changes `referenceUp` changes it for one frame, like the lens.

### 🐛 Bug Fixes

- Spherical and cylindrical blends keep going the same way round the target as cameras turn, also in `MixingCamera`, and handle a camera right above or below it.
- An interrupted spherical or cylindrical blend keeps its arc when one camera has no target.
- `SplineDollyLookAtTargets` no longer swings to the other side when the camera passes a target.
- `KlippControls` starts at the right distance with a pan, comes to rest when the distance limits stop a damped zoom, and waits again to recenter after any input or move.

### What's Changed

- chore: update dev dependencies, Node 24 and version 0.19.0 by @kvvasuu in https://github.com/pmndrs/klipp/pull/155
- fix: keep the target of an interrupted blend for blend hints by @kvvasuu in https://github.com/pmndrs/klipp/pull/156
- feat: per-knot tension on spline paths by @kvvasuu in https://github.com/pmndrs/klipp/pull/157
- chore: move site to apps/react by @alvarosabu in https://github.com/pmndrs/klipp/pull/158
- fix(tres): update Klipp after scene logic, add a Vue playground by @alvarosabu in https://github.com/pmndrs/klipp/pull/159
- feat(apps): Littlest Tokyo landing by @kvvasuu in https://github.com/pmndrs/klipp/pull/160
- feat: add TresJS integration by @kvvasuu in https://github.com/pmndrs/klipp/pull/161
- fix: keep a spherical blend turning the same way round its target by @kvvasuu in https://github.com/pmndrs/klipp/pull/162
- fix: look at targets continuity by @kvvasuu in https://github.com/pmndrs/klipp/pull/163
- fix(apps): show cached showcase models again after switching scenes by @kvvasuu in https://github.com/pmndrs/klipp/pull/164
- fix: keep a spherical mix turning the same way round its target by @kvvasuu in https://github.com/pmndrs/klipp/pull/165
- feat: remaining distance on SplineDolly by @kvvasuu in https://github.com/pmndrs/klipp/pull/166
- feat: BlendHints.inheritPosition by @kvvasuu in https://github.com/pmndrs/klipp/pull/167
- feat: KlippControls events by @kvvasuu in https://github.com/pmndrs/klipp/pull/168
- chore(apps): remove the example placeholder and the ready flag by @kvvasuu in https://github.com/pmndrs/klipp/pull/169
- feat: infinityDolly on KlippControls by @kvvasuu in https://github.com/pmndrs/klipp/pull/170
- feat: SplineRoll extension by @kvvasuu in https://github.com/pmndrs/klipp/pull/171
- refactor(apps): tidy the Tokyo showcase by @kvvasuu in https://github.com/pmndrs/klipp/pull/172
- feat: zoom KlippControls with the middle button by @kvvasuu in https://github.com/pmndrs/klipp/pull/173
- feat: stop() on KlippControls by @kvvasuu in https://github.com/pmndrs/klipp/pull/174
- feat: autoMove on InputAxis by @kvvasuu in https://github.com/pmndrs/klipp/pull/175
- feat: modifier keys for mouse buttons by @kvvasuu in https://github.com/pmndrs/klipp/pull/176
- feat: panLock on KlippControls by @kvvasuu in https://github.com/pmndrs/klipp/pull/177
- fix!: arc blend hints around the target of either camera by @kvvasuu in https://github.com/pmndrs/klipp/pull/178
- feat: zoom axis on Lens by @kvvasuu in https://github.com/pmndrs/klipp/pull/179
- feat: scene up on Klipp by @kvvasuu in https://github.com/pmndrs/klipp/pull/180
- feat!: viewport insets by @kvvasuu in https://github.com/pmndrs/klipp/pull/181
- chore: tidy code and docs before 0.19.0 by @kvvasuu in https://github.com/pmndrs/klipp/pull/182

### New Contributors

- @alvarosabu made their first contribution in https://github.com/pmndrs/klipp/pull/158

**Full Changelog**: https://github.com/pmndrs/klipp/compare/v0.18.0...v0.19.0

## [0.18.0](https://github.com/pmndrs/klipp/releases/tag/v0.18.0) - 2026-11-15 - Take Control

### ⚠️ Breaking Changes

- The `camera-controls` integration is gone. Use `KlippControls` instead or integrate it by yourself.
- `useVirtualCamera()` returns a `VirtualCamera`, since `<KlippControls>` provides it too.
- `waitForBlend` is now `blendThreshold`, a share of the shot from `0` to `1`: `true` is `1`, `false` is `0`. `klipp.whileOnScreen(camera, start)` is now `camera.whileOnScreen(start)`.
- `OrbitFollowBody.setFromPosition`, `setFromRotation` and `PanTiltAim.setFromRotation` take `{ damping }` and jump there by default, instead of easing with the axes' damping. `PanTiltAim.setFromRotation` no longer takes `referenceUp`.

### ✨ New Features

- `KlippControls`: a camera you orbit, pan and zoom with the mouse or touch, around a target or the world origin. Zoom works in orthographic views too, panning keeps the point under the cursor in place, and `panBounds` keeps the center of the orbit inside a box or a sphere.
  `reset`, `moveTo`, `setLookAt`, `fit` and `fitPoints` move it from code; `fit` frames a box by its corners, a sphere by its outline, and in three.js an `Object3D` by its vertices.
  Extensions and Noise work on it like on any camera.
  In core, three.js (`KlippControlsThree`) and React (`<KlippControls>`), and `connectControls` from `@pmndrs/klipp/dom` hooks it up to a canvas in one call.
- On-demand rendering without manual `invalidate()`: `klipp.requestFrame()` and `klipp.subscribeFrameRequest(listener)` wake a loop that runs only on demand, and `<Klipp>` hooks them up to `frameloop="demand"`.
  Adding, removing or turning cameras on and off, their `priority`, pieces, `mode`, size and projection, methods like `fit` or `next`, axis changes through `setValue`, `applyDelta` or `reset`, `setFromPosition` and `setFromRotation`, and input from `connectControls` all ask for a frame. Impulses do too, through `impulseField.subscribeImpulses(listener)` and `<ImpulseListener>`.
- `InputAxis.easeTo(value, damping)` moves an axis on its own until input takes over, and `triggerRecentering()` recenters it right away, like a button that puts the camera behind the player. `PanTiltAim.lookAt(point, { damping })` turns the camera toward a point.
- The docs ship with the package as Markdown in `dist/docs/`, matching the installed version, with an `AGENTS.md` for coding agents.
  One line in a project's `CLAUDE.md` or `AGENTS.md` points the agent at it, see the AI agents page.
- `camera.whileOnScreen(start, { blendThreshold })` runs something while a camera has at least that share of the shot, as it blends in and as it blends out: player movement halfway through a long blend, a HUD, input.
  In React, `<VirtualCamera.WhileOnScreen>` with `onEnter`, `onLeave` and children, and `useWhileOnScreen`. `camera.screenWeight` gives the share itself, through groups and `MixingCamera` weights. It also works for a camera added later or moved to another group.
- `pointerLock` on `InputController`, `KlippControls` and `connectControls` locks the pointer while the camera takes input and releases it when it stops, locking again on a click after the browser refused or Escape released it. A refused `requestPointerLock` no longer throws.
- `lookAt: 'body'` on `HardLookAt` and `RotationComposer` looks at the point the Body tracks, so Body `damping` moves the camera without turning it. `forward(out, flatten)` on `OrbitFollowBody`, `PanTiltAim` and `KlippControls` gives the camera direction from the axes alone, for movement relative to the camera.

### 🐛 Bug Fixes

- The camera no longer jumps when the pointer lock starts or ends: browsers report the cursor warp around it as one large mouse movement, which input now drops.
- With `frameloop="demand"`, a blend that starts on a frame with no elapsed time keeps asking for frames instead of stopping halfway until the next pointer event.

### What's Changed

- chore: update version to 0.18.0 by @kvvasuu in https://github.com/pmndrs/klipp/pull/146
- Feat/klipp controls by @kvvasuu in https://github.com/pmndrs/klipp/pull/147
- Feat/request frame by @kvvasuu in https://github.com/pmndrs/klipp/pull/148
- chore(deps): bump source-map-js from 1.2.1 to 1.2.2 by @dependabot[bot] in https://github.com/pmndrs/klipp/pull/145
- feat: ease and recenter axes from code by @kvvasuu in https://github.com/pmndrs/klipp/pull/149
- Feat/agent docs by @kvvasuu in https://github.com/pmndrs/klipp/pull/150
- feat: aim at the Body's tracked point and forward direction from axes by @kvvasuu in https://github.com/pmndrs/klipp/pull/151
- feat: blendThreshold and camera.whileOnScreen by @kvvasuu in https://github.com/pmndrs/klipp/pull/152
- feat(dom): pointerLock while taking input by @kvvasuu in https://github.com/pmndrs/klipp/pull/153
- fix: keep requesting frames while a blend runs by @kvvasuu in https://github.com/pmndrs/klipp/pull/154

**Full Changelog**: https://github.com/pmndrs/klipp/compare/v0.17.0...v0.18.0

## [0.17.0](https://github.com/pmndrs/klipp/releases/tag/v0.17.0) - 2026-11-03 - On Rails

This release puts the camera on rails: `SplineDolly` moves it along a path, and `SplineDollyLookAtTargets` turns it as it goes.

### ⚠️ Breaking Changes

- `TargetGroup.memberSlots` is now `targetSlots`.

### ✨ New Features

- **[`SplineDolly`](https://pmndrs.github.io/klipp/docs/body/spline-dolly)** - moves the camera along a path, set by `position` or on its own with `automaticDolly`: at a fixed speed, over a set time, or level with a target.
- **[`SplineDollyLookAtTargets`](https://pmndrs.github.io/klipp/docs/aim/spline-dolly-look-at-targets)** - looks along the path, or turns from one target to the next as the camera passes them.
- **`spline`** in core - builds a path from knots, with `createSpline` and `SplineHelperThree` in three.js.
- **[Custom pieces](https://pmndrs.github.io/klipp/docs/advanced/custom-components)** can have `onActivated` and `cameraBody`.

```tsx
<VirtualCamera name="flyby" priority={10}>
  <Body.SplineDolly spline={track} automaticDolly={{ method: 'duration', from: 0, to: 1, duration: 6 }} />
  <Aim.SplineDollyLookAtTargets />
</VirtualCamera>
```

### What's Changed

- Chore/version 0.17.0 by @kvvasuu in https://github.com/pmndrs/klipp/pull/133
- Chore/site by @kvvasuu in https://github.com/pmndrs/klipp/pull/134
- docs: add a VHS camcorder showcase and a scene menu by @kvvasuu in https://github.com/pmndrs/klipp/pull/135
- chore: update labs to 0.11.0 by @kvvasuu in https://github.com/pmndrs/klipp/pull/136
- docs: replace example placeholders with a custom piece example by @kvvasuu in https://github.com/pmndrs/klipp/pull/137
- Feat/spline dolly by @kvvasuu in https://github.com/pmndrs/klipp/pull/138
- fix: read SplineDollyLookAtTargets targets through the target registry by @kvvasuu in https://github.com/pmndrs/klipp/pull/139
- fix: recognise a spline dolly by its shape in SplineDollyLookAtTargets by @kvvasuu in https://github.com/pmndrs/klipp/pull/140
- chore: update math to the latest canary by @kvvasuu in https://github.com/pmndrs/klipp/pull/141
- chore: update dependencies by @kvvasuu in https://github.com/pmndrs/klipp/pull/144

**Full Changelog**: https://github.com/pmndrs/klipp/compare/v0.16.0...v0.17.0

## [0.16.0](https://github.com/pmndrs/klipp/releases/tag/v0.16.0) - 2026-10-23 - Viewfinder

This release adds four extensions that fine-tune a shot: `CameraOffset`, `Recomposer`, `FollowZoom` and `Confiner`.

It also adds orthographic cameras: Klipp drives them like perspective ones, and every piece that frames on screen works with them.
And a `SequencerCamera` can now be stepped through like a slideshow.

### ✨ New Features

- **[`CameraOffset`](https://pmndrs.github.io/klipp/docs/extension/camera-offset)** - moves the camera in its own space after the Body and Aim, for off-center shots like an over-the-shoulder view.
- **[`Recomposer`](https://pmndrs.github.io/klipp/docs/extension/recomposer)** - turns, rolls and zooms the finished shot, on top of what the Body and Aim do.
- **[`FollowZoom`](https://pmndrs.github.io/klipp/docs/extension/follow-zoom)** - changes the field of view to keep a target the same size on screen, for a dolly zoom.
- **[`Confiner`](https://pmndrs.github.io/klipp/docs/extension/confiner)** - keeps the camera inside a box or a sphere.
- **[Orthographic cameras](https://pmndrs.github.io/klipp/docs/api/klipp#orthographic-cameras)** - `KlippThree` and `<Klipp>` drive an `OrthographicCamera` too. Each virtual camera has its own `orthographicSize`, set with `Lens` and blended like `fov`, and every piece that frames on screen works with it.
- **Navigation in [`SequencerCamera`](https://pmndrs.github.io/klipp/docs/groups/sequencer-camera)** - `next()`, `previous()` and `goTo(index)` jump to another step and `restart()` cuts back to the first one. `paused` keeps holding the current step.
- **`targetOffset` in [`PositionComposer`](https://pmndrs.github.io/klipp/docs/body/position-composer)** - frames a point offset from the target in its own space, like a head instead of the feet, the same way as in `RotationComposer`.
- **`applyAfter`** on an Extension picks when it runs: `'start'` before the Body, for the lens the Body and Aim frame with, or `'body'` right after the Body, for what depends on where the Body put the camera, like a limit on where it can go.

### 🐛 Bug Fixes

- Extensions and Noise no longer build up in a damped Body or Aim. With damping on `HardLockToTarget`, `PositionComposer` or `RotationComposer`, the shake from `BasicMultiChannelPerlin` and the kicks from `ImpulseListener` fed back into the damping on the next frame and grew many times over. They now stay the size you set.
- `RotationComposer` and `PositionComposer` frame with the field of view from `Lens` in the same frame, instead of the last frame's.
- Removing an Extension or Noise removes its effect: removing `Lens`, for example, takes the camera back to its own field of view instead of keeping the last one.
- Swapping the camera `KlippThree` or `<Klipp>` drives, for example with drei's `makeDefault`, gives the new camera the shot on the next frame. It used to wait until the shot changed, so a still shot never reached it.
- `PositionComposer`, `RotationComposer` and `GroupFraming` skip a frame whose lens has no view instead of breaking for good.
- `SequencerCamera` finishes the blend into a step with a `hold` of `0` before moving on. It used to jump to the next step every few frames, so the camera never reached any of them.

### What's Changed

- chore: update version to 0.16.0 by @kvvasuu in https://github.com/pmndrs/klipp/pull/126
- feat: CameraOffset, Recomposer, FollowZoom and Confiner extensions by @kvvasuu in https://github.com/pmndrs/klipp/pull/127
- Feat/position composer target offset by @kvvasuu in https://github.com/pmndrs/klipp/pull/128
- feat: support orthographic cameras by @kvvasuu in https://github.com/pmndrs/klipp/pull/129
- feat: add next, previous, goTo, restart and paused to SequencerCamera by @kvvasuu in https://github.com/pmndrs/klipp/pull/130
- feat: SequencerCamera navigation and a car showcase by @kvvasuu in https://github.com/pmndrs/klipp/pull/131
- docs: serve the showcase at the site root and the examples at /examples/ by @kvvasuu in https://github.com/pmndrs/klipp/pull/132

**Full Changelog**: https://github.com/pmndrs/klipp/compare/v0.15.0...v0.16.0

## [0.15.0](https://github.com/pmndrs/klipp/releases/tag/v0.15.0) - 2026-10-18 - Cutting Room

This release adds camera groups: `SequencerCamera` plays cameras one after another, and `MixingCamera` mixes them by weight.

It also makes the API consistent across core, three.js and React, so it breaks a lot of names - the table below maps each old one to the new one.

### ⚠️ Breaking Changes

- Core types are exported only from `@pmndrs/klipp`, not from `/three`, `/react` or `/dom`. `CameraControlsBodyThree` comes from `@pmndrs/klipp/three/camera-controls`.
- `<Aim.PanTilt>`: `damping`, `maxSpeed`, `recentering`, `panRange`, `tiltRange`, `panWrap`, `tiltWrap` move into `pan={{ ... }}` and `tilt={{ ... }}`.
- `maxSpeed` of `RotationComposer` and `RotateWithFollowTarget` is in degrees per second
- `bindingMode` is a string: `'lockToTarget'` instead of `BindingModes.lockToTarget`.
- `GroupFraming` takes `aspect` instead of `viewportWidth` / `viewportHeight`.
- `new GroupFramingExtension(members, { positionMode })` instead of a second argument.
- `readTargetPose(out, target, withRotation, slot?)` - `slot` is last and optional.
- `damping.dampVector3` and `damping.dampQuaternion` take `out` first.
- `prime` of `positionComposer`, `rotationComposer` and `rotateWithFollowTarget` takes only the state; `primeFrom()` takes no argument.
- `InputSourceMapping`, `InputAxisMapping` and `InputControllerConfig` take the axis type: `InputControllerConfig<string>`.

| Before                                                        | Now                                                                  |
| ------------------------------------------------------------- | -------------------------------------------------------------------- |
| `klipp.activeCameraId`, `liveCameraId`, `activeState`         | `activeCameraName`, `liveCameraName`, `activeCameraState`            |
| `klipp.subscribeActiveId`, `subscribeLiveId`                  | `subscribeActiveCamera`, `subscribeLiveCamera`                       |
| `klipp.setDefaultBlend(b)`, `setCustomBlends(b)`              | `klipp.defaultBlend = b`, `klipp.customBlends = b`                   |
| `blendFinished` event `{ liveId }`                            | `{ incoming }`                                                       |
| `klipp.blendTargetId`, `hasEverActivated`                     | `klipp.state.blend`                                                  |
| `klipp.addCamera(name, options)`                              | `klipp.add(new VirtualCamera(name, options))`                        |
| `KlippEvents`, `VirtualCameraEvents`                          | `<Klipp.Events>`, `<VirtualCamera.Events>`                           |
| `KlippEventsProps`, `VirtualCameraEventsProps`                | `CameraTransitionEventProps`                                         |
| `klippState.register(state, { id })`                          | `{ name }`                                                           |
| `klippState` `activeId`, `customBlendFromId`                  | `activeName`, `customBlendFromName`                                  |
| `klippState` events `activeIdChanged`, `liveIdChanged`        | `activeCameraChanged`, `liveCameraChanged`                           |
| `blend.targetId`, `BlendState.liveId`                         | `blend.targetName`, `liveName`                                       |
| `BlendDriver.liveId`, `blendTargetId`                         | `liveName`, `blendTargetName`                                        |
| `DEFAULT_BLEND`                                               | `klippState.createParams().defaultBlend`                             |
| `OrbitFollowAxisSettings`                                     | `InputAxisSettings`                                                  |
| `TargetGroupPositionMode`                                     | `GroupPositionMode`                                                  |
| `MouseButton`                                                 | `MouseButtons`                                                       |
| `InputSourceConfig`, `InputAxisSourceConfig`, `InputAxisPair` | `InputSourceMapping<string>`, `InputAxisMapping<string>`, `{ x, y }` |
| `ConsumedInput.touchRotateDelta` (radians)                    | `twistDelta` (degrees)                                               |
| `copyCameraStateFromCamera`, `applyCameraState`               | `readCameraState`, `writeCameraState`                                |
| `CameraControlsOptions`                                       | `CameraControlsThreeOptions`                                         |
| `perlinNoise`, `PerlinNoise*` types                           | `basicMultiChannelPerlin`, `BasicMultiChannelPerlin*`                |
| `panTilt.seed`                                                | `panTilt.setFromRotation`                                            |
| `Predictor.predictPositionDelta`                              | `predictDelta`                                                       |
| `ImpulseField.sampleAt`                                       | `sample`                                                             |
| `DebugZone.className`                                         | `kind`: `'deadZone'`, `'hardLimit'`, `'groupFraming'`                |
| `hasBlendHint(hints, flag)`                                   | `(hints & flag) !== 0`                                               |

Also removed from the exports: `isInputAxisOwner`, `isVector3Like`, `resolveVec3`, `resolveTargetSize`, `InputAxisOwnerContext` (use `<InputController target>`), `ImpulseClockSeconds` (a `number`).

### ✨ New Features

- **[Camera groups](https://pmndrs.github.io/klipp/docs/groups/introduction)** - one camera to klipp, made of child cameras:
  - `SequencerCamera` / `<SequencerCamera>` - shows its cameras one after another: `instructions` (`{ camera, hold, blend? }`), `loop`, `isFinished`.
  - `MixingCamera` / `<MixingCamera>` - mixes its cameras by `weights`.
- `klippState.create('manual')` with `klippState.setActive(state, name)` - pick the active camera yourself.
- `<Noise.ImpulseListener>`.
- `<VirtualCamera priority>` is optional, `0` by default.
- `<InputController target>` takes the axis owner itself, not only a ref.
- A drag can drive one axis: `axes: { x: 'pan' }`.
- Axis settings in class options: `new OrbitFollowBody(target, { radial: { damping: 0.15 } })`.
- `setFromPosition` / `setFromRotation` on `OrbitFollowBodyThree` and `PanTiltAimThree` take `Vector3` / `Quaternion`.
- `damping.start`, `damping.startVector3`, `impulseListener.update(out, params, now?)`.
- `PanTiltOptions`, `PositionComposerOptions`, `RotationComposerOptions`, `InputAxisOptions`.

### 🐛 Bug Fixes

- `OrbitFollow` with `recenteringTarget: 'trackingTarget'` recenters to `horizontal.center`, measured from behind the target (`0` behind, `180` in front).
- With `frameloop="demand"`, every Body, Aim, Extension and Noise component requests a frame when its props change or it unmounts.
- `HardLockToTarget` and `Lens` with damping ease in from `initialState` on the first activation.
- `PanTiltAim.setFromRotation` lands on the rotation while an axis is still easing, the short way around.
- `<Aim.PanTilt>` axes no longer share their default `range` and `recentering` objects.
- `TargetGroup.computeBounds` returns `-1` when no member resolves.

### What's Changed

- ci: publish canaries and tagged npm releases by @krispya in https://github.com/pmndrs/klipp/pull/121
- refactor!: API consistency review by @kvvasuu in https://github.com/pmndrs/klipp/pull/122
- Feat/groups by @kvvasuu in https://github.com/pmndrs/klipp/pull/123
- refactor!: name cameras by name in klippState and blend by @kvvasuu in https://github.com/pmndrs/klipp/pull/124
- refactor!: drop addCamera and duplicate exports by @kvvasuu in https://github.com/pmndrs/klipp/pull/125

**Full Changelog**: https://github.com/pmndrs/klipp/compare/v0.14.0...v0.15.0

## [0.14.0](https://github.com/pmndrs/klipp/releases/tag/v0.14.0) - 2026-10-16 - New Home

**klipp is now published as `@pmndrs/klipp`**

This release adds `OrbitFollow`, a Body the user orbits and zooms around a target, with wheel and pinch input to drive it. Cameras off screen now update in turns, so many cameras cost about as much as two.

### ⚠️ Breaking Changes

- **The package is now `@pmndrs/klipp`.** Install it in place of `@kvvasuu/klipp` and change the imports. The entry points stay the same: `@pmndrs/klipp/three`, `/react`, `/dom` and the `camera-controls` ones. `@kvvasuu/klipp` is deprecated and gets no more releases.
- **Core functions are grouped into namespaces** with short names: `createFollowParams` is now `follow.createParams`, `updateFollow` is `follow.update`, `createTargetPose` is `targetPose.create`, `createCameraState` is `cameraState.create`, `lerpCameraState` is `cameraState.lerp`, `tickKlipp` is `klippState.tick` and `composerDebugZones` is `debugZones.composer`. Classes, types, `BlendCurves`, `BlendHints` and `DEFAULT_BLEND` keep their names. [Building on the core](https://pmndrs.github.io/klipp/docs/getting-started/building-on-the-core) lists every namespace.
- **`InputAxisController` is now `InputControllerDom`**, and its `lastInput` is now `input`. `InputAxisControllerConfig` is now `InputControllerConfig`, and `feedInputAxes` is `inputMapping.feedAxes`. The `ref` of an `<InputController>` is an `InputControllerDom`.
- **`Sequencer`, `MixingCamera`, `StateDrivenCamera` and `ClearShot`** are left out of the exports, along with their functions, until they are finished and tested.
- **`BlendHints.screenSpaceAimWhenTargetsDiffer` and `BlendHints.inheritPosition` are removed.** They were never implemented.
- **Raw pinch input is one field** - `touchPinchDelta`, `gestureZoomDelta` and `wheelZoomDelta` in `ConsumedInput` are replaced by `pinchDelta`, the change in `ln(scale)`.
- **`follow.prime(state, position)`** no longer takes `params`.
- **`CameraState` has a `rotationDampingBypass` field.** A state built with `cameraState.create()` already has it, but one written out by hand needs it added.

### 🔄 Behavior Changes

- **Cameras off screen update in turns by default** (`standbyUpdate: 'roundRobin'`). An off screen camera's `state` is only as fresh as its last update, and its frustum helper moves in steps. Use `standbyUpdate: 'always'` for a camera whose `state` you read every frame.
- **`Follow`'s `damping` delays only the target's position.** The camera turns with the target right away, so a damped `Follow` behind a turning target moves differently than before. Set `rotationDamping` to delay the turn too.
- **The page keeps scrolling and pinch zooming over the canvas** until `wheel` or `pinch` is mapped.
- **Wheels that scroll by lines or pages report pixels**, so `input.wheelDeltaY` reads the same in every browser.

### ✨ New Features

- **`OrbitFollow`** - puts the camera on a sphere around the target, or on a surface through three rings with `orbitStyle: 'threeRing'`. Its `horizontal`, `vertical` and `radial` axes take the mouse, touch, the wheel and pinches, or values from your code. `setFromPosition` and `setFromRotation` ease the camera to a spot, and the `debug` prop draws the orbit. `OrbitFollowBody` on the core, `OrbitFollowBodyThree` and `OrbitFollowHelperThree` in three.js, `<Body.OrbitFollow>` in React.
- **Wheel and pinch input** - `wheel` and `pinch` in an input controller each drive one axis. A pinch feels the same with two fingers and on a trackpad.
- **`standbyUpdate`** - how a camera updates while another one is on screen: `'roundRobin'`, `'always'` or `'never'`. A camera that skipped frames catches up with the time it missed, so switching to it stays smooth.
- **`rotationDamping` on `Follow`** - seconds to turn with the target, for every `bindingMode` but `worldSpace`.
- **Damped Aims follow the Body's own turns** - an Aim with damping, like `RotationComposer`, follows the turns of an orbit right away, so the target stays in place on screen while the user drags. A custom Body reports its turn in `rotationDampingBypass` on the `CameraState`.
- **`axis.setValue(value)`** jumps an axis straight to a value, for a teleport or a reset. Recentering carries on.
- **`<InputController>` finds axes on the whole camera** - placed directly in a `<VirtualCamera>`, it drives axes by name from any of the camera's pieces. On the core, `camera.inputAxes` lists them.
- **`InputController` from `@pmndrs/klipp`** maps input onto axes without a DOM, for example to replay a recording. `InputControllerDom` from `@pmndrs/klipp/dom` builds on it.
- **Input configs list only the sources they use** - leave out the rest instead of setting them to `null`.

### 🐛 Bug Fixes

- **Looking straight up or down** with `HardLookAt` or `RotationComposer` keeps a valid, steady rotation.
- **`lockToTargetOnAssign`** captures the target's rotation again when the camera goes live or the mode is chosen, as well as when `target` is set.
- **On-demand rendering** wakes up for every input an input controller reads and on a `<Klipp mode>` change. It also keeps rendering while an axis eases or recenters.
- **Switching `mode` back to `'enabled'`** writes the shot again and takes the camera back, even when the shot didn't change.
- **A throwing event listener** no longer drops the events after it.
- **`GroupFraming` with a single point member** frames it when `padding` is set.
- **Disconnecting input** puts back the element's own `touch-action` and `user-select`, also with several controllers on one element.

### 📖 Documentation

- Docs and examples are at [pmndrs.github.io/klipp](https://pmndrs.github.io/klipp/docs/).
- New pages: OrbitFollow, and Input from data for steering a camera from your code, the network or a recording.
- `standbyUpdate` on the VirtualCamera page, and orbits on the Debugging page.
- New examples: OrbitFollow with recentering, three rings, a binding mode, a damped Aim and GroupFraming, wheel and pinch, raw input, touch and areas, input from data, and `standbyUpdate`.

### 🔧 Internal Changes

- Built with Vite, one file per source file, so `dist` and the package exports stay the same.
- Inactive cameras and those skipped by `standbyUpdate` skip their per-frame preparation. `RotationComposer`, Perlin noise and `PositionComposer` skip the work they don't use.
- Mouse, touch, wheel and Safari gesture input are separate sources behind `InputSystem`.
- Benchmarks are their own package, including whole `KlippThree` frames with up to 50 cameras.
- Golden trajectory tests for `Follow` and `OrbitFollow`.

### What's Changed

- chore: stop a release whose tag doesn't match package.json by @kvvasuu in https://github.com/pmndrs/klipp/pull/105
- Chore/move to pmndrs by @kvvasuu in https://github.com/pmndrs/klipp/pull/106
- chore: point the docs, examples and repo links at pmndrs by @kvvasuu in https://github.com/pmndrs/klipp/pull/107
- Let cameras off screen update in turns by @kvvasuu in https://github.com/pmndrs/klipp/pull/108
- Prepare only the cameras that update this frame by @kvvasuu in https://github.com/pmndrs/klipp/pull/109
- perf: skip work pieces do not use by @kvvasuu in https://github.com/pmndrs/klipp/pull/110
- refactor: group core functions into namespaces by @kvvasuu in https://github.com/pmndrs/klipp/pull/111
- build: bundle with Vite by @kvvasuu in https://github.com/pmndrs/klipp/pull/112
- Sort imports with prettier by @kvvasuu in https://github.com/pmndrs/klipp/pull/114
- Split benches into their own package by @kvvasuu in https://github.com/pmndrs/klipp/pull/115
- Fix/core edge cases by @kvvasuu in https://github.com/pmndrs/klipp/pull/116
- feat: data-oriented input sources by @kvvasuu in https://github.com/pmndrs/klipp/pull/118
- Feat/orbit follow by @kvvasuu in https://github.com/pmndrs/klipp/pull/119
- chore: rename package to @pmndrs/klipp by @krispya in https://github.com/pmndrs/klipp/pull/120

**Full Changelog**: https://github.com/pmndrs/klipp/compare/v0.13.0...v0.14.0

## [0.13.0](https://github.com/pmndrs/klipp/releases/tag/v0.13.0) - 2026-10-02 - One Core

klipp is now a complete camera system in the core, with integrations as thin layers on top: three.js and React Three Fiber today, with more to come, like TresJS. `Klipp` runs the cameras, picks the winner and blends with any renderer. `KlippThree` from `@kvvasuu/klipp/three` drives a three.js camera, and `<Klipp>` is built on it.

### ⚠️ Breaking Changes

- **three.js classes end in `Three`** - `FollowBody`, `HardLockToTargetBody`, `PositionComposerBody`, `HardLookAtAim`, `RotateWithFollowTargetAim`, `RotationComposerAim`, `PanTiltAim`, `GroupFramingExtension` and `CameraControlsBody` from `@kvvasuu/klipp/three` are now `FollowBodyThree`, `HardLockToTargetBodyThree` and so on. This also changes the types of React refs: `useRef<FollowBody>` is now `useRef<FollowBodyThree>`.
- **`KlippCore` is now `Klipp`**, and `KlippCoreOptions` is now `KlippOptions`.
- **`Klipp`** - `registerCamera`, `updatePriority`, `updateHints` and `tick` are replaced by `addCamera(name, options)`, the camera's own `priority` and `hints`, and `update(dt)` with `shot`.
- **`VirtualCameraController` is now `VirtualCamera`.**
- **`useKlipp()` returns the `KlippThree`** instead of `{ core, registerUpdate, initialCameraState, targets }`: `useKlipp().core.isBlending` is now `useKlipp().isBlending`.
- **`useVirtualCamera()` returns the camera** instead of `{ controller, state, initialState }`. A `<VirtualCamera>`'s `ref` is that same `VirtualCameraThree`.
- **Custom pieces** - `registerBody(update)` and `registerAim(update)` are replaced by `camera.body = { update }` and `camera.aim = { update }`, or `setBody` and `setAim`. `registerExtension` and `registerNoise` are replaced by `addExtension({ update })` and `addNoise({ update })`. Every method except the setters returns a function that removes the piece.
- **Types removed** - `KlippContextValue`, `VirtualCameraContextValue` and `VirtualCameraSlots`.

### 🔄 Behavior Changes

- **`BlendCurves.easeIn` and `easeOut` are swapped**, to match `cubicIn` and `cubicOut` from `math`. "In" is now a gentle departure, as in CSS. Your code compiles as before, but these blends move the other way: swap the two names to keep the old motion.
- **`createGroupMember()` starts with `resolved: true`**, so a new member counts right away. Set it to `false` to skip one.

### ✨ New Features

- **`Klipp` runs everything** - virtual cameras, priority, blending and the frame loop. Call `klipp.update(dt)` and put `klipp.shot` on your camera, or override `write` to update it only when the shot changes.
- **Every piece is a core class** - `FollowBody`, `HardLookAtAim`, `PositionComposerBody`, `GroupFramingExtension` and the rest take a `TargetPose` you keep up to date. To read your engine's objects directly, extend one and override `readTarget`.
- **three.js classes end in `Three`** - `KlippThree` drives a `PerspectiveCamera`, and `VirtualCameraThree`, `FollowBodyThree` and the other pieces read `Object3D` targets. Their options take a `Vector3`, a tuple or a number wherever a setting is a vector.
- **`klipp.whileOnScreen(camera, start)`** connects input only while its camera is on screen, outside React.
- **`CameraFrustumHelperThree`** draws a virtual camera's frustum in three.js.
- **Settings factories** - `createFollowParams`, `createLensParams` and the rest give every piece's defaults.
- **Debug zones in the core** - `composerDebugZones` and `groupFramingPaddingBox`, for drawing zones with `DebugOverlay` without React.
- **Duplicate camera names** now log a warning.

### 🐛 Bug Fixes

- **Reactivating a camera whose target isn't available yet** no longer eases in from the old shot once the target appears. `HardLockToTarget` and `GroupFraming` reset on activation like `Follow`, and the composers wait for the target.

### 📖 Documentation

- Every page shows the core and each integration in tabs. The tab you pick is remembered across pages.
- Your first camera is one step-by-step guide per integration.
- Building on the core covers your own integration and the data and functions underneath.
- Shorter pages and README, without repeated explanations.

### 🔧 Internal Changes

- three.js and React keep only what is theirs: target reads, camera writes, props and hooks.
- Core tests run without three.js, and tests are typechecked in CI.
- Leaner test suite, with one test per behavior.

### What's Changed

- test: core tests without three.js by @kvvasuu in https://github.com/kvvasuu/klipp/pull/90
- refactor: express the recoil impulse as an inverted smoothstep by @kvvasuu in https://github.com/kvvasuu/klipp/pull/91
- Test/cleanup by @kvvasuu in https://github.com/kvvasuu/klipp/pull/92
- Refactor/params defaults by @kvvasuu in https://github.com/kvvasuu/klipp/pull/93
- Fix/hardening by @kvvasuu in https://github.com/kvvasuu/klipp/pull/94
- test: seed the impulse shake so it never samples exactly zero by @kvvasuu in https://github.com/kvvasuu/klipp/pull/96
- Refactor/klipp class by @kvvasuu in https://github.com/kvvasuu/klipp/pull/97
- Docs/core react by @kvvasuu in https://github.com/kvvasuu/klipp/pull/98
- Docs/tabs by @kvvasuu in https://github.com/kvvasuu/klipp/pull/99
- Feat/three vector options by @kvvasuu in https://github.com/kvvasuu/klipp/pull/100
- Feat/layer helpers by @kvvasuu in https://github.com/kvvasuu/klipp/pull/101
- Refactor/three suffix by @kvvasuu in https://github.com/kvvasuu/klipp/pull/102
- docs: sync the integration tabs across pages by @kvvasuu in https://github.com/kvvasuu/klipp/pull/103
- docs: create the target in every core example by @kvvasuu in https://github.com/kvvasuu/klipp/pull/104

**Full Changelog**: https://github.com/kvvasuu/klipp/compare/v0.12.0...v0.13.0

## [0.12.0](https://github.com/pmndrs/klipp/releases/tag/v0.12.0) - 2026-09-30 - Under the Hood

A rewrite of the engine. The core now runs on [`math`](https://github.com/pmndrs/math) as plain data and functions, with no three.js or React. The React components and their props work as before.

### ⚠️ Breaking Changes

- **three.js classes moved to `@kvvasuu/klipp/three`** - `FollowBody`, `HardLookAtAim` and the other Bodies/Aims, `applyCameraState`, `copyCameraStateFromCamera`, `resolveTarget*`, `Vector3Damper` and `QuaternionDamper`. `@kvvasuu/klipp/camera-controls` is now `@kvvasuu/klipp/three/camera-controls`.
- **Vectors are arrays** - `CameraState` and class fields like `offset` use `[x, y, z]` and `[x, y, z, w]` instead of `Vector3` and `Quaternion`. Props still accept both.
- **`BlendCurves.hardIn` / `hardOut` renamed** to `cubicIn` / `cubicOut`, matching `math`.

### 🔄 Behavior Changes

- **Damping uses `math`'s exact spring.** Motion is slightly different from 0.11 (about 1% of a typical move), most noticeably after large jumps.

### ✨ New Features

- **Framework-agnostic core** - `@kvvasuu/klipp` has no dependencies beyond `math`. Every Body, Aim, Extension and Noise is also available as a function (`updateFollow`, `updateHardLookAt`, ...), so klipp works with any engine, an ECS or your own loop.
- **One entry point per layer** - `@kvvasuu/klipp` (core), `/three`, `/react` and `/dom`. `three` is now an optional peer dependency too, needed only by `/three` and `/react`.
- **Each target is read once per frame**, however many cameras and pieces use it.
- **`DebugOverlay`** in `/dom` draws composer and framing zones without React.
- **Runs in Node without a bundler** - the build is now valid ESM.

### 🐛 Bug Fixes

- **`ImpulseField` no longer grows without bound** - expired impulses are now also dropped on `generate`, not only while a listener samples the field.

### 🔧 Internal Changes

- No per-frame allocations in the camera loop.
- Simpler docs and example scenes; the examples cap the canvas DPR at 1.5.
- Layer boundaries enforced by lint.
- Golden trajectory tests guard camera motion frame by frame.
- TypeScript 7, Vitest 5, three 0.186.

### What's Changed

- Docs/rewrite by @kvvasuu in https://github.com/kvvasuu/klipp/pull/56
- Chore/examples cleanup by @kvvasuu in https://github.com/kvvasuu/klipp/pull/57
- Perf/allocation audit by @kvvasuu in https://github.com/kvvasuu/klipp/pull/58
- Chore/migration safety net by @kvvasuu in https://github.com/kvvasuu/klipp/pull/59
- Revert "Chore/migration safety net" by @kvvasuu in https://github.com/kvvasuu/klipp/pull/60
- Refactor/layers by @kvvasuu in https://github.com/kvvasuu/klipp/pull/72
- Refactor/body modules by @kvvasuu in https://github.com/kvvasuu/klipp/pull/73
- refactor: RotateWithFollowTarget and PanTilt on math-only core functions by @kvvasuu in https://github.com/kvvasuu/klipp/pull/74
- refactor: RotationComposer on math-only core functions by @kvvasuu in https://github.com/kvvasuu/klipp/pull/76
- refactor: Lens and GroupFraming on math-only core functions by @kvvasuu in https://github.com/kvvasuu/klipp/pull/77
- Refactor/noise modules by @kvvasuu in https://github.com/kvvasuu/klipp/pull/79
- Refactor/aim modules by @kvvasuu in https://github.com/kvvasuu/klipp/pull/80
- refactor: camera arbitration and blending as state plus functions by @kvvasuu in https://github.com/kvvasuu/klipp/pull/81
- refactor: camera groups as state plus functions by @kvvasuu in https://github.com/kvvasuu/klipp/pull/82
- refactor: input axes and input mapping as data plus functions by @kvvasuu in https://github.com/kvvasuu/klipp/pull/84
- Chore/math canary by @kvvasuu in https://github.com/kvvasuu/klipp/pull/85
- Refactor/math damping by @kvvasuu in https://github.com/kvvasuu/klipp/pull/86
- Refactor/blend curves math by @kvvasuu in https://github.com/kvvasuu/klipp/pull/87
- Chore/migration docs by @kvvasuu in https://github.com/kvvasuu/klipp/pull/88
- Chore/bump dev deps by @kvvasuu in https://github.com/kvvasuu/klipp/pull/89

**Full Changelog**: https://github.com/kvvasuu/klipp/compare/v0.11.0...v0.12.0

## [0.11.0](https://github.com/pmndrs/klipp/releases/tag/v0.11.0) - 2026-09-23 - Look Around

Introducing the **Input System** and the first element based on it - the **PanTilt** aim.

### ⚠️ Breaking Changes

- **`useVirtualCameraSlots()`/`useVirtualCameraState()` merged into one `useVirtualCamera()`** - returns `{ controller, state, initialState }` instead of two separate hooks. `controller` replaces the old `VirtualCameraSlots` return value; `initialState` (the raw prop, not the already-seeded `CameraState`) is newly reachable this way.
- **`useKlippCore()` replaced by `useKlipp()`** - returns `{ core, registerUpdate, initialCameraState }` instead of just the core directly; grab it via `useKlipp().core`.

### ✨ New Features

- **`InputSystem` / `InputAxis` / `InputAxisController` / `<InputController>`** - a full input layer for building your own drag/scroll/touch-driven camera controls. `InputSystem` collects raw pointer/wheel/touch/Pointer Lock deltas per element; `InputAxis` shapes a single value (gain, clamp, wrap, damping, idle recentering); `InputAxisController`/`<InputController>` map mouse buttons and touch counts onto named axes on any Body/Aim/Extension that exposes them.
- **`Aim.PanTilt`** - mouse/touch look-around (yaw/pitch) built on the new input layer, with an optional rotating reference frame, `wrap`/`range` limits, and idle recentering back to center.
- **`maxSpeed` on every `damping` prop** (Body/Aim/Extension) and on `BlendDefinition`'s damping blend - caps how fast damping can close a gap, independent of the time constant itself.

### 🐛 Bug Fixes

- **`Follow`/`PositionComposer`/`RotationComposer`/`RotateWithFollowTarget` now actually respect `initialState`** - their dampers used to snap straight to the first real target on activation, silently discarding the seeded starting pose. They now ease from it instead.

### 🔧 Internal Changes

- Prettier + a `lint-staged` pre-commit hook + a `prettier --check` step in CI.
- Hooks/contexts split out of `VirtualCamera.tsx`/`Klipp.tsx`/`InputController.tsx` into their own files, for React Fast Refresh compliance.
- `VirtualCameraEventsProps`/`KlippEventsProps` deduplicated into one shared type.
- Public docs stripped of leftover internal implementation detail.
- Simplified and cleaned comments.

### What's Changed

- feat: add BlendCurves example scene by @kvvasuu in https://github.com/kvvasuu/klipp/pull/44
- feat: add BlendHints example scene by @kvvasuu in https://github.com/kvvasuu/klipp/pull/45
- Feat/examples blend damping custom by @kvvasuu in https://github.com/kvvasuu/klipp/pull/46
- Feat/max speed by @kvvasuu in https://github.com/kvvasuu/klipp/pull/47
- fix: PanTilt seeds pan/tilt from initialState.quaternion via new useVirtualCamera hook by @kvvasuu in https://github.com/kvvasuu/klipp/pull/48
- fix: InputAxis recentering waits for release, not just no-delta, and fixes wait: 0 by @kvvasuu in https://github.com/kvvasuu/klipp/pull/49
- Feat/pan tilt by @kvvasuu in https://github.com/kvvasuu/klipp/pull/50
- Feat/input system by @kvvasuu in https://github.com/kvvasuu/klipp/pull/51
- fix: Follow/PositionComposer/RotationComposer/RotateWithFollowTarget prime their dampers from initialState by @kvvasuu in https://github.com/kvvasuu/klipp/pull/52
- Chore/prettier lint staged ci by @kvvasuu in https://github.com/kvvasuu/klipp/pull/53
- Chore/public api and docs cleanup by @kvvasuu in https://github.com/kvvasuu/klipp/pull/54
- Chore/comments cleanup by @kvvasuu in https://github.com/kvvasuu/klipp/pull/55

**Full Changelog**: https://github.com/kvvasuu/klipp/compare/v0.10.0...v0.11.0

## [0.10.0](https://github.com/pmndrs/klipp/releases/tag/v0.10.0) - 2026-09-16 - Recoil

### ⚠️ Breaking Changes

- **`ImpulseManager` renamed to `ImpulseField`** - same registry of world-space impulse events, new name.
- **`Noise.ImpulseListener` is now just `ImpulseListener`, imported directly** - it's still mechanically a Noise-slot filler, but no longer presented as a Noise variant, since it's its own concept.
- **`attackTime`/`sustainTime`/`decayTime` replaced by `shape` + `duration`** - `generate()` now takes a `shape: ImpulseShape` (`(t) => number`) instead of three separate linear-ramp times. Named presets live on `ImpulseShapes.recoil`/`bump`/`explosion`/`rumble`, or pass your own function.
- **`ImpulseField.sampleAt()` takes `gain` as a parameter and returns the felt strength**, not a `Vector3`

### ✨ New Features

- **`ImpulseListener` gains `shake`** - an optional secondary rattle, position and rotation, composing a `BasicMultiChannelPerlinNoise` whose `amplitudeGain` automatically follows the impulse's current strength every frame. The kick itself stays position-only; `shake` is how an explosion or rumble also pitches the camera.
- **`ImpulseListener` gains `cameraSpace`** - rotates the sampled kick by the camera's current orientation, so the same `direction` always kicks the same way relative to where the camera is looking (weapon recoil, a landing thump), instead of a fixed world-space vector.

### 🔧 Internal Changes

- New performance benchmarks for `ImpulseField.sampleAt` (1/10/50 concurrent events) and `ImpulseListenerNoise.update` (kick alone vs. with `shake`/`cameraSpace`, isolated).
- `docs/impulse/` is now its own top-level docs category instead of nested under `docs/noise/`.

### What's Changed

- feat: add PositionComposer example scenes by @kvvasuu in https://github.com/kvvasuu/klipp/pull/41
- feat: add RotationComposer example scenes by @kvvasuu in https://github.com/kvvasuu/klipp/pull/42
- Feat/impulse by @kvvasuu in https://github.com/kvvasuu/klipp/pull/43

**Full Changelog**: https://github.com/kvvasuu/klipp/compare/v0.9.0...v0.10.0

## [0.9.0](https://github.com/pmndrs/klipp/releases/tag/v0.9.0) - 2026-09-13 - Ensemble

### ✨ New Features

- **`GroupFraming` gains `fitMode`, `minDistance`/`maxDistance`, and `framingMode`** - `fitMode: 'ceiling'` (default, unchanged) only dollies back, never closer than Body/Aim already placed the camera; `'rigid'` always sits exactly at the fit distance, dollying in as the group shrinks too. `minDistance`/`maxDistance` clamp the fit distance this extension computes. `framingMode` (`'horizontal'` / `'vertical'` / `'horizontalAndVertical'`) lets the fit ignore one screen axis entirely, for framing that only cares about one dimension.

### 🐛 Bug Fixes

- **`GroupFraming` now fits sphere/box members per-axis, not an isotropic bound** - it used to treat a member's offset from the group center as a single, direction-agnostic length, so an offset mostly along the WIDER screen axis was penalized as if it could be along the narrower one, dollying the camera much farther back than actually needed. Fixed with the exact per-axis frustum-plane distance against the camera's current up/right/forward.
- **`GroupFraming`'s debug padding box now matches that same per-axis math** - it used to project a flat point (`tan`) instead of the sphere the fit actually solves for (`sin`), so the drawn box sat noticeably farther out than where members actually needed to stay.

### 🔧 Internal Changes

- New regression tests for the per-axis fit and for `fitMode`/`minDistance`/`maxDistance`/`framingMode`.

### What's Changed

- Fix/group framing anisotropic fit by @kvvasuu in https://github.com/kvvasuu/klipp/pull/39
- Feat/examples group framing by @kvvasuu in https://github.com/kvvasuu/klipp/pull/40

**Full Changelog**: https://github.com/kvvasuu/klipp/compare/v0.8.1...v0.9.0

## [0.8.1](https://github.com/pmndrs/klipp/releases/tag/v0.8.1) - 2026-09-12 - Steadicam

### ✨ New Features

- **`CameraState.referenceUp`** - a shared "up" hint a Body can hand to a paired Aim, instead of every rotation-building Aim defaulting to a hardcoded world-up. `Follow` writes it, rotated the same way as its own offset (so it reflects whatever the current `bindingMode` derived), and `HardLookAt`/`RotationComposer` read it when building their look-at rotation. Body still never touches rotation and Aim still never touches position - `referenceUp` is just a value passed between them, interpolated during blends like every other `CameraState` field.

### 🐛 Bug Fixes

- **`HardLockToTargetBody` no longer pops on a retarget mid-blend** - it published `out.target` as the raw, undamped target position while `out.position` was the damped one still catching up. `BlendHints.cylindricalPosition`/`sphericalPosition` derive an orbit offset from `position - target`, so retargeting mid-catch-up made that offset jump instantly, popping any blend that read it. Fixed by publishing `out.target` as an exact copy of the (already damped) `out.position` - `HardLockToTargetBody` has no persistent offset by definition, so this is always correct.
- **`FollowBody` had the same bug, fixed the same way in spirit** - `Follow` has a real, persistent, non-zero offset though, so `out.target` is now derived algebraically from the damped position minus the rotated offset, keeping the offset `BlendHints` read always exactly what's configured, regardless of damping lag.

### 📖 Documentation

- **New interactive [examples site](https://kvvasuu.github.io/klipp/examples/)** - collection of live demos, each with a Leva control panel and a "spectator" inset watching the primary camera from outside.
  Only a handful of pieces are covered so far - more scenes land incrementally.

### 🔧 Internal Changes

- `math` bumped from a canary prerelease to the first stable `^0.1.0` release.
- New regression tests for both fixes above, each confirmed to fail against the pre-fix code before the fix landed.

### What's Changed

- feat: propagate roll to a paired Aim via CameraState.referenceUp by @kvvasuu in https://github.com/kvvasuu/klipp/pull/36
- Fix/hard lock to target blend hint pop by @kvvasuu in https://github.com/kvvasuu/klipp/pull/37
- Feat/examples site by @kvvasuu in https://github.com/kvvasuu/klipp/pull/38

**Full Changelog**: https://github.com/kvvasuu/klipp/compare/v0.8.0...v0.8.1

## [0.8.0](https://github.com/pmndrs/klipp/releases/tag/v0.8.0) - 2026-09-10 - Dispatch

### ⚠️ Breaking Changes

- **`react` peer bumped to `>=19.2.0`** (from `^19.0`) - the event system below uses `useEffectEvent`, stable only from React 19.2 onward. Only affects the `@kvvasuu/klipp/react` entry point; the framework-agnostic `@kvvasuu/klipp` engine has no React dependency at all, so this doesn't touch it.

### ✨ New Features

- **Camera Events** - `KlippCore` now extends three's `EventDispatcher`, dispatching `activated`/`deactivated`/`blendCreated`/`blendFinished`/`cut` for every arbitration and blend transition it drives. `VirtualCameraController` extends `EventDispatcher` too, re-dispatching only the events one specific camera takes part in - `activated` when it's incoming, `deactivated` when it's outgoing, `blendCreated`/`cut` on either side, `blendFinished` when it's the one that just settled live. Two ways to listen to either: `<Klipp.Events>`/`<VirtualCamera.Events>` as callback props, or a `ref` on `<VirtualCamera>` for `addEventListener` straight on the underlying `VirtualCameraController`.

### 🐛 Bug Fixes

- **`CameraControls` no longer reconnects on every unrelated re-render** - its `on*` event props (`onControlStart`/`onUpdate`/etc.) used to sit in the connect effect's dependency array, so a fresh inline callback from any parent re-render tore down and rebuilt the whole `camera-controls` connection, occasionally dropping an in-progress drag. Now handled via `useEffectEvent`, so only an actual change in target/domElement/arbitration reconnects.

### 🔧 Internal Changes

- Hardened `KlippCore.tick()`'s event dispatch against reentrancy - a listener that synchronously calls `registerCamera`/`updatePriority` can no longer corrupt a later event's payload within the same tick.
- New tests: `KlippCore`, `VirtualCameraController`, `VirtualCamera`, and `CameraControls` all get coverage for the new events and the two fixes above.
- Docs: a new Events page under Advanced, covering both listening paths, all five events, and the `ref` alternative.

### What's Changed

- Feat/camera events by @kvvasuu in https://github.com/kvvasuu/klipp/pull/35

**Full Changelog**: https://github.com/kvvasuu/klipp/compare/v0.7.0...v0.8.0

## [0.7.0](https://github.com/pmndrs/klipp/releases/tag/v0.7.0) - 2026-09-09 - Momentum

### ✨ New Features

- **`PositionComposer`/`RotationComposer` get Lookahead** - `lookaheadTime`/`lookaheadSmoothing`/`lookaheadIgnoreY` extrapolate the target's tracked position ahead by its own recent velocity, so the camera can lead a fast-moving target instead of always composing around where it currently is. Built on a new `Predictor` primitive (`src/damping/Predictor.ts`) that smooths the velocity estimate asymmetrically - reacting faster while the target is slowing down than while it's speeding up, so a sudden stop doesn't leave a stale, overshooting prediction and a sudden burst of speed doesn't yank the point forward instantly.
- **Debug overlay gets a crosshair** - `PositionComposer`/`RotationComposer`'s `debug` prop now also draws a full-viewport line through `screenPosition`, a fixed reference point that makes it much easier to see a target drift off it (especially useful alongside Lookahead).
- **Debug overlay is stylable via CSS** - `klipp-debug-deadzone`/`klipp-debug-hardlimit`/`klipp-debug-groupframing`/`klipp-debug-crosshair` are now ordinary CSS classes with sensible defaults, overridable from your own stylesheet instead of being fixed colors.

### 🐛 Bug Fixes

- **Debug overlay now follows arbitration, not the blend** - it appears the instant its `<VirtualCamera>` wins and disappears the instant it loses, instead of waiting for an in-progress blend to finish either way.
- **`PositionComposer`/`RotationComposer` dead zone: residual damper velocity now eases to a stop** instead of freezing in place outright, or - if the target then reverses direction - briefly continuing in the old direction before correcting.

### 🔧 Internal Changes

- New benchmarks comparing `PositionComposer`/`RotationComposer` with and without Lookahead enabled.
- Docs: Lookahead sections on `PositionComposer`/`RotationComposer`, a `Predictor` section under Damping, and a rewritten Debug Zones page covering the crosshair and CSS styling.

### What's Changed

- Feat/lookahead by @kvvasuu in https://github.com/kvvasuu/klipp/pull/34

**Full Changelog**: https://github.com/kvvasuu/klipp/compare/v0.6.0...v0.7.0

## [0.6.0](https://github.com/pmndrs/klipp/releases/tag/v0.6.0) - 2026-09-08 - Continuity

### ✨ New Features

- **`PositionComposer` gets `depthDeadZone`** - the dolly stage now has its own tolerance, in world units along the camera's forward axis, independent of the existing screen-space `deadZone`. `damping` now also eases the dolly stage (previously always instant regardless of the prop), not just the lateral one.
- **`CameraControls` gets `makeDefault`** - registers the instance as r3f's `state.controls` while it's actually the live one listening for input (same gating as `waitForBlend`), restoring whatever was there before once it stops - mirrors drei's own `makeDefault` on `OrbitControls`/`CameraControls`, so other tools reading `state.controls` (e.g. `<GizmoHelper>`) pick it up like any other implementation.
- **Full documentation site**, hosted alongside the example on GitHub Pages (built with `@pmndrs/docs`) - Getting Started, Body, Aim, Noise, Extension, CameraControls, Blending, Debugging, and Advanced sections. `README.md` simplified to a short pitch linking out to it instead of duplicating the reference docs.

### 🐛 Bug Fixes

- **Breaking: `deadZone`/`hardLimit` are now a half-width**, matching `screenPosition`'s own unit (`0` = center, `1` = frame edge) - previously `[1, 1]` only covered half the screen, requiring `[2, 2]` for full coverage. Halve any existing `deadZone`/`hardLimit` values on `PositionComposer`/`RotationComposer`.
- `BasicMultiChannelPerlin`: noise phase is now accumulated per-channel instead of scaling total elapsed time by the current frequency - changing `positionFrequency`/`rotationFrequency` at runtime (e.g. damping it based on player speed) no longer causes a chaotic jump proportional to how long the scene has already been running, nor a smaller-than-configured amplitude once it settles.

### 🔧 Internal Changes

- Updated `math` to `1.0.0-canary-5e895055-20260907`.
- Removed the legacy `CapstoneScene` demo and the unused `showcase` package.
- `CameraControls` moved to its own top-level docs nav section instead of a bare "Root" entry.

### What's Changed

- feat: add docs site, deploy alongside example on GitHub Pages by @kvvasuu in https://github.com/kvvasuu/klipp/pull/20
- Feat/docs site by @kvvasuu in https://github.com/kvvasuu/klipp/pull/21
- fix: deadZone/hardLimit are now a half-width, matching screenPosition's unit by @kvvasuu in https://github.com/kvvasuu/klipp/pull/22
- chore: remove CapstoneScene demo and the showcase package by @kvvasuu in https://github.com/kvvasuu/klipp/pull/23
- docs: give CameraControls its own nav folder by @kvvasuu in https://github.com/kvvasuu/klipp/pull/24
- Fix/ref writable props survive rerenders by @kvvasuu in https://github.com/kvvasuu/klipp/pull/25
- Revert "fix: keep ref-driven Body/Aim/Noise/Extension fields from being reset by unrelated re-renders" by @kvvasuu in https://github.com/kvvasuu/klipp/pull/26
- Feat/position composer depth dead zone and damping by @kvvasuu in https://github.com/kvvasuu/klipp/pull/27
- chore: update math to 1.0.0-canary-5e895055-20260907 by @kvvasuu in https://github.com/kvvasuu/klipp/pull/28
- feat: add makeDefault to CameraControls, mirroring drei's state.controls registration by @kvvasuu in https://github.com/kvvasuu/klipp/pull/29

**Full Changelog**: https://github.com/kvvasuu/klipp/compare/v0.5.0...v0.6.0

## [0.5.0](https://github.com/pmndrs/klipp/releases/tag/v0.5.0) - 2026-09-06 - Focus Pull

### ✨ New Features

- **New `Extension.Lens`** - overrides `fov`/`near`/`far` after Body/Aim/Noise, each independently damped (`fovDamping`/`nearDamping`/`farDamping`). Nothing else in klipp's pipeline claims these fields, so without it an external `useFrame` mutating `camera.fov` directly would get silently overwritten by klipp's own driver every frame. Settable via prop (`fov={x}`) or `ref` (`lensRef.current.fov = x`) for per-frame mutation without forcing a React re-render.
- **`RotationComposer` gets `radius`/`size`**, mirroring `PositionComposer` - `deadZone`/`hardLimit` now react to the target's nearest screen-space edge instead of just its center point, converted from the target's world-space half-extent at its actual, changing distance from the camera.
- **Target size auto-detection extended to `Line`/`Points`** (previously only `Mesh`), plus a new **`recalculateSize()`** method on `PositionComposerBody`/`RotationComposerAim`/`GroupFramingExtension` - forces a fresh bounding-box measurement on the next `update()` for a target that deforms occasionally (a `SkinnedMesh` bone animation, a mutated `BufferGeometry`), without paying an ongoing per-frame cost.
- **`debug` prop on `PositionComposer`/`RotationComposer`/`GroupFraming`** - draws `deadZone`/`hardLimit`/`padding` as bordered, dimmed overlay boxes directly over the canvas. Vvisible only while that `VirtualCamera` is actually the one on screen.

### 🐛 Bug Fixes

- `BlendHints.cylindricalPosition`/`sphericalPosition`: fixed a visible arc/overshoot mid-blend whenever one side's target-relative radius is exactly zero (e.g. `HardLockToTarget` with `damping<=0` snapping straight onto its target) - the fake zero angle `atan2` reports in that case no longer sweeps the real angle toward it.
- `CameraControls`: fixed an "unwind" bug where, after several free-mode rotations, reacquiring a target spun the camera backward through all the accumulated turns before settling - azimuth is now normalized right before `setTarget()`.

### 🔧 Internal Changes

- Replaced hand-rolled `clamp`/`deltaAngle`/`degreesToRadians` with `math`'s own equivalents.
- Extracted `resolveTargetHalfExtents` in `Target.ts`, shared by `PositionComposerBody` and `RotationComposerAim`'s `radius`/`size` math instead of duplicated logic.
- Renamed `src/framing/` to `src/extension/`, matching Body/Aim/Noise's existing per-slot folder convention - no public import paths changed.

### What's Changed

- Fix/blend arc and camera controls unwind by @kvvasuu in https://github.com/kvvasuu/klipp/pull/13
- refactor: use math's clamp/deltaAngle/degreesToRadians by @kvvasuu in https://github.com/kvvasuu/klipp/pull/14
- Feat/rotation composer target extent by @kvvasuu in https://github.com/kvvasuu/klipp/pull/16
- Feat/recalculate size on demand by @kvvasuu in https://github.com/kvvasuu/klipp/pull/17
- feat: add debug prop to PositionComposer/RotationComposer/GroupFraming by @kvvasuu in https://github.com/kvvasuu/klipp/pull/18
- Feat/extension lens by @kvvasuu in https://github.com/kvvasuu/klipp/pull/19

**Full Changelog**: https://github.com/kvvasuu/klipp/compare/v0.4.0...v0.5.0

## [0.4.0](https://github.com/pmndrs/klipp/releases/tag/v0.4.0) - 2026-09-05 - Know Your Angle

### ⚠️ Breaking Changes

- **`OrbitalControls` renamed to `CameraControls`** - component, body class (`OrbitalControlsBody` → `CameraControlsBody`), and subpath import (`@kvvasuu/klipp/react/body/orbital-controls` → `@kvvasuu/klipp/react/camera-controls`) all changed.
- **`GroupFraming`'s `centerOffsetX`/`centerOffsetY` replaced by `screenPosition: [number, number]`** - the old props took raw, resolution-dependent screen pixels, the only place in the library not using the normalized `0 = center, ±1 = edge` convention already shared by `PositionComposer`/`RotationComposer`.
- **`CameraState.viewOffsetX`/`viewOffsetY` merged into `viewOffset: [number, number]`**, now normalized like `screenPosition` instead of raw pixels - only affects code reading/writing `CameraState` directly (a custom `Body`/`Aim`/`Noise`/`Extension`, or the vanilla entry point).

### ✨ New Features

- **`<VirtualCamera initialState>`** - seeds a camera's starting pose (position, rotation, lens, targets) once, at mount, before any `Body`/`Aim` ever runs. A fresh runtime activation otherwise inherits the real r3f camera's pristine state.
- **`PositionComposer` gets `radius`/`size`** - `deadZone`/`hardLimit` now react to the target's nearest screen-space edge (rotation-aware, auto-detected from a `Mesh`) instead of just its center point, so a large target no longer visually leaves the zone before its center does.
- **`CameraControls` gets `initialPosition`** (a real starting position, applied once at construction) **and drei-style prop passthrough** onto the underlying `camera-controls` instance.

### 🐛 Bug Fixes

- `CameraControls`: the pointer now re-locks on reconnect if it was still OS-level locked - previously, losing and regaining priority mid-`lockPointer()` left mouse look dead forever.
- `CameraControls`: now publishes `hasLookAtTarget`/`lookAtTarget`, so blending into/out of a locked camera uses proper look-at-driven rotation instead of a plain slerp, and respects `justActivated` on reactivation instead of jumping by a stale delta.
- `TargetGroup`'s auto-detected member size now accounts for the target's world scale - a scaled-up `Mesh` target previously reported its unscaled local size to `GroupFraming`, letting it clip.
- `GroupFraming`'s `screenPosition[0]` was inverted - a positive value shifted the framed target toward the LEFT of the frame instead of the right, backwards from `PositionComposer`/`RotationComposer`'s own convention.

### 🔧 Internal Changes

- Lowered the `three` peer dependency floor from `>=0.185.0` to `>=0.156.0`, matching what `@react-three/fiber` itself already requires - nothing in klipp needs anything newer.
- Extracted `resolveTargetSize`/`resolveTargetObject3D` into `src/resolve/Target.ts`, shared by `TargetGroup` and `PositionComposer`'s new `radius`/`size` instead of duplicated logic.

### What's Changed

- feat: rename OrbitalControls to CameraControls, round out the adapter by @kvvasuu in https://github.com/kvvasuu/klipp/pull/5
- Fix/camera controls blend hints and reactivation by @kvvasuu in https://github.com/kvvasuu/klipp/pull/6
- Fix/group framing screen position and scale by @kvvasuu in https://github.com/kvvasuu/klipp/pull/7
- Feat/virtual camera initial state by @kvvasuu in https://github.com/kvvasuu/klipp/pull/8
- feat: give PositionComposer's deadZone/hardLimit a target radius/size by @kvvasuu in https://github.com/kvvasuu/klipp/pull/9
- fix: negate viewOffset's X when converting to/from real camera.setViewOffset pixels by @kvvasuu in https://github.com/kvvasuu/klipp/pull/11
- chore: prepare 0.4.0 release (bump version, lower three peer floor) by @kvvasuu in https://github.com/kvvasuu/klipp/pull/12

**Full Changelog**: https://github.com/kvvasuu/klipp/compare/v0.3.0...v0.4.0

## [0.3.0](https://github.com/pmndrs/klipp/releases/tag/v0.3.0) - 2026-09-05

### ✨ New Features

**`BlendHints`** - per-camera flags shaping how a blend interpolates, set via `<VirtualCamera hints={...}>`:

- **`sphericalPosition`** / **`cylindricalPosition`** - arcs the camera's position around its Body's tracking target at an interpolated radius, instead of cutting straight through it. `cylindricalPosition` lerps height linearly; `sphericalPosition` folds it into the arc's own radius/polar angle instead.
- **`ignoreTarget`** - opts out of the otherwise-unconditional look-at-driven rotation, falling back to a plain slerp between the two cameras' own rotations.

### 🐛 Bug Fixes

- A damped `RotationComposer`'s published look-at target could lag its own rotation for a single frame during a retarget - either direction or (separately) distance alone - reading as a camera-wide pop mid-blend.
- `RotationComposer`'s damper could bank an activation snap it never spent, then teleport instead of easing on the camera's next real retarget.
- `BlendHints` combined from both sides of a transition could stay stale for one extra transition after a live camera's own hints changed (e.g. toggling a hint while that camera was already live, before its next blend).

### 🔧 Internal Changes

- Removed `BlendHints.freezeWhenBlendingOut` - klipp already always blends from a frozen snapshot of the outgoing camera, never its live state, so the flag would never have done anything.

### What's Changed

- Feat/blend hints by @kvvasuu in https://github.com/kvvasuu/klipp/pull/4

**Full Changelog**: https://github.com/kvvasuu/klipp/compare/v0.2.1...v0.3.0

## [0.2.1](https://github.com/pmndrs/klipp/releases/tag/v0.2.1) - 2026-09-03

### 🐛 Bug Fixes

- Camera rotation now tracks a blending Look At target throughout the ENTIRE blend, not just at its start/end - fixes visible rotation jumps when blending between cameras with different look-at targets.
- An Aim's own extra rotation (e.g. `RotationComposer`'s damping/deadZone offset) is now preserved through a blend instead of being discarded and popping back the instant the blend commits.

### 🔧 Internal Changes

- Renamed the `maath` dependency to `math` (renamed upstream by its maintainers).
- Bumped `@pmndrs/labs` (benchmark tooling) to 0.9.0.

### What's Changed

- Fix/blend rotation tracks lookat target by @kvvasuu in https://github.com/kvvasuu/klipp/pull/2

**Full Changelog**: https://github.com/kvvasuu/klipp/compare/v0.2.0...v0.2.1

## [0.2.0](https://github.com/pmndrs/klipp/releases/tag/v0.2.0) - 2026-08-31

### ✨ New Features

**Damping-based blends** - `{ damping: seconds }` as an alternative to `{ curve, time }` on `defaultBlend`/`customBlends`

- Same critically-damped spring as Body/Aim's own `damping` - asymptotically approaches the target instead of finishing at a fixed pace, so the arrival never reads as a visible stop.

- **`CameraFrustumHelper`** - debug visualization of a `<VirtualCamera>`'s own frustum, with a per-instance `color` and an option to hide it while live.

- `defaultBlend`/`customBlends` on `<Klipp>` are now reactive - editing either takes effect on the next blend, no remount needed.

### 🐛 Bug Fixes

- Camera properties configured before `<Klipp>` mounts (e.g. `<Canvas camera={{ fov: 75 }}>`) no longer get silently overwritten by generic defaults.
- Camera position/rotation no longer carries over between sibling `<Klipp>` scenes sharing one camera.
- Custom Blends with a `from` no longer silently fall back to `defaultBlend` when the outgoing camera unregisters before the new one registers (the `active`-prop toggle pattern).

### 🔧 Internal Changes

- Split into separate entry points: `@kvvasuu/klipp` (vanilla, framework-agnostic) and `@kvvasuu/klipp/react` (React bindings) - `example/` now includes a `vanilla-example` demonstrating usage without React.

**Full Changelog**: https://github.com/kvvasuu/klipp/compare/v0.1.1...v0.2.0

## [0.1.0](https://github.com/pmndrs/klipp/releases/tag/v0.1.0) - 2026-08-31

Declarative virtual camera library for [React Three Fiber](https://github.com/pmndrs/react-three-fiber), inspired by Unity Cinemachine.

Camera code in an R3F scene usually ends up as a pile of `useFrame` callbacks doing manual lerps, look-ats, and ad-hoc shake. Klipp replaces that with declarative, composable pieces instead.

### ✨ New Features

#### 🎥 Body & Aim - independent by design

- A camera's **position** (`Body`) and **rotation** (`Aim`) are computed by two completely separate pieces - follow one target with one damping curve while looking at a totally different one.
- `Body`: `HardLockToTarget` (instant), `Follow` (damped, with `BindingModes` controlling how the offset rotates with the target), `PositionComposer` (keeps the target at a chosen screen position/size instead of a fixed world offset).
- `Aim`: `HardLookAt` (instant), `RotateWithFollowTarget` (rigidly matches the target's own rotation, "glued" child-like framing), `RotationComposer` (keeps the look-at target at a chosen screen position with a dead zone + damping).

#### 🎬 Multi-camera blending

- Any number of `<VirtualCamera>`s can coexist under one `<Klipp>` - `KlippCore` arbitrates by `priority` and cross-fades into the winner automatically on every switch, including mid-blend interruption (the outgoing camera stays live until its blend actually finishes).
- Custom blend curves and durations, globally or per specific from→to camera pair (Custom Blends).
- Four additional strategies on the same blend engine, for when arbitration needs more than "highest priority wins": `Sequencer` (timed playlist, with per-step hold/blend), `MixingCamera` (continuous N-way weighted cross-fade, caller-driven), `StateDrivenCamera` (candidates keyed to an external state machine), `ClearShot` (picks the best-scoring candidate via a pluggable `ShotQualityEvaluator`).

#### 🌊 Noise & Impulse

- `Noise` stacks additive shake on top of whatever Body/Aim already computed - `BasicMultiChannelPerlin` gives independent amplitude/frequency per axis, in camera-local space.
- `Impulse` is event-driven, one-shot reactions (explosions, impacts) that any number of `<VirtualCamera>`s can react to independently, on a shared clock decoupled from any single camera's own `dt` - `ImpulseManager.generate()` fires an event, `ImpulseListenerNoise`/`ImpulseListener` sample its envelope with their own falloff/radius.

#### 🖼️ GroupFraming

- Keeps a group of targets (`TargetGroup`, weighted, point/sphere/box members) in frame as a **distance ceiling** - dollies the camera back only as far as needed, never closer than Body/Aim already placed it.

#### 🕹️ OrbitalControls

- Optional adapter around [`camera-controls`](https://github.com/yomotsu/camera-controls) for user-driven orbiting - the one deliberate exception to the Body/Aim split, since orbit input is inherently coupled position+rotation.

### ⚡ Performance

- Zero-allocation core: every per-frame path (`update`, blending, damping) reuses scratch objects instead of allocating, safe to run every frame without generating garbage.
- SmoothDamp-style damping (`Damper`, `Vector3Damper`, `QuaternionDamper`) shared across Body/Aim/GroupFraming wherever a value needs to catch up smoothly instead of snapping.

### 📖 Documentation

See the [README](https://github.com/kvvasuu/klipp#readme) for a quickstart,

**Full Changelog**: https://github.com/kvvasuu/klipp/commits/v0.1.0
