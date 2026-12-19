import { quat, vec3, type Quat, type Vec3 } from 'math';
import { describe, expect, it, vi } from 'vitest';

import * as cameraState from '../../src/core/cameraState';
import { PanTiltAim } from '../../src/core/aim/PanTiltAim';
import { BlendCurves } from '../../src/core/blend/BlendCurves';
import { BlendHints } from '../../src/core/blend/BlendHints';
import type { CameraState } from '../../src/core/cameraState';
import { advance, register, setHints, setPriority } from '../../src/core/internal';
import { Klipp, type KlippOptions } from '../../src/core/Klipp';
import { VirtualCamera, type CameraPiece } from '../../src/core/VirtualCamera';
import type { VirtualCameraOptions } from '../../src/core/VirtualCameraBase';

import { yaw } from './mathHelpers';

function stateAt(x: number): ReturnType<typeof cameraState.create> {
  const state = cameraState.create();
  vec3.set(state.position, x, 0, 0);
  return state;
}

describe('Klipp - registry & priority arbitration', () => {
  it('makes the highest priority camera active, the latest one on a tie, exposing its live state', () => {
    const core = new Klipp();
    expect(core.activeCameraName).toBeNull();
    expect(core.activeCameraState).toBeNull();

    const high = cameraState.create();
    core[register]({ name: '', priority: 20, state: high });
    core[register]({ name: 'low', priority: 10, state: cameraState.create() });
    expect(core.activeCameraName).toBe('');
    expect(core.isActive('')).toBe(true);
    expect(core.activeCameraState).toBe(high);

    core[register]({ name: 'tie', priority: 20, state: cameraState.create() });
    expect(core.activeCameraName).toBe('tie');
  });

  it('hasEverActivated distinguishes "never activated" from "was live, now forgotten mid-blend" - unlike liveCameraName, it stays true through the latter', () => {
    const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
    expect(core.state.blend.hasEverActivated).toBe(false);

    const unregisterA = core[register]({ name: 'a', priority: 10, state: cameraState.create() });
    core[advance](0); // 'a' snaps live
    expect(core.state.blend.hasEverActivated).toBe(true);

    unregisterA(); // forgotten - liveCameraName goes null, but hasEverActivated must not
    expect(core.liveCameraName).toBeNull();
    expect(core.state.blend.hasEverActivated).toBe(true);
  });

  it('falls back to the next camera when the winner unregisters, and to none after the last', () => {
    const core = new Klipp();
    const unregisterLow = core[register]({ name: 'low', priority: 10, state: cameraState.create() });
    const unregisterHigh = core[register]({ name: 'high', priority: 20, state: cameraState.create() });

    unregisterHigh();
    expect(core.activeCameraName).toBe('low');
    unregisterLow();
    expect(core.activeCameraName).toBeNull();
    expect(core.activeCameraState).toBeNull();
  });

  it("re-registering the same name: the older registration's unregister must not tear down the newer one", () => {
    const core = new Klipp();
    const first = core[register]({ name: 'main', priority: 10, state: cameraState.create() });
    const secondState = cameraState.create();
    core[register]({ name: 'main', priority: 10, state: secondState });

    first(); // stale cleanup from the first, already-overwritten registration
    expect(core.activeCameraName).toBe('main');
    expect(core.activeCameraState).toBe(secondState);
  });

  describe('subscribeActiveCamera', () => {
    it('notifies only when the winner changes, until unsubscribed', () => {
      const core = new Klipp();
      const listener = vi.fn();
      const unsubscribe = core.subscribeActiveCamera(listener);

      core[register]({ name: 'a', priority: 10, state: cameraState.create() });
      core[register]({ name: 'b', priority: 20, state: cameraState.create() });
      core[register]({ name: 'c', priority: 5, state: cameraState.create() }); // b still wins
      expect(listener).toHaveBeenCalledTimes(2);

      unsubscribe();
      core[register]({ name: 'd', priority: 30, state: cameraState.create() });
      expect(listener).toHaveBeenCalledTimes(2);
    });
  });

  describe('subscribeLiveCamera', () => {
    it('notifies when a camera goes live: the first one at once, later ones when their blend finishes', () => {
      const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
      const listener = vi.fn();
      core.subscribeLiveCamera(listener);

      core[register]({ name: 'a', priority: 10, state: cameraState.create() });
      core[advance](0);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(core.isLive('a')).toBe(true);

      core[register]({ name: 'b', priority: 20, state: cameraState.create() });
      core[advance](0.5);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(core.isLive('a')).toBe(true);

      core[advance](0.6);
      expect(listener).toHaveBeenCalledTimes(2);
      expect(core.isLive('b')).toBe(true);
    });

    it('the returned unsubscribe function stops further notifications', () => {
      // zero-time blend = instant, so a single tick(0) after registering 'b' genuinely flips liveName -
      // proves the listener was skipped because it unsubscribed, not because nothing actually changed
      const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 0 } });
      const listener = vi.fn();
      const unsubscribe = core.subscribeLiveCamera(listener);

      core[register]({ name: 'a', priority: 10, state: cameraState.create() });
      core[advance](0);
      expect(listener).toHaveBeenCalledTimes(1);

      unsubscribe();
      core[register]({ name: 'b', priority: 20, state: cameraState.create() });
      core[advance](0);
      expect(core.isLive('b')).toBe(true); // liveName DID change...
      expect(listener).toHaveBeenCalledTimes(1); // ...but still 1 - no further calls after unsubscribing
    });
  });

  describe('activated/deactivated events', () => {
    it('dispatches activated on each new winner, not when none is left, until removed', () => {
      const core = new Klipp();
      const listener = vi.fn();
      core.addEventListener('activated', listener);

      const unregisterA = core[register]({ name: 'a', priority: 10, state: cameraState.create() });
      const unregisterB = core[register]({ name: 'b', priority: 20, state: cameraState.create() });
      expect(listener.mock.calls.map(([event]) => [event.incoming, event.outgoing])).toEqual([
        ['a', null],
        ['b', 'a'],
      ]);

      unregisterB();
      unregisterA();
      expect(listener).toHaveBeenCalledTimes(3); // back to a, but nothing for "no camera"

      core.removeEventListener('activated', listener);
      core[register]({ name: 'c', priority: 30, state: cameraState.create() });
      expect(listener).toHaveBeenCalledTimes(3);
    });

    it('dispatches deactivated once a camera has blended out, never for the first camera going live', () => {
      const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
      const listener = vi.fn();
      core.addEventListener('deactivated', listener);
      core[register]({ name: 'a', priority: 10, state: cameraState.create() });
      core[advance](0);
      core[register]({ name: 'b', priority: 20, state: cameraState.create() });

      core[advance](0.5);
      expect(listener).not.toHaveBeenCalled();

      core[advance](0.6);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(listener.mock.calls[0][0]).toMatchObject({ outgoing: 'a' });
    });
  });

  describe('blendCreated/blendFinished/cut events', () => {
    it('dispatches cut (not blendCreated/blendFinished) for the very first camera going live', () => {
      const core = new Klipp();
      const onCut = vi.fn();
      const onBlendCreated = vi.fn();
      const onBlendFinished = vi.fn();
      core.addEventListener('cut', onCut);
      core.addEventListener('blendCreated', onBlendCreated);
      core.addEventListener('blendFinished', onBlendFinished);

      core[register]({ name: 'a', priority: 10, state: cameraState.create() });
      core[advance](0);

      expect(onCut).toHaveBeenCalledTimes(1);
      expect(onCut.mock.calls[0][0]).toMatchObject({ incoming: 'a', outgoing: null });
      expect(onBlendCreated).not.toHaveBeenCalled();
      expect(onBlendFinished).not.toHaveBeenCalled();
    });

    it('dispatches blendCreated when a real blend starts and blendFinished once it completes, never cut', () => {
      const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
      core[register]({ name: 'a', priority: 10, state: cameraState.create() });
      core[advance](0); // 'a' snaps live - the first-ever cut, not under test here

      const onCreated = vi.fn();
      const onFinished = vi.fn();
      const onCut = vi.fn();
      core.addEventListener('blendCreated', onCreated);
      core.addEventListener('blendFinished', onFinished);
      core.addEventListener('cut', onCut);

      core[register]({ name: 'b', priority: 20, state: cameraState.create() });
      core[advance](0); // blend created this tick
      expect(onCreated).toHaveBeenCalledTimes(1);
      expect(onCreated.mock.calls[0][0]).toMatchObject({ incoming: 'b', outgoing: 'a' });
      expect(onFinished).not.toHaveBeenCalled();

      core[advance](0.5); // mid-blend
      expect(onFinished).not.toHaveBeenCalled();

      core[advance](0.6); // past the 1s duration
      expect(onFinished).toHaveBeenCalledTimes(1);
      expect(onFinished.mock.calls[0][0]).toMatchObject({ incoming: 'b' });
      expect(onCut).not.toHaveBeenCalled();
    });

    it('a zero-length blend after the first camera fires blendCreated and cut, but not blendFinished', () => {
      const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 0 } });
      core[register]({ name: 'a', priority: 10, state: cameraState.create() });
      core[advance](0); // 'a' snaps live - the first-ever cut, not under test here

      const onCreated = vi.fn();
      const onFinished = vi.fn();
      const onCut = vi.fn();
      core.addEventListener('blendCreated', onCreated);
      core.addEventListener('blendFinished', onFinished);
      core.addEventListener('cut', onCut);

      core[register]({ name: 'b', priority: 20, state: cameraState.create() });
      core[advance](0);

      expect(onCreated).toHaveBeenCalledTimes(1);
      expect(onCreated.mock.calls[0][0]).toMatchObject({ incoming: 'b', outgoing: 'a' });
      expect(onCut).toHaveBeenCalledTimes(1);
      expect(onCut.mock.calls[0][0]).toMatchObject({ incoming: 'b', outgoing: 'a' });
      expect(onFinished).not.toHaveBeenCalled();
    });

    it("mid-blend interruption: the new blendCreated's outgoing is the just-interrupted TARGET, not the original camera", () => {
      const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 2 } });
      core[register]({ name: 'a', priority: 10, state: cameraState.create() });
      core[advance](0); // 'a' live
      core[register]({ name: 'b', priority: 20, state: cameraState.create() });
      core[advance](0.5); // blend a->b in progress, not finished

      const onCreated = vi.fn();
      core.addEventListener('blendCreated', onCreated);
      core[register]({ name: 'c', priority: 30, state: cameraState.create() });
      core[advance](0.1); // interrupts a->b with a new blend toward c

      expect(onCreated).toHaveBeenCalledTimes(1);
      expect(onCreated.mock.calls[0][0]).toMatchObject({ incoming: 'c', outgoing: 'b' });
    });
  });
});

