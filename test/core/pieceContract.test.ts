/**
 * The contract every piece keeps, so that anything can hold its state and run it: a class, an ECS, a worker, a save
 * file. Each law runs on every piece in `pieces.ts`.
 */
import { describe, expect, it } from 'vitest';

import * as cameraState from '../../src/core/cameraState';
import * as core from '../../src/core/index';
import type { CameraState } from '../../src/core/cameraState';

import { frameAt, notPieces, pieces, type Piece } from './pieces';

const FRAMES = 60;

type Run = { out: CameraState; state: unknown; params: unknown };

function start(piece: Piece): Run {
  const params = piece.createParams?.();
  piece.settings?.(params);
  return { out: cameraState.create(), state: piece.createState?.(), params };
}

function step(piece: Piece, run: Run, index: number, variant = 0): unknown {
  return piece.step(run.out, run.state, run.params, frameAt(index, variant));
}

/** What a frame left behind: the shot, the memory, and what `update` returned. */
const snapshot = (run: Run, returned: unknown) => structuredClone({ out: run.out, state: run.state, returned });

function play(piece: Piece, run: Run, from: number, to: number, variant = 0): unknown[] {
  const frames = [];
  for (let i = from; i < to; i++) frames.push(snapshot(run, step(piece, run, i, variant)));
  return frames;
}

const withState = pieces.filter((piece) => piece.createState);
const named = (list: Piece[]) => list.map((piece) => [piece.name, piece] as const);

describe('the piece contract', () => {
  it('covers every namespace of the core that has an update', () => {
    const known = new Set(pieces.map((piece) => piece.name));
    const missing = Object.entries(core)
      .filter(([, value]) => typeof value === 'object' && value !== null && 'update' in value)
      .map(([name]) => name)
      .filter((name) => !known.has(name) && !notPieces.has(name));
    expect(missing).toEqual([]);
  });

  it.each(named(pieces))('%s: its state and params are plain data', (_name, piece) => {
    const state = piece.createState?.();
    const params = piece.createParams?.();
    expect(structuredClone(state)).toEqual(state);
    expect(structuredClone(params)).toEqual(params);
  });

  it.each(named(pieces))('%s: the same frames give the same shot', (_name, piece) => {
    expect(play(piece, start(piece), 0, FRAMES)).toEqual(play(piece, start(piece), 0, FRAMES));
  });

  it.each(named(pieces))('%s: two of them share nothing', (_name, piece) => {
    const alone = [play(piece, start(piece), 0, FRAMES, 0), play(piece, start(piece), 0, FRAMES, 1)];
    const a = start(piece);
    const b = start(piece);
    const together: unknown[][] = [[], []];
    for (let i = 0; i < FRAMES; i++) {
      together[0].push(snapshot(a, step(piece, a, i, 0)));
      together[1].push(snapshot(b, step(piece, b, i, 1)));
    }
    expect(together).toEqual(alone);
  });

  it.each(named(withState))('%s: a copy of its state goes on the same way', (_name, piece) => {
    const original = start(piece);
    play(piece, original, 0, FRAMES / 2);
    const copy: Run = { ...structuredClone({ out: original.out, state: original.state }), params: original.params };
    expect(play(piece, copy, FRAMES / 2, FRAMES)).toEqual(play(piece, original, FRAMES / 2, FRAMES));
  });

  const activated = pieces.filter((piece) => piece.activate);

  it.each(named(activated))('%s: a new state is one that was just activated', (_name, piece) => {
    const fresh = start(piece);
    const started = start(piece);
    piece.activate!(started.state);
    expect(started.state).toEqual(fresh.state);
    expect(play(piece, started, 0, FRAMES)).toEqual(play(piece, fresh, 0, FRAMES));
  });
});
