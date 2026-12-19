/**
 * The contract every piece keeps, so that anything can hold its state and run it: a class, an ECS, a worker, a save
 * file. Each law runs on every piece in `pieces.ts`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import * as cameraState from '../../src/core/cameraState';
import * as core from '../../src/core/index';
import type { CameraState } from '../../src/core/cameraState';

import { aims, bodies, frameAt, notPieces, pieces, type Piece } from './pieces';

const FRAMES = 60;

type Run = { out: CameraState; data: object };

function createRun(piece: Piece, data = piece.create()): Run {
  piece.settings?.(data);
  return { out: cameraState.create(), data };
}

function step(piece: Piece, run: Run, index: number, variant = 0): unknown {
  const frame = frameAt(index, variant);
  piece.place?.(run.out, frame);
  return piece.step(run.out, run.data, frame);
}

const snapshot = (run: Run, returned: unknown) => structuredClone({ ...run, returned });

function play(piece: Piece, run: Run, from: number, to: number, variant = 0): unknown[] {
  const frames = [];
  for (let i = from; i < to; i++) frames.push(snapshot(run, step(piece, run, i, variant)));
  return frames;
}

const withState = pieces.filter((piece) => piece.start);

/** A shot unlike anything the scripted scene produces, to begin a run from. */
function createShot(): CameraState {
  const shot = cameraState.create();
  shot.position = [5, 2, 8];
  shot.quaternion = [0, 1, 0, 0];
  shot.fov = 25;
  return shot;
}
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

  for (const [group, field] of [
    [bodies, 'quaternion'],
    [aims, 'position'],
  ] as const) {
    it.each(named(group))(`%s: leaves the camera's ${field} alone`, (_name, piece) => {
      const { out, data } = createRun(piece);
      out.position = [3, 1, 5];
      out.quaternion = [0, 1, 0, 0];
      for (let i = 0; i < 3; i++) {
        const frame = frameAt(i);
        piece.place?.(out, frame);
        const before = [...out[field]];
        piece.step(out, data, frame);
        expect(out[field]).toEqual(before);
      }
    });
  }

  it.each(named(pieces))('%s: both JSON Schema descriptions match the factory output', (_name, piece) => {
    const row = piece.create();
    const { jsonSchema } = piece.schema['~standard'];
    for (const target of ['draft-2020-12', 'draft-07']) {
      const input = jsonSchema.input({ target });
      const output = jsonSchema.output({ target });
      for (const schema of [input, output]) {
        expect(JSON.parse(JSON.stringify(schema))).toStrictEqual(schema);
        expect(schema.type).toBe('object');
        expect(Object.keys(schema.properties as object)).toEqual(Object.keys(row));
      }
      for (const [key, value] of Object.entries(row)) {
        if (value === undefined) {
          expect(output.required).not.toContain(key);
          continue;
        }
        expect(output.required).toContain(key);
        if (typeof value === 'object' || (typeof value === 'number' && !Number.isFinite(value))) {
          expect(input.required).toContain(key);
        } else if (!(input.required as string[]).includes(key)) {
          expect(output.properties).toHaveProperty([key, 'default'], value);
        }
      }
    }
  });

  it.each(named(pieces))('%s: creates independent plain data without a scheduling protocol', (_name, piece) => {
    const row = piece.create();
    const other = piece.create();
    expect(structuredClone(row)).toStrictEqual(row);
    expect(other).toStrictEqual(row);
    expect(row).not.toHaveProperty('phase');
    expect(row).not.toHaveProperty('source');
    for (const [key, value] of Object.entries(row)) {
      if (value && typeof value === 'object') expect(Reflect.get(other, key)).not.toBe(value);
    }
  });

  it.each(named(withState))('%s: leaves fields owned by the host alone', (_name, piece) => {
    const run = createRun(piece);
    const host = { phase: 'paused', source: [1, 2, 3] };
    Object.assign(run.data, structuredClone(host));
    piece.start!(run.data, createShot());
    step(piece, run, 0);
    piece.reset!(run.data);
    step(piece, run, 1);
    piece.stop!(run.data);
    expect(run.data).toMatchObject(host);
  });

  it.each(named(pieces))('%s: the same frames give the same shot', (_name, piece) => {
    expect(play(piece, createRun(piece), 0, FRAMES)).toEqual(play(piece, createRun(piece), 0, FRAMES));
  });

  it.each(named(pieces))('%s: two of them share nothing', (_name, piece) => {
    const alone = [play(piece, createRun(piece), 0, FRAMES, 0), play(piece, createRun(piece), 0, FRAMES, 1)];
    const a = createRun(piece);
    const b = createRun(piece);
    const together: unknown[][] = [[], []];
    for (let i = 0; i < FRAMES; i++) {
      together[0].push(snapshot(a, step(piece, a, i, 0)));
      together[1].push(snapshot(b, step(piece, b, i, 1)));
    }
    expect(together).toEqual(alone);
  });

  it.each(named(pieces))('%s: a JSON snapshot continues from the same frame', (_name, piece) => {
    const original = createRun(piece);
    play(piece, original, 0, FRAMES / 2);
    const restored = JSON.parse(JSON.stringify(original));
    expect(play(piece, restored, FRAMES / 2, FRAMES)).toEqual(play(piece, original, FRAMES / 2, FRAMES));
  });

  it.each(named(withState))('%s: a copy of its state goes on the same way', (_name, piece) => {
    const original = createRun(piece);
    play(piece, original, 0, FRAMES / 2);
    const copy = structuredClone(original);
    expect(play(piece, copy, FRAMES / 2, FRAMES)).toEqual(play(piece, original, FRAMES / 2, FRAMES));
  });

  const clears = withState.flatMap((piece) =>
    (['stop', 'reset'] as const).map((verb) => [piece.name, verb, piece] as const),
  );

  it.each(clears)('%s: %s on a warm solver matches a fresh run with the same controls', (name, verb, piece) => {
    const warm = createRun(piece);
    play(piece, warm, 0, 15);
    const fresh = createRun(piece);
    const keep: Record<string, string[]> = {
      orbitFollow: ['horizontal', 'vertical', 'radial'],
      panTilt: ['pan', 'tilt'],
      lens: ['zoom'],
      basicMultiChannelPerlin: ['positionPhase', 'rotationPhase'],
    };
    for (const field of keep[name] ?? []) {
      const value = structuredClone(Reflect.get(warm.data, field));
      if (name === 'orbitFollow') value.idleTime = 0;
      Reflect.set(fresh.data, field, value);
    }
    piece[verb]!(warm.data);
    expect(warm.data).toEqual(fresh.data);
    warm.out = structuredClone(fresh.out);
    expect(play(piece, warm, 15, 30, 1)).toEqual(play(piece, fresh, 15, 30, 1));
  });

  // The pieces that take something from the shot they start from.
  const inheriting = new Set([
    ...bodies.map((piece) => piece.name),
    'panTilt',
    'rotateWithFollowTarget',
    'rotationComposer',
    'lens',
  ]);

  it.each(named(withState))(
    '%s: start on a warm solver matches a new one started from the same shot',
    (_name, piece) => {
      const warm = createRun(piece);
      play(piece, warm, 0, 15);
      const fresh = createRun(piece);
      for (const key of Object.keys(fresh.data)) {
        // Settings and controls outlive a run, so both stores get the warm ones.
        Reflect.set(fresh.data, key, structuredClone(Reflect.get(warm.data, key)));
      }
      piece.stop!(fresh.data);
      piece.start!(warm.data, createShot());
      piece.start!(fresh.data, createShot());
      expect(warm.data).toEqual(fresh.data);
    },
  );

  it.each(named(withState))('%s: reset keeps a start that waits for its first frame', (name, piece) => {
    const { data } = createRun(piece);
    piece.start!(data, createShot());
    const waiting = structuredClone(data);
    const fresh = createRun(piece).data;
    if (inheriting.has(name)) expect(waiting).not.toEqual(fresh);
    else expect(waiting).toEqual(fresh);
    piece.reset!(data);
    expect(data).toEqual(waiting);
  });

  it.each(named(withState))('%s: stop drops a start that waits, leaving a store like a new one', (_name, piece) => {
    const fresh = createRun(piece);
    const stopped = createRun(piece);
    piece.stop!(stopped.data);
    expect(stopped.data).toEqual(fresh.data);
    piece.start!(stopped.data, createShot());
    piece.stop!(stopped.data);
    expect(stopped.data).toEqual(fresh.data);
    expect(play(piece, stopped, 0, FRAMES)).toEqual(play(piece, fresh, 0, FRAMES));
  });
});

