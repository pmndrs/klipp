import { quat, vec3 } from 'math';
import { describe, expect, it, vi } from 'vitest';

import * as cameraState from '../../src/core/cameraState';
import * as targetPose from '../../src/core/targetPose';
import { HardLookAtAim } from '../../src/core/aim/HardLookAtAim';
import { RotationComposerAim } from '../../src/core/aim/RotationComposerAim';
import { BlendCurves } from '../../src/core/blend/BlendCurves';
import { BlendHints } from '../../src/core/blend/BlendHints';
import { FollowBody } from '../../src/core/body/FollowBody';
import { HardLockToTargetBody } from '../../src/core/body/HardLockToTargetBody';
import type { CameraState } from '../../src/core/cameraState';
import { LensExtension } from '../../src/core/extension/LensExtension';
import { InputAxis } from '../../src/core/input/InputAxis';
import type { InputAxisOwner } from '../../src/core/input/InputAxisOwner';
import { register } from '../../src/core/internal';
import { Klipp } from '../../src/core/Klipp';
import { VirtualCamera, type CameraPiece, type CameraStateWriter } from '../../src/core/VirtualCamera';
import type { VirtualCameraOptions } from '../../src/core/VirtualCameraBase';

function addCamera(klipp: Klipp, name: string, options?: VirtualCameraOptions): VirtualCamera {
  const camera = new VirtualCamera(name, options);
  klipp.add(camera);
  return camera;
}

