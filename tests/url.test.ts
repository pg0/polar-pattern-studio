import { describe, expect, it } from 'vitest';
import { decode, encode, loadStateFromUrl, mergeState } from '../src/lib/url';
import { defaultRingConfig, defaultState } from '../src/lib/state';

function sampleState() {
  const state = defaultState();
  state.seed = 'my-seed-42';
  state.symmetry = 9;
  state.rings = 3;
  state.ringSpacing = 'golden';
  state.baseRadius = 55.5;
  state.gap = 40.25;
  state.mirror = true;
  state.strokeWidth = 1.25;
  state.zoom = 1.5;
  state.panX = -12.5;
  state.panY = 8;
  state.palette = { hue: 210.5, hueRange: 120, sat: 70, contrast: 60, reverse: true, background: '#101014', transparent: false };
  state.ringConfigs = [
    defaultRingConfig({
      shape: 'star',
      shapeParams: { points: 7, innerRatio: 0.45, roundness: 0.2 },
      orient: 'spin',
      orientOffset: 12,
      twist: 0.75,
      size: 20,
      sizeScale: 1.1,
      countDensity: 2,
      countMode: 'even',
      ringRotation: 45,
      fill: true,
      stroke: false,
      hueShift: 30,
    }),
    defaultRingConfig({ shape: 'flower-cell', shapeParams: { petals: 8 }, orient: 'tangential' }),
    defaultRingConfig({ shape: 'ngram', shapeParams: { points: 9, step: 2 }, orient: 'fixed', orientOffset: 90 }),
  ];
  return state;
}

describe('encode/decode round trip', () => {
  it('decode(encode(state)) reproduces every top-level scalar field (within rounding)', () => {
    const state = sampleState();
    const decoded = decode(encode(state));

    expect(decoded.seed).toBe(state.seed);
    expect(decoded.symmetry).toBe(state.symmetry);
    expect(decoded.rings).toBe(state.rings);
    expect(decoded.ringSpacing).toBe(state.ringSpacing);
    expect(decoded.baseRadius).toBeCloseTo(state.baseRadius, 2);
    expect(decoded.gap).toBeCloseTo(state.gap, 2);
    expect(decoded.mirror).toBe(state.mirror);
    expect(decoded.strokeWidth).toBeCloseTo(state.strokeWidth, 2);
    expect(decoded.zoom).toBeCloseTo(state.zoom, 3);
    expect(decoded.panX).toBeCloseTo(state.panX, 2);
    expect(decoded.panY).toBeCloseTo(state.panY, 2);
  });

  it('round-trips the palette', () => {
    const state = sampleState();
    const decoded = decode(encode(state));
    expect(decoded.palette).toBeDefined();
    expect(decoded.palette!.hue).toBeCloseTo(state.palette.hue, 1);
    expect(decoded.palette!.hueRange).toBeCloseTo(state.palette.hueRange, 1);
    expect(decoded.palette!.sat).toBeCloseTo(state.palette.sat, 1);
    expect(decoded.palette!.contrast).toBeCloseTo(state.palette.contrast, 1);
    expect(decoded.palette!.reverse).toBe(state.palette.reverse);
    expect(decoded.palette!.background.toLowerCase()).toBe(state.palette.background.toLowerCase());
  });

  it('round-trips every ring config, including shapeParams', () => {
    const state = sampleState();
    const decoded = decode(encode(state));
    expect(decoded.ringConfigs).toHaveLength(state.ringConfigs.length);

    state.ringConfigs.forEach((original, i) => {
      const got = decoded.ringConfigs![i];
      expect(got.shape).toBe(original.shape);
      expect(got.orient).toBe(original.orient);
      expect(got.orientOffset).toBeCloseTo(original.orientOffset, 2);
      expect(got.twist).toBeCloseTo(original.twist, 3);
      expect(got.size).toBeCloseTo(original.size, 3);
      expect(got.sizeScale).toBeCloseTo(original.sizeScale, 4);
      expect(got.countDensity).toBeCloseTo(original.countDensity, 3);
      expect(got.countMode).toBe(original.countMode);
      expect(got.ringRotation).toBeCloseTo(original.ringRotation, 2);
      expect(got.fill).toBe(original.fill);
      expect(got.stroke).toBe(original.stroke);
      expect(got.hueShift).toBeCloseTo(original.hueShift, 2);
      for (const [key, value] of Object.entries(original.shapeParams)) {
        expect(got.shapeParams[key]).toBeCloseTo(value, 4);
      }
    });
  });

  it('mergeState layers a decoded partial over defaults without losing untouched fields', () => {
    const partial = decode('sy=7&rg=2');
    const merged = mergeState(defaultState(), partial);
    expect(merged.symmetry).toBe(7);
    expect(merged.rings).toBe(2);
    // untouched fields keep default values
    expect(merged.baseRadius).toBe(defaultState().baseRadius);
  });

  it('loadStateFromUrl handles an empty query by returning defaults', () => {
    const state = loadStateFromUrl('');
    expect(state).toEqual(defaultState());
  });

  it('loadStateFromUrl accepts a leading "?"', () => {
    const state = loadStateFromUrl('?sy=6');
    expect(state.symmetry).toBe(6);
  });
});
