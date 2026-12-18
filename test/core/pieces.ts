/**
 * Every piece of the core, set up to run on one scripted scene, for the laws in `pieceContract.test.ts`. A new piece
 * goes in here, or that test fails.
 */
import type { StandardJSONSchemaV1 } from '@standard-schema/spec';
import { quat, vec3, type Vec3 } from 'math';

import * as hardLookAt from '../../src/core/aim/hardLookAt';
import * as panTilt from '../../src/core/aim/panTilt';
import * as rotateWithFollowTarget from '../../src/core/aim/rotateWithFollowTarget';
import * as rotationComposer from '../../src/core/aim/rotationComposer';
import * as splineDollyLookAtTargets from '../../src/core/aim/splineDollyLookAtTargets';
import * as follow from '../../src/core/body/follow';
import * as hardLockToTarget from '../../src/core/body/hardLockToTarget';
import * as orbitFollow from '../../src/core/body/orbitFollow';
import * as positionComposer from '../../src/core/body/positionComposer';
import * as splineDolly from '../../src/core/body/splineDolly';
import * as cameraOffset from '../../src/core/extension/cameraOffset';
import * as confiner from '../../src/core/extension/confiner';
import * as decollider from '../../src/core/extension/decollider';
import * as deoccluder from '../../src/core/extension/deoccluder';
import * as followZoom from '../../src/core/extension/followZoom';
import * as groupFraming from '../../src/core/extension/groupFraming';
import * as lens from '../../src/core/extension/lens';
import * as recomposer from '../../src/core/extension/recomposer';
import * as shotQualityEvaluator from '../../src/core/extension/shotQualityEvaluator';
import * as splineRoll from '../../src/core/extension/splineRoll';
import * as impulseListener from '../../src/core/impulse/impulseListener';
import * as impulses from '../../src/core/impulse/impulses';
import * as basicMultiChannelPerlin from '../../src/core/noise/basicMultiChannelPerlin';
import * as spline from '../../src/core/spline';
import * as targetPose from '../../src/core/targetPose';
import type { CameraState } from '../../src/core/cameraState';
import type { Obstacles } from '../../src/core/Obstacles';
import type { TargetPose } from '../../src/core/targetPose';

/** One frame of the scripted scene: a target that moves and turns, and a step that varies. */
export type Frame = { index: number; dt: number; target: TargetPose };

const DT = [1 / 60, 1 / 60, 1 / 30, 1 / 60, 1 / 144, 1 / 90];

/** Frame `index` of scene `variant`. Two variants move differently, for telling two instances apart. */
export function frameAt(index: number, variant = 0): Frame {
  const target = targetPose.create();
  const t = index * 0.05 + variant * 1.7;
  vec3.set(target.position, Math.sin(t * 1.3) * 4 + variant, Math.sin(t * 2.1) * 0.5, -index * 0.2 - Math.cos(t) * 3);
  quat.setAxisAngle(target.rotation, [0, 1, 0], t * 0.9);
  target.hasRotation = true;
  target.extent.radius = 0.5;
  return { index, dt: DT[index % DT.length], target };
}

/** A piece and the inputs it needs to run the scripted scene. */
export type Piece<Data = object> = {
  name: string;
  create: () => Data;
  schema: StandardJSONSchemaV1<object, Data>;
  settings?: (data: Data) => void;
  start?: (data: Data, from: Readonly<Partial<CameraState>>) => void;
  reset?: (data: Data) => void;
  stop?: (data: Data) => void;
  place?: (out: CameraState, frame: Frame) => void;
  step: (out: CameraState, data: Data, frame: Frame) => unknown;
};

const piece = <Data extends object>(entry: Piece<Data>): Piece => entry as unknown as Piece;

/** A camera circling the scene, for pieces that only turn it. */
function circle(out: CameraState, { index }: Frame): void {
  const t = index * 0.03;
  vec3.set(out.position, Math.sin(t) * 15, 4 + Math.sin(t * 2), Math.cos(t) * 15);
}

/** A camera a Body and Aim left behind the target, looking at it. */
function behind(out: CameraState, { target }: Frame): void {
  vec3.set(out.position, target.position[0], target.position[1] + 2, target.position[2] + 10);
  quat.identity(out.quaternion);
  vec3.copy(out.target, target.position);
  out.hasTarget = true;
  vec3.copy(out.lookAtTarget, target.position);
  out.hasLookAtTarget = true;
  out.shotQuality = 1;
}