describe('VirtualCamera', () => {
  it('keeps the last target of a Body that loses its own, until another Body takes over', () => {
    const klipp = new Klipp();
    const camera = addCamera(klipp, 'a');
    const body = new FollowBody<targetPose.TargetPose | null>(targetPose.create());
    camera.body = body;
    camera.aim = new RotationComposerAim(null, { lookAt: 'body' });
    klipp.update(1 / 60);

    body.target = null;
    klipp.update(1 / 60);
    expect(camera.state).toMatchObject({ hasTarget: true, hasLookAtTarget: true });

    camera.body = new FollowBody<targetPose.TargetPose | null>(null);
    klipp.update(1 / 60);
    expect(camera.state).toMatchObject({ hasTarget: false, hasLookAtTarget: false });
  });

  it('forgets what the last Aim looked at once another Aim takes over', () => {
    const klipp = new Klipp();
    const camera = addCamera(klipp, 'a');
    camera.body = new FollowBody(targetPose.create());
    camera.aim = new RotationComposerAim(targetPose.create());
    klipp.update(1 / 60);
    expect(camera.state.hasLookAtTarget).toBe(true);

    camera.aim = { update: () => {} };
    klipp.update(1 / 60);
    expect(camera.state).toMatchObject({ hasTarget: true, hasLookAtTarget: false });
  });

  it.each([BlendHints.none, BlendHints.sphericalPosition])(
    'blends on smoothly when the outgoing camera loses its targets halfway (hint %i)',
    (hints) => {
      const run = (losesTargets: boolean): number[] => {
        const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.easeInOut, time: 1 } });
        const add = (name: string, priority: number, x: number) => {
          const target = targetPose.create();
          target.position[0] = x;
          const camera = addCamera(klipp, name, { priority, hints });
          const body = new FollowBody<targetPose.TargetPose | null>(target, { offset: [x / 2, 2, 4] });
          const aim = new HardLookAtAim<targetPose.TargetPose | null>(target);
          camera.body = body;
          camera.aim = aim;
          return { body, aim };
        };
        const outgoing = add('a', 1, 0);
        klipp.update(0);
        add('b', 2, 6);
        for (let i = 0; i < 40; i++) {
          if (losesTargets && i === 30) outgoing.body.target = outgoing.aim.target = null;
          klipp.update(1 / 60);
        }
        return [...klipp.shot.position, ...klipp.shot.quaternion];
      };
      expect(run(true)).toEqual(run(false));
    },
  );

  it('keeps noise out of the next frame when updated directly', () => {
    const camera = new VirtualCamera('a');
    const out = cameraState.create();
    camera.addNoise({
      update: (shot) => {
        shot.position[0] += 2;
      },
    });
    camera.update(out, 1 / 60, false);
    camera.update(out, 1 / 60, false);
    expect(out.position[0]).toBe(2);
  });

  it.each(['setBody', 'setAim', 'addExtension', 'addNoise'] as const)(
    'a stale %s cleanup leaves a later attachment of the same instance alone',
    (attach) => {
      const camera = new VirtualCamera('a');
      const piece = { update: vi.fn() };
      const remove = camera[attach](piece);
      remove();
      const current = camera[attach](piece);
      remove();
      camera.update(camera.state, 0, false);
      current();
      expect(piece.update).toHaveBeenCalledTimes(1);
    },
  );

  it('runs Body, Aim, Extension and Noise in that order, with dt, into the same state', () => {
    const controller = new VirtualCamera('a');
    const out = cameraState.create();
    controller.update(out, 0.1, false); // nothing registered yet

    controller.setBody({
      update: (state, dt) => {
        state.fov = dt * 20;
      },
    });
    controller.setAim({
      update: (state) => {
        state.fov *= 2;
      },
    });
    controller.addExtension({
      update: (state) => {
        state.fov += 100;
      },
    });
    controller.addNoise({
      update: (state) => {
        state.fov += 1;
      },
    });
    controller.update(out, 0.5, false);

    expect(out.fov).toBe(121); // ((10 * 2) + 100) + 1
  });

  it("runs an Extension with applyAfter: 'start' before the Body, 'body' between the Body and the Aim, 'finalize' after the Noise", () => {
    const camera = new VirtualCamera('a');
    const order: string[] = [];
    camera.setBody({ update: () => void order.push('body') });
    camera.setAim({ update: () => void order.push('aim') });
    camera.addExtension({ update: () => void order.push('extension') });
    camera.addExtension({ applyAfter: 'body', update: () => void order.push('confiner') });
    camera.addExtension({ applyAfter: 'finalize', update: () => void order.push('evaluator') });
    camera.addExtension({ applyAfter: 'start', update: () => void order.push('lens') });
    camera.addNoise({ update: () => void order.push('noise') });
    camera.update(cameraState.create(), 0.1, false);

    expect(order).toEqual(['lens', 'body', 'confiner', 'aim', 'extension', 'noise', 'evaluator']);
  });

  it("keeps the lens from an Extension with applyAfter: 'body' out of the next frame, and drops it once removed", () => {
    const klipp = new Klipp();
    const camera = addCamera(klipp, 'a', { initialState: { fov: 40, orthographicSize: 5 } });
    const remove = camera.addExtension({
      applyAfter: 'body',
      update: (out) => {
        out.fov *= 2;
        out.orthographicSize *= 2;
      },
    });
    for (let i = 0; i < 10; i++) klipp.update(1 / 60);
    expect([camera.state.fov, camera.state.orthographicSize]).toEqual([80, 10]);

    remove();
    klipp.update(1 / 60);
    expect([camera.state.fov, camera.state.orthographicSize]).toEqual([40, 5]);
  });

  it('only a literal `true` counts as still moving, not a truthy value a JavaScript piece leaks', () => {
    const camera = new VirtualCamera('a');
    // An expression-bodied arrow returns the assigned number.
    const leaky = (out: CameraState, dt: number) => (out.position[0] = dt);
    camera.setBody({ update: leaky as unknown as CameraStateWriter });
    expect(camera.update(cameraState.create(), 0.1, false)).toBe(false);
  });

  it('reports still moving when the Body, the Aim, or any Extension or Noise does', () => {
    const bodyActive = new VirtualCamera('body');
    bodyActive.setBody({ update: () => true });
    expect(bodyActive.update(cameraState.create(), 0.1, false)).toBe(true);

    const aimActive = new VirtualCamera('aim');
    aimActive.setAim({ update: () => true });
    expect(aimActive.update(cameraState.create(), 0.1, false)).toBe(true);

    const extensionActive = new VirtualCamera('extension');
    extensionActive.addExtension({ update: () => false });
    extensionActive.addExtension({ update: () => true }); // second one active - must not be short-circuited away
    expect(extensionActive.update(cameraState.create(), 0.1, false)).toBe(true);

    const noiseActive = new VirtualCamera('noise');
    noiseActive.addNoise({ update: () => false });
    noiseActive.addNoise({ update: () => true }); // second one reports active - must not be short-circuited away
    expect(noiseActive.update(cameraState.create(), 0.1, false)).toBe(true);

    const finalizeActive = new VirtualCamera('finalize');
    finalizeActive.addExtension({ applyAfter: 'finalize', update: () => true });
    expect(finalizeActive.update(cameraState.create(), 0.1, false)).toBe(true);
  });

  describe('justActivated', () => {
    it('is forwarded unchanged to every piece', () => {
      const controller = new VirtualCamera('a');
      const seen: boolean[] = [];
      controller.setBody({ update: (_out, _dt, justActivated) => void seen.push(justActivated) });
      controller.setAim({ update: (_out, _dt, justActivated) => void seen.push(justActivated) });
      controller.addExtension({ update: (_out, _dt, justActivated) => void seen.push(justActivated) });
      controller.addNoise({ update: (_out, _dt, justActivated) => void seen.push(justActivated) });

      controller.update(cameraState.create(), 0.1, true);
      controller.update(cameraState.create(), 0.1, false);

      expect(seen).toEqual([true, true, true, true, false, false, false, false]);
    });
  });

  describe('enabled', () => {
    it('skips a disabled piece and runs it in its own place once enabled, starting over', () => {
      const controller = new VirtualCamera('a');
      const seen: string[] = [];
      const piece = (name: string) => ({
        enabled: true,
        update: (_out: CameraState, _dt: number, justActivated: boolean) =>
          void seen.push(justActivated ? `${name}!` : name),
      });
      const body = piece('body');
      const aim = piece('aim');
      const offset = piece('offset');
      const deoccluder = piece('deoccluder');
      const shake = piece('shake');
      const finalShake = piece('finalShake');
      controller.setBody(body);
      controller.setAim(aim);
      controller.addExtension(offset);
      controller.addExtension(deoccluder);
      controller.addNoise(shake);
      controller.addNoise(finalShake);
      controller.update(cameraState.create(), 0.1, false);

      body.enabled = false;
      offset.enabled = false;
      shake.enabled = false;
      controller.update(cameraState.create(), 0.1, false);
      body.enabled = true;
      offset.enabled = true;
      shake.enabled = true;
      controller.update(cameraState.create(), 0.1, false);
      controller.update(cameraState.create(), 0.1, false);

      expect(seen).toEqual([
        ...['body', 'aim', 'offset', 'deoccluder', 'shake', 'finalShake'],
        ...['aim', 'deoccluder', 'finalShake'],
        ...['body!', 'aim', 'offset!', 'deoccluder', 'shake!', 'finalShake'],
        ...['body', 'aim', 'offset', 'deoccluder', 'shake', 'finalShake'],
      ]);
    });
  });

  describe('double-registration warning', () => {
    it('warns when a second Body or Aim replaces the first', () => {
      for (const [add, message] of [
        ['setBody', /a second Body replaced the first/],
        ['setAim', /a second Aim replaced the first/],
      ] as const) {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const camera = new VirtualCamera('cam');
        camera[add]({ update: () => {} });
        camera[add]({ update: () => {} });

        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledWith(expect.stringMatching(message));
        warn.mockRestore();
      }
    });

    it('keeps a Body or Aim set again without a warning', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const camera = new VirtualCamera('cam');
      const body = { update: () => {} };
      const aim = { update: () => {} };
      camera.setBody(body);
      camera.setAim(aim);
      const removeBody = camera.setBody(body);
      const removeAim = camera.setAim(aim);

      expect(warn).not.toHaveBeenCalled();
      expect(camera.body).toBe(body);
      expect(camera.aim).toBe(aim);
      removeBody();
      removeAim();
      expect(camera.body).toBeNull();
      expect(camera.aim).toBeNull();
    });

    it('does NOT warn for a single Body/Aim, or for stacked Extension/Noise', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const controller = new VirtualCamera('a');

      controller.setBody({ update: () => {} });
      controller.setAim({ update: () => {} });
      controller.addExtension({ update: () => {} });
      controller.addExtension({ update: () => {} });
      controller.addNoise({ update: () => {} });
      controller.addNoise({ update: () => {} });
      controller.addNoise({ update: () => {} });

      expect(warn).not.toHaveBeenCalled();
    });

    it('the warning message includes the current name, even if it changed after construction', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const controller = new VirtualCamera('original');
      controller.name = 'renamed';

      controller.setBody({ update: () => {} });
      controller.setBody({ update: () => {} });

      expect(warn).toHaveBeenCalledWith(expect.stringContaining('"renamed"'));
    });
  });

  describe('events', () => {
    it('re-dispatches activated only when this camera is the incoming one', () => {
      const klipp = new Klipp();
      const a = new VirtualCamera('a', { priority: 10 });
      const b = new VirtualCamera('b', { priority: 20 });
      const onA = vi.fn();
      const onB = vi.fn();
      a.addEventListener('activated', onA);
      b.addEventListener('activated', onB);

      klipp.add(a);
      expect(onA).toHaveBeenCalledTimes(1);
      expect(onA.mock.calls[0][0]).toMatchObject({ incoming: 'a', outgoing: null });
      expect(onB).not.toHaveBeenCalled();

      klipp.add(b);
      expect(onB).toHaveBeenCalledTimes(1);
      expect(onB.mock.calls[0][0]).toMatchObject({ incoming: 'b', outgoing: 'a' });
      expect(onA).toHaveBeenCalledTimes(1); // 'a' losing arbitration isn't its activation
    });

    it('re-dispatches deactivated only for the camera whose blend out just finished', () => {
      const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 0 } });
      const a = addCamera(klipp, 'a', { priority: 10 });
      const onDeactivated = vi.fn();
      a.addEventListener('deactivated', onDeactivated);

      klipp.update(0);
      addCamera(klipp, 'b', { priority: 20 });
      klipp.update(0);

      expect(onDeactivated).toHaveBeenCalledTimes(1);
      expect(onDeactivated.mock.calls[0][0]).toMatchObject({ outgoing: 'a' });
    });

    it('stops re-dispatching once the camera is removed', () => {
      const klipp = new Klipp();
      const a = addCamera(klipp, 'a', { active: false });
      const onActivated = vi.fn();
      a.addEventListener('activated', onActivated);

      klipp.remove(a);
      klipp[register]({ name: 'a', priority: 10, state: cameraState.create() });
      expect(onActivated).not.toHaveBeenCalled();
    });

    it('filters by the current name', () => {
      const klipp = new Klipp();
      const camera = addCamera(klipp, 'original', { active: false });
      const onActivated = vi.fn();
      camera.addEventListener('activated', onActivated);

      camera.name = 'renamed';
      camera.active = true;
      expect(onActivated).toHaveBeenCalledTimes(1);
      expect(onActivated.mock.calls[0][0]).toMatchObject({ incoming: 'renamed' });
    });

    it('re-dispatches blendCreated to both sides of the transition, and blendFinished to the one that settled', () => {
      const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
      const a = addCamera(klipp, 'a', { priority: 10 });
      const c = addCamera(klipp, 'c', { priority: 5 });
      const created = { a: vi.fn(), b: vi.fn(), c: vi.fn() };
      const finished = { a: vi.fn(), b: vi.fn() };
      a.addEventListener('blendCreated', created.a);
      c.addEventListener('blendCreated', created.c);
      a.addEventListener('blendFinished', finished.a);
      klipp.update(0);

      const b = new VirtualCamera('b', { priority: 20 });
      b.addEventListener('blendCreated', created.b);
      b.addEventListener('blendFinished', finished.b);
      klipp.add(b);
      klipp.update(0);
      klipp.update(1.1);

      expect([created.a, created.b, created.c].map((fn) => fn.mock.calls.length)).toEqual([1, 1, 0]);
      expect([finished.a, finished.b].map((fn) => fn.mock.calls.length)).toEqual([0, 1]);
    });
  });
});

