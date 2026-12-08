import { describe, expect, it } from 'vitest';

import type { Obstacles } from '../../../src/core/Obstacles';
import { combineObstacles } from '../../../src/core/obstacles/combineObstacles';

const at = (fraction: number, updates: number[] = []): Obstacles => ({
  cast: () => fraction,
  update: () => void updates.push(fraction),
});

/** A wall across `z`, for casts from the origin along `z`. */
const wall = (z: number, reaches: number[] = []): Obstacles => ({
  cast: (_from, to) => {
    reaches.push(to[2]);
    return Math.min(1, z / to[2]);
  },
});

describe('combineObstacles', () => {
  it('casts to the nearest hit of all, and all the way with none', () => {
    const list = [wall(8), wall(3), wall(20)];
    const combined = combineObstacles(list);
    expect(combined.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.3, 10);

    list.length = 0;
    expect(combined.cast([0, 0, 0], [0, 0, 10], 0)).toBe(1);
  });

  it('casts each next one only up to the nearest hit so far, and stops at a hit right away', () => {
    const reaches: number[] = [];
    const wallAt = (z: number) => wall(z, reaches);
    const combined = combineObstacles([wallAt(8), wallAt(4), wallAt(6)]);
    expect(combined.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.4, 10);
    expect(reaches).toEqual([10, 8, 4]);

    const blocked = combineObstacles([at(0), wallAt(2)]);
    reaches.length = 0;
    expect(blocked.cast([0, 0, 0], [0, 0, 10], 0)).toBe(0);
    expect(reaches).toEqual([]);
  });

  it('tells whether any of them blocks the way, asking each one in turn until one does', () => {
    const asked: string[] = [];
    const clear: Obstacles = { cast: () => 1, blocks: () => (asked.push('clear'), false) };
    const blocking: Obstacles = { cast: () => 0.5, blocks: () => (asked.push('blocking'), true) };
    const castOnly: Obstacles = { cast: () => (asked.push('castOnly'), 0.4) };
    expect(combineObstacles([clear, blocking, castOnly]).blocks!([0, 0, 0], [0, 0, 10], 0)).toBe(true);
    expect(asked).toEqual(['clear', 'blocking']);

    asked.length = 0;
    expect(combineObstacles([clear, castOnly]).blocks!([0, 0, 0], [0, 0, 10], 0)).toBe(true);
    expect(asked).toEqual(['clear', 'castOnly']);
    expect(combineObstacles([clear, at(1)]).blocks!([0, 0, 0], [0, 0, 10], 0)).toBe(false);
  });

  it('nests, each one with its own reach', () => {
    const inner = combineObstacles([wall(8), combineObstacles([wall(5), wall(6)])]);
    const outer = combineObstacles([wall(9), inner, combineObstacles([wall(7)])]);
    expect(outer.cast([0, 0, 0], [0, 0, 10], 0)).toBeCloseTo(0.5, 10);
  });

  it('updates each one, also one added to the list later', () => {
    const updates: number[] = [];
    const list = [at(0.5, updates), { cast: () => 1 }];
    const combined = combineObstacles(list);
    list.push(at(0.2, updates));
    combined.update?.();
    expect(updates).toEqual([0.5, 0.2]);
  });
});