/** Walls across `z`, which a sphere can't pass. */
function walls(...depths: number[]): Obstacles {
  return {
    cast(from, to, radius) {
      let fraction = 1;
      for (const z of depths) {
        const side = Math.sign(from[2] - z) || 1;
        const start = side * (from[2] - z);
        const end = side * (to[2] - z);
        if (start <= radius) return 0;
        if (end < radius) fraction = Math.min(fraction, (start - radius) / (start - end));
      }
      return fraction;
    },
  };
}

const path = spline.create(
  [
    [0, 0, 0],
    [6, 1, 0],
    [6, 2, 6],
    [0, 1, 6],
  ],
  { closed: true },
);

const lookAts: Vec3[] = [
  [3, 0, 3],
  [-2, 1, 8],
];

const members = [groupFraming.createMember(), groupFraming.createMember()];

export const bodies: Piece[] = [
  piece({
    name: 'hardLockToTarget',
    ...hardLockToTarget,
    settings: (params) => (params.damping = 0.4),
    step: (out, data, { target, dt }) => hardLockToTarget.update(out, data, target.position, dt),
  }),
  piece({
    name: 'follow',
    ...follow,
    settings: (params) => {
      params.offset = [0, 3, 8];
      params.damping = 0.4;
      params.rotationDamping = 0.3;
      params.bindingMode = 'lockToTarget';
    },
    step: (out, data, { target, dt }) => follow.update(out, data, target, dt),
  }),
  piece({
    name: 'orbitFollow',
    ...orbitFollow,
    settings: (params) => (params.damping = 0.4),
    step: (out, data, { target, dt }) => orbitFollow.update(out, data, target, dt),
  }),
  piece({
    name: 'positionComposer',
    ...positionComposer,
    settings: (params) => {
      params.damping = 0.4;
      params.deadZone = [0.1, 0.1];
    },
    step: (out, data, { target, dt }) => positionComposer.update(out, data, target, dt),
  }),
  piece({
    name: 'splineDolly',
    ...splineDolly,
    settings: (params) => {
      params.spline = path;
      params.damping = 0.4;
      params.automaticDolly = { method: 'nearestPointToTarget' };
    },
    step: (out, data, { target, dt }) => splineDolly.update(out, data, target.position, dt),
  }),
];

export const aims: Piece[] = [
  piece({
    name: 'hardLookAt',
    ...hardLookAt,
    place: circle,
    step: (out, _data, frame) => hardLookAt.update(out, frame.target.position),
  }),
  piece({
    name: 'panTilt',
    ...panTilt,
    step: (out, data, { target, dt }) => panTilt.update(out, data, target.rotation, dt),
  }),
  piece({
    name: 'rotateWithFollowTarget',
    ...rotateWithFollowTarget,
    settings: (params) => (params.damping = 0.4),
    step: (out, data, { target, dt }) => rotateWithFollowTarget.update(out, data, target.rotation, dt),
  }),
  piece({
    name: 'rotationComposer',
    ...rotationComposer,
    settings: (params) => {
      params.damping = 0.4;
      params.deadZone = [0.1, 0.1];
    },
    place: circle,
    step: (out, data, frame) => rotationComposer.update(out, data, frame.target, frame.dt),
  }),
  piece({
    name: 'splineDollyLookAtTargets',
    ...splineDollyLookAtTargets,
    settings: (params) => {
      params.targets = [
        { position: 0, lookAt: lookAts[0] },
        { position: 1, lookAt: lookAts[1] },
      ];
      params.easing = 0.5;
    },
    place: (out, { index }) =>
      spline.pointAt(out.position, path, spline.standardize(path, (index % 40) / 40, 'normalized')),
    step: (out, data, { index }) => splineDollyLookAtTargets.update(out, data, path, 'normalized', (index % 40) / 40),
  }),
];