/** A Body that puts the camera at a fixed point. */
const lock = (x: number): CameraPiece => ({ update: (out) => void vec3.set(out.position, x, 0, 0) });

const setup = () => {
  const klipp = new Klipp();
  return { klipp, camera: addCamera(klipp, 'a', { priority: 10 }) };
};

describe('VirtualCamera - pieces and registration', () => {
  it('runs its Body, Aim, Extensions and Noise every frame, and stops running a removed one', () => {
    const { klipp, camera } = setup();
    const ran: string[] = [];
    camera.body = { update: () => void ran.push('body') };
    camera.aim = { update: () => void ran.push('aim') };
    const removeExtension = camera.addExtension({ update: () => void ran.push('extension') });
    const removeNoise = camera.addNoise({ update: () => void ran.push('noise') });
    klipp.update(0.1);
    removeExtension();
    removeNoise();
    klipp.update(0.1);

    expect(ran).toEqual(['body', 'aim', 'extension', 'noise', 'body', 'aim']);
  });

  it('replaces its Body through the property, and warns only when a second one is added with setBody', () => {
    const { klipp, camera } = setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    camera.body = lock(1);
    camera.body = lock(2);
    expect(warn).not.toHaveBeenCalled();

    const removeFirst = camera.setBody(lock(3));
    expect(warn).toHaveBeenCalledOnce();

    removeFirst();
    expect(camera.body).toBeNull();
    klipp.update(0.1);
    expect(camera.state.position).toEqual([0, 0, 0]);
  });

  it('setBody(null) stops the current Body (real bug: it kept running)', () => {
    const { klipp, camera } = setup();
    camera.setBody(lock(1));
    camera.setBody(null);
    klipp.update(0.1);
    expect(camera.state.position).toEqual([0, 0, 0]);
  });

  it('removing a Body that was already replaced leaves the new one in place', () => {
    const { klipp, camera } = setup();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const removeOld = camera.setBody(lock(1));
    camera.setBody(lock(2));

    removeOld();
    klipp.update(0.1);
    expect(camera.state.position).toEqual([2, 0, 0]);
  });

  it("starts from the Klipp's initial state, or initialState over it, and primes its pieces from there", () => {
    const initialCameraState = cameraState.create();
    initialCameraState.fov = 35;
    const klipp = new Klipp({ initialCameraState });
    expect(addCamera(klipp, 'plain').state.fov).toBe(35);

    const rotation = quat.setAxisAngle(quat.create(), [0, 1, 0], 1);
    const camera = addCamera(klipp, 'seeded', { initialState: { position: [0, 0, 100], quaternion: rotation } });
    const primeBody = vi.fn();
    const primeAim = vi.fn();
    camera.body = { update: () => {}, primeFrom: primeBody } as CameraPiece;
    camera.aim = { update: () => {}, primeFrom: primeAim } as CameraPiece;

    expect(camera.state.fov).toBe(35);
    expect(primeBody).toHaveBeenCalledWith([0, 0, 100]);
    expect(primeAim).toHaveBeenCalledWith(rotation, [0, 1, 0]);
  });

  it('primes an Extension added before its first frame from initialState', () => {
    const klipp = new Klipp();
    const camera = addCamera(klipp, 'a', { initialState: { fov: 30 } });
    const early = vi.fn();
    camera.addExtension({ update: () => {}, primeFrom: early } as CameraPiece);
    klipp.update(0.1);
    const late = vi.fn();
    camera.addExtension({ update: () => {}, primeFrom: late } as CameraPiece);

    expect(early).toHaveBeenCalledWith({ fov: 30 });
    expect(late).not.toHaveBeenCalled();
  });

  it('primes only pieces set before its first frame (real bug: a later Body skipped the next reactivation reset)', () => {
    const klipp = new Klipp();
    const camera = addCamera(klipp, 'a', { initialState: { position: [0, 0, 100] } });
    const early = vi.fn();
    camera.body = { update: () => {}, primeFrom: early } as CameraPiece;
    klipp.update(0.1);
    const late = vi.fn();
    camera.body = { update: () => {}, primeFrom: late } as CameraPiece;

    expect(early).toHaveBeenCalledOnce();
    expect(late).not.toHaveBeenCalled();
  });

  it('tells its pieces each time it becomes the active camera, before its next update', () => {
    const klipp = new Klipp();
    const a = addCamera(klipp, 'a');
    const b = addCamera(klipp, 'b');
    a.priority = 10;
    const calls: string[] = [];
    a.body = { update: () => void calls.push('update'), onActivated: () => void calls.push('activated') };
    klipp.update(0.1);
    b.priority = 20;
    klipp.update(0.1);
    calls.length = 0;

    a.priority = 30;
    klipp.update(0.1);
    expect(calls).toEqual(['activated', 'update']);
  });

  describe('BlendHints.inheritPosition', () => {
    const shotRotation = quat.setAxisAngle(quat.create(), [0, 1, 0], 1);

    function setupShot() {
      const klipp = new Klipp();
      const shot = addCamera(klipp, 'shot', { priority: 10, initialState: { fov: 60 } });
      shot.body = {
        update: (out) => {
          vec3.set(out.position, 3, 2, 1);
          quat.copy(out.quaternion, shotRotation);
        },
      };
      klipp.update(0.1);
      return { klipp, shot };
    }

    it('primes every piece from the shot on screen each time the camera becomes active, and starts it fresh', () => {
      const { klipp, shot } = setupShot();
      const camera = addCamera(klipp, 'incoming', { hints: BlendHints.inheritPosition });
      const primeBody = vi.fn();
      const primeAim = vi.fn();
      const primeExtension = vi.fn();
      const firstFrames: { position: number[]; justActivated: boolean }[] = [];
      camera.body = {
        update: (out, _dt, justActivated) => void firstFrames.push({ position: [...out.position], justActivated }),
        primeFrom: primeBody,
      } as CameraPiece;
      camera.aim = { update: () => {}, primeFrom: primeAim } as CameraPiece;
      camera.addExtension({ update: () => {}, primeFrom: primeExtension } as CameraPiece);
      klipp.update(0.1);
      firstFrames.length = 0;

      camera.priority = 20;
      expect(primeBody).toHaveBeenLastCalledWith([3, 2, 1]);
      expect(primeAim).toHaveBeenLastCalledWith(shotRotation, [0, 1, 0]);
      expect(primeExtension).toHaveBeenLastCalledWith(expect.objectContaining({ fov: 60 }));
      klipp.update(0.1);
      expect(firstFrames[0]).toEqual({ position: [3, 2, 1], justActivated: true });

      camera.priority = 0;
      klipp.update(0.1);
      shot.body = { update: (out) => void vec3.set(out.position, -4, 0, 0) };
      klipp.update(3);
      camera.priority = 20;
      expect(primeBody).toHaveBeenLastCalledWith([-4, 0, 0]);
      expect(primeBody).toHaveBeenCalledTimes(2);
    });

    it('starts a damped Body and Lens from the shot and eases them to their own', () => {
      const { klipp } = setupShot();
      const camera = addCamera(klipp, 'incoming', { hints: BlendHints.inheritPosition });
      camera.body = new FollowBody(targetPose.create(), { damping: 1 });
      camera.addExtension(new LensExtension({ fov: 30, fovDamping: 1 }));
      klipp.update(0.1);

      camera.priority = 20;
      klipp.update(1 / 60);
      expect(vec3.distance(camera.state.position, [3, 2, 1])).toBeLessThan(0.2);
      expect(camera.state.fov).toBeGreaterThan(59);
      for (let i = 0; i < 600; i++) klipp.update(1 / 60);
      expect(vec3.distance(camera.state.position, [0, 0, 10])).toBeLessThan(0.01);
      expect(camera.state.fov).toBeCloseTo(30, 2);
    });

    it('keeps its own lens without a Lens Extension', () => {
      const { klipp } = setupShot();
      const camera = addCamera(klipp, 'incoming', { hints: BlendHints.inheritPosition, initialState: { fov: 40 } });
      camera.priority = 20;
      klipp.update(0.1);
      expect(camera.state.position).toEqual([3, 2, 1]);
      expect(camera.state.fov).toBe(40);
    });

    it('takes the blended shot when a blend is under way', () => {
      const { klipp } = setupShot();
      const other = addCamera(klipp, 'other');
      other.body = { update: (out) => void vec3.set(out.position, 13, 2, 1) };
      other.priority = 20;
      klipp.update(1);
      const camera = addCamera(klipp, 'incoming', { hints: BlendHints.inheritPosition });
      const primeBody = vi.fn();
      camera.body = { update: () => {}, primeFrom: primeBody } as CameraPiece;

      camera.priority = 30;
      expect(primeBody).toHaveBeenCalledWith([...klipp.shot.position]);
      expect(klipp.shot.position[0]).toBeGreaterThan(3);
      expect(klipp.shot.position[0]).toBeLessThan(13);
    });

    it('leaves the camera to its own state without the hint', () => {
      const { klipp } = setupShot();
      const camera = addCamera(klipp, 'incoming');
      const primeBody = vi.fn();
      camera.body = { update: () => {}, primeFrom: primeBody } as CameraPiece;
      camera.priority = 20;
      klipp.update(0.1);
      expect(primeBody).not.toHaveBeenCalled();
      expect(camera.state.position).toEqual([0, 0, 0]);
    });
  });

  it('turning active back on starts it fresh, like a first activation', () => {
    const { klipp, camera } = setup();
    const activations: boolean[] = [];
    camera.body = { update: (_out, _dt, justActivated) => void activations.push(justActivated) };
    klipp.update(0.1);
    klipp.update(0.1);
    camera.active = false;
    klipp.update(0.1);
    camera.active = true;
    klipp.update(0.1);

    expect(activations).toEqual([true, false, false, true]);
  });

  it('keeps Noise out of the next frame of a damped Body and Aim (real bug: it built up frame after frame)', () => {
    const { klipp, camera } = setup();
    const subject = targetPose.create();
    vec3.set(subject.position, 0, 0, -10);
    camera.body = new HardLockToTargetBody(targetPose.create(), { damping: 0.5 });
    camera.aim = new RotationComposerAim(subject, { damping: 0.5 });
    const yaw = quat.setAxisAngle(quat.create(), [0, 1, 0], Math.PI / 180);
    camera.addNoise({
      update: (out) => {
        out.position[0] += 1;
        quat.multiply(out.quaternion, out.quaternion, yaw);
      },
    });
    for (let i = 0; i < 300; i++) klipp.update(1 / 60);

    expect(klipp.shot.position[0]).toBeCloseTo(1, 6);
    for (let i = 0; i < 4; i++) expect(klipp.shot.quaternion[i]).toBeCloseTo(yaw[i], 6);
  });

  it('keeps an Extension out of the next frame of what no Body or Aim writes, like the look-at target or the lens', () => {
    const { klipp, camera } = setup();
    const fov = camera.state.fov;
    camera.addExtension({
      update: (out) => {
        out.lookAtTarget[0] += 1;
        out.fov *= 2;
      },
    });
    for (let i = 0; i < 10; i++) klipp.update(1 / 60);

    expect(camera.state.lookAtTarget[0]).toBe(1);
    expect(camera.state.fov).toBe(fov * 2);
  });

  it('starts every frame from a shot quality of 1, whatever its pieces scaled it to', () => {
    const { klipp, camera } = setup();
    const seen: number[] = [];
    camera.setBody({
      update: (out) => {
        seen.push(out.shotQuality);
        out.shotQuality *= 0.5;
      },
    });
    camera.addExtension({ update: (out) => void (out.shotQuality *= 0.8) });
    klipp.update(1 / 60);
    klipp.update(1 / 60);

    expect(seen).toEqual([1, 1]);
    expect(klipp.shot.shotQuality).toBeCloseTo(0.4, 12);
  });

  it('starts every frame from its own referenceUp, whatever a piece turned it to, and keeps it once the piece is gone', () => {
    const klipp = new Klipp();
    const camera = addCamera(klipp, 'a', { initialState: { referenceUp: [0, 0, 1] } });
    const seen: number[][] = [];
    camera.setBody({
      update: (out) => {
        seen.push([...out.referenceUp]);
        vec3.set(out.referenceUp, 1, 0, 0);
      },
    });
    const removeTilt = camera.addExtension({
      applyAfter: 'body',
      update: (out) => void vec3.set(out.referenceUp, 0, 1, 0),
    });
    klipp.update(1 / 60);
    klipp.update(1 / 60);
    expect(camera.state.referenceUp).toEqual([0, 1, 0]);
    removeTilt();
    camera.body = { update: () => {} };
    klipp.update(1 / 60);

    expect(seen).toEqual([
      [0, 0, 1],
      [0, 0, 1],
    ]);
    expect(camera.state.referenceUp).toEqual([0, 0, 1]);
  });

  it('priority, hints and name reach the arbitration while registered', () => {
    const { klipp, camera } = setup();
    const other = addCamera(klipp, 'b', { priority: 5 });
    klipp.update(0.1);
    expect(klipp.activeCameraName).toBe('a');

    camera.hints = BlendHints.sphericalPosition;
    expect(klipp.state.cameras.get('a')!.hints).toBe(BlendHints.sphericalPosition);
    other.priority = 20;
    expect(klipp.activeCameraName).toBe('b');
    other.name = 'renamed';
    expect(klipp.activeCameraName).toBe('renamed');
  });

  it('leaves the aspect of its pieces alone until a size is set', () => {
    const { klipp, camera } = setup();
    const composer = { update: () => {}, aspect: 16 / 9 };
    camera.body = composer;
    klipp.update(0.1);
    expect(composer.aspect).toBe(16 / 9);
  });

  it('passes the viewport aspect on to every piece that has one', () => {
    const { klipp, camera } = setup();
    const composer = { update: () => {}, aspect: 1 };
    const framing = { update: () => {}, aspect: 1 };
    camera.body = composer;
    camera.addExtension(framing);
    klipp.setSize(800, 400);
    klipp.update(0.1);

    expect([composer.aspect, framing.aspect]).toEqual([2, 2]);
  });

  it('passes the part of the viewport the insets leave free on to every piece that frames in it', () => {
    const { klipp, camera } = setup();
    const composer = { update: () => {}, aspect: 1, freeHeight: 1 };
    camera.body = composer;
    klipp.setSize(800, 600);
    klipp.setInsets({ left: 200, bottom: 300 });
    klipp.update(0.1);
    expect(composer).toMatchObject({ aspect: 2, freeHeight: 0.5 });

    klipp.setInsets({ left: 800 });
    klipp.update(0.1);
    expect(composer).toMatchObject({ aspect: 2, freeHeight: 0.5 });
  });

  it("passes the driven camera's projection on to every piece that has the field, even before a size is set", () => {
    const { klipp, camera } = setup();
    const composer = { update: () => {}, orthographic: false };
    const lens = { update: () => {} };
    camera.body = composer;
    camera.addExtension(lens);

    klipp.orthographic = true;
    klipp.update(0.1);
    expect(composer.orthographic).toBe(true);
    expect('orthographic' in lens).toBe(false);

    klipp.orthographic = false;
    klipp.update(0.1);
    expect(composer.orthographic).toBe(false);
  });
});

