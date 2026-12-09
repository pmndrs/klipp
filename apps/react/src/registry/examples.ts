import { HardLookAt } from '../scenes/aim/HardLookAt';
import { PanTilt } from '../scenes/aim/PanTilt';
import { PanTiltRecentering } from '../scenes/aim/PanTiltRecentering';
import { PanTiltReferenceFrame } from '../scenes/aim/PanTiltReferenceFrame';
import { PanTiltRestrictedLook } from '../scenes/aim/PanTiltRestrictedLook';
import { RotateWithFollowTarget } from '../scenes/aim/RotateWithFollowTarget';
import { RotationComposer } from '../scenes/aim/RotationComposer';
import { RotationComposerLookahead } from '../scenes/aim/RotationComposerLookahead';
import { RotationComposerTargetOffset } from '../scenes/aim/RotationComposerTargetOffset';
import { BlendCurves } from '../scenes/blending/BlendCurves';
import { BlendCurvesDamping } from '../scenes/blending/BlendCurvesDamping';
import { BlendHints } from '../scenes/blending/BlendHints';
import { BlendHintsInheritPosition } from '../scenes/blending/BlendHintsInheritPosition';
import { CustomBlends } from '../scenes/blending/CustomBlends';
import { Follow } from '../scenes/body/Follow';
import { HardLockToTarget } from '../scenes/body/HardLockToTarget';
import { OrbitFollow } from '../scenes/body/OrbitFollow';
import { OrbitFollowBindingMode } from '../scenes/body/OrbitFollowBindingMode';
import { OrbitFollowDampedAim } from '../scenes/body/OrbitFollowDampedAim';
import { OrbitFollowGroupFraming } from '../scenes/body/OrbitFollowGroupFraming';
import { OrbitFollowRecentering } from '../scenes/body/OrbitFollowRecentering';
import { OrbitFollowThreeRing } from '../scenes/body/OrbitFollowThreeRing';
import { PositionComposer } from '../scenes/body/PositionComposer';
import { PositionComposerDolly } from '../scenes/body/PositionComposerDolly';
import { PositionComposerLookahead } from '../scenes/body/PositionComposerLookahead';
import { PositionComposerTargetOffset } from '../scenes/body/PositionComposerTargetOffset';
import { SplineDolly } from '../scenes/body/SplineDolly';
import { SplineDollyLookAtTargets } from '../scenes/body/SplineDollyLookAtTargets';
import { SplineDollyRail } from '../scenes/body/SplineDollyRail';
import { SplineDollyScroll } from '../scenes/body/SplineDollyScroll';
import { SplineDollySequence } from '../scenes/body/SplineDollySequence';
import { PointerDrift } from '../scenes/custom-pieces/PointerDrift';
import { CameraOffset } from '../scenes/extension/CameraOffset';
import { CameraOffsetPreserveComposition } from '../scenes/extension/CameraOffsetPreserveComposition';
import { Confiner } from '../scenes/extension/Confiner';
import { Decollider } from '../scenes/extension/Decollider';
import { Deoccluder } from '../scenes/extension/Deoccluder';
import { FollowZoom } from '../scenes/extension/FollowZoom';
import { GroupFraming } from '../scenes/extension/GroupFraming';
import { Lens } from '../scenes/extension/Lens';
import { Recomposer } from '../scenes/extension/Recomposer';
import { ShotQualityEvaluator } from '../scenes/extension/ShotQualityEvaluator';
import { SplineRoll } from '../scenes/extension/SplineRoll';
import { ClearShot } from '../scenes/groups/ClearShot';
import { MixingCamera } from '../scenes/groups/MixingCamera';
import { MixingCameraSpeed } from '../scenes/groups/MixingCameraSpeed';
import { SequencerCamera } from '../scenes/groups/SequencerCamera';
import { SequencerCameraCutscene } from '../scenes/groups/SequencerCameraCutscene';
import { Impulse } from '../scenes/impulse/Impulse';
import { InputFromData } from '../scenes/input/InputFromData';
import { InputRawInput } from '../scenes/input/InputRawInput';
import { InputTouchAndAreas } from '../scenes/input/InputTouchAndAreas';
import { InputWheelAndPinch } from '../scenes/input/InputWheelAndPinch';
import { KlippControls } from '../scenes/klipp-controls/KlippControls';
import { KlippControlsBlending } from '../scenes/klipp-controls/KlippControlsBlending';
import { Insets } from '../scenes/klipp/Insets';
import { BasicMultiChannelPerlin } from '../scenes/noise/BasicMultiChannelPerlin';
import { StandbyUpdate } from '../scenes/virtual-camera/StandbyUpdate';