export const pieces: Piece[] = [
  ...bodies,
  ...aims,

  // Extension
  piece({
    name: 'cameraOffset',
    ...cameraOffset,
    settings: (params) => (params.offset = [0.5, 0.2, -1]),
    step: (out, params, frame) => {
      behind(out, frame);
      cameraOffset.update(out, params);
    },
  }),
  piece({
    name: 'confiner',
    ...confiner,
    settings: (params) => (params.slowingDistance = 1),
    step: (out, params, frame) => {
      behind(out, frame);
      confiner.update(out, params, { center: [0, 0, 0], radius: 6 });
    },
  }),
  piece({
    name: 'decollider',
    ...decollider,
    settings: (params) => {
      params.cameraRadius = 0.2;
      params.decollision = { ...params.decollision, enabled: true, damping: 0.3 };
    },
    step: (out, data, frame) => {
      behind(out, frame);
      return decollider.update(out, data, walls(out.target[2] + 6), null, frame.dt);
    },
  }),
  piece({
    name: 'deoccluder',
    ...deoccluder,
    settings: (params) => {
      params.cameraRadius = 0.2;
      params.damping = 0.3;
      params.dampingWhenOccluded = 0.2;
    },
    step: (out, data, frame) => {
      behind(out, frame);
      const blocked = frame.index % 30 < 15;
      return deoccluder.update(out, data, blocked ? walls(out.lookAtTarget[2] + 5) : walls(), frame.dt);
    },
  }),
  piece({
    name: 'followZoom',
    ...followZoom,
    settings: (params) => {
      params.width = 6;
      params.damping = 0.4;
    },
    step: (out, data, frame) => {
      circle(out, frame);
      return followZoom.update(out, data, frame.target.position, frame.dt);
    },
  }),
  piece({
    name: 'groupFraming',
    ...groupFraming,
    settings: (params) => {
      params.positionMode = 'groupAverage';
      params.damping = 0.3;
      params.aspect = 4 / 3;
    },
    step: (out, data, frame) => {
      behind(out, frame);
      members.forEach((member, i) => {
        vec3.set(member.position, frame.target.position[0] + i * 4 - 2, 0, frame.target.position[2]);
        member.extent.radius = 1;
      });
      return groupFraming.update(out, data, members, frame.dt);
    },
  }),
  piece({
    name: 'lens',
    ...lens,
    settings: (params) => {
      params.fov = 35;
      params.fovDamping = 0.4;
    },
    step: (out, data, { index, dt }) => {
      data.fov = index < 20 ? 35 : 60;
      return lens.update(out, data, dt);
    },
  }),
  piece({
    name: 'recomposer',
    ...recomposer,
    settings: (params) => {
      params.pan = 4;
      params.tilt = -2;
      params.dutch = 3;
      params.zoomScale = 1.2;
    },
    step: (out, params, frame) => {
      behind(out, frame);
      recomposer.update(out, params);
    },
  }),
  piece({
    name: 'shotQualityEvaluator',
    ...shotQualityEvaluator,
    settings: (params) => {
      params.optimalDistance = 10;
      params.farLimit = 30;
      params.maxQualityBoost = 0.2;
    },
    step: (out, data, frame) => {
      behind(out, frame);
      return shotQualityEvaluator.update(out, data, frame.index % 20 < 10 ? walls(out.lookAtTarget[2] + 5) : walls());
    },
  }),
  piece({
    name: 'splineRoll',
    ...splineRoll,
    settings: (params) => {
      params.points = [
        { position: 0, roll: 0 },
        { position: 1, roll: 30 },
      ];
    },
    step: (out, params, frame) => {
      const distance = (frame.index % 40) / 40;
      behind(out, frame);
      splineRoll.update(out, params, path, 'normalized', distance, null);
    },
  }),

  // Noise
  piece({
    name: 'basicMultiChannelPerlin',
    ...basicMultiChannelPerlin,
    settings: (params) => {
      params.positionAmplitude = [0.05, 0.05, 0.02];
      params.rotationAmplitude = [0.5, 0.5, 0.2];
      params.amplitudeDamping = 0.3;
      params.seed = 7;
    },
    step: (out, data, frame) => {
      behind(out, frame);
      return basicMultiChannelPerlin.update(out, data, frame.dt);
    },
  }),
  piece({
    name: 'impulseListener',
    ...impulseListener,
    step: (out, params, frame) => {
      behind(out, frame);
      // A field made anew each frame, since sampling one drops the impulses that are over.
      const field = impulses.createFieldState();
      impulses.generate(field, { position: [0, 0, 0], direction: [0, 1, 0], duration: 2 }, 0.2);
      return impulseListener.update(out, params, field, frame.index * 0.04);
    },
  }),
];

/** Namespaces of the core with an `update` that are not pieces of a camera. */
export const notPieces = new Set<string>([
  // An axis is a part of the state of `orbitFollow`, `panTilt` and `lens`, which run it.
  'inputAxis',
  // Chooses between cameras, and takes no camera state to write to.
  'sequencer',
]);
