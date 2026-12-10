/**
 * Golden scenarios: each one drives a module through the deterministic world and returns its
 * observable output. These drivers are the ONLY part that follows API changes during the math/DOD
 * migration: when a module's API changes, rewrite its driver so it feeds the same inputs to the new
 * API. Never re-record fixtures to make a failing scenario pass, unless the behavior change is
 * deliberate and documented.
 */
import { quat, vec3, type Vec3 } from 'math';
import { obb3 } from 'math/shapes';
import { BoxGeometry, Mesh } from 'three';

import * as cameraState from '../../src/core/cameraState';
import { BlendCurves } from '../../src/core/blend/BlendCurves';
import type { BlendDefinition } from '../../src/core/blend/BlendDefinition';
import { BlendHints } from '../../src/core/blend/BlendHints';
import type { BindingMode } from '../../src/core/body/BindingMode';
import type { CameraState } from '../../src/core/cameraState';
import { CameraOffsetExtension } from '../../src/core/extension/CameraOffsetExtension';
import { ConfinerExtension } from '../../src/core/extension/ConfinerExtension';
import { DecolliderExtension } from '../../src/core/extension/DecolliderExtension';
import { DeoccluderExtension } from '../../src/core/extension/DeoccluderExtension';
import { LensExtension } from '../../src/core/extension/LensExtension';
import { RecomposerExtension } from '../../src/core/extension/RecomposerExtension';
import { ShotQualityEvaluatorExtension } from '../../src/core/extension/ShotQualityEvaluatorExtension';
import { SplineRollExtension } from '../../src/core/extension/SplineRollExtension';
import { ClearShot } from '../../src/core/groups/ClearShot';
import { MixingCamera } from '../../src/core/groups/MixingCamera';
import { SequencerCamera } from '../../src/core/groups/SequencerCamera';
import { ImpulseField } from '../../src/core/impulse/ImpulseField';
import { ImpulseListenerNoise } from '../../src/core/impulse/ImpulseListenerNoise';
import { advance, register, setPriority } from '../../src/core/internal';
import { Klipp } from '../../src/core/Klipp';
import { BasicMultiChannelPerlinNoise } from '../../src/core/noise/BasicMultiChannelPerlinNoise';
import { VirtualCamera } from '../../src/core/VirtualCamera';
import type { VirtualCameraBase } from '../../src/core/VirtualCameraBase';

import { HardLookAtAimThree } from '../../src/three/aim/HardLookAtAimThree';
import { PanTiltAimThree } from '../../src/three/aim/PanTiltAimThree';
import { RotateWithFollowTargetAimThree } from '../../src/three/aim/RotateWithFollowTargetAimThree';
import { RotationComposerAimThree } from '../../src/three/aim/RotationComposerAimThree';
import { SplineDollyLookAtTargetsAimThree } from '../../src/three/aim/SplineDollyLookAtTargetsAimThree';
import { FollowBodyThree } from '../../src/three/body/FollowBodyThree';
import { HardLockToTargetBodyThree } from '../../src/three/body/HardLockToTargetBodyThree';
import { OrbitFollowBodyThree, type OrbitFollowThreeOptions } from '../../src/three/body/OrbitFollowBodyThree';
import { PositionComposerBodyThree } from '../../src/three/body/PositionComposerBodyThree';
import { SplineDollyBodyThree } from '../../src/three/body/SplineDollyBodyThree';
import { FollowZoomExtensionThree } from '../../src/three/extension/FollowZoomExtensionThree';
import { GroupFramingExtensionThree } from '../../src/three/extension/GroupFramingExtensionThree';
import { TargetGroup } from '../../src/three/extension/TargetGroup';
import { MeshObstaclesThree } from '../../src/three/obstacles/MeshObstaclesThree';

import { orbitCamera, simulate, type World } from './world';

export type Scenario = { name: string; run: () => number[][] };

type Update = (out: CameraState, dt: number, justActivated: boolean) => unknown;

function initialState(): CameraState {
  const state = cameraState.create();
  vec3.set(state.position, 0, 2, 15);
  return state;
}

/** Starts a frame from the camera's own `referenceUp`, as a camera run by `Klipp` does. */
function startFrame(state: CameraState): CameraState {
  vec3.set(state.referenceUp, 0, 1, 0);
  return state;
}

