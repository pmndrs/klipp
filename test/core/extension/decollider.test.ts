import { quat, vec3, type Vec3 } from 'math';
import { describe, expect, it } from 'vitest';

import * as cameraSpace from '../../../src/core/cameraSpace';
import * as cameraState from '../../../src/core/cameraState';
import * as decollider from '../../../src/core/extension/decollider';
import { lookRotation } from '../../../src/core/aim/lookRotation';
import type { CameraState } from '../../../src/core/cameraState';
import type { DecolliderSettings } from '../../../src/core/extension/decollider';
import type { Obstacles } from '../../../src/core/Obstacles';

/** Thin planes across `axis`, at each of `at`, which a sphere can't pass from either side. */
function planes(axis: number, ...at: number[]): Obstacles {
  return {
    cast(from, to, radius) {
      if (vec3.exactEquals(from, to)) return 1;
      let fraction = 1;
      for (const level of at) {
        const side = Math.sign(from[axis] - level) || 1;
        const start = side * (from[axis] - level);
        const end = side * (to[axis] - level);
        if (start <= radius) return 0;
        if (end < radius) fraction = Math.min(fraction, (start - radius) / (start - end));
      }
      return fraction;
    },
  };
}

const ground = (...heights: number[]) => planes(1, ...heights);
const walls = (...depths: number[]) => planes(2, ...depths);

/** A camera at `position` looking at the origin, as a Body and Aim leave it. */
function shot(out: CameraState, position: Vec3): CameraState {
  vec3.copy(out.position, position);
  vec3.set(out.lookAtTarget, 0, 0, 0);
  out.hasLookAtTarget = true;
  lookRotation(out.quaternion, out.position, out.lookAtTarget, out.referenceUp, quat.identity(out.quaternion));
  return out;
}

function setup(settings: DecolliderSettings = {}) {
  const out = cameraState.create();
  const state = decollider.createState();
  const params = decollider.createParams({
    cameraRadius: 0.2,
    ...settings,
    decollision: { damping: 0, ...settings.decollision },
    terrainResolution: { damping: 0, ...settings.terrainResolution },
  });
  const frame = (
    obstacles: Obstacles | null,
    terrain: Obstacles | null,
    position: Vec3 = [0, 0, 10],
    justActivated = false,
  ) => decollider.update(shot(out, position), state, params, obstacles, terrain, 0.1, justActivated);
  return { out, state, params, frame };
}

const onScreen = (out: CameraState): Vec3 =>
  vec3.normalize([0, 0, 0], cameraSpace.fromWorld([0, 0, 0], out.position, out.quaternion, out.lookAtTarget));

describe('decollider.createParams', () => {
  it('fills in the fields of decollision and terrainResolution left out', () => {
    const params = decollider.createParams({ decollision: { damping: 1 }, terrainResolution: { maximumRaycast: 4 } });
    expect(params).toEqual({
      cameraRadius: 0.4,
      decollision: { enabled: true, minimumDistanceFromTarget: 0, damping: 1, smoothingTime: 0 },
      terrainResolution: { enabled: true, maximumRaycast: 4, damping: 0.5 },
    });
  });
});

