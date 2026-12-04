import { vec3 } from 'math';
import { describe, expect, it } from 'vitest';

import { DeoccluderExtension } from '../../../src/core/extension/DeoccluderExtension';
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
  const extension = new DeoccluderExtension({ cameraRadius: 0.2, damping: 0, dampingWhenOccluded: 0 });
  camera.addExtension(extension);
  klipp.add(camera);
  return { klipp, camera, extension };
}

describe('DeoccluderExtension', () => {
  it("moves the camera in front of klipp's obstacles, after the Aim, with a lower shot quality on screen", () => {
    const { klipp, camera } = scene(wall(5));
    klipp.update(0.1);
    expect(camera.state.position[2]).toBeCloseTo(4.8, 2);
    expect(klipp.shot.shotQuality).toBeCloseTo(0.8, 12);
  });

  it("uses obstacles of its own in place of klipp's", () => {
    const { klipp, camera, extension } = scene(wall(5));
    extension.obstacles = wall(12);
    klipp.update(0.1);
    expect(camera.state.position[2]).toBe(10);
  });

  it('leaves the camera alone without any obstacles', () => {
    const { klipp, camera } = scene(null);
    klipp.update(0.1);
    expect(camera.state.position[2]).toBe(10);
  });
});