describe('Klipp - setPriority', () => {
  it('can flip the winner, and ignores unknown ids', () => {
    const core = new Klipp();
    core[register]({ name: 'a', priority: 10, state: cameraState.create() });
    core[register]({ name: 'b', priority: 20, state: cameraState.create() });

    core[setPriority]('a', 30);
    expect(core.activeCameraName).toBe('a');
    core[setPriority]('nonexistent', 99);
    expect(core.activeCameraName).toBe('a');
  });

  it('a bare priority edit on the sole/still-winning camera does not touch liveName or start a blend', () => {
    const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
    core[register]({ name: 'a', priority: 10, state: cameraState.create() });
    core[advance](0); // 'a' snaps live
    expect(core.liveCameraName).toBe('a');
    expect(core.isBlending).toBe(false);

    core[setPriority]('a', 11); // same camera, still the only/winning one
    expect(core.activeCameraName).toBe('a');
    expect(core.liveCameraName).toBe('a'); // unchanged - setPriority must not touch this
    expect(core.isBlending).toBe(false); // real bug: a full unregister+register cycle spuriously started one

    core[advance](0.1);
    expect(core.isBlending).toBe(false); // still no blend after a tick - confirms it wasn't just deferred
  });
});

describe('Klipp - tick(dt): blend lifecycle', () => {
  it('the first-ever camera snaps live immediately, no blend', () => {
    const core = new Klipp();
    const state = cameraState.create();
    vec3.set(state.position, 1, 2, 3);
    core[register]({ name: 'a', priority: 10, state });

    const out = core[advance](0);

    expect(core.liveCameraName).toBe('a');
    expect(core.isBlending).toBe(false);
    expect(vec3.exactEquals(out.position, state.position)).toBe(true);
  });

  it('blends to a new winner over the configured time, the old one staying live until the end', () => {
    const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
    core[register]({ name: 'a', priority: 10, state: stateAt(0) });
    core[advance](0);
    core[register]({ name: 'b', priority: 20, state: stateAt(10) });

    for (const x of [2.5, 5, 7.5]) {
      expect(core[advance](0.25).position[0]).toBeCloseTo(x, 10);
      expect(core.isBlending).toBe(true);
      expect(core.liveCameraName).toBe('a');
    }

    expect(core[advance](0.25).position[0]).toBeCloseTo(10, 10);
    expect(core.isBlending).toBe(false);
    expect(core.liveCameraName).toBe('b');
  });

  it('a zero-length ("cut") blend resolves within the same tick it starts', () => {
    const core = new Klipp({ defaultBlend: { curve: BlendCurves.cut, time: 0 } });
    core[register]({ name: 'a', priority: 10, state: cameraState.create() });
    core[advance](0);
    core[register]({ name: 'b', priority: 20, state: stateAt(5) });

    const out = core[advance](0.016);

    expect(core.isBlending).toBe(false);
    expect(core.liveCameraName).toBe('b');
    expect(out.position[0]).toBeCloseTo(5, 10);
  });

  it('the blend target is tracked LIVE - a mock Body that moves mid-blend pulls the output with it (a static mock would not catch this)', () => {
    const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
    const a = stateAt(0);
    const b = stateAt(10);
    core[register]({ name: 'a', priority: 10, state: a });
    core[advance](0);
    core[register]({ name: 'b', priority: 20, state: b });

    expect(core[advance](0.5).position[0]).toBeCloseTo(5, 10);

    // simulate a moving Body: its own update loop shifts its live state between ticks
    b.position[0] = 50;

    expect(core[advance](0.5).position[0]).toBeCloseTo(50, 10);
  });

  it('mid-blend interruption: a new winner blends from the CURRENT composited output, not from the original outgoing state', () => {
    const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
    const a = stateAt(0);
    const b = stateAt(10);
    const c = stateAt(100);
    core[register]({ name: 'a', priority: 10, state: a });
    core[advance](0);
    core[register]({ name: 'b', priority: 20, state: b });

    expect(core[advance](0.25).position[0]).toBeCloseTo(2.5, 10); // 25% of the way from a to b

    core[register]({ name: 'c', priority: 30, state: c });
    expect(core[advance](0).position[0]).toBeCloseTo(2.5, 10);
    const interrupted = core[advance](0.5);

    expect(interrupted.position[0]).not.toBeCloseTo(50, 1); // NOT a naive a(0)->c(100) blend
    expect(interrupted.position[0]).not.toBeCloseTo(100, 1); // NOT a snap straight to c
  });

  it('keeps the shot in place when a camera of the blend it cut short goes away', () => {
    for (const gone of ['a', 'b'] as const) {
      const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
      const remove = { a: core[register]({ name: 'a', priority: 10, state: stateAt(0) }), b: () => {} };
      core[advance](0);
      remove.b = core[register]({ name: 'b', priority: 20, state: stateAt(10) });
      core[advance](0.25);
      core[register]({ name: 'c', priority: 30, state: stateAt(100) });
      const before = core[advance](0.25).position[0];
      remove[gone]();
      expect(core[advance](0.001).position[0]).toBeCloseTo(before, 0);
    }
  });

  it('mid-blend interruption resolves Custom Blends against the interrupted blend\'s TARGET as "from", not the original outgoing camera', () => {
    const core = new Klipp({
      defaultBlend: { curve: BlendCurves.linear, time: 1 },
      customBlends: [{ from: 'b', to: 'c', blend: { curve: BlendCurves.cut, time: 0 } }],
    });
    core[register]({ name: 'a', priority: 10, state: cameraState.create() });
    core[advance](0);
    core[register]({ name: 'b', priority: 20, state: cameraState.create() });
    core[advance](0.25); // interrupt while still blending a -> b

    core[register]({ name: 'c', priority: 30, state: stateAt(7) });
    const out = core[advance](0.016);

    // only matches because the interruption looked up the custom blend under from: 'b' (the
    // interrupted blend's target), not from: 'a' (the original outgoing camera) - otherwise the
    // default linear/1s blend would apply instead and this wouldn't resolve within one tick.
    expect(core.isBlending).toBe(false);
    expect(core.liveCameraName).toBe('c');
    expect(out.position[0]).toBeCloseTo(7, 10);
  });

  it("unregistering the steady (non-blending) live camera keeps the last composited output as the next blend's start", () => {
    const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
    const a = stateAt(3);
    const unregisterA = core[register]({ name: 'a', priority: 10, state: a });
    core[advance](0);
    expect(core.liveCameraName).toBe('a');

    unregisterA();
    core[register]({ name: 'b', priority: 5, state: stateAt(9) });

    expect(core.liveCameraName).toBeNull();
    const out = core[advance](0.5);
    expect(core.isBlending).toBe(true);
    expect(out.position[0]).toBeCloseTo(6, 10); // blends from a's last known position (3), not from 0
  });

  it('a Custom Blend keyed by `from` still matches after the outgoing camera unregisters first (the `active`-prop toggle pattern - real bug: unregistering nulled the id customBlends resolved "from" against, silently falling back to defaultBlend)', () => {
    const core = new Klipp({
      defaultBlend: { curve: BlendCurves.linear, time: 1 },
      customBlends: [{ from: 'a', to: 'b', blend: { curve: BlendCurves.cut, time: 0 } }],
    });
    const unregisterA = core[register]({ name: 'a', priority: 10, state: stateAt(0) });
    core[advance](0);

    unregisterA();
    core[register]({ name: 'b', priority: 5, state: stateAt(10) });

    const out = core[advance](0.016);
    expect(core.isBlending).toBe(false);
    expect(out.position[0]).toBeCloseTo(10, 10); // cut, not a sliver of the 1s default linear blend
  });

  it('unregistering the blend TARGET mid-flight re-blends from the current composited position - even if the recomputed winner happens to equal the stale liveName (real bug: it snapped instead)', () => {
    const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
    const a = stateAt(0);
    const b = stateAt(10);
    core[register]({ name: 'a', priority: 10, state: a });
    core[advance](0); // 'a' snaps live

    const unregisterB = core[register]({ name: 'b', priority: 20, state: b });
    expect(core[advance](0.5).position[0]).toBeCloseTo(5, 10); // halfway through the a -> b blend

    unregisterB(); // 'b' vanishes mid-blend; 'a' - the OLD liveName - is the only candidate left

    const out = core[advance](0.5);
    // a naive fix would see activeName ('a') === the stale liveName ('a') and skip starting a new blend,
    // snapping straight to a's raw x=0 instead of continuing smoothly from the x=5 midpoint.
    expect(out.position[0]).toBeGreaterThan(0);
    expect(out.position[0]).toBeLessThan(5);
    expect(core.isBlending).toBe(true);
  });

  it('blends on as if the blend target stayed in place when it goes away and another camera takes over', () => {
    const play = (removed: boolean): number[] => {
      const klipp = new Klipp({ defaultBlend: { damping: 0.75 } });
      let time = 0;
      const camera = (name: string, priority: number, x: (time: number) => number) => {
        const made = new VirtualCamera(name, { priority });
        made.setBody({ update: (out) => void (out.position[0] = x(time)) });
        return made;
      };
      klipp.add(camera('moving', 1, (t) => Math.sin(t * 3)));
      // Enough standby cameras for 'moving' to miss its turn in the swap frame.
      for (let i = 0; i < 4; i++) klipp.add(camera(`standby${i}`, 0, () => 0));
      klipp.update(0);
      const target = camera('target', 10, () => 10);
      klipp.add(target);
      const shots: number[] = [];
      for (let i = 0; i < 60; i++) {
        time = i / 60;
        if (i === 12) {
          if (removed) klipp.remove(target);
          else target.priority = -1;
          klipp.add(camera('next', 10, () => 20));
        }
        klipp.update(1 / 60);
        shots.push(klipp.shot.position[0]);
      }
      return shots;
    };
    expect(play(true)).toEqual(play(false));
  });

  it('keeps a camera on screen through the frame its blend target is replaced in', () => {
    const klipp = new Klipp({ defaultBlend: { damping: 0.75 } });
    const from = new VirtualCamera('from', { priority: 1 });
    klipp.add(from);
    klipp.update(0);
    const stop = vi.fn();
    from.whileOnScreen(() => stop, { blendThreshold: 0.5 });
    const target = new VirtualCamera('target', { priority: 10 });
    klipp.add(target);
    for (let i = 0; i < 6; i++) klipp.update(1 / 60);

    klipp.remove(target);
    klipp.add(new VirtualCamera('target', { priority: 10 }));
    klipp.update(1 / 60);

    expect(from.screenWeight).toBeGreaterThan(0.5);
    expect(stop).not.toHaveBeenCalled();
  });

  it('same fix, mirrored priorities and a MOVING fallback camera: toggling a higher-priority camera off mid-blend re-blends back to the lower-priority one, not a snap', () => {
    const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
    const main = stateAt(0); // lower priority, always registered, moves every frame (like an orbit)
    const main1 = stateAt(10); // higher priority, toggled on/off

    core[register]({ name: 'main', priority: 11, state: main });
    core[advance](0); // 'main' snaps live (main1 not registered yet)

    const unregisterMain1 = core[register]({ name: 'main1', priority: 12, state: main1 });
    main.position[0] = 1; // 'main' keeps moving, and the blend starts from where it is
    expect(core[advance](0.5).position[0]).toBeCloseTo(5.5, 10); // halfway through the main -> main1 blend

    main.position[0] = 2; // moves again before the toggle-off
    unregisterMain1(); // main1 vanishes mid-blend; 'main' - the OLD liveName - is the only candidate left

    const out = core[advance](0.5);
    expect(out.position[0]).toBeGreaterThan(2); // blending FROM the x=5 midpoint TOWARD main's x=2
    expect(out.position[0]).toBeLessThan(5);
    expect(core.isBlending).toBe(true);
  });
});

