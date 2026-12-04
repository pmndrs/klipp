import { vec3 } from 'math';
import { describe, expect, it } from 'vitest';

import { DeoccluderExtension } from '../../../src/core/extension/DeoccluderExtension';
import { ShotQualityEvaluatorExtension } from '../../../src/core/extension/ShotQualityEvaluatorExtension';
import { Klipp } from '../../../src/core/Klipp';
import type { Obstacles } from '../../../src/core/Obstacles';
import { VirtualCamera } from '../../../src/core/VirtualCamera';

/** A wall across `z` that blocks everything past it. */
const wall = (z: number): Obstacles => ({
  cast: (from, to, radius) => (to[2] + radius < z ? 1 : Math.max(0, (z - radius - from[2]) / (to[2] - from[2]))),
});

function scene(obstacles: Obstacles | null) {
  const klipp = new Klipp({ obstacles });
  const camera = new VirtualCamera('a');
  camera.body = { update: (out) => void vec3.set(out.position, 0, 0, 10) };
  camera.aim = {
    update: (out) => {
      vec3.set(out.lookAtTarget, 0, 0, 0);
      out.hasLookAtTarget = true;
    },
  };
  const evaluator = new ShotQualityEvaluatorExtension();
  camera.addExtension(evaluator);
  klipp.add(camera);
  return { klipp, camera, evaluator };
}

describe('ShotQualityEvaluatorExtension', () => {
  it("judges the shot against klipp's obstacles, or obstacles of its own in their place", () => {
    const { klipp, evaluator } = scene(wall(5));
    klipp.update(0.1);
    expect(klipp.shot.shotQuality).toBeCloseTo(0.2, 12);

    evaluator.obstacles = wall(12);
    klipp.update(0.1);
    expect(klipp.shot.shotQuality).toBe(1);
  });

  it('judges the finished shot, after a Deoccluder added later and after the Noise', () => {
    const { klipp, camera, evaluator } = scene(wall(5));
    camera.addExtension(new DeoccluderExtension({ cameraRadius: 0.2, damping: 0, dampingWhenOccluded: 0 }));
    klipp.update(0.1);
    expect(evaluator.state.occluded).toBe(false);
    expect(klipp.shot.shotQuality).toBeCloseTo(0.8, 12);

    camera.addNoise({ update: (out) => void vec3.set(out.position, 0, 0, 10) });
    klipp.update(0.1);
    expect(evaluator.state.occluded).toBe(true);
    expect(klipp.shot.shotQuality).toBeCloseTo(0.16, 12);
  });
});