import type { ExampleCategory } from './types';

export const categories: ExampleCategory[] = [
  {
    slug: 'body',
    title: 'Body',
    examples: [
      {
        slug: 'hard-lock-to-target',
        title: 'HardLockToTarget',
        Scene: HardLockToTarget,
        description:
          'The camera sits exactly on the blue ball as it orbits. Raise `damping` and watch it lag behind in the spectator view. Turn on `lookAtSubject` to add an Aim that looks at the red shape.',
      },
      {
        slug: 'follow',
        title: 'Follow',
        Scene: Follow,
        description:
          'The camera follows a plane at a fixed `offset`. `bindingMode` changes how the offset turns with the plane: with `lockToTarget` the camera rolls with every bank, with `lockToTargetWithWorldUp` it stays level.',
        spectatorPosition: [0, 14, 18],
        spectatorTarget: [0, 3, 0],
      },
      {
        slug: 'orbit-follow',
        title: 'OrbitFollow',
        group: 'orbit-follow',
        Scene: OrbitFollow,
        description:
          'Drag to move the camera around the shape, scroll or pinch to zoom. The orange circle and blue arc show where dragging takes the camera. Turn on `lockPointer` and click to orbit with the mouse alone, Escape to let go, and `autoMove` to turn the camera around the shape after a second without input.',
        spectatorPosition: [12, 10, 14],
        spectatorTarget: [0, 1.5, 0],
      },
      {
        slug: 'orbit-follow-binding-mode',
        title: 'OrbitFollow: Binding Mode',
        group: 'orbit-follow',
        Scene: OrbitFollowBindingMode,
        description:
          '`bindingMode` decides whether the orbit turns with the plane: with `lockToTargetWithWorldUp` the camera stays behind it, with `worldSpace` it keeps its heading. With `damping` the camera lags behind the plane, but dragging around the orbit is never delayed.',
        spectatorPosition: [0, 14, 18],
        spectatorTarget: [0, 3, 0],
      },
      {
        slug: 'orbit-follow-three-ring',
        title: 'OrbitFollow: Three Rings',
        group: 'orbit-follow',
        Scene: OrbitFollowThreeRing,
        description:
          'With `orbitStyle: threeRing` the camera moves on a surface through three rings instead of a sphere. Change the rings and `splineCurvature`, and drag up and down to follow the blue curve.',
        spectatorPosition: [14, 10, 14],
        spectatorTarget: [0, 2, 0],
      },
      {
        slug: 'orbit-follow-recentering',
        title: 'OrbitFollow: Recentering',
        group: 'orbit-follow',
        Scene: OrbitFollowRecentering,
        description:
          'Drag and let go. After `wait` seconds the camera eases back: behind the plane with `recenteringTarget: trackingTarget`, or to the axis center with `axisCenter`. `recenter now` calls `triggerRecentering()` on the axes, also with recentering turned off.',
        spectatorPosition: [0, 14, 18],
        spectatorTarget: [0, 3, 0],
      },
      {
        slug: 'orbit-follow-damped-aim',
        title: 'OrbitFollow: Damped Aim',
        group: 'orbit-follow',
        Scene: OrbitFollowDampedAim,
        description:
          "The camera lags behind the plane with `damping`, and a `RotationComposer` with `aimDamping` turns toward it slowly, so the plane drifts on screen. Dragging around the orbit still keeps it in place: turns made by the Body skip the Aim's damping.",
        spectatorPosition: [0, 14, 18],
        spectatorTarget: [0, 3, 0],
      },
      {
        slug: 'orbit-follow-group-framing',
        title: 'OrbitFollow: Group Framing',
        group: 'orbit-follow',
        Scene: OrbitFollowGroupFraming,
        description:
          'Orbit around a group of balls while `GroupFraming` moves the camera in and out along the view, so every ball stays in the frame from any side. With `fitMode: ceiling` it only ever moves out from the orbit, with `rigid` it also moves in.',
        spectatorPosition: [0, 40, 50],
        spectatorTarget: [0, 0, 0],
      },
      {
        slug: 'position-composer',
        title: 'PositionComposer',
        group: 'position-composer',
        Scene: PositionComposer,
        description:
          'A top-down camera moves to keep the ball inside the green `deadZone`, and never lets it past the red `hardLimit`. Turn off `autoMove` to move the ball yourself.',
        spectatorPosition: [16, 20, 16],
        spectatorTarget: [0, 0, 0],
      },
      {
        slug: 'position-composer-dolly',
        title: 'PositionComposer: Dolly',
        group: 'position-composer',
        Scene: PositionComposerDolly,
        description:
          'The camera moves forward and back to stay `cameraDistance` away from the ball, but ignores movement between the two rings (`depthDeadZone`).',
        spectatorPosition: [12, 6, 14],
        spectatorTarget: [0, 0, 0],
      },
      {
        slug: 'position-composer-lookahead',
        title: 'PositionComposer: Lookahead',
        group: 'position-composer',
        Scene: PositionComposerLookahead,
        description:
          'With `lookaheadTime`, the camera frames where the ball is going, so the ball trails behind the crosshair. Set it to 0 to keep the ball centered.',
        spectatorPosition: [0, 16, 22],
        spectatorTarget: [0, 1, 0],
      },
      {
        slug: 'position-composer-target-offset',
        title: 'PositionComposer: Target Offset',
        group: 'position-composer',
        Scene: PositionComposerTargetOffset,
        description:
          "The camera moves to frame the tip of the yellow arrow (`targetOffset`) instead of the box's center. The offset moves and turns with the box.",
        spectatorPosition: [12, 7, 18],
        spectatorTarget: [0, 2, 3],
      },
      {
        slug: 'spline-dolly',
        title: 'SplineDolly',
        group: 'spline-dolly',
        Scene: SplineDolly,
        description:
          'The camera rides the orange path and looks at the red shape. `progress` sets `position` from the start to the end of the path in the chosen `positionUnits`: in `knot` the camera speeds up between knots that are far apart. Raise `damping` to ease between positions, turn on `closed` to loop the path, raise `tension` to tighten its turns at the knots, and move the camera off it with `side` and `up`. Set `automaticDolly` to `fixedSpeed` or `duration` and the camera rides the path by itself.',
        spectatorPosition: [18, 16, 20],
        spectatorTarget: [0, 1, 0],
      },
      {
        slug: 'spline-dolly-sequence',
        title: 'SplineDolly: Sequence',
        group: 'spline-dolly',
        Scene: SplineDollySequence,
        description:
          'Three shots in a `SequencerCamera`, each riding its own path with a `duration` move: a low sweep, a crane up and a fly-by. Every time the sequence comes back to a shot, its move starts over from the beginning. `blendTime` sets the blend between shots, which starts while the previous camera is still moving.',
        spectatorPosition: [18, 16, 20],
        spectatorTarget: [0, 1, 0],
      },
      {
        slug: 'spline-dolly-rail',
        title: 'SplineDolly: Rail',
        group: 'spline-dolly',
        Scene: SplineDollyRail,
        description:
          'The camera rides a rail beside the road and keeps level with the red box: `nearestPointToTarget` puts it on the point of the rail nearest the box every frame. `positionOffset` keeps it ahead of or behind the box, in metres along the rail, and `damping` lets it lag.',
        spectatorPosition: [0, 18, 24],
        spectatorTarget: [0, 1, 3],
      },
      {
        slug: 'spline-dolly-look-at-targets',
        title: 'SplineDolly: Look At Targets',
        group: 'spline-dolly',
        Scene: SplineDollyLookAtTargets,
        description:
          'The camera rides a ring with a `duration` move, and `SplineDollyLookAtTargets` turns it toward the shapes standing outside it: the targets sit at knots 0, 2 and 4, so the camera looks at each shape as it passes and turns across to the next on the way. `easing` keeps it on each shape longer before it turns away. Turn on `lookAlongPath` to drop the targets and look the way the path runs.',
        spectatorPosition: [30, 34, 36],
        spectatorTarget: [0, 1, 1],
      },
      {
        slug: 'spline-dolly-scroll',
        title: 'SplineDolly: Scroll',
        group: 'spline-dolly',
        Scene: SplineDollyScroll,
        description:
          "Scroll over the scene, or drag a finger up and down, and the camera rides the path with it: how far it has scrolled, from 0 to 1, is the dolly's `position`. `damping` turns each scroll into a glide, and `SplineDollyLookAtTargets` turns the camera toward the shapes placed at the start, a third, two thirds and the end of the way.",
        spectatorPosition: [20, 22, 24],
        spectatorTarget: [0, 1, 0],
      },
    ],
  },
  {
    slug: 'aim',
    title: 'Aim',
    examples: [
      {
        slug: 'hard-look-at',
        title: 'HardLookAt',
        Scene: HardLookAt,
        description:
          'A fixed camera always looks straight at the selected ball. Switch `activeTarget` to see it snap to the other one instantly.',
        spectatorPosition: [0, 4, 15],
        spectatorTarget: [0, 2, 0],
      },
      {
        slug: 'rotate-with-follow-target',
        title: 'RotateWithFollowTarget',
        Scene: RotateWithFollowTarget,
        description:
          'The camera rides in the gondola and copies its rotation. Turn off `followPosition` to switch to a camera that stays in the middle and only copies the rotation.',
        spectatorPosition: [0, 12, 16],
        spectatorTarget: [0, 2, 0],
      },
      {
        slug: 'rotation-composer',
        title: 'RotationComposer',
        group: 'rotation-composer',
        Scene: RotationComposer,
        description:
          'A fixed camera turns only when the ball leaves the green `deadZone`, and never lets it past the red `hardLimit`. Turn off `autoMove` to move the ball yourself.',
        spectatorPosition: [0, 6, 18],
        spectatorTarget: [0, 2, 0],
      },
      {
        slug: 'rotation-composer-lookahead',
        title: 'RotationComposer: Lookahead',
        group: 'rotation-composer',
        Scene: RotationComposerLookahead,
        description:
          'The camera aims where the ball is going, so the ball trails behind the crosshair. Set `lookaheadTime` to 0 to keep it centered. The camera only turns, it never moves.',
        spectatorPosition: [0, 16, 22],
        spectatorTarget: [0, 1, 0],
      },
      {
        slug: 'rotation-composer-target-offset',
        title: 'RotationComposer: Target Offset',
        group: 'rotation-composer',
        Scene: RotationComposerTargetOffset,
        description:
          "The camera aims at the tip of the yellow arrow (`targetOffset`) instead of the box's center. The offset moves and turns with the box.",
        spectatorPosition: [0, 6, 14],
        spectatorTarget: [0, 2, 0],
      },
      {
        slug: 'pan-tilt',
        title: 'PanTilt',
        group: 'pan-tilt',
        Scene: PanTilt,
        description:
          'Drag or touch to look around. Turn on `lockPointer` and click for mouse look with Pointer Lock, Escape to let go. `damping` and `maxSpeed` change how the camera responds. `look at a new pillar` moves the pillar and turns the camera to it with `lookAt`, eased until you drag. `autoMove` turns the view around after a second without input.',
        spectatorPosition: [8, 5, 8],
        spectatorTarget: [0, 2, 0],
      },
      {
        slug: 'pan-tilt-reference-frame',
        title: 'PanTilt: Reference Frame',
        group: 'pan-tilt',
        Scene: PanTiltReferenceFrame,
        description:
          "Look around from the cockpit of a flying plane. With `rigidMount` on, `pan` and `tilt` are relative to the plane, so the view turns, banks and dips with it. Turn it off and the view keeps a fixed heading, but still tilts with the plane's bank and pitch, since `Follow` passes the plane's up direction on to the Aim.",
        spectatorPosition: [0, 10, 16],
        spectatorTarget: [0, 3, 0],
      },
      {
        slug: 'pan-tilt-restricted-look',
        title: 'PanTilt: Restricted Look',
        group: 'pan-tilt',
        Scene: PanTiltRestrictedLook,
        description:
          'A security camera with a limited `pan` and `tilt` range. Drag past either pillar and it stops at the edge instead of wrapping around. Turn on `autoMove` and it sweeps between the pillars a second after the last drag. Scroll or pinch to zoom up to `maxZoom` with the `zoom` axis of `Lens`. The drag has it as its `zoomAxis`, so the camera turns slower while zoomed in.',
        spectatorPosition: [0, 6, 8],
        spectatorTarget: [0, 2, 0],
      },
      {
        slug: 'pan-tilt-recentering',
        title: 'PanTilt: Recentering',
        group: 'pan-tilt',
        Scene: PanTiltRecentering,
        description:
          'Drag away from the green marker and let go. After `wait` seconds the camera eases back to the center on its own.',
        spectatorPosition: [8, 5, 8],
        spectatorTarget: [0, 2, 0],
      },
    ],
  },
  {
    slug: 'input',
    title: 'Input',
    examples: [
      {
        slug: 'input-from-data',
        title: 'Input from data',
        Scene: InputFromData,
        description:
          'One camera, three sources of input. Pick a `source` and only its settings show up. With the mouse you can record what you do, `scripted` lets code orbit with `applyDelta`, and `replay` plays the recording back without any mouse.',
        spectatorPosition: [8, 5, 8],
        spectatorTarget: [0, 2, 0],
      },
      {
        slug: 'input-wheel-and-pinch',
        title: 'Wheel and Pinch',
        Scene: InputWheelAndPinch,
        description:
          'Scroll or pinch to zoom. The wheel moves in pixels and needs its own `gain`, while a pinch on a trackpad or a touch screen zooms exactly as much as the fingers spread. The zoom stops at `closest` and `farthest`.',
        spectatorPosition: [12, 10, 14],
        spectatorTarget: [0, 1.5, 0],
      },
      {
        slug: 'input-touch-and-areas',
        title: 'Touch and Areas',
        Scene: InputTouchAndAreas,
        description:
          'Input only starts inside the green `area`, so the rest of the page stays usable. Pinch to zoom and twist to turn the box: with `lockTouchAxis` a two-finger gesture does one or the other, never both, which is handy when twisting is handled by hand from `input`. Turn off `suppressContextMenu` to get the browser menu back on right-click.',
        spectatorPosition: [12, 10, 14],
        spectatorTarget: [0, 1.5, 0],
      },
      {
        slug: 'input-raw-input',
        title: 'Raw Input',
        Scene: InputRawInput,
        description:
          'Everything the controller read this frame, as plain numbers in `input`. Use it for gestures no axis maps: here a right-drag spins the shape.',
        spectatorPosition: [12, 10, 14],
        spectatorTarget: [0, 1.5, 0],
      },
    ],
  },
  {
    slug: 'noise',
    title: 'Noise',
    examples: [
      {
        slug: 'basic-multi-channel-perlin',
        title: 'BasicMultiChannelPerlin',
        Scene: BasicMultiChannelPerlin,
        description:
          'Continuous shake on top of an orbit camera. Drag to orbit, scroll to zoom, and tune the shake in the panel.',
        spectatorPosition: [4, 5, 12],
        spectatorTarget: [0, 2, 4],
      },
    ],
  },
  {
    slug: 'impulse',
    title: 'Impulse',
    examples: [
      {
        slug: 'impulse',
        title: 'Impulse',
        Scene: Impulse,
        description:
          'Each button fires an impulse from its colored marker. Try `cameraSpace` for recoil-style kicks and `shake` for extra rattle. The last button uses the curve you draw in the panel.',
        spectatorPosition: [10, 8, 16],
        spectatorTarget: [0, 1, -3],
      },
    ],
  },
  {
    slug: 'extension',
    title: 'Extension',
    examples: [
      {
        slug: 'camera-offset',
        title: 'CameraOffset',
        group: 'camera-offset',
        Scene: CameraOffset,
        description:
          'An over-the-shoulder aim: `OrbitFollow` and `HardLookAt` keep the character in the middle, and `offset` moves the camera right and up in its own space, so the crosshair lands next to the character. Drag to orbit.',
        spectatorPosition: [6, 5, 8],
        spectatorTarget: [0, 1.5, 0],
      },
      {
        slug: 'camera-offset-preserve-composition',
        title: 'CameraOffset: preserveComposition',
        group: 'camera-offset',
        Scene: CameraOffsetPreserveComposition,
        description:
          '`RotationComposer` puts the subject on the left of the frame, at its crosshair, and the offset raises and lowers the camera like a crane. With `preserveComposition` the subject stays on the crosshair while the angle changes; turn it off and the subject slides away with the camera.',
        spectatorPosition: [8, 6, 10],
        spectatorTarget: [0, 2, 4],
      },
      {
        slug: 'confiner',
        title: 'Confiner',
        Scene: Confiner,
        description:
          '`OrbitFollow` keeps the camera around the ball, and on parts of its loop that would take the camera out of the green box. `Confiner` keeps it inside, sliding along the walls, and `slowingDistance` makes it slow down before it reaches them. Drag to orbit, scroll to zoom into a wall.',
        spectatorPosition: [0, 30, 26],
        spectatorTarget: [0, 0, 2],
      },
      {
        slug: 'decollider',
        title: 'Decollider',
        Scene: Decollider,
        description:
          'The shape walks a loop over hills, past rocks and walls. `Decollider` lifts the camera above the hills, its `terrain`, and keeps it out of the rocks and walls, the obstacles of `<Klipp>`. Turn or zoom the camera into a wall and it slides along it. Drag to orbit, scroll to zoom.',
        spectatorPosition: [0, 24, 26],
        spectatorTarget: [0, 2, 0],
      },
      {
        slug: 'deoccluder',
        title: 'Deoccluder',
        Scene: Deoccluder,
        description:
          'The shape walks a loop past pillars, walls, a gate and crates, while `KlippControls` turns around it. `Deoccluder` moves the camera in front of whatever comes between them, along the line to the shape, and back once the way is clear. Over the low wall it sees the shape and stays put. While an obstacle stands in the way, the shot quality drops to 0.8. The obstacles are a `MeshObstaclesThree` on `<Klipp obstacles>`, read once since nothing in them moves. A hidden floor among them keeps the camera above the ground. Drag to orbit, scroll to zoom.',
        spectatorPosition: [0, 26, 22],
        spectatorTarget: [0, 1, 0],
      },
      {
        slug: 'follow-zoom',
        title: 'FollowZoom',
        Scene: FollowZoom,
        description:
          'A dolly zoom: the camera moves toward the subject and back, and `FollowZoom` changes the field of view to keep it the same size, so only the background stretches. Turn `followZoom` off to see the subject grow and shrink instead.',
        spectatorPosition: [14, 8, 12],
        spectatorTarget: [0, 1.5, 6],
      },
      {
        slug: 'group-framing',
        title: 'GroupFraming',
        Scene: GroupFraming,
        description:
          "Four spheres orbit at different distances, and the camera moves closer or farther to keep all of them in view. Compare `fitMode` 'rigid' and 'ceiling'.",
        spectatorPosition: [26, 19, 32],
        spectatorTarget: [0, 0, 0],
      },
      {
        slug: 'lens',
        title: 'Lens',
        Scene: Lens,
        description:
          'Change `fov`, `near` and `far` live. Push `near` up to clip the yellow sphere, pull `far` in to clip the tunnel, and swing `fov` to stretch it.',
        spectatorPosition: [4, 5, 10],
        spectatorTarget: [0, 1.5, -10],
      },
      {
        slug: 'recomposer',
        title: 'Recomposer',
        Scene: Recomposer,
        description:
          '`HardLookAt` keeps following the ball, and `Recomposer` changes the finished shot on top: `dutch` leans it, `tilt` and `pan` turn it, `zoomScale` zooms in or out.',
        spectatorPosition: [10, 9, 20],
        spectatorTarget: [0, 2, 4],
      },
      {
        slug: 'shot-quality-evaluator',
        title: 'ShotQualityEvaluator',
        Scene: ShotQualityEvaluator,
        description:
          'A camera on a tripod watches the shape walk a loop behind a row of pillars. `ShotQualityEvaluator` judges the shot: the shot quality drops to 0.2 while a pillar hides the shape or `lookAway` turns it out of view, and grows near `optimalDistance`. The pillars are a `MeshObstaclesThree` on `<Klipp obstacles>`.',
        spectatorPosition: [16, 20, 26],
        spectatorTarget: [0, 1, 2],
      },
      {
        slug: 'spline-roll',
        title: 'SplineRoll',
        Scene: SplineRoll,
        description:
          'A roller coaster: the camera rides the track with `SplineDolly` and looks along it with `SplineDollyLookAtTargets`, and `SplineRoll` banks it into the turns, leaning the camera with it. The points of the roll are placed in knots, one on each and one halfway out of the S-bend, where the track turns the other way. Turn `roll` off to ride it flat, raise `easing` to hold the roll at each point longer. The green lines show the banked up along the track.',
        spectatorPosition: [0, 28, 30],
        spectatorTarget: [0, 3, 0],
      },
    ],
  },
  {
    slug: 'klipp',
    title: 'Klipp',
    examples: [
      {
        slug: 'insets',
        title: 'Insets',
        Scene: Insets,
        description:
          'A panel covers part of the view, at the side or as a drawer at the bottom. With `insets` on, Klipp knows how many pixels the panel covers and keeps the subject in the middle of the rest of the view. Turn it off and the subject ends up behind the panel. `insetsDamping` eases the shot when the panel changes, and `fit the shape` frames the shape in the part you can see. Drag to orbit.',
      },
    ],
  },
  {
    slug: 'virtual-camera',
    title: 'VirtualCamera',
    examples: [
      {
        slug: 'standby-update',
        title: 'StandbyUpdate',
        Scene: StandbyUpdate,
        description:
          'A ring of cameras watches the ball, one of them on screen. Watch the blue frustums in the spectator view: with `always` they all turn smoothly, with `roundRobin` the off-screen ones take turns and step, and with `never` they freeze until you put one on screen.',
        spectatorPosition: [0, 22, 20],
        spectatorTarget: [0, 1, 0],
      },
    ],
  },
  {
    slug: 'klipp-controls',
    title: 'KlippControls',
    examples: [
      {
        slug: 'klipp-controls',
        title: 'KlippControls',
        group: 'klipp-controls',
        Scene: KlippControls,
        description:
          'Drag to orbit, right-drag or Shift-drag to pan, scroll, middle-drag or Ctrl-drag to zoom. `target` picks what to orbit, `lockX`, `lockY` and `lockZ` stop panning along an axis of `lockFrame`, `panBounds` keeps the center in the green box, `infinityDolly` zooms past the limits and `autoMove` turns the camera on its own.',
        spectatorPosition: [12, 10, 14],
        spectatorTarget: [0, 1.5, 0],
      },
      {
        slug: 'klipp-controls-blending',
        title: 'KlippControls: Blending',
        group: 'klipp-controls',
        Scene: KlippControlsBlending,
        description:
          'Pick a `shot` to blend between two KlippControls and a fixed camera. Each KlippControls keeps its orbit, pan and zoom while off screen, and takes input while its share of the shot is at least `blendThreshold`, as it blends in and out. The HUD lists the cameras on screen at that threshold.',
        spectatorPosition: [14, 12, 16],
        spectatorTarget: [0, 1.5, 0],
      },
    ],
  },
  {
    slug: 'blending',
    title: 'Blending',
    examples: [
      {
        slug: 'blend-curves',
        title: 'BlendCurves',
        group: 'blend-curves',
        Scene: BlendCurves,
        description:
          "Pick a shot and watch the blend. The bar shows the curve's progress against plain linear time (the white tick), so you can see each curve's shape.",
        spectatorPosition: [8, 10, 14],
        spectatorTarget: [0, 1.5, 0],
      },
      {
        slug: 'blend-curves-damping',
        title: 'BlendCurves: Damping',
        group: 'blend-curves',
        Scene: BlendCurvesDamping,
        description:
          'The same switch with two kinds of blend: a curve always finishes in exactly `time` seconds, while damping eases in like a spring and has no fixed end.',
        spectatorPosition: [10, 8, 14],
        spectatorTarget: [0, 1.5, 0],
      },
      {
        slug: 'blend-hints',
        title: 'BlendHints',
        group: 'blend-hints',
        Scene: BlendHints,
        description:
          "Switch between a high and a low shot. The line shows the camera's path: straight by default, arcing with `spherical` or `cylindrical`. `ignoreTarget` changes how the camera turns during the blend.",
        spectatorPosition: [-22, 10, -2],
        spectatorTarget: [0, 6, 0],
      },
      {
        slug: 'blend-hints-inherit-position',
        title: 'BlendHints: inheritPosition',
        group: 'blend-hints',
        Scene: BlendHintsInheritPosition,
        description:
          'A flyby circles the subject. Switch to `free look` to take control: with `inheritPosition`, the KlippControls start where the flyby is and cut in, so input works from the first frame. Without it, the shot blends to where the free look was left. The flyby keeps going meanwhile, so each switch starts from another point of it.',
        spectatorPosition: [18, 16, 18],
        spectatorTarget: [0, 2, 0],
      },
      {
        slug: 'custom-blends',
        title: 'CustomBlends',
        Scene: CustomBlends,
        description:
          'Pick a camera to trigger a transition. Some camera pairs have their own blend in `customBlends`, and the label shows which rule was used.',
        spectatorPosition: [14, 12, -10],
        spectatorTarget: [0, 2, 0],
      },
    ],
  },
  {
    slug: 'groups',
    title: 'Camera groups',
    examples: [
      {
        slug: 'sequencer-camera',
        title: 'SequencerCamera',
        group: 'sequencer-camera',
        Scene: SequencerCamera,
        description:
          'Four shots in a `SequencerCamera`. The bar of the current step fills while the shot is held, and shows stripes while it is still blending in: `hold` counts once the blend has finished. Change the blend into each step, turn on `loop`, or `restart` it from the first step. `previous` and `next` jump between steps with the blend into the new one, and `paused` keeps the current shot.',
        spectatorPosition: [16, 14, 12],
        spectatorTarget: [0, 2, 0],
      },
      {
        slug: 'sequencer-camera-cutscene',
        title: 'SequencerCamera: Cutscene',
        group: 'sequencer-camera',
        Scene: SequencerCameraCutscene,
        description:
          'Drag to orbit the walking character. Walking into the green ring plays a cutscene: a `SequencerCamera` with a higher priority that cuts between three shots as the character goes through the door. Once `isFinished` turns true, it turns off and the orbit camera is back. Away from the door the character hurries; `reset` puts it back at the start.',
        spectatorPosition: [-4, 16, -14],
        spectatorTarget: [5, 0, 0],
      },
      {
        slug: 'mixing-camera',
        title: 'MixingCamera',
        group: 'mixing-camera',
        Scene: MixingCamera,
        description:
          'Three shots mixed into one by `weights`. The bar shows the share of each, its weight over the sum. Move the sliders, or turn on `animate` to let the weights drift on their own.',
        spectatorPosition: [-14, 12, 12],
        spectatorTarget: [0, 2, 0],
      },
      {
        slug: 'mixing-camera-speed',
        title: 'MixingCamera: Speed',
        group: 'mixing-camera',
        Scene: MixingCameraSpeed,
        description:
          'A chase camera that changes with speed: the faster the car, the more of the low, close `fast` shot with a wider `fov` is mixed in over the `calm` one. Above 25 m/s a third camera, `shake`, the same shot with noise, mixes in and takes over by top speed. The speed changes on its own, or turn off `autoSpeed` and set it.',
        spectatorPosition: [0, 110, 95],
        spectatorTarget: [0, 0, 0],
      },
      {
        slug: 'clear-shot',
        title: 'ClearShot',
        Scene: ClearShot,
        description:
          'Eight trackside cameras in a `ClearShot`, each rating its shot with a `ShotQualityEvaluator`: highest with the car about 15 m away, and down to a fifth with a billboard between the car and the camera. The group heads to the camera with the best rating once it has stayed the best for `activateAfter`, and no sooner than `minDuration` after the last switch. Turn off the billboards, or set `blendTime` to blend instead of cutting.',
        spectatorPosition: [0, 110, 95],
        spectatorTarget: [0, 0, 0],
      },
    ],
  },
  {
    slug: 'custom-pieces',
    title: 'Custom pieces',
    examples: [
      {
        slug: 'pointer-drift',
        title: 'PointerDrift',
        Scene: PointerDrift,
        description:
          'Move the pointer over the view. `PointerDrift` is a custom Extension written for this example, added with `camera.addExtension`.',
        spectatorPosition: [12, 9, 16],
        spectatorTarget: [0, 1.5, 3],
      },
    ],
  },
];
