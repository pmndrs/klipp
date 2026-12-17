import { vec3, vec4 } from 'math';
import {
  BoxGeometry,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  Quaternion,
  Vector3,
} from 'three';
import { describe, expect, it, vi } from 'vitest';

import * as cameraState from '../../../src/core/cameraState';
import type { CameraState } from '../../../src/core/cameraState';
import type { TargetPose } from '../../../src/core/targetPose';

import { PositionComposerBodyThree } from '../../../src/three/body/PositionComposerBodyThree';

/** Screen position of `target` seen from `out`, through a real three.js camera as independent ground truth. */
function projectToScreen(out: CameraState, aspect: number, target: Vector3): Vector3 {
  const camera = new PerspectiveCamera(out.fov, aspect, 0.1, 1000);
  camera.position.fromArray(out.position);
  camera.quaternion.fromArray(out.quaternion);
  camera.updateMatrixWorld(true);
  return target.clone().project(camera);
}

/** The same, through a real orthographic camera showing `out.orthographicSize` above and below the center. */
function projectToScreenOrthographic(out: CameraState, aspect: number, target: Vector3): Vector3 {
  const size = out.orthographicSize;
  const camera = new OrthographicCamera(-size * aspect, size * aspect, size, -size, 0.1, 1000);
  camera.position.fromArray(out.position);
  camera.quaternion.fromArray(out.quaternion);
  camera.updateMatrixWorld(true);
  return target.clone().project(camera);
}

/** Distance from the camera to `target` along its forward axis, for an unrotated camera. */
const depthOf = (out: CameraState, target: Vector3): number => out.position[2] - target.z;

/** Runs one update on a throwaway state, so the next update damps instead of snapping. */
function warmUp(body: PositionComposerBodyThree): PositionComposerBodyThree {
  body.update(cameraState.create(), 0.016, false);
  return body;
}