describe('Klipp - defaultBlend/customBlends', () => {
  it('keeps the selected custom curve when the settings change mid-blend', () => {
    const core = new Klipp({ defaultBlend: { curve: (t) => t * t, time: 1 } });
    core[register]({ name: 'a', priority: 1, state: stateAt(0) });
    core[advance](0);
    core[register]({ name: 'b', priority: 2, state: stateAt(8) });
    core[advance](0.25);
    core.defaultBlend = { damping: 1 };
    expect(core[advance](0.25).position[0]).toBe(2);
    expect(structuredClone(core.state).blend.transition.weight).toBe(0.25);
  });

  it('continues a custom transition when its rule is removed', () => {
    const core = new Klipp({
      defaultBlend: { damping: 1 },
      customBlends: [{ from: 'a', to: 'b', blend: { curve: (t) => t * t, time: 1 } }],
    });
    core[register]({ name: 'a', priority: 1, state: stateAt(0) });
    core[advance](0);
    core[register]({ name: 'b', priority: 2, state: stateAt(8) });
    core[advance](0.25);
    core.customBlends.length = 0;
    expect(core[advance](0.25).position[0]).toBe(2);
  });

  it('a new defaultBlend takes effect on the NEXT transition, without touching an already in-progress blend', () => {
    const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 10 } });
    core[register]({ name: 'a', priority: 10, state: stateAt(0) });
    core[advance](0); // 'a' snaps live

    core[register]({ name: 'b', priority: 20, state: stateAt(10) });
    core[advance](1); // 1s into a 10s linear blend - barely moved

    core.defaultBlend = { curve: BlendCurves.cut, time: 0 };
    const midBlend = core[advance](0.1);
    expect(core.isBlending).toBe(true); // still using the ORIGINAL 10s blend, unaffected
    expect(midBlend.position[0]).toBeCloseTo(1.1, 10);

    core[register]({ name: 'c', priority: 30, state: stateAt(100) });
    const out = core[advance](0); // a NEW transition - this one uses the updated (instant cut) default
    expect(core.isBlending).toBe(false);
    expect(core.liveCameraName).toBe('c');
    expect(out.position[0]).toBeCloseTo(100, 10);
  });

  it('defaults to an ease in/out blend of 2s', () => {
    const core = new Klipp();
    core[register]({ name: 'a', priority: 10, state: stateAt(0) });
    core[advance](0);
    core[register]({ name: 'b', priority: 20, state: stateAt(10) });

    const out = core[advance](0); // 0s into the (now 2s) blend - should NOT have cut instantly
    expect(core.isBlending).toBe(true);
    expect(out.position[0]).toBeCloseTo(0, 10);
  });

  it('a new customBlends list replaces the old one', () => {
    const cutsTo = (setup: (core: Klipp) => void) => {
      const core = new Klipp({
        defaultBlend: { curve: BlendCurves.linear, time: 10 },
        customBlends: [{ from: 'x', to: 'y', blend: { curve: BlendCurves.cut, time: 0 } }],
      });
      core[register]({ name: 'a', priority: 10, state: stateAt(0) });
      core[advance](0);
      setup(core);
      core[register]({ name: 'b', priority: 20, state: stateAt(10) });
      core[advance](0);
      return !core.isBlending;
    };

    expect(
      cutsTo((core) => (core.customBlends = [{ from: 'a', to: 'b', blend: { curve: BlendCurves.cut, time: 0 } }])),
    ).toBe(true);
    expect(cutsTo((core) => (core.customBlends = []))).toBe(false);
  });
});