/** A body alone, writing into one state. */
const body = (name: string, make: (w: World) => Update): Scenario => ({
  name,
  run: () =>
    simulate((w) => {
      const update = make(w);
      const state = initialState();
      return (dt, frame) => (update(startFrame(state), dt, frame === 0), state);
    }),
});

/** An aim alone, with the camera moved along a fixed orbit before each update. */
const aim = (name: string, make: (w: World) => Update, perFrame?: (w: World, dt: number) => void): Scenario => ({
  name,
  run: () =>
    simulate((w) => {
      const update = make(w);
      const state = initialState();
      return (dt, frame) => {
        perFrame?.(w, dt);
        orbitCamera(state, w.clock.time);
        update(state, dt, frame === 0);
        return state;
      };
    }),
});

/** A full controller: Follow + HardLookAt, plus whatever `extra` registers. */
function rig(w: World, extra?: (c: VirtualCamera) => void, offset: Vec3 = [0, 3, 8]) {
  const controller = new VirtualCamera('rig');
  controller.setBody(new FollowBodyThree(w.target, { offset, damping: 0.4, rotationDamping: 0.4 }));
  controller.setAim(new HardLookAtAimThree(w.target));
  extra?.(controller);
  const state = initialState();
  return { controller, state };
}

function child(w: World, name: string, offset: Vec3 = [0, 3, 8]): VirtualCamera {
  const camera = new VirtualCamera(name);
  camera.setBody(new FollowBodyThree(w.target, { offset, damping: 0.4, rotationDamping: 0.4 }));
  camera.setAim(new HardLookAtAimThree(w.target));
  return camera;
}

/** A camera run by `Klipp`, so what its Extensions and Noises change stays in their frame. */
const cameraScenario = (name: string, make: (w: World, klipp: Klipp) => VirtualCameraBase): Scenario => ({
  name,
  run: () =>
    simulate((w) => {
      const klipp = new Klipp({ initialCameraState: initialState() });
      klipp.add(make(w, klipp));
      return (dt) => (klipp.update(dt), klipp.shot);
    }),
});

const controllerScenario = (name: string, extra: (c: VirtualCamera, w: World) => void, offset?: Vec3): Scenario =>
  cameraScenario(name, (w) => rig(w, (c) => extra(c, w), offset).controller);

/** A static box of `size` at `position`. */
function block(size: Vec3, position: Vec3): Mesh {
  const mesh = new Mesh(new BoxGeometry(...size));
  mesh.position.set(...position);
  mesh.updateMatrixWorld();
  return mesh;
}

function staticObstacles(meshes: Mesh[]): MeshObstaclesThree {
  const obstacles = new MeshObstaclesThree(meshes);
  obstacles.autoUpdate = false;
  return obstacles;
}

/** Pillars round the target's path, now and then between it and the camera. */
const pillars = (): MeshObstaclesThree =>
  staticObstacles(
    Array.from({ length: 8 }, (_, i) => {
      const angle = (i * Math.PI) / 4;
      return block([1.5, 10, 1.5], [Math.sin(angle) * 12, 3, Math.cos(angle) * 12]);
    }),
  );

/** Ground with a raised half at `z > 0`, above a camera kept low. */
const ground = (): MeshObstaclesThree =>
  staticObstacles([block([60, 1, 40], [0, -0.5, -20]), block([60, 2, 40], [0, 1.2, 20])]);

/** Two cameras (A: Follow + HardLookAt, B: worldSpace Follow + RotationComposer) under Klipp. */
function coreScenario(name: string, defaultBlend: BlendDefinition, hints: BlendHints = BlendHints.none): Scenario {
  return {
    name,
    run: () =>
      simulate((w) => {
        const a = rig(w);
        const b = new VirtualCamera('b');
        b.setBody({
          update: new FollowBodyThree(w.target, {
            offset: [6, 2, -4],
            damping: 0.3,
            bindingMode: 'worldSpace',
          }).update,
        });
        b.setAim({
          update: new RotationComposerAimThree(w.target, {
            screenPosition: [0.1, 0],
            aspect: 16 / 9,
            deadZone: [0.1, 0.1],
            damping: 0.3,
          }).update,
        });
        const bState = initialState();
        const core = new Klipp({ defaultBlend });
        core[register]({ name: 'a', priority: 10, state: a.state, hints });
        core[register]({ name: 'b', priority: 5, state: bState, hints });
        return (dt, frame) => {
          a.controller.update(startFrame(a.state), dt, frame === 0);
          b.update(startFrame(bState), dt, frame === 0);
          if (frame === 60) core[setPriority]('b', 20);
          if (frame === 170) core[setPriority]('b', 1);
          return core[advance](dt);
        };
      }),
  };
}

