import { describe, expect, it } from 'vitest';
import { buildGrid, ringCount, ringRadius } from '../src/lib/grid';
import { defaultRingConfig, defaultState, type RingSpacing } from '../src/lib/state';

describe('ringCount', () => {
  it('constant mode: count is N * round(density), always a multiple of N', () => {
    expect(ringCount(12, 1, 'constant', 3)).toBe(12);
    expect(ringCount(12, 2, 'constant', 5)).toBe(24);
    expect(ringCount(8, 1.4, 'constant', 1)).toBe(8); // round(1.4) = 1
  });

  it('even mode: count scales with ring index and stays a multiple of N', () => {
    expect(ringCount(12, 1, 'even', 1)).toBe(12 * Math.round(1 * 1));
    expect(ringCount(12, 1, 'even', 3)).toBe(12 * Math.round(1 * 3));
    expect(ringCount(10, 0.5, 'even', 4)).toBe(10 * Math.round(0.5 * 4));
  });

  it('never returns fewer than N nodes', () => {
    expect(ringCount(9, 0.01, 'constant', 1)).toBe(9);
    expect(ringCount(9, 0.01, 'even', 1)).toBe(9);
  });
});

describe('ringRadius monotonicity', () => {
  const modes: RingSpacing[] = ['linear', 'golden', 'log', 'equal-area'];
  const baseRadius = 40;
  const gap = 35;
  const R = 8;

  for (const mode of modes) {
    it(`${mode}: radius strictly increases with ring index`, () => {
      let prev = -Infinity;
      for (let r = 1; r <= R; r++) {
        const radius = ringRadius(mode, r, baseRadius, gap);
        expect(radius).toBeGreaterThan(prev);
        prev = radius;
      }
    });

    it(`${mode}: radius(1) === baseRadius`, () => {
      expect(ringRadius(mode, 1, baseRadius, gap)).toBeCloseTo(baseRadius, 6);
    });
  }
});

describe('buildGrid', () => {
  it('every ring contributes a node count that is a multiple of symmetry N', () => {
    const state = defaultState();
    state.symmetry = 10;
    state.rings = 4;
    state.ringConfigs = Array.from({ length: 4 }, () => defaultRingConfig({ countDensity: 2 }));
    const nodes = buildGrid(state);
    for (let ring = 0; ring < 4; ring++) {
      const count = nodes.filter((n) => n.ring === ring).length;
      expect(count % state.symmetry).toBe(0);
      expect(count).toBeGreaterThan(0);
    }
  });

  it('even mode grows node count with ring index while staying a multiple of N', () => {
    const state = defaultState();
    state.symmetry = 8;
    state.rings = 3;
    state.ringConfigs = Array.from({ length: 3 }, () => defaultRingConfig({ countDensity: 1, countMode: 'even' }));
    const nodes = buildGrid(state);
    const counts = [0, 1, 2].map((ring) => nodes.filter((n) => n.ring === ring).length);
    expect(counts[0]).toBeLessThan(counts[1]);
    expect(counts[1]).toBeLessThan(counts[2]);
    for (const c of counts) expect(c % state.symmetry).toBe(0);
  });

  it('node x/y match polar coordinates derived from radius and theta', () => {
    const state = defaultState();
    const nodes = buildGrid(state);
    for (const node of nodes.slice(0, 20)) {
      expect(node.x).toBeCloseTo(node.radius * Math.cos(node.theta), 6);
      expect(node.y).toBeCloseTo(node.radius * Math.sin(node.theta), 6);
    }
  });

  it('per-ring ringRotation offsets theta', () => {
    const state = defaultState();
    state.symmetry = 6;
    state.rings = 1;
    state.ringConfigs = [defaultRingConfig({ countDensity: 1, ringRotation: 30 })];
    const nodes = buildGrid(state);
    const rotated = nodes.find((n) => n.j === 0);
    expect(rotated).toBeDefined();
    expect(rotated!.theta).toBeCloseTo((30 * Math.PI) / 180, 6);
  });
});