describe('Klipp - BlendHints', () => {
  function orbitingStateAt(position: Vec3): ReturnType<typeof cameraState.create> {
    const state = cameraState.create();
    vec3.copy(state.position, position);
    vec3.set(state.target, 0, 0, 0);
    state.hasTarget = true;
    return state;
  }

  it("a hint on the INCOMING camera alone is enough to shape the blend (the user's real case: two cameras that both look at the same origin point)", () => {
    const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
    const a = orbitingStateAt([5, 5, 5]);
    const b = orbitingStateAt([0, 0, 5]);
    core[register]({ name: 'a', priority: 10, state: a });
    core[advance](0);
    core[register]({ name: 'b', priority: 20, state: b, hints: BlendHints.sphericalPosition });

    const out = core[advance](0.5); // halfway through the 1s blend

    const radiusA = vec3.length(a.position);
    const radiusB = vec3.length(b.position);
    expect(vec3.length(out.position)).toBeCloseTo((radiusA + radiusB) / 2, 5);
  });

  it('a hint on the OUTGOING camera alone also shapes the blend (hints combine via OR, not just the incoming side)', () => {
    const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
    const a = orbitingStateAt([5, 5, 5]);
    const b = orbitingStateAt([0, 0, 5]);
    core[register]({ name: 'a', priority: 10, state: a, hints: BlendHints.sphericalPosition });
    core[advance](0);
    core[register]({ name: 'b', priority: 20, state: b }); // no hint on the incoming side

    const out = core[advance](0.5);

    const radiusA = vec3.length(a.position);
    const radiusB = vec3.length(b.position);
    expect(vec3.length(out.position)).toBeCloseTo((radiusA + radiusB) / 2, 5);
  });

  it("the OUTGOING camera's hint survives it unregistering before the incoming one registers (the `active`-prop toggle pattern - real bug: its candidate entry, and hints with it, was already gone by the time tick() read them)", () => {
    const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
    const a = orbitingStateAt([5, 5, 5]);
    const b = orbitingStateAt([0, 0, 5]);
    const unregisterA = core[register]({ name: 'a', priority: 10, state: a, hints: BlendHints.sphericalPosition });
    core[advance](0);

    unregisterA();
    core[register]({ name: 'b', priority: 20, state: b }); // no hint of its own

    const out = core[advance](0.5);

    const radiusA = vec3.length(a.position);
    const radiusB = vec3.length(b.position);
    expect(vec3.length(out.position)).toBeCloseTo((radiusA + radiusB) / 2, 5);
  });

  it("updating the LIVE outgoing camera's hints takes effect on its NEXT transition - real bug: the captured customBlendFromHints stayed stale one transition behind, since it was only refreshed at transition time, not when a live camera's hints changed", () => {
    const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
    const a = orbitingStateAt([5, 5, 5]);
    const b = orbitingStateAt([0, 0, 5]);
    core[register]({ name: 'a', priority: 10, state: a, hints: BlendHints.sphericalPosition });
    core[advance](0); // 'a' goes live with sphericalPosition - captures customBlendFromHints

    core[setHints]('a', BlendHints.none); // toggled off while 'a' is still live, no transition yet
    core[register]({ name: 'b', priority: 20, state: b });

    const out = core[advance](0.5);

    const radiusA = vec3.length(a.position);
    const radiusB = vec3.length(b.position);
    expect(vec3.length(out.position)).not.toBeCloseTo((radiusA + radiusB) / 2, 1);
  });

  it("updating the LIVE outgoing camera's hints ALSO takes effect when it unregisters before the incoming one registers (the `active`-prop toggle pattern combined with a hints toggle - real bug: the stale snapshot was the ONLY hints source left once the candidate itself was gone)", () => {
    const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
    const a = orbitingStateAt([5, 5, 5]);
    const b = orbitingStateAt([0, 0, 5]);
    const unregisterA = core[register]({ name: 'a', priority: 10, state: a, hints: BlendHints.sphericalPosition });
    core[advance](0); // 'a' goes live with sphericalPosition - captures customBlendFromHints

    core[setHints]('a', BlendHints.none); // toggled off while 'a' is still live, no transition yet
    unregisterA(); // then 'a' unregisters BEFORE 'b' registers, same as the `active`-prop toggle pattern
    core[register]({ name: 'b', priority: 20, state: b });

    const out = core[advance](0.5);

    const radiusA = vec3.length(a.position);
    const radiusB = vec3.length(b.position);
    expect(vec3.length(out.position)).not.toBeCloseTo((radiusA + radiusB) / 2, 1);
  });

  it('without any hint, the same two cameras blend along a straight cartesian line instead', () => {
    const core = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
    const a = orbitingStateAt([5, 5, 5]);
    const b = orbitingStateAt([0, 0, 5]);
    core[register]({ name: 'a', priority: 10, state: a });
    core[advance](0);
    core[register]({ name: 'b', priority: 20, state: b });

    const out = core[advance](0.5);

    const radiusA = vec3.length(a.position);
    const radiusB = vec3.length(b.position);
    expect(vec3.length(out.position)).not.toBeCloseTo((radiusA + radiusB) / 2, 1);
  });
});

