import { quat, vec3, type Vec3 } from 'math';
import { describe, expect, it } from 'vitest';

import * as cameraSpace from '../../../src/core/cameraSpace';
import * as cameraState from '../../../src/core/cameraState';
import * as deoccluder from '../../../src/core/extension/deoccluder';
import type { CameraState } from '../../../src/core/cameraState';
import type { DeoccluderParams } from '../../../src/core/extension/deoccluder';
import type { Obstacles } from '../../../src/core/Obstacles';

const scratch: Vec3 = [0, 0, 0];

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

/** `obstacles` standing on a floor at height `y`, which a sphere can't pass either. */
function onFloor(y: number, obstacles: Obstacles): Obstacles {
  return {
    cast(from, to, radius) {
      const start = from[1] - y;
      const end = to[1] - y;
      if (start <= radius) return 0;
      const fraction = end < radius ? (start - radius) / (start - end) : 1;
      return Math.min(fraction, obstacles.cast(from, to, radius));
    },
  };
}

/** A camera at `[0, 0, z]` looking down `-z` at the origin, as a Body and Aim leave it. */
function shot(out: CameraState, z = 10): CameraState {
  vec3.set(out.position, 0, 0, z);
  quat.identity(out.quaternion);
  vec3.set(out.lookAtTarget, 0, 0, 0);
  out.hasLookAtTarget = true;
  out.shotQuality = 1;
  return out;
}

function setup(settings: Partial<DeoccluderParams> = {}) {
  const out = cameraState.create();
  const state = deoccluder.createState();
  const params = deoccluder.createParams({ cameraRadius: 0.2, damping: 0, dampingWhenOccluded: 0, ...settings });
  const frame = (obstacles: Obstacles | null, z = 10, justActivated = false) =>
    deoccluder.update(shot(out, z), state, params, obstacles, 0.1, justActivated);
  return { out, state, params, frame };
}