describe('the store of a class', () => {
  const classes: Record<string, { store: object }> = {
    BasicMultiChannelPerlinNoise: new core.BasicMultiChannelPerlinNoise(),
    BlendDriver: new core.BlendDriver(() => undefined),
    CameraOffsetExtension: new core.CameraOffsetExtension(),
    ClearShot: new core.ClearShot('group'),
    ConfinerExtension: new core.ConfinerExtension(null),
    Damper: new core.Damper(),
    DecolliderExtension: new core.DecolliderExtension(),
    DeoccluderExtension: new core.DeoccluderExtension(),
    FollowBody: new core.FollowBody(null),
    FollowZoomExtension: new core.FollowZoomExtension(null),
    GroupFramingExtension: new core.GroupFramingExtension(),
    HardLockToTargetBody: new core.HardLockToTargetBody(null),
    HardLookAtAim: new core.HardLookAtAim(null),
    ImpulseField: new core.ImpulseField(),
    ImpulseListenerNoise: new core.ImpulseListenerNoise(),
    InputAxis: new core.InputAxis(),
    LensExtension: new core.LensExtension(),
    MixingCamera: new core.MixingCamera('group'),
    OrbitFollowBody: new core.OrbitFollowBody(null),
    PanTiltAim: new core.PanTiltAim(),
    PositionComposerBody: new core.PositionComposerBody(null),
    RecomposerExtension: new core.RecomposerExtension(),
    RotateWithFollowTargetAim: new core.RotateWithFollowTargetAim(null),
    RotationComposerAim: new core.RotationComposerAim(null),
    SequencerCamera: new core.SequencerCamera('group'),
    ShotQualityEvaluatorExtension: new core.ShotQualityEvaluatorExtension(),
    SplineDollyBody: new core.SplineDollyBody(),
    SplineDollyLookAtTargetsAim: new core.SplineDollyLookAtTargetsAim(),
    SplineRollExtension: new core.SplineRollExtension(),
  };

  it('is checked for every class of the core that has one', () => {
    const root = resolve(import.meta.dirname, '../../src/core');
    const withStore = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((path) => path.endsWith('.ts') && /^ {2}readonly store\b/m.test(readFileSync(join(root, path), 'utf8')))
      .map((path) => basename(path, '.ts'));
    expect(withStore.length).toBeGreaterThan(0);
    expect(Object.keys(classes).sort()).toEqual(withStore.sort());
  });

  // A clone fails on a function or a class instance, so the record can go wherever data goes.
  it.each(Object.entries(classes))('%s is plain data', (_name, { store }) => {
    const plain = (value: unknown): boolean =>
      (typeof value !== 'object' && typeof value !== 'function') ||
      value === null ||
      ((Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype) &&
        Object.values(value).every(plain));
    expect(plain(store)).toBe(true);
    expect(structuredClone(store)).toEqual(store);
  });
});