/** A `Klipp` that keeps every output it writes, standing in for a renderer's camera. */
class Recorder extends Klipp {
  readonly writes: CameraState[] = [];
  protected override write(result: CameraState): void {
    this.writes.push(cameraState.copy(cameraState.create(), result));
  }
}

/** A Body that puts the camera at a fixed point. */
const lock = (position: Vec3): CameraPiece => ({ update: (out) => void vec3.copy(out.position, position) });

function addCamera(klipp: Klipp, name: string, options?: VirtualCameraOptions): VirtualCamera {
  const camera = new VirtualCamera(name, options);
  klipp.add(camera);
  return camera;
}

function twoShots(options?: KlippOptions) {
  const klipp = new Recorder({ defaultBlend: { curve: BlendCurves.linear, time: 1 }, ...options });
  const left = addCamera(klipp, 'left', { priority: 10 });
  left.body = lock([-10, 0, 0]);
  const right = addCamera(klipp, 'right', { priority: 0 });
  right.body = lock([10, 0, 0]);
  return { klipp, left, right };
}

describe('Klipp - update(dt): the frame loop', () => {
  it('asks for the next frame while a blend runs, also when it starts on a frame with no time to advance', () => {
    const { klipp, right } = twoShots();
    klipp.update(0.1);
    right.priority = 20;
    expect(klipp.update(0)).toBe(true);
    expect(klipp.isBlending).toBe(true);
    klipp.update(0.5);
    expect(klipp.update(0.6)).toBe(true);
    expect(klipp.update(0.1)).toBe(false);
  });

  it('treats a NaN dt as no time passing, so the blend goes on after it', () => {
    const { klipp, right } = twoShots();
    klipp.update(0.1);
    right.priority = 20;
    klipp.update(0.5);
    klipp.update(NaN);
    expect(klipp.shot.position[0]).toBeCloseTo(0, 10);
    klipp.update(0.5);
    expect(klipp.shot.position[0]).toBeCloseTo(10, 10);
    expect(klipp.isBlending).toBe(false);
  });

  it('ends a blend on a huge dt', () => {
    const { klipp, right } = twoShots();
    klipp.update(0.1);
    right.priority = 20;
    klipp.update(0.5);
    expect(klipp.update(1e6)).toBe(true);
    expect(klipp.shot.position[0]).toBe(10);
    expect(klipp.isBlending).toBe(false);
  });

  it('runs every camera, writes the winning shot when it changes, and blends to a new winner', () => {
    const { klipp, right } = twoShots();
    klipp.update(0.1);
    expect(klipp.writes.map((w) => w.position[0])).toEqual([-10]);

    right.priority = 20;
    klipp.update(0.5);
    klipp.update(0.5);
    expect(klipp.writes.map((w) => w.position[0])).toEqual([-10, 0, 10]);
  });

  it('shot holds the last written shot', () => {
    const { klipp, right } = twoShots();
    klipp.update(0.1);
    right.priority = 20;
    klipp.update(0.5);
    expect(klipp.shot).toEqual(klipp.writes.at(-1));
    expect(klipp.shot.position[0]).toBe(0);
  });

  it('shot holds the whole last frame, also one with nothing new to write, like a new shot quality', () => {
    const { klipp, left } = twoShots();
    let quality = 1;
    left.addExtension({ update: (out) => void (out.shotQuality = quality) });
    klipp.update(0.1);
    quality = 0.2;
    klipp.update(0.1);
    expect(klipp.writes).toHaveLength(1);
    expect(klipp.shot.shotQuality).toBe(0.2);
  });

  it('returns true only while something moves or the output changed', () => {
    const { klipp, right } = twoShots();
    expect(klipp.update(0.1)).toBe(true);
    expect(klipp.update(0.1)).toBe(false);

    right.priority = 20;
    expect(klipp.update(0.1)).toBe(true);
    for (let i = 0; i < 20; i++) klipp.update(0.1);
    expect(klipp.update(0.1)).toBe(false);
  });

  it('writes nothing until a virtual camera goes live', () => {
    const klipp = new Recorder();
    const shot = addCamera(klipp, 'a', { active: false });
    shot.body = lock([5, 0, 0]);
    klipp.update(0.1);
    expect(klipp.writes).toEqual([]);

    shot.active = true;
    klipp.update(0.1);
    expect(klipp.writes.map((w) => w.position[0])).toEqual([5]);
  });

  it('standby keeps cameras updating without writing, and disabled stops everything', () => {
    for (const mode of ['standby', 'disabled'] as const) {
      const { klipp, left } = twoShots({ mode });
      klipp.update(0.1);
      expect(klipp.writes).toEqual([]);
      expect(left.state.position[0]).toBe(mode === 'standby' ? -10 : 0);
    }
  });

  it('takes the camera back when switched to enabled again, even with an unchanged shot (real bug: it stayed where standby left it)', () => {
    for (const mode of ['standby', 'disabled'] as const) {
      const { klipp } = twoShots();
      klipp.update(0.1);
      klipp.mode = mode;
      klipp.update(0.1);
      klipp.mode = 'enabled';
      klipp.update(0.1);
      expect(klipp.writes.map((w) => w.position[0])).toEqual([-10, -10]);
    }
  });

  it('writes an unchanged shot again after the viewport size or the projection changes, and only then', () => {
    const { klipp } = twoShots();
    klipp.setSize(800, 600);
    klipp.update(0.1);
    klipp.setSize(800, 600);
    klipp.update(0.1);
    expect(klipp.writes).toHaveLength(1);

    klipp.setSize(1024, 600);
    klipp.update(0.1);
    expect(klipp.writes).toHaveLength(2);

    klipp.orthographic = false;
    klipp.update(0.1);
    expect(klipp.writes).toHaveLength(2);

    klipp.orthographic = true;
    klipp.update(0.1);
    expect(klipp.writes).toHaveLength(3);
  });

  it('keeps delivering events after a listener throws (real bug: one throw stopped every later event)', () => {
    const klipp = new Klipp();
    const thrower = () => {
      throw new Error('listener');
    };
    const activated: string[] = [];
    klipp.addEventListener('activated', thrower);
    klipp.addEventListener('activated', (event) => activated.push(event.incoming));

    expect(() => addCamera(klipp, 'a', { priority: 1 })).toThrow('listener');
    klipp.removeEventListener('activated', thrower);
    addCamera(klipp, 'b', { priority: 2 });

    expect(activated).toEqual(['b']);
    expect(klipp.state.events).toEqual([]);
  });

  it('runs registered updates before the cameras, and stops them once removed', () => {
    const { klipp, left } = twoShots();
    const order: string[] = [];
    const stop = klipp.registerUpdate(() => void order.push('update'));
    left.addNoise({ update: () => void order.push('camera') });
    klipp.update(0.1);
    stop();
    klipp.update(0.1);

    expect(order).toEqual(['update', 'camera', 'camera']);
  });

  it('updates its obstacles at the start of each frame, before the cameras', () => {
    const { klipp, left } = twoShots();
    const order: string[] = [];
    klipp.obstacles = { cast: () => 1, update: () => void order.push('obstacles') };
    left.addNoise({ update: () => void order.push('camera') });
    klipp.update(0.1);
    klipp.update(0.1);

    expect(order).toEqual(['obstacles', 'camera', 'obstacles', 'camera']);
  });

  it('requestFrame calls every subscribed listener until it unsubscribes', () => {
    const klipp = new Klipp();
    const first = vi.fn();
    const second = vi.fn();
    const stop = klipp.subscribeFrameRequest(first);
    klipp.subscribeFrameRequest(second);

    klipp.requestFrame();
    stop();
    klipp.requestFrame();

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(2);
  });

  it('a camera added to another Klipp moves there and keeps its state', () => {
    const first = new Klipp();
    const camera = addCamera(first, 'a');
    const initialCameraState = cameraState.create();
    initialCameraState.fov = 35;
    const second = new Klipp({ initialCameraState });
    first.update(0.1);
    second.add(camera);

    expect(camera.klipp).toBe(second);
    expect(first.activeCameraName).toBeNull();
    expect(second.activeCameraName).toBe('a');
    expect(camera.state.fov).toBe(50);
  });

  it('warns when two cameras share a name, on add or on rename', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const klipp = new Klipp();
    addCamera(klipp, 'a');
    const b = addCamera(klipp, 'b');
    expect(warn).not.toHaveBeenCalled();

    addCamera(klipp, 'a');
    b.name = 'a';
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"a"'));
  });

  it('a removed camera leaves the arbitration', () => {
    const { klipp, left } = twoShots();
    klipp.update(0.1);
    klipp.remove(left);
    klipp.update(0.1);
    expect(klipp.activeCameraName).toBe('right');
  });
});

