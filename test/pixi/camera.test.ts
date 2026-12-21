import { Camera3D, Matrix4, Vector3 } from '@pixi/3d';
import { describe, expect, it } from 'vitest';

import * as cameraState from '../../src/core/cameraState';

import { readCameraState, writeCameraLens, writeCameraTransform } from '../../src/pixi/camera';

describe('camera', () => {
  it('reads back the transform and lens it wrote', () => {
    const state = cameraState.create();
    state.position = [1, 2, 3];
    state.quaternion = [0, 1, 0, 0];
    state.fov = 35;
    state.near = 0.5;
    state.far = 200;
    state.viewOffset = [0.25, -0.5];

    const camera = new Camera3D();
    writeCameraTransform(camera, state);
    writeCameraLens(camera, state, 800, 600);

    expect(readCameraState(cameraState.create(), camera)).toEqual(state);
  });

  it('writes the lens of the current mode, with the orthographic size as half the width', () => {
    const state = cameraState.create();
    state.fov = 35;
    state.orthographicSize = 3;

    const perspective = new Camera3D({ orthographicSize: 7 });
    writeCameraLens(perspective, state, 800, 600);
    expect(perspective).toMatchObject({ fov: 35, orthographicSize: 7 });

    const orthographic = new Camera3D({ mode: 'orthographic', fov: 70 });
    writeCameraLens(orthographic, state, 800, 600);
    expect(orthographic).toMatchObject({ fov: 70, orthographicSize: 4 });
  });

  it('leaves the orthographic size alone until the viewport has a size', () => {
    const camera = new Camera3D({ mode: 'orthographic', orthographicSize: 7 });
    writeCameraLens(camera, cameraState.create(), 0, 0);
    expect(camera.orthographicSize).toBe(7);
  });

  it('moves the image by the view offset, right and up, in both modes', () => {
    for (const mode of ['perspective', 'orthographic'] as const) {
      const camera = new Camera3D({ mode });
      const state = cameraState.create();
      const center = () => new Vector3(0, 0, -10).applyMatrix4(camera.computeProjection(800 / 600, new Matrix4()));

      state.viewOffset = [0.25, -0.5];
      writeCameraLens(camera, state, 800, 600);
      expect(center().x).toBeCloseTo(0.25, 6);
      expect(center().y).toBeCloseTo(-0.5, 6);

      state.viewOffset = [0, 0];
      writeCameraLens(camera, state, 800, 600);
      expect(center().x).toBeCloseTo(0, 6);
      expect(center().y).toBeCloseTo(0, 6);
    }
  });
});
