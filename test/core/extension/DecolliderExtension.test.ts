import { vec3 } from 'math';
import { describe, expect, it } from 'vitest';

import { DecolliderExtension } from '../../../src/core/extension/DecolliderExtension';
import { Klipp } from '../../../src/core/Klipp';
import type { Obstacles } from '../../../src/core/Obstacles';
import { VirtualCamera } from '../../../src/core/VirtualCamera';

/** A thin plane across `axis` at `level`, which a sphere can't pass from either side. */
const plane = (axis: number, level: number): Obstacles => ({
  cast(from, to, radius) {
    const side = Math.sign(from[axis] - level) || 1;
    const start = side * (from[axis] - level);
    const end = side * (to[axis] - level);
    if (start <= radius) return 0;
    return end < radius ? (start - radius) / (start - end) : 1;
  },
});

function scene(obstacles: Obstacles | null) {
  const klipp = new Klipp({ obstacles });
  const camera = new VirtualCamera('a');
  camera.body = { update: (out) => void vec3.set(out.position, 0, -1, 10) };
  camera.aim = {
    update: (out) => {
      vec3.set(out.lookAtTarget, 0, 0, 0);
      out.hasLookAtTarget = true;
    },
  };
  const extension = new DecolliderExtension({
    cameraRadius: 0.2,
    decollision: { damping: 0 },
    terrainResolution: { damping: 0 },
  });
  camera.addExtension(extension);
  klipp.add(camera);
  return { klipp, camera, extension };
}

describe('DecolliderExtension', () => {
  it("pushes the camera out of klipp's obstacles, after the Aim", () => {
    const { klipp, camera } = scene(plane(2, 10.1));
    klipp.update(0.1);
    expect(camera.state.position[2]).toBeLessThan(10);
    expect(klipp.shot.position[2]).toBeLessThan(10);
  });

  it("uses obstacles of its own in place of klipp's", () => {
    const { klipp, camera, extension } = scene(plane(2, 10.1));
    extension.obstacles = plane(2, 20);
    klipp.update(0.1);
    expect(camera.state.position[2]).toBe(10);
  });

  it('keeps the camera above its terrain, never above klipp’s obstacles', () => {
    const { klipp, camera, extension } = scene(plane(1, 0));
    klipp.update(0.1);
    expect(camera.state.position[1]).toBe(-1);

    extension.terrain = plane(1, 0);
    klipp.update(0.1);
    expect(camera.state.position[1]).toBeCloseTo(0.201, 6);
  });
});
