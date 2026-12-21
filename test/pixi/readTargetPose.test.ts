import { Container3D } from '@pixi/3d';
import { describe, expect, it } from 'vitest';

import * as targetPose from '../../src/core/targetPose';

import { readTargetPose } from '../../src/pixi/readTargetPose';

describe('readTargetPose', () => {
  it('reads the current world position and rotation through scaled parents', () => {
    const parent = new Container3D({ position: { x: 1, y: 2, z: 3 }, scale: 2 });
    parent.rotation.y = Math.PI / 2;
    const child = new Container3D({ position: { x: 0, y: 0, z: 1 } });
    parent.addChild(child);

    const pose = targetPose.create();
    readTargetPose(pose, child);

    [3, 2, 3].forEach((value, i) => expect(pose.position[i]).toBeCloseTo(value, 5));
    [0, Math.SQRT1_2, 0, Math.SQRT1_2].forEach((value, i) => expect(pose.rotation[i]).toBeCloseTo(value, 5));
    expect(pose.hasRotation).toBe(true);
  });

  it('keeps the last rotation at a scale of 0, which has none', () => {
    const container = new Container3D();
    container.rotation.y = Math.PI / 2;
    const pose = targetPose.create();
    readTargetPose(pose, container);
    const rotation = [...pose.rotation];

    container.scale = 0;
    container.position.x = 5;
    readTargetPose(pose, container);

    expect(pose.position[0]).toBe(5);
    expect(pose.rotation).toEqual(rotation);
  });
});