describe('Klipp - whileOnScreen', () => {
  function watch(camera: VirtualCamera, blendThreshold?: number) {
    const calls: string[] = [];
    const stop = camera.whileOnScreen(
      () => {
        calls.push('start');
        return () => calls.push('stop');
      },
      { blendThreshold },
    );
    return { calls, stop };
  }

  it('gives each camera its share of the shot, across a blend', () => {
    const { klipp, left, right } = twoShots();
    klipp.update(0.1);
    expect([left.screenWeight, right.screenWeight]).toEqual([1, 0]);
    right.priority = 20;
    klipp.update(0.25);
    expect(left.screenWeight).toBeCloseTo(0.75, 9);
    expect(right.screenWeight).toBeCloseTo(0.25, 9);
  });

  it('by default starts once the blend in finishes and stops as the blend out starts', () => {
    const { klipp, left, right } = twoShots();
    const { calls, stop } = watch(right);
    klipp.update(0.1);
    right.priority = 20;
    klipp.update(0.5);
    expect(calls).toEqual([]);
    klipp.update(0.6);
    expect(calls).toEqual(['start']);

    left.priority = 30;
    klipp.update(0.1);
    expect(calls).toEqual(['start', 'stop']);

    right.priority = 40;
    klipp.update(0.1);
    klipp.update(1);
    stop();
    expect(calls).toEqual(['start', 'stop', 'start', 'stop']);
  });

  it('with blendThreshold, starts and stops at that share, blending in and out', () => {
    const { klipp, left, right } = twoShots();
    const { calls } = watch(right, 0.5);
    klipp.update(0.1);
    right.priority = 20;
    klipp.update(0.4);
    expect(calls).toEqual([]);
    klipp.update(0.1);
    expect(calls).toEqual(['start']);
    klipp.update(1);

    left.priority = 30;
    klipp.update(0.4);
    expect(calls).toEqual(['start']);
    klipp.update(0.2);
    expect(calls).toEqual(['start', 'stop']);
  });

  it('with blendThreshold 0, starts as soon as the camera wins and stops once it is gone from the shot', () => {
    const { klipp, left, right } = twoShots();
    const { calls } = watch(right, 0);
    klipp.update(0.1);
    right.priority = 20;
    expect(calls).toEqual(['start']);
    klipp.update(1);

    left.priority = 30;
    klipp.update(0.9);
    expect(calls).toEqual(['start']);
    klipp.update(0.1);
    expect(calls).toEqual(['start', 'stop']);
  });

  it('keeps the share a camera had in an interrupted blend, as the next blend takes it out', () => {
    const { klipp, right } = twoShots();
    const third = addCamera(klipp, 'third', { priority: 0 });
    const { calls } = watch(right, 0.2);
    klipp.update(0.1);
    right.priority = 20;
    klipp.update(0.4);
    expect(calls).toEqual(['start']);

    third.priority = 30;
    klipp.update(0);
    expect(right.screenWeight).toBeCloseTo(0.4, 9);
    let weight = right.screenWeight;
    while (calls.length === 1) {
      expect(weight).toBeGreaterThanOrEqual(0.2);
      klipp.update(0.05);
      weight = right.screenWeight;
    }
    expect(calls).toEqual(['start', 'stop']);
    expect(weight).toBeLessThan(0.2);
  });

  it('works for a camera watched before it is added', () => {
    const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.cut, time: 0 } });
    const camera = new VirtualCamera('late');
    const { calls } = watch(camera);
    klipp.update(0.1);
    expect(calls).toEqual([]);
    klipp.add(camera);
    klipp.update(0.1);
    expect(calls).toEqual(['start']);
    klipp.remove(camera);
    expect(calls).toEqual(['start', 'stop']);
  });

  it('stops while the Klipp is disabled and starts again once it is not', () => {
    const { klipp, left } = twoShots();
    const { calls } = watch(left);
    klipp.update(0.1);
    expect(calls).toEqual(['start']);
    klipp.mode = 'disabled';
    expect(calls).toEqual(['start', 'stop']);
    klipp.mode = 'standby';
    expect(calls).toEqual(['start', 'stop', 'start']);
    klipp.mode = 'enabled';
    expect(calls).toEqual(['start', 'stop', 'start']);
  });

  it('checks again after a start that takes the camera off screen, instead of starting twice', () => {
    const { klipp, right } = twoShots({ defaultBlend: { curve: BlendCurves.cut, time: 0 } });
    const calls: string[] = [];
    right.whileOnScreen(
      () => {
        calls.push('start');
        right.active = false;
        return () => calls.push('stop');
      },
      { blendThreshold: 0 },
    );
    klipp.update(0.1);
    right.priority = 20;
    expect(calls).toEqual(['start', 'stop']);
  });
});