describe('VirtualCamera - inputAxes', () => {
  const owner = (axes: Record<string, InputAxis>): CameraPiece & InputAxisOwner => ({
    update: () => {},
    inputAxes: axes,
  });

  it('collects the axes of every piece by name and skips pieces without any', () => {
    const camera = new VirtualCamera('a');
    const radial = new InputAxis();
    const pan = new InputAxis();
    const zoom = new InputAxis();
    camera.setBody(owner({ radial }));
    camera.setAim(owner({ pan }));
    camera.addExtension(owner({ zoom }));
    camera.addNoise({ update: () => {} });

    expect(camera.inputAxes).toEqual({ radial, pan, zoom });
  });

  it('keeps the same object until the pieces change, then builds a new one', () => {
    const camera = new VirtualCamera('a');
    const pan = new InputAxis();
    const removeAim = camera.setAim(owner({ pan }));
    const first = camera.inputAxes;
    expect(camera.inputAxes).toBe(first);

    removeAim();
    expect(camera.inputAxes).not.toBe(first);
    expect(camera.inputAxes).toEqual({});

    const tilt = new InputAxis();
    camera.aim = owner({ tilt });
    expect(camera.inputAxes).toEqual({ tilt });
  });

  it('warns about a duplicate name and keeps the first axis', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const camera = new VirtualCamera('shot');
    const first = new InputAxis();
    camera.setBody(owner({ pan: first }));
    camera.setAim(owner({ pan: new InputAxis() }));

    expect(camera.inputAxes.pan).toBe(first);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"pan"'));
  });
});