const bindingModes: BindingMode[] = [
  'worldSpace',
  'lockToTarget',
  'lockToTargetWithWorldUp',
  'lockToTargetNoRoll',
  'lockToTargetOnAssign',
];

/** OrbitFollow with all three axes driven every frame and a radius change halfway. */
const orbitFollowScenario = (name: string, options: OrbitFollowThreeOptions): Scenario => ({
  name,
  run: () =>
    simulate((w) => {
      const orbit = new OrbitFollowBodyThree(w.target, options);
      orbit.vertical.setValue(17.5);
      orbit.horizontal.damping = 0.2;
      orbit.vertical.damping = 0.2;
      orbit.radial.damping = 0.3;
      const state = initialState();
      return (dt, frame) => {
        orbit.horizontal.applyDelta(Math.sin(w.clock.time) * 90 * dt);
        orbit.vertical.applyDelta(Math.cos(w.clock.time * 1.3) * 40 * dt);
        orbit.radial.applyDelta(Math.sin(w.clock.time * 0.7) * 0.5 * dt);
        if (frame === 100) orbit.radius = 6;
        orbit.update(startFrame(state), dt, frame === 0);
        return state;
      };
    }),
});

/** A closed loop round the world's target path, rising and falling. */
const loop: Vec3[] = [
  [12, 2, 0],
  [6, 4, 10],
  [-6, 2, 10],
  [-12, 5, 0],
  [-6, 2, -10],
  [6, 3, -10],
];

/** A winding rail beside the world's target path, long enough to follow its teleport. */
const rail: Vec3[] = [
  [-14, 3, 10],
  [-4, 4, 12],
  [6, 3, 9],
  [16, 4, 12],
  [26, 3, 10],
];