describe('Klipp - standbyUpdate', () => {
  /** A camera whose Body records the `dt` and `justActivated` of every run. */
  function recording(klipp: Klipp, name: string, options: VirtualCameraOptions) {
    const runs: { dt: number; justActivated: boolean }[] = [];
    const camera = addCamera(klipp, name, options);
    camera.body = { update: (_out, dt, justActivated) => void runs.push({ dt, justActivated }) };
    return { camera, runs, dts: () => runs.map((r) => Number(r.dt.toFixed(6))) };
  }

  it('defaults to "roundRobin"', () => {
    expect(addCamera(new Klipp(), 'a').standbyUpdate).toBe('roundRobin');
  });

  it('"always" runs every camera every frame', () => {
    const klipp = new Klipp();
    const main = recording(klipp, 'main', { priority: 10 });
    const [a, b] = ['a', 'b'].map((name) => recording(klipp, name, { standbyUpdate: 'always' }));
    klipp.update(0.1);
    klipp.update(0.1);
    expect(main.dts()).toEqual([0.1, 0.1]);
    expect(a.dts()).toEqual([0.1, 0.1]);
    expect(b.dts()).toEqual([0.1, 0.1]);
  });

  it('"never" keeps a camera still until it wins, then hands it the time it missed', () => {
    const klipp = new Klipp();
    recording(klipp, 'main', { priority: 10 });
    const off = recording(klipp, 'off', { standbyUpdate: 'never' });
    for (let i = 0; i < 3; i++) klipp.update(0.1);
    expect(off.runs).toEqual([]);

    off.camera.priority = 20;
    klipp.update(0.1);
    expect(off.dts()).toEqual([0.4]);
    expect(off.runs[0].justActivated).toBe(true);
  });

  it('"roundRobin" runs one standby camera per frame, in turn, with the time since its last run', () => {
    const klipp = new Klipp();
    const main = recording(klipp, 'main', { priority: 10 });
    const [a, b, c] = ['a', 'b', 'c'].map((name) => recording(klipp, name, { standbyUpdate: 'roundRobin' }));
    for (let i = 0; i < 6; i++) klipp.update(0.1);

    expect(main.runs).toHaveLength(6);
    expect(a.dts()).toEqual([0.1, 0.3]);
    expect(b.dts()).toEqual([0.2, 0.3]);
    expect(c.dts()).toEqual([0.3, 0.3]);
  });

  it('runs the camera the shot blends from every frame, until the blend ends', () => {
    const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 0.3 } });
    const main = recording(klipp, 'main', { priority: 10, standbyUpdate: 'never' });
    const other = recording(klipp, 'other', { priority: 5, standbyUpdate: 'never' });
    klipp.update(0.1);
    other.camera.priority = 20;
    for (let i = 0; i < 5; i++) klipp.update(0.1);
    expect(main.dts()).toEqual([0.1, 0.1, 0.1, 0.1]);
  });

  it('runs both cameras of a blend cut short every frame, until the blend after it ends', () => {
    const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 0.3 } });
    const main = recording(klipp, 'main', { priority: 10, standbyUpdate: 'never' });
    const other = recording(klipp, 'other', { priority: 5, standbyUpdate: 'never' });
    const third = recording(klipp, 'third', { priority: 1, standbyUpdate: 'never' });
    klipp.update(0.1);
    other.camera.priority = 20;
    klipp.update(0.1);
    third.camera.priority = 30;
    for (let i = 0; i < 5; i++) klipp.update(0.1);
    expect(main.dts()).toHaveLength(5);
    expect(other.dts()).toHaveLength(4);
  });

  it('always runs the camera the shot heads to', () => {
    const klipp = new Klipp();
    const main = recording(klipp, 'main', { priority: 10, standbyUpdate: 'never' });
    for (let i = 0; i < 3; i++) klipp.update(0.1);
    expect(main.dts()).toEqual([0.1, 0.1, 0.1]);
  });

  it('drops the missed time when a camera turns back on', () => {
    const klipp = new Klipp();
    recording(klipp, 'main', { priority: 10 });
    const off = recording(klipp, 'off', { standbyUpdate: 'never' });
    for (let i = 0; i < 3; i++) klipp.update(0.1);

    off.camera.active = false;
    off.camera.active = true;
    off.camera.priority = 20;
    klipp.update(0.1);
    expect(off.dts()).toEqual([0.1]);
  });
});

describe('Klipp - turning a camera off', () => {
  /** A camera whose Body records the `dt` and `justActivated` of every run. */
  function recording(klipp: Klipp, name: string, options: VirtualCameraOptions) {
    const runs: { dt: number; justActivated: boolean }[] = [];
    const camera = addCamera(klipp, name, options);
    camera.body = { update: (_out, dt, justActivated) => void runs.push({ dt, justActivated }) };
    return { camera, runs };
  }

  it('runs a camera turned off on screen until the blend away from it ends, then lets it go', () => {
    const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 0.3 } });
    const main = recording(klipp, 'main', { priority: 10, standbyUpdate: 'never' });
    recording(klipp, 'other', { priority: 5 });
    klipp.update(0.1);

    main.camera.active = false;
    expect(klipp.activeCameraName).toBe('other');
    for (let i = 0; i < 5; i++) klipp.update(0.1);
    expect(main.runs).toHaveLength(4);
    expect(klipp.liveCameraName).toBe('other');
    expect(klipp.state.cameras.has('main')).toBe(false);
  });

  it('goes on without starting over when it is turned back on during the blend away from it', () => {
    const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
    const main = recording(klipp, 'main', { priority: 10 });
    recording(klipp, 'other', { priority: 5 });
    klipp.update(0.1);
    main.camera.active = false;
    klipp.update(0.1);

    main.camera.active = true;
    klipp.update(0.1);
    expect(klipp.activeCameraName).toBe('main');
    expect(main.runs.map((run) => run.justActivated)).toEqual([true, false, false]);
  });

  it('blends to a camera turned on right after the one on screen is turned off', () => {
    const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 0.3 } });
    const main = recording(klipp, 'main', { priority: 10 });
    const next = recording(klipp, 'next', { priority: 10, active: false });
    klipp.update(0.1);

    main.camera.active = false;
    next.camera.active = true;
    for (let i = 0; i < 5; i++) klipp.update(0.1);
    expect(main.runs).toHaveLength(4);
    expect(klipp.state.cameras.has('main')).toBe(false);
  });

  it('keeps a camera turned off while its Klipp is disabled until it runs again', () => {
    const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 0.3 } });
    const main = recording(klipp, 'main', { priority: 10 });
    recording(klipp, 'other', { priority: 5 });
    klipp.update(0.1);
    klipp.mode = 'disabled';
    main.camera.active = false;
    klipp.update(0.1);
    expect(klipp.state.cameras.has('main')).toBe(true);

    klipp.mode = 'enabled';
    for (let i = 0; i < 4; i++) klipp.update(0.1);
    expect(main.runs).toHaveLength(4);
    expect(klipp.state.cameras.has('main')).toBe(false);
  });

  it('lets a camera go at once when it is off screen or removed, and on the next frame when none takes over', () => {
    const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
    const main = recording(klipp, 'main', { priority: 10 });
    const other = recording(klipp, 'other', { priority: 5 });
    const third = recording(klipp, 'third', { priority: 1 });
    klipp.update(0.1);

    third.camera.active = false;
    expect(klipp.state.cameras.has('third')).toBe(false);

    main.camera.active = false;
    klipp.update(0.1);
    klipp.remove(main.camera);
    expect(klipp.state.cameras.has('main')).toBe(false);

    klipp.update(1);
    other.camera.active = false;
    expect(klipp.state.cameras.has('other')).toBe(true);
    klipp.update(0.1);
    expect(klipp.state.cameras.has('other')).toBe(false);
  });
});

describe('Klipp - requestFrame', () => {
  function watched(options?: KlippOptions) {
    const klipp = new Klipp(options);
    const requested = vi.fn();
    klipp.subscribeFrameRequest(requested);
    return { klipp, requested };
  }

  it('asks for a frame when a camera is added, turned off or on, changes priority or is removed', () => {
    const { klipp, requested } = watched();
    const camera = new VirtualCamera('a');

    klipp.add(camera);
    camera.active = false;
    camera.active = true;
    camera.priority = 5;
    klipp.remove(camera);
    expect(requested).toHaveBeenCalledTimes(5);
  });

  it('does not ask for a frame for a camera that is off, or for hints', () => {
    const { klipp, requested } = watched();
    const camera = new VirtualCamera('a', { active: false });

    klipp.add(camera);
    camera.priority = 5;
    camera.hints = BlendHints.sphericalPosition;
    expect(requested).not.toHaveBeenCalled();
  });

  it('asks for a frame when the mode, the size, the projection or the obstacles change, and not when they stay', () => {
    const { klipp, requested } = watched();
    const obstacles = { cast: () => 1 };

    klipp.mode = 'standby';
    klipp.mode = 'enabled';
    klipp.setSize(800, 600);
    klipp.orthographic = true;
    klipp.obstacles = obstacles;
    expect(requested).toHaveBeenCalledTimes(5);

    klipp.mode = 'enabled';
    klipp.setSize(800, 600);
    klipp.orthographic = true;
    klipp.obstacles = obstacles;
    expect(requested).toHaveBeenCalledTimes(5);
  });

  it('does not ask for frames while it runs frames', () => {
    const { klipp, requested } = watched();
    const camera = addCamera(klipp, 'a');
    camera.body = lock([1, 2, 3]);
    requested.mockClear();

    for (let i = 0; i < 5; i++) klipp.update(0.1);
    expect(requested).not.toHaveBeenCalled();
  });

  it('does nothing on a request made during update, and listens again after a frame that throws', () => {
    const { klipp, requested } = watched();
    const stop = klipp.registerUpdate(() => klipp.requestFrame());
    klipp.update(0.1);
    expect(requested).not.toHaveBeenCalled();
    stop();

    klipp.registerUpdate(() => {
      throw new Error('boom');
    });
    expect(() => klipp.update(0.1)).toThrow('boom');
    klipp.requestFrame();
    expect(requested).toHaveBeenCalledTimes(1);
  });
});