describe('VirtualCamera - requestFrame', () => {
  it('points a piece and its axes at the camera, and back at none once removed, unless another took them', () => {
    const axis = new InputAxis();
    const piece = { update: () => {}, inputAxes: { x: axis }, camera: null as VirtualCamera | null };
    const first = new VirtualCamera('first');
    const second = new VirtualCamera('second');

    const removeFirst = first.addNoise(piece);
    expect(piece.camera).toBe(first);
    expect(axis.camera).toBe(first);
    removeFirst();
    expect(piece.camera).toBeNull();
    expect(axis.camera).toBeNull();

    const removeAgain = first.addNoise(piece);
    second.addNoise(piece);
    removeAgain();
    expect(piece.camera).toBe(second);
    expect(axis.camera).toBe(second);
  });

  it('asks for a frame when an axis of its pieces changes between frames, and not from its own frames', () => {
    const axis = new InputAxis({ damping: 0.5 });
    const camera = new VirtualCamera('a');
    camera.setBody({ update: () => {}, inputAxes: { x: axis } });
    const klipp = new Klipp();
    klipp.add(camera);
    const requested = vi.fn();
    klipp.subscribeFrameRequest(requested);

    axis.applyDelta(1);
    axis.setValue(2);
    axis.reset();
    expect(requested).toHaveBeenCalledTimes(3);

    camera.addExtension({ update: () => axis.setValue(axis.value) });
    requested.mockClear();
    for (let i = 0; i < 5; i++) klipp.update(0.1);
    expect(requested).not.toHaveBeenCalled();
  });

  it('asks its Klipp for a frame when a piece is added or removed, and not before it is in one', () => {
    const camera = new VirtualCamera('a');
    camera.addNoise({ update: () => {} });
    const klipp = new Klipp();
    klipp.add(camera);
    const requested = vi.fn();
    klipp.subscribeFrameRequest(requested);

    const removeBody = camera.setBody({ update: () => {} });
    const removeAim = camera.setAim({ update: () => {} });
    const removeExtension = camera.addExtension({ update: () => {} });
    const removeNoise = camera.addNoise({ update: () => {} });
    removeBody();
    removeAim();
    removeExtension();
    removeNoise();
    expect(requested).toHaveBeenCalledTimes(8);
  });
});
