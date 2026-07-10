import { describe, expect, it } from 'vitest';
import { applyMirror, orientationAngle } from '../src/lib/orient';
import { defaultRingConfig } from '../src/lib/state';
import type { GridNode } from '../src/lib/grid';

function node(theta: number, radius = 100): GridNode {
  return { ring: 0, j: 0, count: 12, radius, theta, x: radius * Math.cos(theta), y: radius * Math.sin(theta) };
}

const deg2rad = (d: number) => (d * Math.PI) / 180;

describe('orientationAngle', () => {
  it('radial: theta + offset', () => {
    const n = node(deg2rad(40));
    const cfg = defaultRingConfig({ orient: 'radial', orientOffset: 15 });
    expect(orientationAngle(n, cfg)).toBeCloseTo(deg2rad(40) + deg2rad(15), 6);
  });

  it('tangential: theta + 90deg + offset', () => {
    const n = node(deg2rad(40));
    const cfg = defaultRingConfig({ orient: 'tangential', orientOffset: 15 });
    expect(orientationAngle(n, cfg)).toBeCloseTo(deg2rad(40) + Math.PI / 2 + deg2rad(15), 6);
  });

  it('fixed: constant world angle regardless of theta', () => {
    const cfg = defaultRingConfig({ orient: 'fixed', orientOffset: 33 });
    expect(orientationAngle(node(deg2rad(10)), cfg)).toBeCloseTo(deg2rad(33), 6);
    expect(orientationAngle(node(deg2rad(200)), cfg)).toBeCloseTo(deg2rad(33), 6);
  });

  it('spin: theta + radius*twist + offset', () => {
    const n = node(deg2rad(40), 100);
    const cfg = defaultRingConfig({ orient: 'spin', orientOffset: 5, twist: 0.5 });
    const expected = deg2rad(40) + 100 * deg2rad(0.5) + deg2rad(5);
    expect(orientationAngle(n, cfg)).toBeCloseTo(expected, 6);
  });
});

describe('applyMirror', () => {
  const N = 12;
  const wedge = (2 * Math.PI) / N;

  it('leaves the angle untouched in the first half of a wedge', () => {
    const theta = wedge * 0.25; // first half of wedge 0
    const angle = deg2rad(20);
    expect(applyMirror(theta, angle, N)).toBeCloseTo(angle, 6);
  });

  it('reflects the angle across the nearest spoke in the second half of a wedge', () => {
    const theta = wedge * 0.75; // second half of wedge 0, nearest spoke = wedge*1
    const angle = deg2rad(20);
    const nearestSpoke = wedge; // round(0.75) = 1
    expect(applyMirror(theta, angle, N)).toBeCloseTo(2 * nearestSpoke - angle, 6);
  });
});
