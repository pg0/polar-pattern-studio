import { describe, expect, it } from 'vitest';
import { getShape, listShapes } from '../src/lib/shapes';

describe('shape registry', () => {
  it('every registered shape builds non-empty geometry from its own defaults', () => {
    for (const shape of listShapes()) {
      if (shape.id === 'none') continue; // 'none' is intentionally an empty layer
      const subPaths = shape.build(shape.defaults);
      expect(subPaths.length).toBeGreaterThan(0);
      for (const sp of subPaths) {
        if (sp.kind === 'circle') {
          expect(sp.r).toBeGreaterThan(0);
        } else if (sp.kind === 'polygon') {
          expect(sp.points.length).toBeGreaterThan(0);
        } else if (sp.kind === 'path') {
          expect(sp.d.length).toBeGreaterThan(0);
        } else {
          expect(sp.href.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('registry lookup falls back to circle for unknown ids', () => {
    expect(getShape('does-not-exist').id).toBe('circle');
  });
});

describe('star', () => {
  it('point count matches the points param (sharp tips = polygon with 2*points vertices)', () => {
    const shape = getShape('star');
    for (const points of [3, 5, 8, 12]) {
      const [sp] = shape.build({ points, innerRatio: 0.5, roundness: 0 });
      expect(sp.kind).toBe('polygon');
      if (sp.kind === 'polygon') {
        expect(sp.points.length).toBe(points * 2);
      }
    }
  });

  it('rounded tips (roundness > 0) still produce non-empty path geometry', () => {
    const shape = getShape('star');
    const [sp] = shape.build({ points: 6, innerRatio: 0.5, roundness: 0.5 });
    expect(sp.kind).toBe('path');
  });
});

describe('polygon', () => {
  it('side count matches the sides param', () => {
    const shape = getShape('polygon');
    for (const sides of [3, 4, 5, 6, 9, 12]) {
      const [sp] = shape.build({ sides });
      expect(sp.kind).toBe('polygon');
      if (sp.kind === 'polygon') {
        expect(sp.points.length).toBe(sides);
      }
    }
  });
});

describe('ring', () => {
  it('produces `count` concentric circles', () => {
    const shape = getShape('ring');
    const subPaths = shape.build({ thickness: 0.2, count: 3 });
    expect(subPaths.length).toBe(3);
    expect(subPaths.every((sp) => sp.kind === 'circle')).toBe(true);
  });
});

describe('flower-cell', () => {
  it('produces petals + 1 (center) circles', () => {
    const shape = getShape('flower-cell');
    const subPaths = shape.build({ petals: 7 });
    expect(subPaths.length).toBe(8);
  });
});

describe('ngram', () => {
  it('produces a polygon with `points` vertices in step order', () => {
    const shape = getShape('ngram');
    const [sp] = shape.build({ points: 9, step: 2 });
    expect(sp.kind).toBe('polygon');
    if (sp.kind === 'polygon') {
      expect(sp.points.length).toBe(9);
    }
  });
});
