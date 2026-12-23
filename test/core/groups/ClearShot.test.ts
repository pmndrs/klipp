import { describe, expect, it } from 'vitest';

import { BlendCurves } from '../../../src/core/blend/BlendCurves';
import type { BlendDefinition } from '../../../src/core/blend/BlendDefinition';
import { ClearShot } from '../../../src/core/groups/ClearShot';
import { MixingCamera } from '../../../src/core/groups/MixingCamera';
import { Klipp } from '../../../src/core/Klipp';
import { VirtualCamera } from '../../../src/core/VirtualCamera';
import type { StandbyUpdate } from '../../../src/core/VirtualCameraBase';

/** A child at `x` whose shot rates `quality.value`, counting its runs. */
function rated(name: string, x: number, quality = { value: 1 }, standbyUpdate: StandbyUpdate = 'always') {
  const camera = new VirtualCamera(name, { standbyUpdate });
  const runs = { count: 0 };
  camera.setBody({
    update: (out) => {
      out.position[0] = x;
      out.shotQuality *= quality.value;
      runs.count++;
    },
  });
  return { camera, quality, runs };
}

function setup(options: ConstructorParameters<typeof ClearShot>[1] = {}) {
  const klipp = new Klipp();
  const group = new ClearShot('coverage', { defaultBlend: { curve: BlendCurves.cut, time: 0 }, ...options });
  klipp.add(group);
  return { klipp, group };
}

