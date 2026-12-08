import { describe, expect, it, vi } from 'vitest';

import { blocks } from '../../../src/core/obstacles/blocks';

describe('blocks', () => {
  it('asks the obstacles whether anything blocks the way, or casts without blocks', () => {
    const cast = vi.fn(() => 0.5);
    expect(blocks({ cast, blocks: () => false }, [0, 0, 0], [0, 0, 1], 0)).toBe(false);
    expect(cast).not.toHaveBeenCalled();
    expect(blocks({ cast }, [0, 0, 0], [0, 0, 1], 0.2)).toBe(true);
    expect(cast).toHaveBeenCalledWith([0, 0, 0], [0, 0, 1], 0.2);
    expect(blocks({ cast: () => 1 }, [0, 0, 0], [0, 0, 1], 0)).toBe(false);
  });
});