describe('decollider.update', () => {
  it('keeps its lift direction when a terrain cast updates a second camera', () => {
    const { frame, out } = setup();
    const other = setup();
    other.out.referenceUp = [1, 0, 0];
    const floor = ground(0);
    frame(null, {
      cast(from, to, radius) {
        other.frame(null, floor);
        return floor.cast(from, to, radius);
      },
    });
    expect(out.position[1]).toBeCloseTo(0.2, 2);
    expect(out.position[0]).toBe(0);
  });

  it('lifts a camera below the ground to cameraRadius above it', () => {
    const { out, state, frame } = setup();
    frame(null, ground(0), [0, -1, 10]);
    expect(out.position[1]).toBeCloseTo(0.201, 6);
    expect(out.position[2]).toBe(10);
    expect(state.lift).toBeCloseTo(1.201, 6);
  });

  it('leaves a camera above the ground, or with the ground more than maximumRaycast above it and its target, where it is', () => {
    const { out, state, frame } = setup({ terrainResolution: { maximumRaycast: 5 } });
    frame(null, ground(0), [0, 3, 10]);
    expect(out.position[1]).toBe(3);
    frame(null, ground(6), [0, -1, 10]);
    expect(out.position[1]).toBe(-1);
    expect(state.lift).toBe(0);
  });

  it('looks for the ground from maximumRaycast above the target over a camera far below it', () => {
    const { out, frame } = setup({ terrainResolution: { maximumRaycast: 5 } });
    frame(null, ground(0), [0, -8, 10]);
    expect(out.position[1]).toBeCloseTo(0.201, 6);
  });

  it('lifts at once and comes back down with terrainResolution damping', () => {
    const { out, frame } = setup({ terrainResolution: { damping: 0.5 } });
    frame(null, ground(0), [0, -1, 10]);
    expect(out.position[1]).toBeCloseTo(0.201, 6);

    expect(frame(null, ground(-5), [0, -1, 10])).toBe(true);
    expect(out.position[1]).toBeGreaterThan(-1);
    expect(out.position[1]).toBeLessThan(0.201);

    for (let i = 0; i < 100; i++) frame(null, ground(-5), [0, -1, 10]);
    expect(out.position[1]).toBeCloseTo(-1, 3);
    expect(frame(null, ground(-5), [0, -1, 10])).toBe(false);
  });

  it('lets a camera that rises on its own come off the ground without the damping lifting it higher', () => {
    const { out, frame } = setup({ terrainResolution: { damping: 1 } });
    frame(null, ground(0), [0, -2, 10]);
    frame(null, ground(0), [0, -1, 10]);
    expect(out.position[1]).toBeCloseTo(0.201, 6);
    frame(null, ground(0), [0, 3, 10]);
    expect(out.position[1]).toBe(3);
  });

  it('lifts along referenceUp', () => {
    const { out, frame } = setup();
    vec3.set(out.referenceUp, 0, 0, 1);
    frame(null, planes(2, 0), [0, 10, -1]);
    expect(out.position[2]).toBeCloseTo(0.201, 6);
    expect(out.position[1]).toBe(10);
  });

  it('keeps the target where the Aim put it on screen', () => {
    const { out, frame } = setup();
    const before = onScreen(shot(cameraState.create(), [0, -1, 10]));
    frame(null, ground(0), [0, -1, 10]);
    const after = onScreen(out);
    for (let i = 0; i < 3; i++) expect(after[i]).toBeCloseTo(before[i], 6);
  });

  it("pushes the camera toward the Body's target, keeping the Aim's where it was on screen", () => {
    const { out, state, frame } = setup();
    vec3.set(out.target, 1, 0, 8);
    out.hasTarget = true;
    frame(walls(9.5), null, [1, 0, 9]);
    frame(walls(9.5), null, [1, 0, 10]);
    expect(state.colliding).toBe(true);
    expect(out.position[0]).toBeCloseTo(1, 9);
    expect(out.position[2]).toBeCloseTo(9.299, 6);
    expect(onScreen(out)[2]).toBeCloseTo(-1, 6);
  });

  it("keeps the camera on the Aim's target's side when it stands on the Body's", () => {
    const { out, frame } = setup();
    vec3.set(out.target, 1, 0, 10);
    out.hasTarget = true;
    frame(walls(9.5), null, [1, 0, 9]);
    frame(walls(9.5), null, [1, 0, 10]);
    expect(out.position[2]).toBeLessThan(9.4);
    expect(out.position[0]).toBeLessThan(1);
  });

  it('keeps looking the same way when it pushes the camera past the point the Aim looks at', () => {
    const { out, state, params } = setup();
    out.hasTarget = true;
    const frame = (position: Vec3, lookAt: Vec3) => {
      shot(out, position);
      vec3.copy(out.lookAtTarget, lookAt);
      lookRotation(out.quaternion, out.position, out.lookAtTarget, out.referenceUp, quat.identity(out.quaternion));
      decollider.update(out, state, params, walls(2), null, 0.1, false);
    };
    frame([0, 0, 1.5], [0, 0, 0]);
    frame([0, 0, 10], [0, 0, 6]);
    expect(out.position[2]).toBeCloseTo(1.799, 6);
    expect(vec3.transformQuat(vec3.create(), [0, 0, -1], out.quaternion)[2]).toBeCloseTo(-1, 6);
  });

  it('pushes a camera that touches an obstacle toward its target, cameraRadius off it', () => {
    const { out, state, frame } = setup();
    frame(walls(10.1), null);
    expect(out.position[2]).toBeCloseTo(9.899, 6);
    expect(state.colliding).toBe(true);
    expect(state.displacement).toBeCloseTo(0.101, 6);
  });

  it('leaves the camera behind an obstacle it doesn’t touch', () => {
    const { out, state, frame } = setup();
    frame(walls(5), null);
    expect(out.position[2]).toBe(10);
    expect(state.colliding).toBe(false);
  });

  it('keeps pushing a camera that went deeper into an obstacle than cameraRadius', () => {
    const { out, state, frame } = setup();
    const rock = walls(9.5, 12);
    frame(rock, null, [0, 0, 9]);
    expect(out.position[2]).toBe(9);
    frame(rock, null, [0, 0, 10.5]);
    expect(out.position[2]).toBeCloseTo(9.299, 6);
    frame(rock, null, [0, 0, 11]);
    expect(out.position[2]).toBeCloseTo(9.299, 6);
    expect(state.colliding).toBe(true);
  });

  it('keeps a camera that came out the far side of an obstacle in front of it', () => {
    const { out, state, frame } = setup();
    const rock = walls(9.5, 12);
    frame(rock, null, [0, 0, 9]);
    frame(rock, null, [0, 0, 11]);
    frame(rock, null, [0, 0, 13]);
    expect(out.position[2]).toBeCloseTo(9.299, 6);
    expect(state.colliding).toBe(true);
  });

  it('stops a camera that passes a thin obstacle in one frame in front of it', () => {
    const { out, frame } = setup();
    const slab = walls(9.5, 9.6);
    frame(slab, null, [0, 0, 9]);
    frame(slab, null, [0, 0, 11]);
    expect(out.position[2]).toBeCloseTo(9.299, 6);
  });

  it('asks only whether anything blocks the way from last frame', () => {
    const { out, frame } = setup();
    const slab = walls(9.5, 9.6);
    const asked: [Vec3, Vec3, number][] = [];
    const blocks = (from: Vec3, to: Vec3, radius: number) => {
      asked.push([[...from], [...to], radius]);
      return slab.cast(from, to, radius) < 1;
    };
    frame({ ...slab, blocks }, null, [0, 0, 9]);
    frame({ ...slab, blocks }, null, [0, 0, 11]);
    expect(out.position[2]).toBeCloseTo(9.299, 6);
    expect(asked).toContainEqual([[0, 0, 9], [0, 0, 11], 0.2]);
  });

  it('slides a camera behind an obstacle it ran into along it', () => {
    const { out, frame } = setup();
    frame(walls(5), null, [0, 0, 4]);
    frame(walls(5), null, [0, 0, 10]);
    frame(walls(5), null, [3, 0, 10]);
    expect(out.position[2]).toBeCloseTo(4.799, 3);
    expect(out.position[0]).toBeCloseTo(1.44, 2);
  });

  it('pushes a standing camera that an obstacle moves onto', () => {
    const { out, state, frame } = setup();
    frame(walls(10.5), null);
    frame(walls(9.9), null);
    expect(state.colliding).toBe(true);
    expect(out.position[2]).toBeCloseTo(9.699, 6);
  });

  it('keeps pushing a camera that an obstacle moved over', () => {
    const { out, frame } = setup();
    frame(walls(10.1, 12), null);
    frame(walls(9.5, 11.5), null);
    expect(out.position[2]).toBeCloseTo(9.299, 6);
  });

  it('keeps the camera minimumDistanceFromTarget and cameraRadius off its target, up to an obstacle in between', () => {
    const { out, state, frame } = setup({ decollision: { minimumDistanceFromTarget: 1 } });
    frame(walls(10.1), null);
    frame(walls(1.3), null);
    expect(out.position[2]).toBeCloseTo(1.201, 6);
    frame(walls(0.5), null);
    expect(out.position[2]).toBeCloseTo(0.499, 6);
    expect(state.colliding).toBe(true);
  });

  it('keeps a camera nearer its target than minimumDistanceFromTarget out of an obstacle in between', () => {
    const { out, state, frame } = setup({ decollision: { minimumDistanceFromTarget: 1 } });
    frame(walls(0.5), null, [0, 0, 0.2]);
    frame(walls(0.5), null, [0, 0, 1]);
    expect(out.position[2]).toBeCloseTo(0.499, 6);
    expect(state.colliding).toBe(true);
  });

  it('lets the camera go once nothing stands between it and its target', () => {
    const { out, state, frame } = setup();
    frame(walls(9.5, 12), null, [0, 0, 9]);
    frame(walls(9.5, 12), null, [0, 0, 13]);
    expect(state.colliding).toBe(true);
    frame(walls(20), null, [0, 0, 13]);
    expect(state.colliding).toBe(false);
    expect(out.position[2]).toBe(13);
  });

  it('stops a camera on its way back before an obstacle in its way', () => {
    const { out, frame } = setup({ decollision: { damping: 0.5 } });
    frame(walls(5), null, [0, 0, 4]);
    frame(walls(5), null, [0, 0, 10]);
    frame(walls(20), null, [0, 0, 10]);
    expect(out.position[2]).toBeLessThan(6.5);
    for (let i = 0; i < 50; i++) frame(walls(7), null, [0, 0, 10]);
    expect(out.position[2]).toBeCloseTo(6.799, 3);
  });

  it('moves back out along a wall the camera touches beside the line to its target', () => {
    const { out, frame } = setup({ cameraRadius: 0.4 });
    frame(walls(5), null, [0, 0, 4]);
    frame(walls(5), null);
    expect(out.position[2]).toBeCloseTo(4.599, 6);
    frame(planes(0, 0.3), null);
    expect(out.position[2]).toBe(10);
  });

  it('stops a camera moving back out that swings through a wall in one frame', () => {
    const { out, state, frame } = setup({ decollision: { damping: 0.5 } });
    frame(walls(10.1), null);
    frame(walls(20), null);
    expect(state.displacement).toBeGreaterThan(0);
    frame(planes(0, 3), null, [6, 0, 8]);
    expect(out.position[0]).toBeLessThan(3);
  });

  it('moves back out with decollision damping once the camera is clear', () => {
    const { out, frame } = setup({ decollision: { damping: 0.5 } });
    frame(walls(10.1), null);
    expect(frame(walls(20), null)).toBe(true);
    expect(out.position[2]).toBeGreaterThan(9.899);
    expect(out.position[2]).toBeLessThan(10);
  });

  it('holds the nearest push for smoothingTime', () => {
    const { out, frame } = setup({ decollision: { smoothingTime: 0.25 } });
    frame(walls(10.1), null);
    expect(frame(walls(20), null)).toBe(true);
    expect(out.position[2]).toBeCloseTo(9.899, 6);
    frame(walls(20), null);
    frame(walls(20), null);
    expect(out.position[2]).toBe(10);
  });

  it('lifts a camera that the push sank into the ground at once', () => {
    const { out, frame } = setup({ terrainResolution: { damping: 2 } });
    // Halfway to the camera, a cast from the target enters what the camera stands in.
    const box: Obstacles = { cast: (from, to) => (vec3.distance(from, to) < 0.01 ? 0 : 0.5) };
    frame(box, ground(2.5), [0, 3, 10]);
    expect(out.position[2]).toBeCloseTo(5, 2);
    expect(out.position[1]).toBeCloseTo(2.701, 3);
  });

  it('keeps coming down with terrainResolution damping after a push sank the camera into the ground', () => {
    const settings = { terrainResolution: { damping: 0.5 } };
    const pushed = setup(settings);
    const free = setup(settings);
    pushed.frame(walls(5), ground(-0.05), [0, -1, 4]);
    pushed.frame(walls(5), ground(-0.05), [0, -1, 10]);
    free.frame(null, ground(-0.05), [0, -1, 10]);
    pushed.frame(walls(5), ground(-0.55), [0, -1, 10]);
    free.frame(null, ground(-0.55), [0, -1, 10]);
    expect(free.state.lift).toBeGreaterThan(0.652);
    expect(pushed.state.lift).toBeCloseTo(free.state.lift, 9);
  });

  it('starts over undamped on activation', () => {
    const { out, frame } = setup({ terrainResolution: { damping: 1 }, decollision: { damping: 1 } });
    frame(walls(10.1), ground(0), [0, -1, 10]);
    frame(null, null, [0, -1, 10], true);
    expect(out.position).toEqual([0, -1, 10]);
  });

  it('leaves the camera as is with decollision and terrainResolution off', () => {
    const { out, state, frame } = setup({ decollision: { enabled: false }, terrainResolution: { enabled: false } });
    expect(frame(walls(10.1), ground(0), [0, -1, 10])).toBe(false);
    expect(out.position).toEqual([0, -1, 10]);
    expect(state.colliding).toBe(false);
  });
});
