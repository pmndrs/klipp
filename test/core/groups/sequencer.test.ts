import { describe, expect, it } from 'vitest';

import * as sequencer from '../../../src/core/groups/sequencer';
import { BlendCurves } from '../../../src/core/blend/BlendCurves';

const twoSteps = (loop = false) =>
  sequencer.create({
    instructions: [
      { camera: 'a', hold: 1 },
      { camera: 'b', hold: 1, blend: { curve: BlendCurves.linear, time: 0.5 } },
    ],
    loop,
  });

const history = ({ index, held }: sequencer.Sequencer) => ({ index, held });

describe('sequencer', () => {
  it('waits for restart, then starts on the first instruction', () => {
    const store = twoSteps();
    expect(sequencer.update(store, 1, false)).toBeNull();

    sequencer.restart(store);
    expect(sequencer.update(store, 0, false)?.camera).toBe('a');
  });

  it('holds an instruction only while not blending into it, then moves on', () => {
    const store = twoSteps();
    sequencer.restart(store);

    expect(sequencer.update(store, 5, true)?.camera).toBe('a');
    expect(sequencer.update(store, 0.6, false)?.camera).toBe('a');
    expect(sequencer.update(store, 0.6, false)?.camera).toBe('b');
    expect(store.held).toBeCloseTo(0.2, 10);
  });

  it('carries the time past a hold into the next instruction, so a loop keeps its pace', () => {
    const store = twoSteps(true);
    sequencer.restart(store);
    const seen: string[] = [];
    for (let i = 0; i < 7; i++) seen.push(sequencer.update(store, 0.3, false)!.camera);
    expect(seen).toEqual(['a', 'a', 'a', 'b', 'b', 'b', 'a']);

    sequencer.restart(store);
    store.loop = false;
    sequencer.update(store, 1, false);
    sequencer.update(store, 100, false);
    store.loop = true;
    expect(sequencer.update(store, 0.1, false)?.camera).toBe('a');
    expect(sequencer.update(store, 0.1, false)?.camera).toBe('a');
    expect(store.held).toBeCloseTo(0.2, 10);
  });

  it('stays on the last instruction, or starts over with loop', () => {
    const store = twoSteps();
    sequencer.restart(store);
    sequencer.update(store, 1, false);
    expect(sequencer.update(store, 100, false)?.camera).toBe('b');

    store.loop = true;
    expect(sequencer.update(store, 1, false)?.camera).toBe('a');
  });

  it('is finished once the last instruction has been held, unless it loops', () => {
    const store = twoSteps();
    sequencer.restart(store);
    sequencer.update(store, 1, false);
    expect(sequencer.isFinished(store)).toBe(false);

    sequencer.update(store, 1, false);
    expect(sequencer.isFinished(store)).toBe(true);
    store.loop = true;
    expect(sequencer.isFinished(store)).toBe(false);
  });

  it('plays from restart until it is finished, and not while paused', () => {
    const store = twoSteps();
    expect(sequencer.isPlaying(store)).toBe(false);

    sequencer.restart(store);
    expect(sequencer.isPlaying(store)).toBe(true);
    store.paused = true;
    expect(sequencer.isPlaying(store)).toBe(false);
    store.paused = false;

    sequencer.update(store, 1, false);
    sequencer.update(store, 1, false);
    expect(sequencer.isPlaying(store)).toBe(false);
    store.loop = true;
    expect(sequencer.isPlaying(store)).toBe(true);
  });

  it('stays in range when instructions are removed', () => {
    const store = twoSteps();
    sequencer.restart(store);
    sequencer.update(store, 1, false);
    store.instructions = [{ camera: 'a', hold: 1 }];
    expect(sequencer.update(store, 0, false)?.camera).toBe('a');
  });

  it('moves on from a hold of 0 only once the blend into it has finished, and never while paused', () => {
    const store = sequencer.create({
      instructions: [
        { camera: 'a', hold: 0 },
        { camera: 'b', hold: 0 },
      ],
      loop: true,
    });
    sequencer.restart(store);

    expect(sequencer.update(store, 0.1, true)?.camera).toBe('a');
    store.paused = true;
    expect(sequencer.update(store, 0.1, false)?.camera).toBe('a');
    store.paused = false;
    expect(sequencer.update(store, 0.1, false)?.camera).toBe('b');
  });

  it('keeps holding the current instruction while paused', () => {
    const store = twoSteps();
    sequencer.restart(store);
    store.paused = true;
    expect(sequencer.update(store, 5, false)?.camera).toBe('a');
    expect(store.held).toBe(0);

    store.paused = false;
    expect(sequencer.update(store, 1, false)?.camera).toBe('b');
  });

  const threeSteps = (loop = false) =>
    sequencer.create({
      instructions: [
        { camera: 'a', hold: 1 },
        { camera: 'b', hold: 1 },
        { camera: 'c', hold: 1 },
      ],
      loop,
    });

  it('jumps to an instruction, holds it from the start and stays in range', () => {
    const store = threeSteps();
    sequencer.restart(store);
    sequencer.update(store, 0.5, false);

    sequencer.goTo(store, 2);
    expect(history(store)).toEqual({ index: 2, held: 0 });
    sequencer.goTo(store, 7);
    expect(store.index).toBe(2);
    sequencer.goTo(store, -3);
    expect(store.index).toBe(0);
  });

  it('does not jump until the sequence starts', () => {
    const store = threeSteps(true);
    sequencer.goTo(store, 1);
    sequencer.next(store);
    sequencer.previous(store);
    expect(store.index).toBe(-1);
  });

  it('steps forward and back, and wraps around only with loop', () => {
    const store = threeSteps();
    sequencer.restart(store);

    sequencer.previous(store);
    expect(store.index).toBe(0);
    store.loop = true;
    sequencer.previous(store);
    expect(store.index).toBe(2);

    store.loop = false;
    sequencer.update(store, 0.5, false);
    sequencer.next(store);
    expect(history(store)).toEqual({ index: 2, held: 0.5 });
    store.loop = true;
    sequencer.next(store);
    expect(history(store)).toEqual({ index: 0, held: 0 });

    store.loop = false;
    sequencer.next(store);
    expect(store.index).toBe(1);
    sequencer.previous(store);
    expect(store.index).toBe(0);
  });

  it('blends into an instruction with its own blend, or the defaultBlend', () => {
    const store = twoSteps();
    expect(sequencer.blendInto(store, store.instructions[1])).toBe(store.instructions[1].blend);
    expect(sequencer.blendInto(store, store.instructions[0])).toBe(store.defaultBlend);
  });
});
