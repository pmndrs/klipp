import { describe, expect, it } from 'vitest';

import * as clearShot from '../../../src/core/groups/shotChoice';
import type { ClearShotCandidate } from '../../../src/core/groups/shotChoice';

type Candidate = ClearShotCandidate & { rated: boolean };

const candidate = (name: string, shotQuality: number, priority = 0, rated = true): Candidate => ({
  name,
  priority,
  state: { shotQuality },
  rated,
});

const isRated = (candidate: Candidate) => candidate.rated;

describe('clearShot.best', () => {
  it('picks the highest shot quality, then the higher priority', () => {
    expect(clearShot.best([candidate('a', 0.2), candidate('b', 1), candidate('c', 0.8)], null, isRated)).toBe('b');
    expect(clearShot.best([candidate('a', 1), candidate('b', 1, 2), candidate('c', 1, 1)], null, isRated)).toBe('b');
  });

  it('keeps the current one on a full tie, and otherwise takes the first', () => {
    const tied = [candidate('a', 1), candidate('b', 1), candidate('c', 1)];
    expect(clearShot.best(tied, 'c', isRated)).toBe('c');
    expect(clearShot.best(tied, null, isRated)).toBe('a');
    expect(clearShot.best([candidate('a', 1, 1), candidate('b', 1)], 'b', isRated)).toBe('a');
  });

  it('leaves out the candidates without a rating, and gives null without any', () => {
    expect(clearShot.best([candidate('a', 1, 0, false), candidate('b', 0.2)], 'a', isRated)).toBe('b');
    expect(clearShot.best([candidate('a', 1, 0, false)], null, isRated)).toBe(null);
  });
});

describe('clearShot.choose', () => {
  it('heads to the best at once without a current one or any waiting', () => {
    const state = clearShot.createState();
    const params = clearShot.createParams();
    expect(clearShot.choose(state, params, null, 'a', 0.1)).toBe('a');
    expect(clearShot.choose(state, params, 'a', 'b', 0.1)).toBe('b');
    expect(clearShot.choose(state, params, 'b', null, 0.1)).toBe('b');
    expect(clearShot.choose(state, params, null, null, 0.1)).toBe(null);
  });

  it('heads to a new best once it has stayed the best for activateAfter, starting over for another', () => {
    const state = clearShot.createState();
    const params = clearShot.createParams({ activateAfter: 0.25 });
    expect(clearShot.choose(state, params, 'a', 'b', 0.1)).toBe('a');
    expect(clearShot.choose(state, params, 'a', 'b', 0.1)).toBe('a');
    expect(clearShot.choose(state, params, 'a', 'c', 0.1)).toBe('a');
    expect(state.pending).toBe('c');
    expect(clearShot.choose(state, params, 'a', 'c', 0.1)).toBe('a');
    expect(clearShot.choose(state, params, 'a', 'c', 0.1)).toBe('a');
    expect(clearShot.choose(state, params, 'a', 'c', 0.1)).toBe('c');
    expect(state.pending).toBe(null);
  });

  it('forgets a waiting best once the current one is the best again', () => {
    const state = clearShot.createState();
    const params = clearShot.createParams({ activateAfter: 0.15 });
    clearShot.choose(state, params, 'a', 'b', 0.1);
    clearShot.choose(state, params, 'a', 'a', 0.1);
    expect(state.pending).toBe(null);
    expect(clearShot.choose(state, params, 'a', 'b', 0.1)).toBe('a');
    expect(clearShot.choose(state, params, 'a', 'b', 0.1)).toBe('a');
    expect(clearShot.choose(state, params, 'a', 'b', 0.1)).toBe('b');
  });

  it('stays on a child for minDuration, then heads to the best at once', () => {
    const state = clearShot.createState();
    const params = clearShot.createParams({ minDuration: 0.25 });
    clearShot.choose(state, params, null, 'a', 0);
    expect(clearShot.choose(state, params, 'a', 'b', 0.1)).toBe('a');
    expect(clearShot.choose(state, params, 'a', 'b', 0.1)).toBe('a');
    expect(clearShot.choose(state, params, 'a', 'b', 0.1)).toBe('b');
    expect(state.activeTime).toBe(0);
  });

  it('stays on a child while it waits, counting on, then heads to the best at once', () => {
    const state = clearShot.createState();
    const params = clearShot.createParams({ activateAfter: 0.25, minDuration: 0.25 });
    clearShot.choose(state, params, null, 'a', 0);
    for (let i = 0; i < 5; i++) expect(clearShot.choose(state, params, 'a', 'b', 0.1, true)).toBe('a');
    expect(clearShot.choose(state, params, 'a', 'b', 0.1)).toBe('b');
  });
});