describe('Klipp - insets', () => {
  it('default to none, set a left-out side to 0, and ask for a frame when they change', () => {
    expect(new Klipp().insets).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    const klipp = new Klipp({ insets: { left: 200, top: 50 } });
    expect(klipp.insets).toEqual({ top: 50, right: 0, bottom: 0, left: 200 });
    const requested = vi.fn();
    klipp.subscribeFrameRequest(requested);
    klipp.setInsets({ left: 200, top: 50 });
    expect(requested).not.toHaveBeenCalled();
    klipp.setInsets({ bottom: 300 });
    expect(requested).toHaveBeenCalledTimes(1);
    expect(klipp.insets).toEqual({ top: 0, right: 0, bottom: 300, left: 0 });
  });

  it('center the shot in the free part of the viewport, leaving the cameras as they are', () => {
    const { klipp, left } = twoShots({ insets: { left: 200, bottom: 300 } });
    klipp.setSize(800, 600);
    klipp.update(0.1);
    expect(klipp.shot.viewOffset).toEqual([0.25, 0.5]);
    expect(left.state.viewOffset).toEqual([0, 0]);

    klipp.setInsets({ right: 200, top: 150 });
    klipp.update(0.1);
    expect(klipp.writes.map((w) => w.viewOffset)).toEqual([
      [0.25, 0.5],
      [-0.25, -0.25],
    ]);
  });

  it("scale a camera's own view offset to the free part", () => {
    const klipp = new Recorder({ insets: { left: 200, bottom: 300 } });
    klipp.setSize(800, 600);
    addCamera(klipp, 'a', { initialState: { viewOffset: [0.5, -0.5] } });
    klipp.update(0.1);
    expect(klipp.shot.viewOffset).toEqual([0.625, 0.25]);
  });

  it('set by a registered update, apply on that frame', () => {
    const { klipp } = twoShots();
    klipp.setSize(800, 600);
    klipp.registerUpdate(() => klipp.setInsets({ left: 200 }));
    klipp.update(0.1);
    expect(klipp.shot.viewOffset).toEqual([0.25, 0]);
  });

  it('do nothing until the viewport has a size', () => {
    const { klipp } = twoShots({ insets: { left: 200 } });
    klipp.update(0.1);
    expect(klipp.shot.viewOffset).toEqual([0, 0]);
  });

  it('with insetsDamping, ease the shot to new insets, starting from the first ones', () => {
    const { klipp } = twoShots({ insets: { left: 200 }, insetsDamping: 0.2 });
    klipp.setSize(800, 600);
    klipp.update(0.1);
    expect(klipp.shot.viewOffset[0]).toBe(0.25);
    expect(klipp.update(0.1)).toBe(false);

    klipp.setInsets({});
    expect(klipp.update(0.1)).toBe(true);
    expect(klipp.shot.viewOffset[0]).toBeGreaterThan(0);
    expect(klipp.shot.viewOffset[0]).toBeLessThan(0.25);
    for (let i = 0; i < 30; i++) klipp.update(0.1);
    expect(klipp.shot.viewOffset[0]).toBe(0);
    expect(klipp.update(0.1)).toBe(false);
  });
});

describe('Klipp - up', () => {
  const zUp: Vec3 = [0, 0, 1];
  const toZUp = quat.rotationTo(quat.create(), [0, 1, 0], zUp);

  it('defaults to y, keeps it unit length, and asks for a frame when it changes', () => {
    expect(new Klipp().up).toEqual([0, 1, 0]);
    const klipp = new Klipp({ up: [0, 0, 2] });
    expect(klipp.up).toEqual(zUp);
    const requested = vi.fn();
    klipp.subscribeFrameRequest(requested);
    klipp.up = [0, 0, 3];
    expect(requested).not.toHaveBeenCalled();
    klipp.up = [1, 0, 0];
    expect(requested).toHaveBeenCalledTimes(1);
    expect(klipp.up).toEqual([1, 0, 0]);
  });

  it("is every camera's referenceUp each frame, unless its initialState sets one", () => {
    const klipp = new Klipp({ up: zUp });
    const scene = new VirtualCamera('scene', { priority: 10, standbyUpdate: 'always' });
    const own = new VirtualCamera('own', { standbyUpdate: 'always', initialState: { referenceUp: [1, 0, 0] } });
    klipp.add(scene);
    klipp.add(own);
    klipp.update(1 / 60);
    expect(scene.state.referenceUp).toEqual(zUp);
    expect(own.state.referenceUp).toEqual([1, 0, 0]);

    klipp.up = [0, 1, 0];
    klipp.update(1 / 60);
    expect(scene.state.referenceUp).toEqual([0, 1, 0]);
    expect(own.state.referenceUp).toEqual([1, 0, 0]);
  });

  it('primes pieces with it, so a camera starts from its initialState in a scene with another up', () => {
    const klipp = new Klipp({ up: zUp });
    const turnAndTilt = quat.multiply(quat.create(), yaw(40), quat.setAxisAngle(quat.create(), [1, 0, 0], -0.3));
    const rotation = quat.multiply(quat.create(), toZUp, turnAndTilt);
    const camera = new VirtualCamera('a', { initialState: { quaternion: rotation } });
    camera.aim = new PanTiltAim();
    klipp.add(camera);
    klipp.update(1 / 60);
    expect(Math.abs(quat.dot(camera.state.quaternion, rotation))).toBeCloseTo(1, 9);
  });

  it('turns blend arcs around it, giving the y-up blend turned onto it', () => {
    const blendAt = (up: Vec3, turn: Quat) => {
      const klipp = new Klipp({ up, defaultBlend: { curve: BlendCurves.linear, time: 1 } });
      const orbiting = (position: Vec3) => {
        const state = cameraState.create();
        vec3.transformQuat(state.position, position, turn);
        vec3.transformQuat(state.target, [0, 1, 0], turn);
        state.hasTarget = true;
        return state;
      };
      klipp[register]({ name: 'a', priority: 10, state: orbiting([5, 5, 5]) });
      klipp[advance](0);
      klipp[register]({ name: 'b', priority: 20, state: orbiting([0, -2, 5]), hints: BlendHints.cylindricalPosition });
      return vec3.clone(klipp[advance](0.5).position);
    };
    const yUp = blendAt([0, 1, 0], quat.create());
    const turned = blendAt(zUp, toZUp);
    const expected = vec3.transformQuat(vec3.create(), yUp, toZUp);
    for (let i = 0; i < 3; i++) expect(turned[i]).toBeCloseTo(expected[i], 9);
  });
});
