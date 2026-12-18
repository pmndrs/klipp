import { describe, expect, it, vi } from 'vitest';

import * as cameraState from '../../../src/core/cameraState';
import { BlendCurves } from '../../../src/core/blend/BlendCurves';
import { CameraManager } from '../../../src/core/groups/CameraManager';
import { Klipp } from '../../../src/core/Klipp';
import { VirtualCamera } from '../../../src/core/VirtualCamera';

class PickedCamera extends CameraManager {
  pick: string | null = null;

  protected chooseCamera(): string | null {
    return this.pick;
  }
}

function fixedAt(name: string, x: number): VirtualCamera {
  const camera = new VirtualCamera(name);
  camera.setBody({ update: (out) => void (out.position[0] = x) });
  return camera;
}

describe('CameraManager', () => {
  it('is one camera to its Klipp, and puts the chosen child on screen', () => {
    const klipp = new Klipp();
    const group = new PickedCamera('group', { defaultBlend: { curve: BlendCurves.linear, time: 0 } });
    group.children.add(fixedAt('a', 1));
    group.children.add(fixedAt('b', 2));
    klipp.add(group);

    group.pick = 'b';
    klipp.update(0.1);

    expect([...klipp.state.cameras.keys()]).toEqual(['group']);
    expect(klipp.shot.position[0]).toBe(2);
    expect(group.children.liveCameraName).toBe('b');
  });

  it('blends between its children with its own blend', () => {
    const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.cut, time: 0 } });
    const group = new PickedCamera('group', { defaultBlend: { curve: BlendCurves.linear, time: 1 } });
    group.children.add(fixedAt('a', 1));
    group.children.add(fixedAt('b', 2));
    klipp.add(group);
    group.pick = 'a';
    klipp.update(0.1);

    group.pick = 'b';
    klipp.update(0.5);
    expect(group.children.isBlending).toBe(true);
    expect(klipp.shot.position[0]).toBeGreaterThan(1);
    expect(klipp.shot.position[0]).toBeLessThan(2);

    klipp.update(0.6);
    expect(klipp.shot.position[0]).toBe(2);
    expect(group.children.liveCameraName).toBe('b');
  });

  it("passes its children's shot quality on, blended like the rest of the shot", () => {
    const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.cut, time: 0 } });
    const group = new PickedCamera('group', { defaultBlend: { curve: BlendCurves.linear, time: 1 } });
    const hidden = fixedAt('a', 1);
    hidden.addExtension({ update: (out) => void (out.shotQuality *= 0.2) });
    group.children.add(hidden);
    group.children.add(fixedAt('b', 2));
    klipp.add(group);
    group.pick = 'a';
    klipp.update(0.1);
    expect(klipp.shot.shotQuality).toBeCloseTo(0.2, 12);

    group.pick = 'b';
    klipp.update(0.5);
    expect(klipp.shot.shotQuality).toBeGreaterThan(0.2);
    expect(klipp.shot.shotQuality).toBeLessThan(1);

    klipp.update(0.6);
    expect(klipp.shot.shotQuality).toBe(1);
  });

  it('gives its children the Klipp on top and its initial state, also when they join the group first', () => {
    const initialCameraState = cameraState.create();
    initialCameraState.fov = 33;
    const klipp = new Klipp({ initialCameraState });
    const group = new PickedCamera('group');
    const child = new VirtualCamera('a');

    group.children.add(child);
    expect(child.klipp).toBeNull();

    klipp.add(group);
    expect(child.klipp).toBe(klipp);
    expect(child.state.fov).toBe(33);

    klipp.remove(group);
    expect(child.klipp).toBeNull();
  });

  it('reports child transitions on its children and its own on itself', () => {
    const klipp = new Klipp();
    const group = new PickedCamera('group');
    const a = fixedAt('a', 1);
    group.children.add(a);
    const childEvents: string[] = [];
    const ownEvents: string[] = [];
    const cameraEvents: string[] = [];
    group.children.addEventListener('activated', (event) => childEvents.push(event.incoming));
    group.addEventListener('activated', (event) => ownEvents.push(event.incoming));
    a.addEventListener('activated', (event) => cameraEvents.push(event.incoming));

    klipp.add(group);
    group.pick = 'a';
    klipp.update(0.1);

    expect(ownEvents).toEqual(['group']);
    expect(childEvents).toEqual(['a']);
    expect(cameraEvents).toEqual(['a']);
  });

  it('runs the chosen child every frame and the others as their standbyUpdate says', () => {
    const klipp = new Klipp();
    const group = new PickedCamera('group');
    const runs = { a: 0, b: 0 };
    for (const name of ['a', 'b'] as const) {
      const camera = new VirtualCamera(name, { standbyUpdate: 'never' });
      camera.setBody({ update: () => void runs[name]++ });
      group.children.add(camera);
    }
    klipp.add(group);

    group.pick = 'a';
    klipp.update(0.1);
    klipp.update(0.1);

    expect(runs).toEqual({ a: 2, b: 0 });
  });

  it('keeps one child run across direct updates', () => {
    const group = new PickedCamera('group');
    const child = new VirtualCamera('a');
    const start = vi.fn();
    const update = vi.fn();
    child.body = { start, update };
    group.children.add(child);
    group.pick = 'a';

    group.update(group.state, 0.1);
    group.update(group.state, 0.1);
    expect(start).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('releases nested runs once and leaves inactive children stopped on return', () => {
    const klipp = new Klipp();
    const outer = new PickedCamera('outer');
    const inner = new PickedCamera('inner');
    const a = new VirtualCamera('a');
    const b = new VirtualCamera('b');
    const running = { start: vi.fn(), stop: vi.fn(), update: vi.fn() };
    const inactive = { start: vi.fn(), stop: vi.fn(), update: vi.fn() };
    a.body = running;
    b.body = inactive;
    inner.children.add(a);
    inner.children.add(b);
    inner.pick = 'a';
    outer.children.add(inner);
    outer.pick = 'inner';
    klipp.add(outer);
    klipp.update(0.1);

    b.active = false;
    expect(inactive.stop).toHaveBeenCalledOnce();
    klipp.remove(outer);
    expect(running.stop).toHaveBeenCalledOnce();
    klipp.add(outer);
    klipp.update(0.1);
    expect(running.start).toHaveBeenCalledTimes(2);
    expect(running.stop).toHaveBeenCalledOnce();
    expect(inactive.start).toHaveBeenCalledOnce();
    expect(inactive.stop).toHaveBeenCalledOnce();
  });

  it('finishes releasing a child when the group stops mid-blend', () => {
    const klipp = new Klipp();
    const group = new PickedCamera('group', { defaultBlend: { curve: BlendCurves.linear, time: 2 } });
    const outgoing = new VirtualCamera('a');
    const start = vi.fn();
    const stop = vi.fn();
    outgoing.body = { start, stop, update: () => {} };
    group.children.add(outgoing);
    group.children.add(fixedAt('b', 10));
    group.pick = 'a';
    klipp.add(group);
    klipp.update(0.1);

    outgoing.active = false;
    group.pick = 'b';
    klipp.update(0.1);
    expect(stop).not.toHaveBeenCalled();
    group.active = false;
    klipp.update(0.1);
    expect(stop).toHaveBeenCalledOnce();

    group.active = true;
    klipp.update(0.1);
    expect(start).toHaveBeenCalledOnce();
    expect(group.children.state.cameras.has('a')).toBe(false);
  });

  it('starts its children fresh when turned back on', () => {
    const klipp = new Klipp();
    const group = new PickedCamera('group');
    const events: string[] = [];
    const child = new VirtualCamera('a');
    child.setBody({
      start: () => void events.push('start'),
      update: () => void events.push('frame'),
      stop: () => void events.push('stop'),
    });
    group.children.add(child);
    klipp.add(group);
    group.pick = 'a';

    klipp.update(0.1);
    klipp.update(0.1);
    group.active = false;
    klipp.update(0.1);
    group.active = true;
    klipp.update(0.1);

    expect(events).toEqual(['start', 'frame', 'frame', 'frame', 'stop', 'start', 'frame']);
  });

  it('blends away from a child turned off on screen, which keeps running until the blend ends', () => {
    const klipp = new Klipp();
    const group = new PickedCamera('group', { defaultBlend: { curve: BlendCurves.linear, time: 0.3 } });
    let runs = 0;
    const leaving = new VirtualCamera('a');
    leaving.setBody({ update: () => void runs++ });
    group.children.add(leaving);
    group.children.add(fixedAt('b', 100));
    klipp.add(group);
    group.pick = 'a';
    klipp.update(0.1);

    leaving.active = false;
    group.pick = 'b';
    for (let i = 0; i < 5; i++) klipp.update(0.1);
    expect(runs).toBe(4);
    expect(group.children.state.cameras.has('a')).toBe(false);
    expect(klipp.shot.position[0]).toBe(100);
  });

  it('puts a child on screen for whileOnScreen only while the group is on screen too', () => {
    const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.cut, time: 0 } });
    const group = new PickedCamera('group');
    const child = fixedAt('a', 1);
    group.children.add(child);
    group.children.add(fixedAt('b', 2));
    const other = fixedAt('other', 9);
    klipp.add(other);
    klipp.add(group);
    const calls: string[] = [];
    child.whileOnScreen(() => {
      calls.push('start');
      return () => calls.push('stop');
    });

    group.pick = 'a';
    other.priority = 10;
    klipp.update(0.1);
    expect(calls).toEqual([]);

    other.priority = -10;
    klipp.update(0.1);
    expect(calls).toEqual(['start']);

    group.pick = 'b';
    klipp.update(0.1);
    expect(calls).toEqual(['start', 'stop']);
  });

  it("gives a child its share of the group's share of the shot", () => {
    const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
    const other = fixedAt('other', 9);
    klipp.add(other);
    const group = new PickedCamera('group', {
      defaultBlend: { curve: BlendCurves.linear, time: 1 },
      standbyUpdate: 'always',
    });
    const a = fixedAt('a', 1);
    const b = fixedAt('b', 2);
    group.children.add(a);
    group.children.add(b);
    group.pick = 'a';
    group.priority = 10;
    klipp.add(group);
    klipp.update(0.1);
    klipp.update(1);
    expect(a.screenWeight).toBe(1);

    group.pick = 'b';
    other.priority = 20;
    klipp.update(0.5);
    expect(b.screenWeight).toBeCloseTo(0.5 * 0.5, 9);
    expect(a.screenWeight).toBeCloseTo(0.5 * 0.5, 9);
  });

  it('keeps watching a child moved to another group, and stops while its group is off screen', () => {
    const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.cut, time: 0 } });
    const first = new PickedCamera('first', { priority: 10 });
    const second = new PickedCamera('second');
    klipp.add(first);
    klipp.add(second);
    const child = fixedAt('a', 1);
    first.children.add(child);
    first.pick = 'a';
    second.pick = 'a';
    const calls: string[] = [];
    child.whileOnScreen(() => {
      calls.push('start');
      return () => calls.push('stop');
    });
    klipp.update(0.1);
    expect(calls).toEqual(['start']);

    second.children.add(child);
    expect(calls).toEqual(['start', 'stop']);
    second.priority = 20;
    klipp.update(0.1);
    expect(calls).toEqual(['start', 'stop', 'start']);
  });

  it('asks its Klipp for a frame when a child comes or goes, and not while it picks one every frame', () => {
    const klipp = new Klipp();
    const group = new PickedCamera('group');
    klipp.add(group);
    const requested = vi.fn();
    klipp.subscribeFrameRequest(requested);

    const child = fixedAt('a', 1);
    group.children.add(child);
    group.pick = 'a';
    for (let i = 0; i < 5; i++) klipp.update(0.1);
    group.children.remove(child);
    expect(requested).toHaveBeenCalledTimes(2);
  });
});