export const scenarios: Scenario[] = [
  // bodies
  body('body.hardLockToTarget', (w) => new HardLockToTargetBodyThree(w.target, { damping: 0.3 }).update),
  body(
    'body.hardLockToTarget.maxSpeed',
    (w) => new HardLockToTargetBodyThree(w.target, { damping: 0.3, maxSpeed: 15 }).update,
  ),
  ...bindingModes.map((mode) =>
    body(
      `body.follow.${mode}`,
      (w) =>
        new FollowBodyThree(w.target, { offset: [0, 3, 8], damping: 0.4, rotationDamping: 0.4, bindingMode: mode })
          .update,
    ),
  ),
  body(
    'body.follow.asymmetricDamping.maxSpeed',
    (w) =>
      new FollowBodyThree(w.target, {
        offset: [1, 3, 8],
        damping: { into: 0.2, from: 0.6 },
        bindingMode: 'lockToTarget',
        maxSpeed: 20,
      }).update,
  ),
  body(
    'body.positionComposer',
    (w) =>
      new PositionComposerBodyThree(w.target, {
        cameraDistance: 10,
        screenPosition: [0.1, 0],
        aspect: 16 / 9,
        deadZone: [0.1, 0.1],
        damping: 0.3,
        hardLimit: [0.4, 0.4],
        radius: 1,
      }).update,
  ),
  body(
    'body.positionComposer.lookahead',
    (w) =>
      new PositionComposerBodyThree(w.target, {
        cameraDistance: 12,
        screenPosition: [0, 0.1],
        aspect: 16 / 9,
        deadZone: [0.05, 0.05],
        damping: 0.2,
        hardLimit: [0.3, 0.3],
        radius: 1,
        depthDeadZone: 1,
        lookaheadTime: 0.5,
        lookaheadSmoothing: 0.5,
        lookaheadIgnoreY: true,
      }).update,
  ),
  orbitFollowScenario('body.orbitFollow.worldSpace', { radius: 10, damping: 0.4 }),
  orbitFollowScenario('body.orbitFollow.threeRing', { orbitStyle: 'threeRing', splineCurvature: 0.3, damping: 0.4 }),
  orbitFollowScenario('body.orbitFollow.lockToTarget', {
    radius: 10,
    damping: { into: 0.2, from: 0.6 },
    bindingMode: 'lockToTarget',
    targetOffset: [0, 0.5, 0],
    maxSpeed: 20,
  }),
  body(
    'body.splineDolly.duration',
    () =>
      new SplineDollyBodyThree({
        spline: loop,
        closed: true,
        damping: 0.3,
        splineOffset: [0.5, 1, 0],
        automaticDolly: {
          method: 'duration',
          from: 0,
          to: 1,
          duration: 1.5,
          curve: BlendCurves.easeInOut,
          loop: 'loop',
        },
      }).update,
  ),
  body(
    'body.splineDolly.nearestPointToTarget',
    (w) =>
      new SplineDollyBodyThree({
        target: w.target,
        spline: rail,
        positionUnits: 'distance',
        damping: { into: 0.2, from: 0.5 },
        automaticDolly: { method: 'nearestPointToTarget', positionOffset: 1 },
      }).update,
  ),

  // aims
  aim('aim.hardLookAt', (w) => new HardLookAtAimThree(w.target).update),
  aim('aim.rotateWithFollowTarget', (w) => new RotateWithFollowTargetAimThree(w.target, { damping: 0.3 }).update),
  aim(
    'aim.rotationComposer',
    (w) =>
      new RotationComposerAimThree(w.target, {
        screenPosition: [0.1, -0.1],
        aspect: 16 / 9,
        deadZone: [0.1, 0.1],
        damping: 0.3,
        hardLimit: [0.4, 0.4],
        targetOffset: [0, 0.5, 0],
        radius: 1,
      }).update,
  ),
  aim(
    'aim.rotationComposer.lookahead',
    (w) =>
      new RotationComposerAimThree(w.target, {
        screenPosition: [0, 0],
        aspect: 16 / 9,
        deadZone: [0.05, 0.05],
        damping: 0.2,
        hardLimit: [0.3, 0.3],
        targetOffset: [0, 0, 0],
        radius: 1,
        lookaheadTime: 0.8,
        lookaheadSmoothing: 0.5,
        lookaheadIgnoreY: true,
      }).update,
  ),
  (() => {
    let panTilt: PanTiltAimThree;
    return aim(
      'aim.panTilt',
      (w) => {
        panTilt = new PanTiltAimThree();
        panTilt.target = w.target;
        return panTilt.update;
      },
      (w, dt) => {
        panTilt.pan.applyDelta(Math.sin(w.clock.time) * 120 * dt);
        panTilt.tilt.applyDelta(Math.cos(w.clock.time * 1.3) * 60 * dt);
      },
    );
  })(),

  // extensions
  controllerScenario('extension.lens', (c) => {
    const lens = new LensExtension({
      fov: 35,
      near: 0.2,
      far: 500,
      fovDamping: 0.5,
      nearDamping: 0.3,
      farDamping: 0.3,
    });
    let frames = 0;
    c.addExtension({
      update: (out, dt, justActivated) => {
        if (++frames === 100) {
          lens.fov = 70;
          lens.far = 200;
        }
        return lens.update(out, dt, justActivated);
      },
    });
  }),
  controllerScenario('extension.groupFraming', (c, w) => {
    const group = new TargetGroup([
      { target: w.target, radius: 1 },
      { target: w.memberA, radius: 0.5, weight: 2 },
      { target: w.memberB, radius: 2 },
    ]);
    c.addExtension({
      update: new GroupFramingExtensionThree(group, {
        padding: 0.1,
        aspect: 1920 / 1080,
        damping: 0.3,
        screenPosition: [0.05, 0],
        fitMode: 'ceiling',
        minDistance: 5,
        maxDistance: 40,
      }).update,
    });
  }),
  controllerScenario('extension.groupFraming.rigid.horizontal.average', (c, w) => {
    const group = new TargetGroup(
      [
        { target: w.target, radius: 1 },
        { target: w.memberA, radius: 0.5, weight: 2 },
        { target: w.memberB, radius: 2 },
      ],
      'groupAverage',
    );
    c.addExtension({
      update: new GroupFramingExtensionThree(group, {
        padding: 0.2,
        aspect: 1280 / 720,
        damping: 0.5,
        screenPosition: [0, 0],
        fitMode: 'rigid',
        minDistance: 2,
        maxDistance: 60,
        framingMode: 'horizontal',
      }).update,
    });
  }),
  controllerScenario('extension.cameraOffset', (c) => {
    c.addExtension(new CameraOffsetExtension({ offset: [1, 0.5, 0], preserveComposition: true }));
  }),
  controllerScenario('extension.confiner', (c) => {
    c.addExtension(new ConfinerExtension([-9, 1.5, -9, 9, 3.5, 9], { slowingDistance: 1.5 }));
  }),
  controllerScenario('extension.confiner.oriented', (c) => {
    const turn = quat.setAxisAngle(quat.create(), [0, 1, 0], Math.PI / 6);
    const box = obb3.setFromCenterHalfExtentsQuaternion(obb3.create(), [2, 2.5, 0], [8, 1, 6], turn);
    c.addExtension(new ConfinerExtension(box, { slowingDistance: 1 }));
  }),
  controllerScenario('extension.followZoom', (c, w) => {
    c.addExtension(
      new FollowZoomExtensionThree(w.target, { width: 4, damping: 0.5, fovRange: [10, 50], aspect: 16 / 9 }),
    );
  }),
  controllerScenario('extension.recomposer', (c, w) => {
    const recomposer = new RecomposerExtension({ tilt: 4, pan: -6, zoomScale: 0.8 });
    c.addExtension({
      update: (out) => {
        recomposer.dutch = Math.sin(w.clock.time * 1.3) * 15;
        recomposer.update(out);
      },
    });
  }),
  cameraScenario('extension.splineRoll', (w) => {
    const camera = new VirtualCamera('roll');
    camera.setBody(
      new SplineDollyBodyThree({
        spline: loop,
        closed: true,
        positionUnits: 'knot',
        damping: 0.2,
        splineOffset: [0, 0.8, 0],
        automaticDolly: { method: 'fixedSpeed', speed: 2.5 },
      }),
    );
    camera.setAim(new HardLookAtAimThree(w.target));
    camera.addExtension(
      new SplineRollExtension({
        points: [
          { position: 0.5, roll: 20 },
          { position: 2, roll: -30 },
          { position: 4, roll: 10 },
        ],
        easing: 0.5,
      }),
    );
    return camera;
  }),
  cameraScenario('extension.deoccluder', (w, klipp) => {
    klipp.obstacles = pillars();
    const deoccluder = new DeoccluderExtension({ minimumOcclusionTime: 0.1, damping: 0.3, dampingWhenOccluded: 0.1 });
    return rig(w, (c) => c.addExtension(deoccluder)).controller;
  }),
  controllerScenario(
    'extension.decollider',
    (c) =>
      c.addExtension(
        new DecolliderExtension({
          obstacles: pillars(),
          terrain: ground(),
          decollision: { damping: 0.3 },
          terrainResolution: { damping: 0.3 },
        }),
      ),
    [0, 1, 8],
  ),
  controllerScenario('extension.shotQualityEvaluator', (c) => {
    c.addExtension(
      new ShotQualityEvaluatorExtension({ obstacles: pillars(), optimalDistance: 8, nearLimit: 4, farLimit: 20 }),
    );
  }),

  // noise
  controllerScenario('noise.perlin', (c) => {
    c.addNoise({
      update: new BasicMultiChannelPerlinNoise({
        positionAmplitude: [0.2, 0.1, 0.2],
        positionFrequency: [1, 1.3, 0.7],
        rotationAmplitude: [2, 1, 0.5],
        rotationFrequency: [0.8, 1.1, 1.6],
        amplitudeGain: 1,
        frequencyGain: 1,
        seed: 1234,
        amplitudeDamping: 0.2,
      }).update,
    });
  }),
  {
    name: 'noise.impulse',
    run: () =>
      simulate((w) => {
        const field = new ImpulseField();
        const listener = new ImpulseListenerNoise({ field, channelMask: 1, gain: 1 });
        const { controller, state } = rig(w);
        return (dt, frame) => {
          const now = w.clock.time; // explicit clock: never performance.now() in golden tests
          if (frame === 20) field.generate({ position: [0, 0, 0], direction: [1, 0.5, 0], duration: 0.6 }, now);
          if (frame === 90) field.generate({ position: [2, 0, 1], direction: [0, 1, 0], duration: 1, radius: 30 }, now);
          controller.update(startFrame(state), dt, frame === 0);
          listener.update(state, dt, frame === 0, now);
          return state;
        };
      }),
  },

  // core: arbitration + blending
  coreScenario('core.blend.easeInOut', { curve: BlendCurves.easeInOut, time: 1.5 }),
  coreScenario('core.blend.damped', { damping: 0.6 }),
  coreScenario('core.blend.cut', { curve: BlendCurves.cut, time: 0 }),
  coreScenario('core.blend.spherical', { curve: BlendCurves.linear, time: 1.2 }, BlendHints.sphericalPosition),
  coreScenario('core.blend.cylindrical', { curve: BlendCurves.easeInOut, time: 1.2 }, BlendHints.cylindricalPosition),
  coreScenario('core.blend.ignoreTarget', { curve: BlendCurves.easeInOut, time: 1.2 }, BlendHints.ignoreTarget),

  // groups
  {
    name: 'groups.mixingCamera',
    run: () =>
      simulate((w) => {
        const klipp = new Klipp({ initialCameraState: initialState() });
        const mix = new MixingCamera('mix', { weights: { a: 1, b: 0 } });
        mix.children.add(child(w, 'a'));
        mix.children.add(child(w, 'b', [-5, 6, 2]));
        klipp.add(mix);
        return (dt) => {
          mix.weights.b = (Math.sin(w.clock.time * 1.5) + 1) * 2;
          klipp.update(dt);
          return klipp.shot;
        };
      }),
  },
  {
    name: 'groups.sequencer.loop',
    run: () =>
      simulate((w) => {
        const klipp = new Klipp({ initialCameraState: initialState() });
        const sequence = new SequencerCamera('sequence', {
          instructions: [
            { camera: 'a', hold: 0.8 },
            { camera: 'b', hold: 0.6, blend: { curve: BlendCurves.easeOut, time: 0.5 } },
          ],
          loop: true,
          defaultBlend: { curve: BlendCurves.easeInOut, time: 0.4 },
        });
        sequence.children.add(child(w, 'a'));
        sequence.children.add(child(w, 'b', [-5, 6, 2]));
        klipp.add(sequence);
        return (dt) => {
          klipp.update(dt);
          return klipp.shot;
        };
      }),
  },
  cameraScenario('groups.clearShot', (w, klipp) => {
    klipp.obstacles = pillars();
    const group = new ClearShot('coverage', {
      activateAfter: 0.2,
      minDuration: 0.5,
      defaultBlend: { curve: BlendCurves.easeInOut, time: 0.5 },
    });
    const offsets: Vec3[] = [
      [0, 3, 8],
      [-6, 4, 3],
      [7, 2, -2],
    ];
    offsets.forEach((offset, i) => {
      const camera = child(w, `shot${i}`, offset);
      camera.standbyUpdate = 'always';
      camera.addExtension(new ShotQualityEvaluatorExtension({ optimalDistance: 9, nearLimit: 4, farLimit: 20 }));
      group.children.add(camera);
    });
    return group;
  }),
  {
    name: 'aim.splineDollyLookAtTargets',
    run: () =>
      simulate((w) => {
        const dolly = new SplineDollyBodyThree({
          spline: loop,
          closed: true,
          positionUnits: 'knot',
          damping: 0.2,
          automaticDolly: { method: 'fixedSpeed', speed: 2.5 },
        });
        const look = new SplineDollyLookAtTargetsAimThree({
          targets: [
            { position: 0, lookAt: w.target },
            { position: 2, lookAt: [-20, 1, 15] },
            { position: 4, lookAt: w.memberA },
          ],
          easing: 0.7,
        });
        look.cameraBody = dolly;
        const state = initialState();
        return (dt, frame) => {
          dolly.update(startFrame(state), dt, frame === 0);
          look.update(state, dt, frame === 0);
          return state;
        };
      }),
  },
];
