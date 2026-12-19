import { quat, vec3, type Vec3 } from 'math';
import { describe, expect, it, vi } from 'vitest';

import * as cameraState from '../../../src/core/cameraState';
import * as shotQualityEvaluator from '../../../src/core/extension/shotQualityEvaluator';
import type { CameraState } from '../../../src/core/cameraState';
import type { ShotQualityEvaluatorParams } from '../../../src/core/extension/shotQualityEvaluator';
import type { Obstacles } from '../../../src/core/Obstacles';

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

/** A camera at `[0, 0, z]` looking down `-z` at `target`, with the shot quality each frame starts from. */
function shot(out: CameraState, target: Vec3 = [0, 0, 0], z = 10): CameraState {
  vec3.set(out.position, 0, 0, z);
  quat.identity(out.quaternion);
  vec3.copy(out.lookAtTarget, target);
  out.hasLookAtTarget = true;
  out.shotQuality = 1;
  return out;
}

function setup(settings: Partial<ShotQualityEvaluatorParams> = {}) {
  const out = cameraState.create();
  const state = shotQualityEvaluator.createState();
  const params = shotQualityEvaluator.createParams(settings);
  const judge = (obstacles: Obstacles | null, target?: Vec3, z?: number) => {
    shotQualityEvaluator.update(shot(out, target, z), state, params, obstacles);
    return out.shotQuality;
  };
  return { out, state, params, judge };
}

describe('shotQualityEvaluator.update', () => {
  it('keeps its cast origin when an obstacle rates a second camera', () => {
    const { judge } = setup();
    const other = setup();
    const wall = walls(5);
    const quality = judge({
      cast(from, to, radius) {
        other.judge(wall, [0, 0, 6]);
        return wall.cast(from, to, radius);
      },
    });
    expect(quality).toBeCloseTo(0.2);
  });

  it('leaves a shot that sees its target as is, and never moves the camera', () => {
    const { out, state, judge } = setup();
    expect(judge(walls(12))).toBe(1);
    expect(state.occluded).toBe(false);
    expect(state.offScreen).toBe(false);
    expect(out.position).toEqual([0, 0, 10]);
  });

  it('scales the shot quality to 0.2 behind an obstacle, ignoring obstacles within minimumDistanceFromTarget', () => {
    const { state, judge } = setup({ minimumDistanceFromTarget: 1 });
    expect(judge(walls(5))).toBeCloseTo(0.2, 12);
    expect(state.occluded).toBe(true);

    expect(judge(walls(0.5))).toBe(1);
    expect(state.occluded).toBe(false);
  });

  it('casts a sphere of cameraRadius, and the line itself where the sphere would start on something', () => {
    const { judge, params } = setup({ cameraRadius: 0.5, minimumDistanceFromTarget: 0 });
    expect(judge(walls(10.3))).toBeCloseTo(0.2, 12);
    params.cameraRadius = 0;
    expect(judge(walls(10.3))).toBe(1);
    params.cameraRadius = 0.5;
    expect(judge(walls(-0.3))).toBe(1);
    expect(judge(walls(-0.3, 5))).toBeCloseTo(0.2, 12);
  });

  it('asks only whether anything blocks a ray, and casts a sphere all the way', () => {
    const { judge, params } = setup({ minimumDistanceFromTarget: 0 });
    const wall = walls(5);
    const blocks = vi.fn((from: Vec3, to: Vec3, radius: number) => wall.cast(from, to, radius) < 1);
    const obstacles = { ...wall, blocks };
    const cast = vi.spyOn(obstacles, 'cast');
    expect(judge(obstacles)).toBeCloseTo(0.2, 12);
    expect(blocks).toHaveBeenCalledOnce();
    expect(cast).not.toHaveBeenCalled();

    params.cameraRadius = 0.5;
    expect(judge(obstacles)).toBeCloseTo(0.2, 12);
    expect(blocks).toHaveBeenCalledOnce();
    expect(cast).toHaveBeenCalled();
  });

  it('scales the shot quality to 0.2 once for a target out of view, without casting for it', () => {
    const { state, judge } = setup();
    expect(judge(null, [0, 0, 20])).toBeCloseTo(0.2, 12);
    expect(state.offScreen).toBe(true);

    expect(judge(null, [0, 5, 0])).toBeCloseTo(0.2, 12);
    expect(judge(null, [0, 4, 0])).toBe(1);

    const hidden = walls(5);
    const cast = vi.spyOn(hidden, 'cast');
    expect(judge(hidden, [0, 5, 0])).toBeCloseTo(0.2, 12);
    expect(cast).not.toHaveBeenCalled();
    expect(state.occluded).toBe(false);
    expect(state.offScreen).toBe(true);
  });

  it('frames in the part of the view the insets leave free, with its aspect, its view offset and an orthographic lens', () => {
    const { out, params, state } = setup();
    const inView = (target: Vec3, viewOffset: [number, number] = [0, 0]) => {
      shot(out, target);
      out.viewOffset = viewOffset;
      shotQualityEvaluator.update(out, state, params, null);
      return !state.offScreen;
    };
    const halfHeight = 10 * Math.tan((25 * Math.PI) / 180);
    expect(inView([0, halfHeight * 0.9, 0])).toBe(true);
    params.freeHeight = 0.8;
    expect(inView([0, halfHeight * 0.9, 0])).toBe(false);
    expect(inView([0, halfHeight * 0.9, 0], [0, -0.2])).toBe(true);

    params.freeHeight = 1;
    params.aspect = 2;
    expect(inView([halfHeight * 1.9, 0, 0])).toBe(true);
    expect(inView([halfHeight * 2.1, 0, 0])).toBe(false);

    params.orthographic = true;
    out.orthographicSize = 3;
    expect(inView([5.9, 2.9, 0])).toBe(true);
    expect(inView([0, 3.1, 0])).toBe(false);
  });

  it('boosts the shot from nearLimit up to optimalDistance and down to farLimit, and not without optimalDistance', () => {
    const { judge, params } = setup({ nearLimit: 4, farLimit: 20, maxQualityBoost: 0.2 });
    expect(judge(null)).toBe(1);

    params.optimalDistance = 10;
    expect(judge(null, [0, 0, 0], 10)).toBeCloseTo(1.2, 12);
    expect(judge(null, [0, 0, 0], 7)).toBeCloseTo(1.1, 12);
    expect(judge(null, [0, 0, 0], 15)).toBeCloseTo(1.1, 12);
    expect(judge(null, [0, 0, 0], 3)).toBe(1);
    expect(judge(null, [0, 0, 0], 25)).toBe(1);
    expect(judge(walls(5), [0, 0, 0], 10)).toBeCloseTo(0.24, 12);
  });

  it('judges the Body target without an Aim one, and nothing when the camera stands on its only target', () => {
    const { out, state, params } = setup();
    shot(out);
    out.hasLookAtTarget = false;
    vec3.set(out.target, 0, 0, 0);
    out.hasTarget = true;
    shotQualityEvaluator.update(out, state, params, walls(5));
    expect(out.shotQuality).toBeCloseTo(0.2, 12);

    shot(out);
    out.hasLookAtTarget = false;
    vec3.copy(out.target, out.position);
    shotQualityEvaluator.update(out, state, params, walls(5));
    expect(out.shotQuality).toBe(1);
    expect(state.occluded).toBe(false);
  });
});
