/**
 * A camera put together from the namespaces alone, the way an ECS would, next to a `VirtualCamera` with the same
 * pieces. Both must give the same shot every frame: the classes add no behavior of their own to rely on.
 */
import { quat, vec2, vec3 } from 'math';
import { describe, expect, it } from 'vitest';

import * as rotateWithFollowTarget from '../../src/core/aim/rotateWithFollowTarget';
import * as follow from '../../src/core/body/follow';
import * as cameraState from '../../src/core/cameraState';
import * as cameraOffset from '../../src/core/extension/cameraOffset';
import * as lens from '../../src/core/extension/lens';
import * as basicMultiChannelPerlin from '../../src/core/noise/basicMultiChannelPerlin';
import * as targetPose from '../../src/core/targetPose';
import type { RotateWithFollowTargetParams } from '../../src/core/aim/rotateWithFollowTarget';
import { RotateWithFollowTargetAim } from '../../src/core/aim/RotateWithFollowTargetAim';
import type { FollowParams } from '../../src/core/body/follow';
import { FollowBody } from '../../src/core/body/FollowBody';
import type { CameraState } from '../../src/core/cameraState';
import type { CameraOffsetParams } from '../../src/core/extension/cameraOffset';
import { CameraOffsetExtension } from '../../src/core/extension/CameraOffsetExtension';
import type { LensParams } from '../../src/core/extension/lens';
import { LensExtension } from '../../src/core/extension/LensExtension';
import { Klipp } from '../../src/core/Klipp';
import type { BasicMultiChannelPerlinParams } from '../../src/core/noise/basicMultiChannelPerlin';
import { BasicMultiChannelPerlinNoise } from '../../src/core/noise/BasicMultiChannelPerlinNoise';
import { VirtualCamera } from '../../src/core/VirtualCamera';

import { frameAt } from './pieces';

/** The settings of every piece, made anew for each camera so that the two share no array. */
const settings = () => ({
  lens: { fov: 35, fovDamping: 0.3 } satisfies Partial<LensParams>,
  follow: {
    offset: [0, 3, 8],
    damping: 0.4,
    rotationDamping: 0.3,
    bindingMode: 'lockToTarget',
  } satisfies Partial<FollowParams>,
  turn: { damping: 0.4 } satisfies Partial<RotateWithFollowTargetParams>,
  offset: { offset: [0.5, 0.2, 0] } satisfies Partial<CameraOffsetParams>,
  noise: {
    positionAmplitude: [0.2, 0.1, 0.2],
    rotationAmplitude: [2, 1, 0.5],
    amplitudeDamping: 0.2,
    seed: 7,
  } satisfies Partial<BasicMultiChannelPerlinParams>,
});

const FRAMES = 180;
/** The frames the noise is off for, to turn back on after. */
const noiseOff = (index: number) => index >= 60 && index < 75;
/** The frame the lens changes on, for its damping to have something to do. */
const fovAt = (index: number) => (index < 90 ? 35 : 60);
/** The noise comes back stronger, at once: a piece turned back on starts over and does not ease. */
const gainAt = (index: number) => (index < 75 ? 1 : 2);

/** The shots of a `VirtualCamera` in a `Klipp`. */
function withClasses(): CameraState[] {
  const target = targetPose.create();
  const { lens: lensSettings, follow: followSettings, turn, offset, noise: noiseSettings } = settings();
  const klipp = new Klipp();
  const camera = new VirtualCamera('camera');
  klipp.add(camera);
  const zoom = new LensExtension(lensSettings);
  const noise = new BasicMultiChannelPerlinNoise(noiseSettings);
  camera.addExtension(zoom);
  camera.setBody(new FollowBody(target, followSettings));
  camera.setAim(new RotateWithFollowTargetAim(target, turn));
  camera.addExtension(new CameraOffsetExtension(offset));
  camera.addNoise(noise);

  const shots = [];
  for (let index = 0; index < FRAMES; index++) {
    const frame = frameAt(index);
    targetPose.copy(target, frame.target);
    zoom.fov = fovAt(index);
    noise.enabled = !noiseOff(index);
    noise.amplitudeGain = gainAt(index);
    klipp.update(frame.dt);
    shots.push(structuredClone(camera.state));
  }
  return shots;
}

/** The same camera as data and functions: a row of stores, and one function to run a frame of it. */
function withFunctions(): CameraState[] {
  const from = settings();
  const camera = {
    shot: cameraState.create(),
    // Where the Body and Aim left the camera. Extensions and Noise change the shot, never this.
    placed: cameraState.create(),
    started: false,
    lens: lens.create(from.lens),
    follow: follow.create(from.follow),
    turn: rotateWithFollowTarget.create(from.turn),
    offset: cameraOffset.create(from.offset),
    noise: basicMultiChannelPerlin.create(from.noise),
    wasOff: false,
  };

  const shots = [];
  for (let index = 0; index < FRAMES; index++) {
    const { dt, target } = frameAt(index);
    const { shot, placed } = camera;
    camera.lens.fov = fovAt(index);
    camera.noise.amplitudeGain = gainAt(index);

    // A frame starts from where the Body and Aim left the camera, with the lens that is the camera's own.
    if (camera.started) cameraState.copy(shot, placed);
    camera.started = true;
    const { fov, orthographicSize, near, far } = shot;
    const viewOffset = vec2.clone(shot.viewOffset);
    const referenceUp = vec3.clone(shot.referenceUp);
    shot.hasTarget = false;
    shot.hasLookAtTarget = false;
    quat.identity(shot.rotationDampingBypass);
    shot.shotQuality = 1;

    // No `activate` anywhere before the first frame: a new state has not started yet.
    lens.update(shot, camera.lens, dt);
    follow.update(shot, camera.follow, target, dt, shot.referenceUp);
    rotateWithFollowTarget.update(shot, camera.turn, target.rotation, dt);

    cameraState.copy(placed, shot);
    Object.assign(placed, { fov, orthographicSize, near, far });
    vec2.copy(placed.viewOffset, viewOffset);
    vec3.copy(placed.referenceUp, referenceUp);

    cameraOffset.update(shot, camera.offset);
    if (noiseOff(index)) {
      camera.wasOff = true;
    } else {
      // Back on is a new activation.
      if (camera.wasOff) basicMultiChannelPerlin.activate(camera.noise);
      camera.wasOff = false;
      basicMultiChannelPerlin.update(shot, camera.noise, dt);
    }
    shots.push(structuredClone(shot));
  }
  return shots;
}

describe('a camera composed from the namespaces', () => {
  it('gives the shots of a VirtualCamera with the same pieces, frame for frame', () => {
    const classes = withClasses();
    const functions = withFunctions();

    for (let index = 0; index < FRAMES; index++) expect(functions[index], `frame ${index}`).toEqual(classes[index]);
  });

  it('moves, turns, zooms and shakes on the way, so the frames compared are not all alike', () => {
    const shots = withFunctions();
    const first = shots[0];
    const last = shots[FRAMES - 1];

    expect(vec3.distance(first.position, last.position)).toBeGreaterThan(1);
    expect(quat.getAngle(first.quaternion, last.quaternion)).toBeGreaterThan(0.1);
    expect(first.fov).toBe(35);
    expect(last.fov).toBeGreaterThan(55);
    expect(shots[59].position).not.toEqual(shots[60].position);
  });
});
