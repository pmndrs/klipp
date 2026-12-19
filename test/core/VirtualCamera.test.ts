import { quat, vec3 } from 'math';
import { describe, expect, it, vi } from 'vitest';

import * as cameraState from '../../src/core/cameraState';
import * as targetPose from '../../src/core/targetPose';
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
  it('runs Body, Aim, Extension and Noise in that order, with dt, into the same state', () => {
    const controller = new VirtualCamera('a');
    const out = cameraState.create();
    controller.update(out, 0.1); // nothing registered yet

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
    controller.update(out, 0.5);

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
    camera.update(cameraState.create(), 0.1);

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
    expect(camera.update(cameraState.create(), 0.1)).toBe(false);
  });

  it('reports still moving when the Body, the Aim, or any Extension or Noise does', () => {
    const bodyActive = new VirtualCamera('body');
    bodyActive.setBody({ update: () => true });
    expect(bodyActive.update(cameraState.create(), 0.1)).toBe(true);

    const aimActive = new VirtualCamera('aim');
    aimActive.setAim({ update: () => true });
    expect(aimActive.update(cameraState.create(), 0.1)).toBe(true);

    const extensionActive = new VirtualCamera('extension');
    extensionActive.addExtension({ update: () => false });
    extensionActive.addExtension({ update: () => true }); // second one active - must not be short-circuited away
    expect(extensionActive.update(cameraState.create(), 0.1)).toBe(true);

    const noiseActive = new VirtualCamera('noise');
    noiseActive.addNoise({ update: () => false });
    noiseActive.addNoise({ update: () => true }); // second one reports active - must not be short-circuited away
    expect(noiseActive.update(cameraState.create(), 0.1)).toBe(true);

    const finalizeActive = new VirtualCamera('finalize');
    finalizeActive.addExtension({ applyAfter: 'finalize', update: () => true });
    expect(finalizeActive.update(cameraState.create(), 0.1)).toBe(true);
  });

  describe('piece runs', () => {
    it.each([true, false])('starts a piece only with a shot to begin from, initialState = %s', (initial) => {
      const controller = new VirtualCamera('a', initial ? { initialState: { fov: 30 } } : undefined);
      const events: string[] = [];
      const piece = (name: string) => ({
        start: () => void events.push(`start ${name}`),
        update: () => void events.push(name),
      });
      controller.setBody(piece('body'));
      controller.setAim(piece('aim'));
      controller.addExtension(piece('extension'));
      controller.addNoise(piece('noise'));

      controller.update(cameraState.create(), 0.1);
      controller.update(cameraState.create(), 0.1);

      const order = ['body', 'aim', 'extension', 'noise'];
      const starts = initial ? order.map((name) => `start ${name}`) : [];
      expect(events).toEqual([...starts, ...order, ...order]);
    });

    function recordRun() {
      const events: string[] = [];
      const piece: CameraPiece = {
        start: () => void events.push('start'),
        reset: () => void events.push('reset'),
        update: () => void events.push('frame'),
        stop: () => void events.push('end'),
      };
      return { piece, events };
    }

    it('stops the old owner before another camera starts the same piece', () => {
      const a = new VirtualCamera('a');
      const b = new VirtualCamera('b');
      const { piece, events } = recordRun();
      const remove = a.setBody(piece);
      a.update(a.state, 0);
      b.addNoise(piece);
      expect(a.body).toBeNull();
      remove();
      a.update(a.state, 0);
      b.update(b.state, 0);
      expect(events).toEqual(['frame', 'end', 'frame']);
    });

    it('keeps the old camera available for cleanup until the new camera takes ownership', () => {
      const a = new VirtualCamera('a');
      const b = new VirtualCamera('b');
      const piece: CameraPiece = {
        camera: null,
        update: () => {},
        stop: () => expect(piece.camera).toBe(a),
      };
      a.addExtension(piece);
      b.addExtension(piece);
      expect(piece.camera).toBe(b);
    });

    it('skips a piece removed by its own reset hook', () => {
      const camera = new VirtualCamera('a');
      const { piece, events } = recordRun();
      const remove = camera.addExtension(piece);
      piece.reset = remove;
      camera.update(camera.state, 0);
      piece.enabled = false;
      camera.update(camera.state, 0);
      piece.enabled = true;
      camera.update(camera.state, 0);
      expect(events).toEqual(['frame', 'end']);
    });

    it('skips a piece removed by its own start hook', () => {
      const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 0 } });
      const camera = addCamera(klipp, 'a', { priority: 10, hints: BlendHints.inheritPosition });
      addCamera(klipp, 'b', { priority: 1 });
      const { piece, events } = recordRun();
      const remove = camera.addExtension(piece);
      klipp.update(0.1);
      camera.active = false;
      klipp.update(0.1);
      piece.start = remove;
      camera.active = true;
      klipp.update(0.1);
      // The second run ends at once, without a frame.
      expect(events).toEqual(['frame', 'frame', 'end', 'end']);
    });

    it('ends every run before it begins any from an inherited shot', () => {
      const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 0 } });
      const camera = addCamera(klipp, 'a', {
        priority: 10,
        hints: BlendHints.inheritPosition,
        standbyUpdate: 'always',
      });
      const other = addCamera(klipp, 'b', { priority: 1 });
      const events: string[] = [];
      const piece = (name: string): CameraPiece => ({
        start: () => void events.push(`start ${name}`),
        stop: () => void events.push(`stop ${name}`),
        update: () => {},
      });
      camera.body = piece('body');
      camera.aim = piece('aim');
      klipp.update(0.1);
      other.priority = 20;
      klipp.update(0.1);
      expect(events).toEqual([]);
      camera.priority = 30;
      expect(events).toEqual(['stop body', 'stop aim', 'start body', 'start aim']);
    });

    it('runs a piece in one slot even if it moves within its camera', () => {
      const camera = new VirtualCamera('a');
      const { piece, events } = recordRun();
      camera.body = piece;
      camera.aim = piece;
      camera.update(camera.state, 0);
      expect(camera.body).toBeNull();
      expect(events).toEqual(['frame']);
    });

    it.each(['setBody', 'setAim', 'addExtension', 'addNoise'] as const)(
      'a stale %s cleanup leaves a later attachment of the same instance alone',
      (attach) => {
        const camera = new VirtualCamera('a');
        const { piece, events } = recordRun();
        const remove = camera[attach](piece);
        remove();
        const current = camera[attach](piece);
        remove();
        camera.update(camera.state, 0);
        current();
        expect(events).toEqual(['frame', 'end']);
      },
    );

    it('keeps one run through every pause, with one reset for each and one cleanup at the end', () => {
      const camera = new VirtualCamera('a');
      const { piece, events } = recordRun();
      piece.enabled = false;
      camera.body = piece;
      const tick = () => camera.update(camera.state, 1 / 60);
      tick();
      expect(events).toEqual([]);
      piece.enabled = true;
      tick();
      piece.enabled = false;
      tick();
      tick();
      piece.enabled = true;
      tick();
      piece.enabled = false;
      tick();
      camera.body = null;
      expect(events).toEqual(['frame', 'reset', 'frame', 'reset', 'end']);
    });

    it('hands an inherited shot to every piece at once, disabled or attached in between', () => {
      const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 0 } });
      const camera = addCamera(klipp, 'a', { priority: 10, hints: BlendHints.inheritPosition });
      addCamera(klipp, 'b', { priority: 1 });
      const disabled = recordRun();
      disabled.piece.enabled = false;
      camera.body = disabled.piece;
      klipp.update(0.1);
      camera.active = false;
      klipp.update(0.1);
      expect(disabled.events).toEqual([]);

      const late = recordRun();
      camera.aim = late.piece;
      expect(late.events).toEqual([]);
      camera.active = true;
      klipp.update(0.1);
      expect(disabled.events).toEqual(['start']);
      expect(late.events).toEqual(['start', 'frame']);
      klipp.remove(camera);
      expect(disabled.events).toEqual(['start', 'end']);
    });

    it('skips the rest of a frame once a piece takes the camera out of its Klipp', () => {
      const klipp = new Klipp();
      const camera = addCamera(klipp, 'a');
      const { piece, events } = recordRun();
      camera.body = { update: () => void klipp.remove(camera) };
      camera.aim = piece;
      klipp.update(0.1);
      expect(events).toEqual([]);
    });

    it('ends a piece without a stop hook through its reset', () => {
      const camera = new VirtualCamera('a');
      const events: string[] = [];
      camera.body = { reset: () => void events.push('reset'), update: () => void events.push('frame') };
      camera.update(camera.state, 0);
      camera.body = null;
      expect(events).toEqual(['frame', 'reset']);
    });

    it('leaves a piece that never ran alone when it is removed', () => {
      const camera = new VirtualCamera('a');
      const { piece, events } = recordRun();
      camera.setBody(piece)();
      expect(events).toEqual([]);
    });

    it('runs a direct start given while the camera is released', () => {
      const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 0 } });
      const camera = addCamera(klipp, 'a', { priority: 10 });
      addCamera(klipp, 'b', { priority: 1 });
      const body = new FollowBody(targetPose.create(), { damping: 0.4 });
      camera.body = body;
      klipp.update(1 / 60);
      camera.active = false;
      klipp.update(1 / 60);
      body.start({ position: [40, 0, 10] });
      camera.active = true;
      klipp.update(1 / 60);
      expect(camera.state.position[0]).toBeGreaterThan(39);
      expect(camera.state.position[0]).toBeLessThan(40);
    });

    it('starts from initialState on its first frame even if released before it', () => {
      const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 0 } });
      const camera = addCamera(klipp, 'a', {
        priority: 1,
        standbyUpdate: 'never',
        initialState: { position: [40, 0, 10] },
      });
      addCamera(klipp, 'b', { priority: 10 });
      const body = new FollowBody(targetPose.create(), { damping: 0.4 });
      camera.body = body;
      klipp.update(1 / 60);
      camera.active = false;
      klipp.update(1 / 60);
      expect(body.store.hasInitialPosition).toBe(false);
      camera.active = true;
      camera.priority = 20;
      klipp.update(1 / 60);
      expect(camera.state.position[0]).toBeGreaterThan(39);
      expect(camera.state.position[0]).toBeLessThan(40);
    });

    it('preserves the initial shot for a piece attached disabled', () => {
      const initialState = cameraState.create();
      initialState.position[0] = 45;
      const camera = new VirtualCamera('a', { initialState });
      const body = new FollowBody(targetPose.create(), { damping: 0.4 });
      body.enabled = false;
      camera.body = body;
      camera.update(camera.state, 1 / 60);
      initialState.position[0] = 0;
      body.enabled = true;
      camera.update(camera.state, 0);
      expect(camera.state.position[0]).toBe(45);
    });

    it.each([true, false])('a direct start supersedes a disabled attachment, inherit = %s', (inherit) => {
      const camera = new VirtualCamera('a', { initialState: { position: [45, 0, 10] } });
      const body = new FollowBody(targetPose.create(), { damping: 0.4 });
      body.enabled = false;
      camera.body = body;
      if (inherit) body.start({ position: [12, 0, 10] });
      else body.stop();
      body.enabled = true;
      camera.update(camera.state, 0);
      expect(camera.state.position[0]).toBe(inherit ? 12 : 0);
    });

    it('ends a replaced piece once, even if its old removal callback runs later', () => {
      const camera = new VirtualCamera('a');
      const { piece, events } = recordRun();
      const remove = camera.setAim(piece);
      camera.update(camera.state, 0);
      camera.aim = { update: () => {} };
      remove();
      expect(events).toEqual(['frame', 'end']);
    });

    it.each(['standby', 'outgoing', 'rejoin'] as const)('keeps the run until release during %s', (mode) => {
      const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
      const camera = addCamera(klipp, 'a', { priority: 10, standbyUpdate: 'always' });
      const other = addCamera(klipp, 'b', { priority: 5 });
      const { piece, events } = recordRun();
      camera.body = piece;
      klipp.update(0);
      if (mode === 'standby') other.priority = 15;
      else camera.active = false;
      klipp.update(0.25);
      expect(events).toEqual(['frame', 'frame']);
      if (mode === 'rejoin') camera.active = true;
      for (let i = 0; i < 5; i++) klipp.update(0.25);
      if (mode === 'outgoing') {
        expect(events).toEqual([...Array(5).fill('frame'), 'end']);
      } else {
        expect(events).toEqual(Array(7).fill('frame'));
      }
      klipp.remove(camera);
      camera.body = null;
      expect(events.filter((e) => e === 'end')).toHaveLength(1);
    });

    it.each([BlendHints.none, BlendHints.inheritPosition])(
      'ends one run on release and begins the next on re-registration with hints %s',
      (hints) => {
        const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 0 } });
        const camera = addCamera(klipp, 'a', { priority: 10, hints });
        addCamera(klipp, 'b', { priority: 1 });
        const { piece, events } = recordRun();
        camera.body = piece;
        klipp.update(1 / 60);
        camera.active = false;
        klipp.update(1 / 60);
        camera.active = true;
        klipp.update(1 / 60);
        klipp.remove(camera);
        camera.body = null;
        const start = hints === BlendHints.inheritPosition ? ['start'] : [];
        expect(events).toEqual(['frame', 'frame', 'end', ...start, 'frame', 'end']);
      },
    );
  });

  it('keeps a pending Aim start until the Body publishes a target this frame', () => {
    const klipp = new Klipp();
    const camera = addCamera(klipp, 'a');
    const body = new FollowBody<targetPose.TargetPose | null>(targetPose.create());
    const aim = new RotationComposerAim(null, { lookAt: 'body' });
    camera.body = body;
    camera.aim = aim;
    klipp.update(1 / 60);
    expect(camera.state.hasLookAtTarget).toBe(true);

    aim.start(camera.state);
    body.target = null;
    klipp.update(1 / 60);
    expect(camera.state.hasTarget).toBe(false);
    expect(camera.state.hasLookAtTarget).toBe(false);
    expect(aim.store.hasInitialRotation).toBe(true);

    body.target = targetPose.create();
    klipp.update(1 / 60);
    expect(aim.store.hasInitialRotation).toBe(false);
    aim.enabled = false;
    klipp.update(1 / 60);
    expect(camera.state.hasTarget).toBe(true);
    expect(camera.state.hasLookAtTarget).toBe(false);
  });

  it('keeps noise out of the next frame when updated directly', () => {
    const camera = new VirtualCamera('a');
    const out = cameraState.create();
    camera.addNoise({
      update: (shot) => {
        shot.position[0] += 2;
      },
    });
    camera.update(out, 1 / 60);
    camera.update(out, 1 / 60);
    expect(out.position[0]).toBe(2);
  });

  describe('enabled', () => {
    it('keeps an inherited start through a missing target and disabled frames', () => {
      const klipp = new Klipp();
      const camera = addCamera(klipp, 'a', { initialState: { position: [40, 0, 10] } });
      const body = new FollowBody<targetPose.TargetPose | null>(null, { damping: 0.4 });
      camera.body = body;
      klipp.update(1 / 60);
      expect(body.store.hasInitialPosition).toBe(true);
      body.enabled = false;
      klipp.update(1 / 60);
      expect(body.store.hasInitialPosition).toBe(true);
      body.target = targetPose.create();
      body.enabled = true;
      klipp.update(1 / 60);
      expect(body.store.hasInitialPosition).toBe(false);
      expect(camera.state.position[0]).toBeGreaterThan(39);
      expect(camera.state.position[0]).toBeLessThan(40);
    });

    it('pauses a disabled piece, clears it once and runs it in its own place once enabled', () => {
      const controller = new VirtualCamera('a');
      const seen: string[] = [];
      const piece = (name: string) => ({
        enabled: true,
        reset: () => void seen.push(`${name}~`),
        update: () => void seen.push(name),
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
      controller.update(cameraState.create(), 0.1);

      body.enabled = false;
      offset.enabled = false;
      shake.enabled = false;
      controller.update(cameraState.create(), 0.1);
      body.enabled = true;
      offset.enabled = true;
      shake.enabled = true;
      controller.update(cameraState.create(), 0.1);
      controller.update(cameraState.create(), 0.1);

      expect(seen).toEqual([
        ...['body', 'aim', 'offset', 'deoccluder', 'shake', 'finalShake'],
        ...['body~', 'aim', 'offset~', 'deoccluder', 'shake~', 'finalShake'],
        ...['body', 'aim', 'offset', 'deoccluder', 'shake', 'finalShake'],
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
    camera.body = { update: () => {}, start: primeBody } as CameraPiece;
    camera.aim = { update: () => {}, start: primeAim } as CameraPiece;

    expect(camera.state.fov).toBe(35);
    expect(primeBody).toHaveBeenCalledWith(expect.objectContaining({ position: [0, 0, 100] }));
    expect(primeAim).toHaveBeenCalledWith(expect.objectContaining({ quaternion: rotation, referenceUp: [0, 1, 0] }));
  });

  it('primes an Extension added before its first frame from initialState', () => {
    const klipp = new Klipp();
    const camera = addCamera(klipp, 'a', { initialState: { fov: 30 } });
    const early = vi.fn();
    camera.addExtension({ update: () => {}, start: early } as CameraPiece);
    klipp.update(0.1);
    const late = vi.fn();
    camera.addExtension({ update: () => {}, start: late } as CameraPiece);

    expect(early).toHaveBeenCalledExactlyOnceWith({ fov: 30 });
    expect(late).not.toHaveBeenCalled();
  });

  it('only pieces present before the first frame inherit the initial state', () => {
    const klipp = new Klipp();
    const camera = addCamera(klipp, 'a', { initialState: { position: [0, 0, 100] } });
    const early = vi.fn();
    camera.body = { update: () => {}, start: early } as CameraPiece;
    klipp.update(0.1);
    const late = vi.fn();
    camera.body = { update: () => {}, start: late } as CameraPiece;

    expect(early).toHaveBeenCalledOnce();
    expect(late).not.toHaveBeenCalled();
  });

  it('notifies pieces of selection before the next update without restarting them', () => {
    const klipp = new Klipp();
    const a = addCamera(klipp, 'a');
    const b = addCamera(klipp, 'b');
    a.priority = 10;
    const calls: string[] = [];
    a.body = {
      start: () => void calls.push('start'),
      stop: () => void calls.push('stop'),
      update: () => void calls.push('update'),
      onCameraActivated: () => void calls.push('activated'),
    };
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
      const firstFrames: number[][] = [];
      camera.body = {
        update: (out) => void firstFrames.push([...out.position]),
        start: primeBody,
      } as CameraPiece;
      camera.aim = { update: () => {}, start: primeAim } as CameraPiece;
      camera.addExtension({ update: () => {}, start: primeExtension } as CameraPiece);
      klipp.update(0.1);
      firstFrames.length = 0;
      primeBody.mockClear();

      camera.priority = 20;
      expect(primeBody).toHaveBeenLastCalledWith(expect.objectContaining({ position: [3, 2, 1] }));
      expect(primeAim).toHaveBeenLastCalledWith(
        expect.objectContaining({ quaternion: shotRotation, referenceUp: [0, 1, 0] }),
      );
      expect(primeExtension).toHaveBeenLastCalledWith(expect.objectContaining({ fov: 60 }));
      klipp.update(0.1);
      expect(firstFrames[0]).toEqual([3, 2, 1]);

      camera.priority = 0;
      klipp.update(0.1);
      shot.body = { update: (out) => void vec3.set(out.position, -4, 0, 0) };
      klipp.update(3);
      camera.priority = 20;
      expect(primeBody).toHaveBeenLastCalledWith(expect.objectContaining({ position: [-4, 0, 0] }));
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

    it('starts a disabled custom piece from the shot at selection, for it to keep until enabled', () => {
      const { klipp } = setupShot();
      const camera = addCamera(klipp, 'incoming', { hints: BlendHints.inheritPosition, initialState: { fov: 25 } });
      const inherited: (number | undefined)[] = [];
      const onCameraActivated = vi.fn();
      const update = vi.fn();
      const piece: CameraPiece = {
        enabled: false,
        // The mixer reuses its shot, so the piece copies what it needs.
        start: (from) => void inherited.push(from?.fov),
        onCameraActivated,
        update,
      };
      camera.addExtension(piece);
      camera.priority = 20;
      klipp.update(5);
      expect(inherited).toEqual([25, 60]);
      expect(onCameraActivated).not.toHaveBeenCalled();
      expect(klipp.shot.fov).toBe(25);
      piece.enabled = true;
      klipp.update(0);
      expect(inherited).toEqual([25, 60]);
      expect(update).toHaveBeenCalledOnce();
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
      camera.body = { update: () => {}, start: primeBody } as CameraPiece;

      camera.priority = 30;
      expect(primeBody).toHaveBeenCalledWith(expect.objectContaining({ position: [...klipp.shot.position] }));
      expect(klipp.shot.position[0]).toBeGreaterThan(3);
      expect(klipp.shot.position[0]).toBeLessThan(13);
    });

    it('leaves the camera to its own state without the hint', () => {
      const { klipp } = setupShot();
      const camera = addCamera(klipp, 'incoming');
      const primeBody = vi.fn();
      camera.body = { update: () => {}, start: primeBody } as CameraPiece;
      camera.priority = 20;
      klipp.update(0.1);
      expect(primeBody).not.toHaveBeenCalled();
      expect(camera.state.position).toEqual([0, 0, 0]);
    });
  });

  it('turning active back on after release starts a fresh run', () => {
    const { klipp, camera } = setup();
    const starts: boolean[] = [];
    camera.body = { stop: () => void starts.push(true), update: () => void starts.push(false) };
    klipp.update(0.1);
    klipp.update(0.1);
    camera.active = false;
    klipp.update(0.1);
    camera.active = true;
    klipp.update(0.1);

    expect(starts).toEqual([false, false, false, true, false]);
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