describe('PositionComposerBodyThree', () => {
  it('centers the target at cameraDistance without touching rotation, and publishes it as out.target', () => {
    const target = new Vector3(5, 2, -30);
    const body = new PositionComposerBodyThree(target, { cameraDistance: 8, screenPosition: [0, 0], aspect: 1.5 });
    const out = cameraState.create();
    out.fov = 60;
    vec4.normalize(out.quaternion, [0, 0.2, 0, 0.98]);
    const rotation = vec4.clone(out.quaternion);

    body.update(out, 0.1, false);

    const projected = projectToScreen(out, 1.5, target);
    expect(projected.x).toBeCloseTo(0, 5);
    expect(projected.y).toBeCloseTo(0, 5);
    expect(vec3.distance(out.position, target.toArray())).toBeCloseTo(8, 5);
    expect(vec4.exactEquals(out.quaternion, rotation)).toBe(true);
    expect(out.hasTarget).toBe(true);
    expect(out.target).toEqual(target.toArray());
  });

  it('lands the target at screenPosition for any fov, aspect and camera rotation', () => {
    const target = new Vector3(10, 5, 10);
    const body = new PositionComposerBodyThree(target, { cameraDistance: 12, screenPosition: [0.5, -0.3], aspect: 2 });
    const out = cameraState.create();
    new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 3).toArray(out.quaternion);
    out.fov = 90;

    body.update(out, 0.1, false);

    const projected = projectToScreen(out, 2, target);
    expect(projected.x).toBeCloseTo(0.5, 4);
    expect(projected.y).toBeCloseTo(-0.3, 4);
  });

  describe('orthographic', () => {
    it('leaves out alone while the lens has no view, and frames normally once it has one again', () => {
      for (const orthographic of [true, false]) {
        const target = new Vector3(5, 2, -30);
        const body = new PositionComposerBodyThree(target, {
          cameraDistance: 8,
          screenPosition: [0.5, 0],
          aspect: 1,
          orthographic,
          deadZone: [0.1, 0.1],
          damping: 0.5,
        });
        const out = cameraState.create();
        out.orthographicSize = 0;
        out.fov = 0;
        body.update(out, 0.1, true);
        expect(out.position).toEqual([0, 0, 0]);

        out.orthographicSize = 4;
        out.fov = 50;
        body.update(out, 0.1, false);
        const project = orthographic ? projectToScreenOrthographic : projectToScreen;
        expect(project(out, 1, target).x).toBeCloseTo(0.5, 5);
      }
    });

    it('lands the target at screenPosition by orthographicSize, still cameraDistance away along the view', () => {
      const target = new Vector3(5, 2, -30);
      const body = new PositionComposerBodyThree(target, {
        cameraDistance: 8,
        screenPosition: [0.5, -0.3],
        aspect: 1.5,
        orthographic: true,
      });
      const out = cameraState.create();
      out.orthographicSize = 4;
      vec4.normalize(out.quaternion, [0, 0.2, 0, 0.98]);

      body.update(out, 0.1, false);

      const projected = projectToScreenOrthographic(out, 1.5, target);
      expect(projected.x).toBeCloseTo(0.5, 5);
      expect(projected.y).toBeCloseTo(-0.3, 5);
      const forward = vec3.transformQuat(vec3.create(), [0, 0, -1], out.quaternion);
      expect(vec3.dot(vec3.subtract(vec3.create(), target.toArray(), out.position), forward)).toBeCloseTo(8, 5);
    });

    it('measures the dead zone by orthographicSize, not by the field of view at cameraDistance', () => {
      const target = new Vector3(0, 0, -20);
      const body = new PositionComposerBodyThree(target, {
        cameraDistance: 8,
        aspect: 1,
        deadZone: [0.25, 0.25],
        orthographic: true,
      });
      const out = cameraState.create();
      out.orthographicSize = 2;
      body.update(out, 0.1, true);

      target.x = 0.7;
      body.update(out, 0.1, false);

      expect(projectToScreenOrthographic(out, 1, target).x).toBeCloseTo(0.25, 5);
    });
  });

  describe('targetOffset', () => {
    it("frames a point offset in the target's local space", () => {
      const target = new Object3D();
      target.position.set(0, 0, -20);
      target.rotation.set(0, Math.PI / 2, 0);
      const out = cameraState.create();

      new PositionComposerBodyThree(target, { cameraDistance: 8, aspect: 1, targetOffset: [1, 0, 0] }).update(
        out,
        0.1,
        false,
      );

      const point = target.position.clone().add(new Vector3(1, 0, 0).applyQuaternion(target.quaternion));
      const projected = projectToScreen(out, 1, point);
      expect(projected.x).toBeCloseTo(0, 5);
      expect(projected.y).toBeCloseTo(0, 5);
      expect(depthOf(out, point)).toBeCloseTo(8, 5);
      expect(vec3.distance(out.target, point.toArray())).toBeCloseTo(0, 10);
    });

    it("reads the target's rotation only for a non-zero offset", () => {
      const target = new Object3D();
      const read = vi.spyOn(target, 'getWorldQuaternion');
      const body = new PositionComposerBodyThree(target);
      body.update(cameraState.create(), 0.1, false);
      expect(read).not.toHaveBeenCalled();

      body.targetOffset[1] = 1;
      body.update(cameraState.create(), 0.1, false);
      expect(read).toHaveBeenCalled();
    });

    it('adds in world space for a fixed-point target, and takes a Vector3', () => {
      const out = cameraState.create();
      new PositionComposerBodyThree(new Vector3(0, 0, -20), {
        cameraDistance: 8,
        aspect: 1,
        targetOffset: new Vector3(2, 3, 0),
      }).update(out, 0.1, false);

      const projected = projectToScreen(out, 1, new Vector3(2, 3, -20));
      expect(projected.x).toBeCloseTo(0, 5);
      expect(projected.y).toBeCloseTo(0, 5);
    });
  });

  it('leaves out untouched without a target', () => {
    const out = cameraState.create();
    new PositionComposerBodyThree(null).update(out, 0.1, false);
    expect(out.position).toEqual([0, 0, 0]);
  });

  describe('dead zone', () => {
    it('ignores a target that moves within it', () => {
      const target = new Vector3(0, 0, -20);
      const body = new PositionComposerBodyThree(target, {
        cameraDistance: 10,
        screenPosition: [0, 0],
        aspect: 1,
        deadZone: [0.4, 0.4],
        damping: 0,
      });
      const out = cameraState.create();
      body.update(out, 0.1, false);
      const before = vec3.clone(out.position);

      target.set(0.5, 0, -20);
      body.update(out, 0.1, false);

      expect(out.position).toEqual(before);
    });

    it('without damping, snaps the target to the dead zone edge and stays there', () => {
      const target = new Vector3(20, 0, -20);
      const body = new PositionComposerBodyThree(target, {
        cameraDistance: 10,
        screenPosition: [0, 0],
        aspect: 1,
        deadZone: [0.1, 0.1],
        damping: 0,
      });
      const out = cameraState.create();

      // the first frame centers the target whatever the dead zone, so let it pass on a camera of its own
      body.update(cameraState.create(), 0.1, true);
      body.update(out, 0.1, false);
      expect(projectToScreen(out, 1, target).x).toBeCloseTo(0.1, 4);

      const atEdge = vec3.clone(out.position);
      body.update(out, 0.1, false); // the edge itself counts as inside
      expect(out.position).toEqual(atEdge);
    });

    it('with damping, eases toward the dead zone edge', () => {
      const target = new Vector3(20, 0, -20);
      const body = warmUp(
        new PositionComposerBodyThree(target, {
          cameraDistance: 10,
          screenPosition: [0, 0],
          aspect: 1,
          deadZone: [0.1, 0.1],
          damping: 0.3,
        }),
      );
      const out = cameraState.create();

      body.update(out, 0.016, false);
      expect(projectToScreen(out, 1, target).x).toBeGreaterThan(0.2);

      for (let i = 0; i < 300; i++) body.update(out, 0.016, false);
      expect(projectToScreen(out, 1, target).x).toBeCloseTo(0.1, 2);
    });

    it('finishes the move it started when the target walks into the dead zone, instead of freezing mid-motion', () => {
      const settle = (stepInside: boolean) => {
        const target = new Vector3(0, 0, -20);
        const body = new PositionComposerBodyThree(target, { deadZone: [0.6, 0.6], damping: 0.5 });
        const out = cameraState.create();
        body.update(out, 0.016, true);
        target.set(20, 0, -20);
        while (out.position[0] < 12) body.update(out, 0.016, false);
        // 14.6 is inside the dead zone both from here and from where the camera is heading
        if (stepInside) target.set(14.6, 0, -20);
        for (let i = 0; i < 600; i++) body.update(out, 0.016, false);
        return out.position[0];
      };

      expect(settle(true)).toBeCloseTo(settle(false), 4);
    });

    it('still dollies to cameraDistance while the target sits in it (real bug: it undid the dolly)', () => {
      for (const damping of [0, 0.3]) {
        const target = new Vector3(0, 0, -20);
        const body = new PositionComposerBodyThree(target, {
          cameraDistance: 10,
          aspect: 1,
          deadZone: [0.3, 0.3],
          damping,
        });
        const out = cameraState.create();
        body.update(out, 0.016, true);
        target.x = 5;
        for (let i = 0; i < 600; i++) body.update(out, 0.016, false);

        target.z -= 10;
        for (let i = 0; i < 600; i++) body.update(out, 0.016, false);
        expect(depthOf(out, target)).toBeCloseTo(10, 3);
        expect(projectToScreen(out, 1, target).x).toBeCloseTo(0.3, 3);
      }
    });

    it('never moves back toward the old direction when the target reverses after settling (real bug: stale damper velocity survived the freeze)', () => {
      const target = new Vector3(0, 0, -20);
      const body = new PositionComposerBodyThree(target, {
        cameraDistance: 10,
        screenPosition: [0, 0],
        aspect: 1,
        deadZone: [0.15, 0.15],
        damping: 0.3,
      });
      const out = cameraState.create();
      for (let i = 0; i < 40; i++) {
        target.x += 0.3;
        body.update(out, 0.016, false);
      }
      for (let i = 0; i < 300; i++) body.update(out, 0.016, false);

      let previousX = out.position[0];
      for (let i = 0; i < 60; i++) {
        target.x -= 0.3;
        body.update(out, 0.016, false);
        expect(out.position[0]).toBeLessThanOrEqual(previousX + 1e-9);
        previousX = out.position[0];
      }
    });
  });

  describe('depth dead zone', () => {
    it('without damping, snaps to the edge of the depth dead zone, not to cameraDistance', () => {
      const target = new Vector3(0, 0, -20);
      const body = new PositionComposerBodyThree(target, { cameraDistance: 10, screenPosition: [0, 0], aspect: 1 });
      body.depthDeadZone = 3;
      const out = cameraState.create();

      // the first frame centers the target whatever the dead zone, so let it pass on a camera of its own
      body.update(cameraState.create(), 0.1, true);
      body.update(out, 0.1, false);

      expect(depthOf(out, target)).toBeCloseTo(13, 4);
    });

    it('lands the target at screenPosition at the depth it keeps, not at cameraDistance (real bug)', () => {
      const target = new Vector3(0, 0, -12.5);
      const body = new PositionComposerBodyThree(target, {
        cameraDistance: 10,
        screenPosition: [0.5, 0],
        aspect: 1,
        damping: 0,
      });
      body.depthDeadZone = 3;
      const out = cameraState.create();

      // the first frame centers the target whatever the dead zone, so let it pass on a camera of its own
      body.update(cameraState.create(), 0.1, true);
      body.update(out, 0.1, false);

      expect(depthOf(out, target)).toBeCloseTo(12.5, 5);
      expect(projectToScreen(out, 1, target).x).toBeCloseTo(0.5, 4);
    });

    it('tolerates gradual drift inside it over many frames (real bug: a frozen desired depth fought the target)', () => {
      const target = new Vector3(0, 0, -10);
      const body = new PositionComposerBodyThree(target, {
        cameraDistance: 10,
        screenPosition: [0, 0],
        aspect: 1,
        deadZone: [0, 0],
        damping: 0.3,
      });
      body.depthDeadZone = 20;
      const out = cameraState.create();
      body.update(out, 0.016, false);
      const before = vec3.clone(out.position);

      for (let i = 0; i < 20; i++) {
        target.z -= 0.3;
        body.update(out, 0.016, false);
      }

      expect(out.position).toEqual(before);
    });

    it('with damping, eases the depth toward cameraDistance', () => {
      const target = new Vector3(0, 0, -20);
      const body = warmUp(
        new PositionComposerBodyThree(target, {
          cameraDistance: 10,
          screenPosition: [0, 0],
          aspect: 1,
          deadZone: [0, 0],
          damping: 0.3,
        }),
      );
      const out = cameraState.create();

      body.update(out, 0.016, false);
      expect(depthOf(out, target)).toBeGreaterThan(11);

      for (let i = 0; i < 300; i++) body.update(out, 0.016, false);
      expect(depthOf(out, target)).toBeCloseTo(10, 2);
    });
  });

  describe('justActivated', () => {
    it('snaps to the composed shot from a stale position, where a plain update would ease', () => {
      const run = (justActivated: boolean) => {
        const target = new Vector3(0, 0, -20);
        const body = new PositionComposerBodyThree(target, {
          cameraDistance: 10,
          screenPosition: [0, 0],
          aspect: 1,
          deadZone: [0, 0],
          damping: 0.5,
        });
        const out = cameraState.create();
        body.update(out, 0.016, true);
        body.update(out, 0.016, false);
        target.set(40, -12, -30);
        body.update(out, 0.016, justActivated);
        return projectToScreen(out, 1, target);
      };

      const snapped = run(true);
      expect(snapped.x).toBeCloseTo(0, 4);
      expect(snapped.y).toBeCloseTo(0, 4);
      const eased = run(false);
      expect(Math.abs(eased.x) + Math.abs(eased.y)).toBeGreaterThan(0.01);
    });

    it('skips both dead zones, which would otherwise hide the jump', () => {
      const target = new Vector3(0, 0, -20);
      const body = new PositionComposerBodyThree(target, {
        cameraDistance: 10,
        screenPosition: [0, 0],
        aspect: 1,
        deadZone: [0.9, 0.9],
        damping: 0,
      });
      body.depthDeadZone = 5;
      const out = cameraState.create();
      body.update(out, 0.016, true);

      target.set(0.5, 0, -23);
      body.update(out, 0.016, true);

      expect(projectToScreen(out, 1, target).x).toBeCloseTo(0, 4);
      expect(depthOf(out, target)).toBeCloseTo(10, 4);
    });
  });

  it('a reactivation snaps even when the target only resolves a frame later (real bug: it eased from the old shot)', () => {
    const ref: { current: Object3D | null } = { current: new Object3D() };
    ref.current!.position.set(0, 0, -20);
    const body = new PositionComposerBodyThree(ref, { cameraDistance: 10, deadZone: [0.9, 0.9], damping: 0.5 });
    const out = cameraState.create();
    body.update(out, 0.016, true);
    ref.current!.position.set(5, 0, -20);
    for (let i = 0; i < 5; i++) body.update(out, 0.016, false);

    ref.current = null;
    body.update(out, 0.016, true);
    ref.current = new Object3D();
    ref.current.position.set(40, -12, -30);
    body.update(out, 0.016, false);

    expect(projectToScreen(out, 1, ref.current.position).x).toBeCloseTo(0, 4);
    expect(depthOf(out, ref.current.position)).toBeCloseTo(10, 4);
  });

  it('maxSpeed caps how fast damping closes the gap', () => {
    const target = new Vector3(20, 0, -10);
    const run = (maxSpeed: number) => {
      const body = new PositionComposerBodyThree(target, {
        cameraDistance: 10,
        screenPosition: [0, 0],
        aspect: 1,
        deadZone: [0, 0],
        damping: 1,
      });
      body.maxSpeed = maxSpeed;
      warmUp(body);
      const out = cameraState.create();
      body.update(out, 0.05, false);
      return out.position[0];
    };

    expect(run(2)).toBeLessThan(run(Infinity));
  });

  describe('primeFrom', () => {
    it('makes the next activation ease from the primed position, once', () => {
      const target = new Vector3(0, 0, -20);
      const body = new PositionComposerBodyThree(target, {
        cameraDistance: 10,
        screenPosition: [0, 0],
        aspect: 1,
        deadZone: [0, 0],
        damping: 0.5,
      });
      const out = cameraState.create();
      vec3.set(out.position, 0, 0, 50);
      body.primeFrom();

      body.update(out, 0.016, true);
      expect(out.position[2]).toBeLessThan(50);
      expect(out.position[2]).toBeGreaterThan(-10);

      target.set(40, -12, -30);
      body.update(out, 0.016, true); // a later activation snaps as usual
      expect(projectToScreen(out, 1, target).x).toBeCloseTo(0, 4);
    });

    it('is used up even when the target is not resolved yet on that activation', () => {
      const body = new PositionComposerBodyThree(
        { current: null },
        { cameraDistance: 10, screenPosition: [0, 0], aspect: 1, deadZone: [0, 0], damping: 0.5 },
      );
      const out = cameraState.create();
      vec3.set(out.position, 0, 0, 50);
      body.primeFrom();
      body.update(out, 0.016, true);
      expect(out.position).toEqual([0, 0, 50]);

      body.target = new Vector3(0, 0, -20);
      body.update(out, 0.016, true);
      expect(out.position[2]).toBeCloseTo(-10, 5);
    });

    it('still eases from the primed position when the target only resolves a frame later', () => {
      const body = new PositionComposerBodyThree({ current: null }, { cameraDistance: 10, damping: 0.5 });
      const out = cameraState.create();
      vec3.set(out.position, 0, 0, 50);
      body.primeFrom();
      body.update(out, 0.016, true);

      body.target = new Vector3(0, 0, -20);
      body.update(out, 0.016, false);

      expect(out.position[2]).toBeLessThan(50);
      expect(out.position[2]).toBeGreaterThan(-10);
    });
  });

  describe('target extent', () => {
    // fov 90 makes a screen unit equal cameraDistance (10) world units, so extents read directly
    function nudgeFromCenter(target: Object3D | Vector3, body: PositionComposerBodyThree, x = 1.5) {
      const out = cameraState.create();
      out.fov = 90;
      body.update(out, 0.1, false);
      const position = target instanceof Vector3 ? target : target.position;
      position.set(x, 0, -20);
      body.update(out, 0.1, false);
      return projectToScreen(out, 1, position.clone()).x;
    }

    it("a radius makes the dead zone react to the target's edge", () => {
      const point = new Vector3(0, 0, -20);
      expect(
        nudgeFromCenter(
          point,
          new PositionComposerBodyThree(point, {
            cameraDistance: 10,
            screenPosition: [0, 0],
            aspect: 1,
            deadZone: [0.2, 0.2],
            damping: 0,
          }),
        ),
      ).toBeCloseTo(0.15, 4);

      const sphere = new Vector3(0, 0, -20);
      const body = new PositionComposerBodyThree(sphere, {
        cameraDistance: 10,
        screenPosition: [0, 0],
        aspect: 1,
        deadZone: [0.2, 0.2],
        damping: 0,
        hardLimit: [0, 0],
        radius: 1,
      });
      expect(nudgeFromCenter(sphere, body)).toBeCloseTo(0.1, 4); // edge at 0.2, center 0.1 short of it
    });

    it('a size works like a radius, and a rotated box uses its oriented extent', () => {
      const box = new Vector3(0, 0, -20);
      const body = new PositionComposerBodyThree(box, {
        cameraDistance: 10,
        screenPosition: [0, 0],
        aspect: 1,
        deadZone: [0.2, 0.2],
        damping: 0,
        hardLimit: [0, 0],
        size: [2, 2, 2],
      });
      expect(nudgeFromCenter(box, body)).toBeCloseTo(0.1, 4);

      const rotated = new Object3D();
      rotated.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 4);
      rotated.position.set(0, 0, -20);
      const rotatedBody = new PositionComposerBodyThree(rotated, {
        cameraDistance: 10,
        screenPosition: [0, 0],
        aspect: 1,
        deadZone: [0.2, 0.2],
        damping: 0,
        hardLimit: [0, 0],
        size: [2, 2, 2],
      });
      expect(nudgeFromCenter(rotated, rotatedBody)).toBeCloseTo(0.2 - Math.SQRT2 / 10, 4);
    });

    it('measures a mesh target on its own, and again only after recalculateSize()', () => {
      const mesh = new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial());
      mesh.position.set(10, 0, -20);
      // the dead zone half-width sits between the 3x and 9x extents, so a stale size shows clearly
      const body = new PositionComposerBodyThree(mesh, {
        cameraDistance: 10,
        screenPosition: [0, 0],
        aspect: 1,
        deadZone: [0.6, 0.6],
        damping: 0,
      });
      const out = cameraState.create();
      out.fov = 90;
      // the first frame centers the target whatever the dead zone, so let it pass on a camera of its own
      body.update(cameraState.create(), 0.1, true);
      body.update(out, 0.1, false);
      expect(projectToScreen(out, 1, mesh.position.clone()).x).toBeCloseTo(0.5, 4); // half-extent 1 detected

      // raw vertex edits are the one change three.js never syncs into a cached bounding box
      const grow = () => {
        const position = mesh.geometry.attributes.position;
        for (let i = 0; i < position.count; i++) {
          position.setXYZ(i, position.getX(i) * 3, position.getY(i) * 3, position.getZ(i) * 3);
        }
      };
      grow();
      body.update(out, 0.1, false);
      expect(projectToScreen(out, 1, mesh.position.clone()).x).toBeCloseTo(0.5, 4); // still the cached size

      body.recalculateSize();
      body.update(out, 0.1, false);
      const afterRecalc = vec3.clone(out.position);
      expect(projectToScreen(out, 1, mesh.position.clone()).x).toBeCloseTo(0.3, 4); // half-extent 3

      grow();
      body.update(out, 0.1, false);
      expect(out.position).toEqual(afterRecalc); // recalculateSize() measured once, not every frame
    });

    it('keeps a recalculateSize() asked for while the dead zone and hard limit are off', () => {
      const mesh = new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial());
      const body = new PositionComposerBodyThree(mesh, { deadZone: [0.6, 0.6], damping: 0 });
      const extent = () => (body as unknown as { pose: TargetPose }).pose.extent.size;
      const out = cameraState.create();
      body.update(out, 0.1, false);
      expect(extent()).toEqual([2, 2, 2]);

      body.deadZone = [0, 0];
      const position = mesh.geometry.attributes.position;
      for (let i = 0; i < position.count; i++)
        position.setXYZ(i, position.getX(i) * 3, position.getY(i) * 3, position.getZ(i) * 3);
      body.recalculateSize();
      body.update(out, 0.1, false);
      body.deadZone = [0.6, 0.6];
      body.update(out, 0.1, false);
      expect(extent()).toEqual([6, 6, 6]);
    });

    it('an extent larger than the dead zone settles at the center instead of oscillating (real bug)', () => {
      const target = new Vector3(0, 0, -20);
      const body = new PositionComposerBodyThree(target, {
        cameraDistance: 10,
        screenPosition: [0, 0],
        aspect: 1,
        deadZone: [0.2, 0.2],
        damping: 0,
        hardLimit: [0, 0],
        radius: 2,
      });
      const out = cameraState.create();
      body.update(out, 0.1, true);

      target.set(0.3, 0, -20);
      body.update(out, 0.1, false);
      const first = out.position[0];
      body.update(out, 0.1, false);

      expect(out.position[0]).toBeCloseTo(first, 8);
      expect(projectToScreen(out, 1, target).x).toBeCloseTo(0, 4);
    });

    it('an extent larger than hardLimit settles at the center too (real bug)', () => {
      const target = new Vector3(20, 0, -20);
      const body = warmUp(
        new PositionComposerBodyThree(target, {
          cameraDistance: 10,
          screenPosition: [0, 0],
          aspect: 1,
          deadZone: [0.1, 0.1],
          damping: 5,
          hardLimit: [0.15, 0.15],
          radius: 2,
        }),
      );
      const out = cameraState.create();

      body.update(out, 0.1, false);
      const first = projectToScreen(out, 1, target).x;
      body.update(out, 0.1, false);

      expect(projectToScreen(out, 1, target).x).toBeCloseTo(first, 4);
      expect(first).toBeCloseTo(0, 4);
    });
  });

  describe('hardLimit', () => {
    it('keeps the target inside it even when heavy damping would leave it outside, measured to its edge', () => {
      const pointTarget = new Vector3(20, 0, -10);
      const point = warmUp(
        new PositionComposerBodyThree(pointTarget, {
          cameraDistance: 10,
          screenPosition: [0, 0],
          aspect: 1,
          deadZone: [0.1, 0.1],
          damping: 5,
          hardLimit: [0.15, 0.15],
        }),
      );
      const out = cameraState.create();
      point.update(out, 0.1, false);
      expect(projectToScreen(out, 1, pointTarget).x).toBeCloseTo(0.15, 4);

      const sphereTarget = new Vector3(20, 0, -10);
      const sphere = warmUp(
        new PositionComposerBodyThree(sphereTarget, {
          cameraDistance: 10,
          screenPosition: [0, 0],
          aspect: 1,
          deadZone: [0.1, 0.1],
          damping: 5,
          hardLimit: [0.15, 0.15],
          radius: 1,
        }),
      );
      const sphereOut = cameraState.create();
      sphereOut.fov = 90;
      sphere.update(sphereOut, 0.1, false);
      expect(projectToScreen(sphereOut, 1, sphereTarget).x).toBeCloseTo(0.05, 4);
    });

    it('still applies when the target sits inside a larger dead zone (real bug: the dead zone returned early)', () => {
      const target = new Vector3(0, 0, -20);
      const body = new PositionComposerBodyThree(target, {
        cameraDistance: 10,
        screenPosition: [0, 0],
        aspect: 1,
        deadZone: [0.4, 0.4],
        damping: 0,
        hardLimit: [0.1, 0.1],
      });
      const out = cameraState.create();
      body.update(out, 0.1, false);
      const before = vec3.clone(out.position);

      target.set(0.5, 0, -20);
      body.update(out, 0.1, false);

      expect(out.position).not.toEqual(before);
    });

    it('does nothing when the damped result is already inside it', () => {
      const target = new Vector3(20, 0, -20);
      const run = (hardLimit: [number, number]) => {
        const out = cameraState.create();
        new PositionComposerBodyThree(target, {
          cameraDistance: 10,
          screenPosition: [0, 0],
          aspect: 1,
          deadZone: [0.2, 0.2],
          damping: 0.3,
          hardLimit,
        }).update(out, 0.016, false);
        return out.position;
      };
      expect(run([1000, 1000])).toEqual(run([0, 0]));
    });
  });

  describe('lookahead', () => {
    const dt = 1 / 60;

    function moving(setup: (body: PositionComposerBodyThree) => void) {
      const target = new Vector3();
      const body = new PositionComposerBodyThree(target, { cameraDistance: 10 });
      body.lookaheadTime = 0.5;
      body.lookaheadSmoothing = 10;
      setup(body);
      const out = cameraState.create();
      body.update(out, dt, true);
      return { target, body, out };
    }

    it('places out.target ahead of a moving target, and leaves it raw by default', () => {
      const { target, body, out } = moving(() => {});
      for (let i = 0; i < 120; i++) {
        target.x += 10 * dt;
        body.update(out, dt, false);
      }
      expect(out.target[0] - target.x).toBeCloseTo(5, 1); // 0.5 s ahead at 10 units/s

      body.lookaheadTime = 0;
      body.update(out, dt, false);
      expect(out.target).toEqual(target.toArray());
    });

    it('leads in full from the second frame when turned on while the target moves', () => {
      const { target, body, out } = moving((body) => (body.lookaheadTime = 0));
      for (let i = 0; i < 60; i++) {
        target.x += 10 * dt;
        body.update(out, dt, false);
      }
      body.lookaheadTime = 0.5;
      for (let i = 0; i < 2; i++) {
        target.x += 10 * dt;
        body.update(out, dt, false);
      }
      expect(out.target[0] - target.x).toBeCloseTo(5, 1);
    });

    it('starts over on activation and when the target changes', () => {
      const { target, body, out } = moving(() => {});
      for (let i = 0; i < 60; i++) {
        target.x += 10 * dt;
        body.update(out, dt, false);
      }
      body.update(out, dt, true);
      expect(out.target[0]).toBeCloseTo(target.x, 4);

      for (let i = 0; i < 60; i++) {
        target.x += 10 * dt;
        body.update(out, dt, false);
      }
      const other = new Vector3(100, 0, -20);
      body.target = other;
      body.update(out, dt, false);
      expect(out.target).toEqual(other.toArray());
    });

    it('ignoreY drops the vertical part of the prediction', () => {
      const { target, body, out } = moving((body) => (body.lookaheadIgnoreY = true));
      for (let i = 0; i < 120; i++) {
        target.y += 10 * dt;
        body.update(out, dt, false);
      }
      expect(out.target[1]).toBeCloseTo(target.y, 4);
    });
  });
});
