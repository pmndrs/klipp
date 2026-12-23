import { describe, expect, it, vi } from 'vitest';

import { BlendCurves } from '../../../src/core/blend/BlendCurves';
import { CameraManager } from '../../../src/core/groups/CameraManager';
import { ClearShot } from '../../../src/core/groups/ClearShot';
import { MixingCamera } from '../../../src/core/groups/MixingCamera';
import { SequencerCamera } from '../../../src/core/groups/SequencerCamera';
import { members } from '../../../src/core/internal';
import { Klipp } from '../../../src/core/Klipp';
import { VirtualCamera } from '../../../src/core/VirtualCamera';

function fixedAt(name: string, x: number): VirtualCamera {
  const camera = new VirtualCamera(name);
  camera.setBody({ update: (out) => void (out.position[0] = x) });
  return camera;
}

function setup() {
  const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.cut, time: 0 } });
  const sequence = new SequencerCamera('cutscene', {
    instructions: [
      { camera: 'a', hold: 1 },
      { camera: 'b', hold: 1, blend: { curve: BlendCurves.linear, time: 1 } },
    ],
  });
  sequence.children.add(fixedAt('a', 1));
  sequence.children.add(fixedAt('b', 2));
  return { klipp, sequence };
}

describe('SequencerCamera', () => {
  it('keeps the first cut local to each sequence', () => {
    const a = setup();
    const b = setup();
    for (const { klipp, sequence } of [a, b]) {
      klipp.add(sequence);
      klipp.update(0);
    }
    expect(a.sequence.children.defaultBlend).not.toBe(b.sequence.children.defaultBlend);
  });

  it('cuts to the first child, holds it, then blends into the next with its blend', () => {
    const { klipp, sequence } = setup();
    klipp.add(sequence);

    klipp.update(0);
    expect(klipp.shot.position[0]).toBe(1);

    klipp.update(0.5);
    klipp.update(0.5);
    expect(klipp.shot.position[0]).toBeCloseTo(1.5, 10);

    klipp.update(0.5);
    expect(klipp.shot.position[0]).toBe(2);
    expect(sequence.children.liveCameraName).toBe('b');
    expect(sequence.isFinished).toBe(false);

    klipp.update(1);
    expect(sequence.isFinished).toBe(true);
  });

  describe('with a blend into and out of the sequence', () => {
    function setupGame() {
      const { klipp, sequence } = setup();
      const game = fixedAt('game', 0);
      game.priority = -10;
      klipp.add(game);
      klipp.update(0);
      klipp.defaultBlend = { curve: BlendCurves.linear, time: 1 };
      return { klipp, sequence };
    }

    it('holds the first step once the blend into the sequence has finished', () => {
      const { klipp, sequence } = setupGame();
      klipp.add(sequence);
      klipp.update(0.5);
      klipp.update(0.5);
      expect(klipp.liveCameraName).toBe('cutscene');
      expect(sequence.sequence).toEqual({ index: 0, held: 0 });

      klipp.update(0.75);
      expect(klipp.shot.position[0]).toBe(1);
      klipp.update(0.25);
      expect(sequence.children.activeCameraName).toBe('b');
    });

    it('finishes the blend into the sequence before moving on from a first step with a hold of 0', () => {
      const { klipp, sequence } = setupGame();
      sequence.instructions[0].hold = 0;
      klipp.add(sequence);
      klipp.update(0.5);
      klipp.update(0.5);
      expect(sequence.children.activeCameraName).toBe('a');
      expect(klipp.shot.position[0]).toBe(1);

      klipp.update(0.5);
      expect(sequence.children.activeCameraName).toBe('b');
    });

    it('holds the first step from the frame that shows it after a cut into the sequence', () => {
      const { klipp, sequence } = setupGame();
      klipp.defaultBlend = { curve: BlendCurves.cut, time: 0 };
      klipp.add(sequence);
      klipp.update(0.5);
      expect(klipp.liveCameraName).toBe('cutscene');
      expect(sequence.sequence).toEqual({ index: 0, held: 0 });

      klipp.update(0.5);
      expect(sequence.children.activeCameraName).toBe('a');
      klipp.update(0.5);
      expect(sequence.children.activeCameraName).toBe('b');
    });

    it('holds the first step once a group it is in has blended in', () => {
      const { klipp, sequence } = setupGame();
      const outer = new SequencerCamera('outer', { instructions: [{ camera: 'cutscene', hold: 5 }] });
      outer.children.add(sequence);
      klipp.add(outer);
      klipp.update(0.5);
      klipp.update(0.5);
      expect(klipp.liveCameraName).toBe('outer');
      expect(sequence.sequence).toEqual({ index: 0, held: 0 });
    });

    it('stays on its step during the blend away from it', () => {
      const { klipp, sequence } = setupGame();
      klipp.add(sequence);
      klipp.update(1);
      klipp.update(0.75);

      sequence.active = false;
      klipp.update(0.5);
      klipp.update(0.25);
      expect(sequence.children.activeCameraName).toBe('a');
      expect(klipp.shot.position[0]).toBeCloseTo(0.25, 10);
    });
  });

  it('warns once about a step that names no child', () => {
    const { klipp, sequence } = setup();
    sequence.instructions[1].camera = 'typo';
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    klipp.add(sequence);
    klipp.update(0);
    expect(warn).not.toHaveBeenCalled();

    for (let i = 0; i < 5; i++) klipp.update(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('typo');
    warn.mockRestore();
  });

  it('waits while another camera is active, and cuts back to the start each time it becomes active', () => {
    const { klipp, sequence } = setup();
    const other = fixedAt('other', 9);
    other.priority = 10;
    sequence.standbyUpdate = 'always';
    klipp.add(other);
    klipp.add(sequence);

    klipp.update(5);
    expect(sequence.sequence.index).toBe(-1);

    other.priority = -10;
    klipp.update(0);
    klipp.update(1);
    klipp.update(1);
    expect(sequence.children.activeCameraName).toBe('b');

    other.priority = 10;
    other.priority = -10;
    klipp.update(0);
    expect(sequence.children.activeCameraName).toBe('a');
    expect(sequence.children.isBlending).toBe(false);
  });

  it.each(['always', 'roundRobin', 'never'] as const)(
    'holds the first step for its whole hold after waiting off screen with standbyUpdate "%s"',
    (standbyUpdate) => {
      const { klipp, sequence } = setup();
      sequence.standbyUpdate = standbyUpdate;
      sequence.priority = -10;
      klipp.add(fixedAt('game', 9));
      for (let i = 0; i < 3; i++) klipp.add(fixedAt(`standby${i}`, 9));
      klipp.add(sequence);
      for (let i = 0; i < 9; i++) klipp.update(0.5);

      sequence.priority = 10;
      const shown = Array.from({ length: 3 }, () => {
        klipp.update(0.5);
        return sequence.children.activeCameraName;
      });
      expect(shown).toEqual(['a', 'a', 'b']);
    },
  );

  it('is not finished while it is not the active camera, so a finished run does not end the next one', () => {
    const { klipp, sequence } = setup();
    klipp.add(sequence);
    klipp.update(0);
    klipp.update(1);
    klipp.update(1);
    klipp.update(1);
    expect(sequence.isFinished).toBe(true);

    sequence.active = false;
    expect(sequence.isFinished).toBe(false);
  });

  it('jumps to a step with the blend into it, and holds it from the start', () => {
    const { klipp, sequence } = setup();
    klipp.add(sequence);
    klipp.update(0);

    sequence.next();
    klipp.update(0.5);
    expect(sequence.children.activeCameraName).toBe('b');
    expect(klipp.shot.position[0]).toBeCloseTo(1.5, 10);

    klipp.update(0.5);
    sequence.previous();
    klipp.update(0);
    expect(sequence.children.activeCameraName).toBe('a');
    expect(sequence.sequence).toEqual({ index: 0, held: 0 });

    sequence.goTo(1);
    expect(sequence.sequence.index).toBe(1);
  });

  it('cuts back to the first step on restart, and does not start before it runs', () => {
    const { klipp, sequence } = setup();
    sequence.restart();
    expect(sequence.sequence.index).toBe(-1);

    klipp.add(sequence);
    klipp.update(0);
    klipp.update(1);
    klipp.update(1);
    expect(sequence.children.liveCameraName).toBe('b');

    sequence.restart();
    klipp.update(0);
    expect(sequence.children.liveCameraName).toBe('a');
    expect(sequence.children.isBlending).toBe(false);
    expect(klipp.shot.position[0]).toBe(1);
  });

  it('finishes the blend into a step with a hold of 0 before moving on', () => {
    const { klipp, sequence } = setup();
    sequence.instructions = [
      { camera: 'a', hold: 1 },
      { camera: 'b', hold: 0, blend: { curve: BlendCurves.linear, time: 1 } },
      { camera: 'c', hold: 1, blend: { curve: BlendCurves.cut, time: 0 } },
    ];
    sequence.children.add(fixedAt('c', 3));
    klipp.add(sequence);

    klipp.update(0);
    klipp.update(0.5);
    klipp.update(0.5);
    klipp.update(0.25);
    expect(sequence.children.activeCameraName).toBe('b');
    expect(klipp.shot.position[0]).toBeCloseTo(1.75, 10);

    klipp.update(0.25);
    klipp.update(0);
    expect(sequence.children.activeCameraName).toBe('c');
    expect(klipp.shot.position[0]).toBe(3);
  });

  it('stays on its step while paused', () => {
    const { klipp, sequence } = setup();
    sequence.paused = true;
    klipp.add(sequence);
    klipp.update(0);
    klipp.update(10);
    expect(sequence.children.activeCameraName).toBe('a');

    sequence.paused = false;
    klipp.update(1);
    expect(sequence.children.activeCameraName).toBe('b');
  });

  it('shows its first step on the frame a parent group switches to it', () => {
    const klipp = new Klipp({ defaultBlend: { curve: BlendCurves.cut, time: 0 } });
    const outer = new SequencerCamera('outer', {
      defaultBlend: { curve: BlendCurves.cut, time: 0 },
      instructions: [
        { camera: 'intro', hold: 1 },
        { camera: 'inner', hold: 1 },
      ],
    });
    const inner = new SequencerCamera('inner', { instructions: [{ camera: 'a', hold: 1 }] });
    inner.children.add(fixedAt('a', 1));
    outer.children.add(fixedAt('intro', 9));
    outer.children.add(inner);
    klipp.add(outer);

    klipp.update(0);
    klipp.update(1);
    expect(outer.children.activeCameraName).toBe('inner');
    expect(klipp.shot.position[0]).toBe(1);
  });

  describe('inside a group that is turned off and on again', () => {
    const cut = { curve: BlendCurves.cut, time: 0 };
    const groups: Record<string, () => CameraManager> = {
      SequencerCamera: () => new SequencerCamera('group', { instructions: [{ camera: 'cutscene', hold: 9 }] }),
      ClearShot: () => new ClearShot('group', { defaultBlend: cut }),
      MixingCamera: () => new MixingCamera('group', { weights: { cutscene: 1 } }),
      'group in a group': () => {
        const outer = new ClearShot('outer', { defaultBlend: cut });
        outer.children.add(new SequencerCamera('group', { instructions: [{ camera: 'cutscene', hold: 9 }] }));
        return outer;
      },
    };
    const switches: Record<string, (group: CameraManager, on: boolean) => void> = {
      active: (group, on) => void (group.active = on),
      priority: (group, on) => void (group.priority = on ? 5 : -5),
    };

    for (const [title, createGroup] of Object.entries(groups)) {
      it.each(Object.keys(switches))(`starts over in a ${title} switched by %s`, (by) => {
        const { klipp, sequence } = setup();
        const group = createGroup();
        const holder = [...group.children[members]].find((camera) => camera instanceof CameraManager) ?? group;
        holder.children.add(sequence);
        klipp.add(fixedAt('game', 9));
        switches[by]!(group, false);
        klipp.add(group);
        klipp.update(1);
        klipp.update(1);

        for (let run = 0; run < 2; run++) {
          switches[by]!(group, true);
          klipp.update(0);
          klipp.update(0);
          expect(klipp.shot.position[0]).toBe(1);
          klipp.update(1);
          klipp.update(1);
          expect(klipp.shot.position[0]).toBe(2);

          switches[by]!(group, false);
          klipp.update(1);
          expect(klipp.shot.position[0]).toBe(9);
        }
      });
    }
  });

  it('starts over when the group it is in restarts on it', () => {
    const { klipp, sequence } = setup();
    const outer = new SequencerCamera('outer', { instructions: [{ camera: 'cutscene', hold: 9 }] });
    outer.children.add(sequence);
    klipp.add(outer);
    klipp.update(0);
    klipp.update(1);
    klipp.update(1);
    expect(klipp.shot.position[0]).toBe(2);

    outer.restart();
    klipp.update(0);
    expect(klipp.shot.position[0]).toBe(1);
  });

  it('asks for frames while it plays on screen, until it is finished', () => {
    const { klipp, sequence } = setup();
    klipp.add(sequence);
    klipp.update(0);
    expect(Array.from({ length: 5 }, () => klipp.update(0.5))).toEqual([true, true, true, true, false]);
    expect(sequence.isFinished).toBe(true);
  });

  it('asks for no frames to play while another camera is on screen', () => {
    const { klipp, sequence } = setup();
    const other = fixedAt('other', 9);
    other.priority = -10;
    sequence.standbyUpdate = 'always';
    klipp.add(other);
    klipp.add(sequence);
    klipp.update(0);

    other.priority = 10;
    klipp.update(0);
    expect(klipp.update(0.1)).toBe(false);
    expect(sequence.sequence.index).toBe(0);
  });

  it('asks for a frame from goTo, next, previous and restart', () => {
    const { klipp, sequence } = setup();
    klipp.add(sequence);
    klipp.update(0);
    const requested = vi.fn();
    klipp.subscribeFrameRequest(requested);

    sequence.next();
    sequence.previous();
    sequence.goTo(1);
    sequence.restart();
    expect(requested).toHaveBeenCalledTimes(4);
  });
});