describe('ClearShot', () => {
  it('keeps the first cut and its blend overrides local to each group', () => {
    const a = setup();
    const b = setup();
    for (const { klipp, group } of [a, b]) {
      group.children.add(rated('a', 1).camera);
      klipp.update(0);
    }
    expect(a.group.children.defaultBlend).not.toBe(b.group.children.defaultBlend);
    expect(a.group.children.customBlends).not.toBe(b.group.children.customBlends);
  });

  it('shows the best rated child from the first frame, and its shot quality', () => {
    const { klipp, group } = setup();
    group.children.add(rated('a', 1, { value: 0.2 }).camera);
    group.children.add(rated('b', 2, { value: 0.8 }).camera);
    klipp.update(0.1);
    expect(group.children.activeCameraName).toBe('b');
    expect(klipp.shot.position[0]).toBe(2);
    expect(klipp.shot.shotQuality).toBe(0.8);
  });

  it('heads to another child once its shot is better, and stays on the current one on a tie', () => {
    const { klipp, group } = setup();
    const a = rated('a', 1);
    const b = rated('b', 2, { value: 0.5 });
    group.children.add(a.camera);
    group.children.add(b.camera);
    klipp.update(0.1);
    expect(group.children.activeCameraName).toBe('a');

    a.quality.value = 0.2;
    klipp.update(0.1);
    klipp.update(0.1);
    expect(group.children.activeCameraName).toBe('b');

    a.quality.value = 0.5;
    klipp.update(0.1);
    klipp.update(0.1);
    expect(group.children.activeCameraName).toBe('b');
  });

  it('waits activateAfter before heading to a better child', () => {
    const { klipp, group } = setup({ activateAfter: 0.25 });
    const a = rated('a', 1);
    group.children.add(a.camera);
    group.children.add(rated('b', 2, { value: 0.5 }).camera);
    klipp.update(0.1);
    a.quality.value = 0.2;
    klipp.update(0.1);
    for (let i = 0; i < 3; i++) klipp.update(0.1);
    expect(group.children.activeCameraName).toBe('a');
    klipp.update(0.1);
    expect(group.children.activeCameraName).toBe('b');
  });

  it('asks for frames while it waits to head to a better child', () => {
    const { klipp, group } = setup({ activateAfter: 0.25 });
    const a = rated('a', 1);
    group.children.add(a.camera);
    group.children.add(rated('b', 2, { value: 0.5 }).camera);
    klipp.update(0.1);
    a.quality.value = 0.2;
    expect(klipp.update(0.1)).toBe(false);
    expect([klipp.update(0.1), klipp.update(0.1), klipp.update(0.1)]).toEqual([true, true, true]);
    expect(group.children.activeCameraName).toBe('a');
    klipp.update(0.1);
    expect(group.children.activeCameraName).toBe('b');
    expect(klipp.update(0.1)).toBe(false);
  });

  it('asks for no frames to wait while another camera is on screen', () => {
    const { klipp, group } = setup({ activateAfter: 0.25, standbyUpdate: 'always' });
    klipp.add(new VirtualCamera('other', { priority: 10 }));
    const a = rated('a', 1);
    group.children.add(a.camera);
    group.children.add(rated('b', 2, { value: 0.5 }).camera);
    klipp.update(0.1);
    a.quality.value = 0.2;
    klipp.update(0.1);
    expect(klipp.update(0.1)).toBe(false);
    expect(group.choice.pending).toBe('b');
  });

  it('rates a child with standbyUpdate never only on its first frame, and keeps that rating', () => {
    const { klipp, group } = setup();
    const a = rated('a', 1);
    const b = rated('b', 2, { value: 0.2 }, 'never');
    group.children.add(a.camera);
    group.children.add(b.camera);
    klipp.update(0.1);
    expect(b.runs.count).toBe(1);

    b.quality.value = 1;
    a.quality.value = 0.5;
    klipp.update(0.1);
    klipp.update(0.1);
    expect(b.runs.count).toBe(1);
    expect(group.children.activeCameraName).toBe('a');
  });

  it('heads to a child added later only once it has rated its shot', () => {
    const { klipp, group } = setup();
    const a = rated('a', 1, { value: 0.5 });
    group.children.add(a.camera);
    klipp.update(0.1);

    const late = rated('late', 3, { value: 0.2 }, 'never');
    group.children.add(late.camera);
    klipp.update(0.1);
    expect(group.children.activeCameraName).toBe('a');
    expect(late.runs.count).toBe(1);
    klipp.update(0.1);
    expect(group.children.activeCameraName).toBe('a');
  });

  it('blends between children with defaultBlend, and cuts to the best each time it becomes the active camera', () => {
    const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.cut, time: 0 } });
    const other = new VirtualCamera('other', { priority: 10 });
    const group = new ClearShot('coverage', {
      defaultBlend: { curve: BlendCurves.linear, time: 1 },
      standbyUpdate: 'always',
    });
    const a = rated('a', 1);
    group.children.add(a.camera);
    group.children.add(rated('b', 2, { value: 0.5 }).camera);
    klipp.add(other);
    klipp.add(group);
    klipp.update(0.1);

    a.quality.value = 0.2;
    klipp.update(0.1);
    klipp.update(0.1);
    expect(group.children.activeCameraName).toBe('b');
    expect(group.children.isBlending).toBe(true);

    a.quality.value = 1;
    klipp.update(0.1);
    other.priority = -10;
    klipp.update(0.1);
    expect(group.children.activeCameraName).toBe('a');
    expect(group.children.isBlending).toBe(false);
    expect(klipp.shot.position[0]).toBe(1);
  });

  describe('while Klipp blends into or out of it', () => {
    function setupGame(defaultBlend: BlendDefinition) {
      const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.linear, time: 1 } });
      klipp.add(new VirtualCamera('game', { initialState: { position: [0, 0, 0] } }));
      const group = new ClearShot('coverage', { priority: 10, active: false, defaultBlend });
      const a = rated('a', 1);
      const b = rated('b', 2, { value: 0.5 });
      group.children.add(a.camera);
      group.children.add(b.camera);
      klipp.add(group);
      klipp.update(0);
      return { klipp, group, a };
    }
    const cut = { curve: BlendCurves.cut, time: 0 };

    it('waits with a cut until the blend into it has finished', () => {
      const { klipp, group, a } = setupGame(cut);
      group.active = true;
      klipp.update(0.25);
      a.quality.value = 0.2;
      klipp.update(0.25);
      klipp.update(0.25);
      expect(klipp.shot.position[0]).toBeCloseTo(0.75, 10);
      klipp.update(0.25);
      expect(klipp.shot.position[0]).toBe(1);

      klipp.update(0.25);
      expect(group.children.activeCameraName).toBe('b');
      expect(klipp.shot.position[0]).toBe(2);
    });

    it('does not cut during the blend away from it', () => {
      const { klipp, group, a } = setupGame(cut);
      group.active = true;
      for (let i = 0; i < 4; i++) klipp.update(0.25);

      a.quality.value = 0.2;
      klipp.update(0);
      group.active = false;
      klipp.update(0.25);
      klipp.update(0.25);
      expect(group.children.activeCameraName).toBe('a');
      expect(klipp.shot.position[0]).toBeCloseTo(0.5, 10);
    });

    it('starts a blend to a better child at once', () => {
      const { klipp, group, a } = setupGame({ curve: BlendCurves.linear, time: 1 });
      group.active = true;
      klipp.update(0.25);
      a.quality.value = 0.2;
      klipp.update(0.25);
      klipp.update(0.25);
      expect(group.children.activeCameraName).toBe('b');
      expect(klipp.isBlending).toBe(true);
    });

    it('cuts at once when its current child is turned off', () => {
      const { klipp, group, a } = setupGame(cut);
      group.active = true;
      klipp.update(0.25);
      a.camera.active = false;
      klipp.update(0.25);
      expect(group.children.activeCameraName).toBe('b');
      expect(klipp.isBlending).toBe(true);
    });
  });

  it('cuts to the best child when a group it is in becomes the active camera', () => {
    const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.cut, time: 0 } });
    const other = new VirtualCamera('other', { priority: -10 });
    const outer = new MixingCamera('outer', { weights: { coverage: 1 }, standbyUpdate: 'always' });
    const group = new ClearShot('coverage', {
      defaultBlend: { curve: BlendCurves.linear, time: 1 },
      standbyUpdate: 'always',
    });
    const a = rated('a', 1);
    group.children.add(a.camera);
    group.children.add(rated('b', 2, { value: 0.5 }).camera);
    outer.children.add(group);
    klipp.add(other);
    klipp.add(outer);
    klipp.update(0.1);
    klipp.update(0.1);
    expect(group.children.activeCameraName).toBe('a');

    other.priority = 10;
    a.quality.value = 0.2;
    klipp.update(0.1);
    expect(group.children.activeCameraName).toBe('a');

    other.priority = -10;
    klipp.update(0.1);
    expect(group.children.activeCameraName).toBe('b');
    expect(group.children.isBlending).toBe(false);
  });

  it('leaves out inactive children', () => {
    const { klipp, group } = setup();
    const a = rated('a', 1, { value: 0.5 });
    const b = rated('b', 2);
    b.camera.active = false;
    group.children.add(a.camera);
    group.children.add(b.camera);
    klipp.update(0.1);
    expect(group.children.activeCameraName).toBe('a');
    expect(b.runs.count).toBe(0);
  });
});