describe('deoccluder.update', () => {
  it('keeps its cast and push direction when an obstacle updates a second camera', () => {
    const { frame, out } = setup();
    const other = setup();
    const wall = walls(5);
    frame({
      cast(from, to, radius) {
        other.frame(wall, -10);
        return wall.cast(from, to, radius);
      },
    });
    expect(out.position[2]).toBeCloseTo(4.8, 2);
  });

  it('moves the camera in front of a wall between it and its target, cameraRadius off it', () => {
    const { out, state, frame } = setup();
    frame(walls(5));
    expect(out.position[2]).toBeCloseTo(4.8, 2);
    expect(out.position[0]).toBe(0);
    expect(state.occluded).toBe(true);
    expect(state.displacement).toBeCloseTo(5.2, 2);
  });

  it('lowers the shot quality while an obstacle stands in the way, also before it moves, but not on the way back', () => {
    const { out, frame } = setup({ damping: 1, minimumOcclusionTime: 0.15 });
    frame(walls(12));
    expect(out.shotQuality).toBe(1);

    frame(walls(5));
    expect(out.position[2]).toBe(10);
    expect(out.shotQuality).toBeCloseTo(0.8, 12);

    frame(walls(5));
    frame(walls(5));
    expect(out.position[2]).toBeCloseTo(4.8, 2);
    expect(out.shotQuality).toBeCloseTo(0.8, 12);

    frame(walls(12));
    expect(out.position[2]).toBeLessThan(10);
    expect(out.shotQuality).toBe(1);
  });

  it('leaves the camera alone with a clear way, without obstacles or without a target', () => {
    const { out, state, frame } = setup();
    frame(walls(12));
    expect(out.position[2]).toBe(10);
    expect(state.occluded).toBe(false);

    frame(null);
    expect(out.position[2]).toBe(10);

    const lost = setup();
    shot(lost.out).hasLookAtTarget = false;
    deoccluder.update(lost.out, lost.state, lost.params, walls(5), 0.1, false);
    expect(lost.out.position[2]).toBe(10);
  });

  it("uses the Body's target without an Aim's, but not one the camera stands on", () => {
    const { out, state, params } = setup();
    const body = (target: Vec3) => {
      shot(out).hasLookAtTarget = false;
      vec3.copy(out.target, target);
      out.hasTarget = true;
      deoccluder.update(out, state, params, walls(5), 0.1, false);
    };
    body([0, 0, 0]);
    expect(out.position[2]).toBeCloseTo(4.8, 2);
    body([0, 0, 10]);
    expect(out.position[2]).toBe(10);
  });

  it('ignores obstacles nearer the target than minimumDistanceFromTarget, and never comes nearer itself', () => {
    const { out, frame } = setup();
    frame(walls(0.2));
    expect(out.position[2]).toBe(10);

    frame(walls(0.6));
    expect(out.position[2]).toBeCloseTo(0.501, 6);
  });

  it('checks the line itself where a sphere would start on something, like the floor under the target', () => {
    const { out, state, frame } = setup();
    frame(onFloor(-0.1, walls()));
    expect(out.position[2]).toBe(10);
    expect(state.occluded).toBe(false);

    frame(onFloor(-0.1, walls(5)));
    expect(out.position[2]).toBeCloseTo(4.8, 2);
    expect(state.occluded).toBe(true);
  });

  it('looks for obstacles only distanceLimit past the nearest point', () => {
    const { out, frame, params } = setup({ distanceLimit: 3 });
    frame(walls(8));
    expect(out.position[2]).toBe(10);

    params.distanceLimit = 9;
    frame(walls(8));
    expect(out.position[2]).toBeCloseTo(7.8, 2);
  });

  it('takes a cameraRadius and minimumDistanceFromTarget below 0 as 0', () => {
    const { out, frame } = setup({ cameraRadius: -1, minimumDistanceFromTarget: -1 });
    frame(walls(5));
    expect(out.position[2]).toBeCloseTo(4.999, 6);
  });

  it('keeps the target where it was on screen', () => {
    const { out, state, params } = setup();
    const turned = shot(out);
    quat.setAxisAngle(turned.quaternion, [0, 1, 0], 0.2);
    const before = vec3.normalize([0, 0, 0], cameraSpace.fromWorld(scratch, out.position, out.quaternion, [0, 0, 0]));
    deoccluder.update(out, state, params, walls(5), 0.1, false);
    const after = vec3.normalize([0, 0, 0], cameraSpace.fromWorld(scratch, out.position, out.quaternion, [0, 0, 0]));
    for (let i = 0; i < 3; i++) expect(after[i]).toBeCloseTo(before[i], 9);
    expect(vec3.length(out.position)).toBeCloseTo(4.8, 2);
  });

  it('eases in with dampingWhenOccluded and back with damping, moving until it settles', () => {
    const { out, frame } = setup({ dampingWhenOccluded: 0.2, damping: 0.4 });
    expect(frame(walls(12))).toBe(false);
    expect(frame(walls(5))).toBe(true);
    expect(out.position[2]).toBeLessThan(10);
    expect(out.position[2]).toBeGreaterThan(4.8);
    for (let i = 0; i < 40; i++) frame(walls(5));
    expect(out.position[2]).toBeCloseTo(4.799, 6);
    expect(frame(walls(5))).toBe(false);

    expect(frame(walls(12))).toBe(true);
    expect(out.position[2]).toBeGreaterThan(4.8);
    expect(out.position[2]).toBeLessThan(10);
    for (let i = 0; i < 60; i++) frame(walls(12));
    expect(out.position[2]).toBe(10);
    expect(frame(walls(12))).toBe(false);
  });

  it('stops moving in once the way clears mid-approach, and eases back from there', () => {
    const { out, frame } = setup({ dampingWhenOccluded: 0.2, damping: 0.4 });
    frame(walls(12));
    frame(walls(5));
    frame(walls(5));
    const reached = out.position[2];
    expect(reached).toBeGreaterThan(4.9);
    frame(walls(12));
    expect(out.position[2]).toBeGreaterThanOrEqual(reached);
    expect(out.position[2]).toBeLessThan(10);
  });

  it('moves for an obstacle only once it has stood in the way for minimumOcclusionTime, asking for frames until then', () => {
    const { out, state, frame } = setup({ minimumOcclusionTime: 0.25 });
    frame(walls(12));
    for (let i = 0; i < 3; i++) {
      expect(frame(walls(5))).toBe(true);
      expect(out.position[2]).toBe(10);
      expect(state.occluded).toBe(true);
    }
    expect(frame(walls(5))).toBe(false);
    expect(out.position[2]).toBeCloseTo(4.8, 2);

    frame(walls(12));
    expect(out.position[2]).toBe(10);
    frame(walls(5));
    frame(walls(12));
    expect(out.position[2]).toBe(10);
  });

  it('keeps moving back while a new obstacle waits for minimumOcclusionTime', () => {
    const { out, frame } = setup({ minimumOcclusionTime: 0.25, dampingWhenOccluded: 0, damping: 0.4 });
    frame(walls(12));
    for (let i = 0; i < 4; i++) frame(walls(5));
    expect(out.position[2]).toBeCloseTo(4.8, 2);
    for (let i = 0; i < 3; i++) frame(walls(12));
    const returning = out.position[2];
    expect(returning).toBeLessThan(10);
    frame(walls(5));
    expect(out.position[2]).toBeGreaterThan(returning);
  });

  it('waits after a short break only as long as the break lasted', () => {
    const { out, frame } = setup({ minimumOcclusionTime: 0.25 });
    frame(walls(12));
    for (let i = 0; i < 4; i++) frame(walls(5));
    frame(walls(12));
    frame(walls(5));
    expect(out.position[2]).toBe(10);
    frame(walls(5));
    expect(out.position[2]).toBeCloseTo(4.8, 2);
  });

  it('keeps a long occlusion when minimumOcclusionTime grows past how long it has lasted so far', () => {
    const { out, params, frame } = setup({ minimumOcclusionTime: 0.25 });
    frame(walls(12));
    for (let i = 0; i < 10; i++) frame(walls(5));
    params.minimumOcclusionTime = 0.5;
    frame(walls(5));
    expect(out.position[2]).toBeCloseTo(4.8, 2);
  });

  it('holds the nearest distance obstacles moved it to for smoothingTime, asking for frames until it lets go', () => {
    const { out, frame } = setup({ smoothingTime: 0.3 });
    frame(walls(5));
    expect(frame(walls(8))).toBe(true);
    expect(out.position[2]).toBeCloseTo(4.8, 2);
    expect(frame(walls(12))).toBe(true);
    expect(out.position[2]).toBeCloseTo(4.8, 2);
    expect(frame(walls(12))).toBe(false);
    expect(out.position[2]).toBe(10);
  });

  it('moves nearer at once for a nearer obstacle, and holds a new distance once the last hold ends', () => {
    const { out, frame } = setup({ smoothingTime: 0.3 });
    frame(walls(5));
    frame(walls(3));
    expect(out.position[2]).toBeCloseTo(2.8, 2);
    for (let i = 0; i < 3; i++) frame(walls(5));
    expect(out.position[2]).toBeCloseTo(4.8, 2);
    frame(walls(8));
    expect(out.position[2]).toBeCloseTo(4.8, 2);
  });

  it('moves at once on activation, whatever minimumOcclusionTime', () => {
    const { out, frame } = setup({ minimumOcclusionTime: 1 });
    frame(walls(5), 10, true);
    expect(out.position[2]).toBeCloseTo(4.8, 2);
  });

  it('keeps an occluded camera at the wall as its Body moves it back, without lagging', () => {
    const { out, frame } = setup({ dampingWhenOccluded: 0.2, damping: 0.4 });
    frame(walls(5));
    frame(walls(5), 12);
    expect(out.position[2]).toBeCloseTo(4.799, 6);
  });

  it('starts over on activation, snapping to the wall', () => {
    const { out, frame } = setup({ dampingWhenOccluded: 0.2, damping: 0.4 });
    frame(walls(12));
    frame(walls(5), 10, true);
    expect(out.position[2]).toBeCloseTo(4.799, 6);
  });
});
