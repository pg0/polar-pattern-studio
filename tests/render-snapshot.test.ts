// Headless end-to-end render check + preset artifact emitter.
// Verifies the render pipeline (grid + shapes + orient + color) produces well-formed, non-empty
// SVG without a browser, and writes inspectable .svg artifacts (default, varied presets, grid overlay).

import { describe, it, expect } from 'vitest';
import { writeFileSync } from 'node:fs';
import { buildRenderItems, buildConnectPath, buildGuideProjected, is3D } from '../src/lib/render';
import { buildGridGuide } from '../src/lib/grid';
import { paletteColor } from '../src/lib/color';
import { defaultState, defaultRingConfig, type AppState, type RingConfig } from '../src/lib/state';
import type { SubPath } from '../src/lib/shapes';

const VIEW = 500;
const OUT_DIR = process.env.PRESET_OUT_DIR ?? '.';

function subPathSvg(sp: SubPath): string {
  if (sp.kind === 'circle') return `<circle cx="${sp.cx}" cy="${sp.cy}" r="${sp.r}"/>`;
  if (sp.kind === 'polygon')
    return `<polygon points="${sp.points.map(([x, y]) => `${x},${y}`).join(' ')}"/>`;
  const t = (sp as { transform?: string }).transform;
  return `<path d="${(sp as { d: string }).d}"${t ? ` transform="${t}"` : ''}/>`;
}

function gridOverlaySvg(state: AppState): string {
  if (!state.showGrid) return '';
  if (is3D(state)) {
    const pg = buildGuideProjected(state);
    const paths = pg.paths.map((d) => `<path d="${d}"/>`).join('');
    const lines = pg.lines
      .map((l) => `<line x1="${l.x1.toFixed(2)}" y1="${l.y1.toFixed(2)}" x2="${l.x2.toFixed(2)}" y2="${l.y2.toFixed(2)}"/>`)
      .join('');
    return `<g fill="none" stroke="${state.gridColor}" stroke-width="0.6">${paths}${lines}</g>`;
  }
  const g = buildGridGuide(state);
  const circles = g.radii.map((r) => `<circle cx="0" cy="0" r="${r.toFixed(2)}"/>`).join('');
  let spokes = '';
  for (let k = 0; k < g.spokes; k++) {
    const a = (2 * Math.PI * k) / g.spokes;
    spokes += `<line x1="0" y1="0" x2="${(g.outer * Math.cos(a)).toFixed(2)}" y2="${(g.outer * Math.sin(a)).toFixed(2)}"/>`;
  }
  const glines = g.lines
    .map((l) => `<line x1="${l.x1.toFixed(2)}" y1="${l.y1.toFixed(2)}" x2="${l.x2.toFixed(2)}" y2="${l.y2.toFixed(2)}"/>`)
    .join('');
  return `<g fill="none" stroke="${state.gridColor}" stroke-width="0.6">${circles}${spokes}${glines}</g>`;
}

function serialize(state: AppState): { svg: string; count: number } {
  const items = buildRenderItems(state);
  const body = items
    .map(
      (it) =>
        `<g transform="${it.transform}" fill="${it.fill}" stroke="${it.stroke}" ` +
        `stroke-width="${it.strokeWidth}" vector-effect="non-scaling-stroke">` +
        it.subPaths.map(subPathSvg).join('') +
        `</g>`,
    )
    .join('\n');
  const col = paletteColor(state.palette, 0, state.rings, 0);
  const thread = state.connectNodes
    ? `<path d="${buildConnectPath(state)}" fill="none" stroke="${col}" stroke-width="${(state.strokeWidth || 0.5) * 3}" stroke-linejoin="round"/>`
    : '';
  const clip = state.clipRadius > 0;
  const defs = clip ? `<defs><clipPath id="c"><circle cx="0" cy="0" r="${state.clipRadius}"/></clipPath></defs>` : '';
  const boundary = clip
    ? `<circle cx="0" cy="0" r="${state.clipRadius}" fill="none" stroke="${col}" stroke-width="${(state.strokeWidth || 0.5) * 2}"/>` +
      `<circle cx="0" cy="0" r="${(state.clipRadius * 1.06).toFixed(2)}" fill="none" stroke="${col}" stroke-width="${(state.strokeWidth || 0.5) * 2}"/>`
    : '';
  const art = `<g${clip ? ' clip-path="url(#c)"' : ''}>\n${thread}\n${body}\n</g>`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-${VIEW} -${VIEW} ${VIEW * 2} ${VIEW * 2}" ` +
    `preserveAspectRatio="xMidYMid meet">\n${defs}\n` +
    `<rect x="-${VIEW}" y="-${VIEW}" width="${VIEW * 2}" height="${VIEW * 2}" fill="${state.palette.background}"/>\n` +
    `<g transform="translate(0,0) scale(1)">\n${gridOverlaySvg(state)}\n${art}\n${boundary}\n</g>\n</svg>\n`;
  return { svg, count: items.length };
}

/** Build a single-shape state so each preset reads clearly as that shape (not always circular). */
function singleShapeState(over: Partial<AppState>, ring: Partial<RingConfig>): AppState {
  const base = defaultState();
  const rings = over.rings ?? 5;
  const cfgs = Array.from({ length: rings }, (_, i) =>
    defaultRingConfig({ ...ring, size: 16 + i * 3, hueShift: i * 30, shapeParams: { ...(ring.shapeParams ?? {}) } }),
  );
  return { ...base, ...over, rings, ringConfigs: cfgs };
}

const PRESETS: Record<string, AppState> = {
  default: defaultState(),
  'default-grid': { ...defaultState(), showGrid: true },
  stars: singleShapeState(
    { symmetry: 9, palette: { ...defaultState().palette, hue: 40, hueRange: 90 } },
    { shape: 'star', orient: 'radial', shapeParams: { points: 5, innerRatio: 0.4, roundness: 0 } },
  ),
  polygons: singleShapeState(
    { symmetry: 6, palette: { ...defaultState().palette, hue: 160, hueRange: 120 } },
    { shape: 'polygon', orient: 'radial', shapeParams: { sides: 6 } },
  ),
  'spiral-spin': singleShapeState(
    { symmetry: 8, ringSpacing: 'golden', palette: { ...defaultState().palette, hue: 300, hueRange: 160 } },
    { shape: 'petal', orient: 'spin', twist: 40, shapeParams: { width: 0.5, curve: 0.6 } },
  ),
  'multigrid-pentagrid': {
    ...singleShapeState(
      {
        symmetry: 5,
        lineSpacing: 120,
        lineOffset: 0.2,
        gridExtent: 420,
        palette: { ...defaultState().palette, hue: 200, hueRange: 150 },
      },
      { shape: 'star', orient: 'radial', size: 10, shapeParams: { points: 5, innerRatio: 0.45, roundness: 0 } },
    ),
    gridType: 'multigrid',
    showGrid: true,
  },
  'hash-grid': {
    ...singleShapeState(
      {
        symmetry: 2, // families at 0 + 90 = horizontal + vertical = hash / graph paper
        lineSpacing: 70,
        lineOffset: 0,
        gridExtent: 380,
        palette: { ...defaultState().palette, hue: 210, hueRange: 40 },
      },
      { shape: 'polygon', orient: 'grid', orientOffset: 45, size: 24, shapeParams: { sides: 4 } },
    ),
    gridType: 'multigrid',
    showGrid: true,
  },
  'multigrid-nodiag': {
    ...singleShapeState(
      {
        symmetry: 4, // families at 0,45,90,135; keep 0 and 90 -> square grid
        lineSpacing: 90,
        lineOffset: 0.5,
        gridExtent: 400,
        mgFamilyMask: [true, false, true, false],
        palette: { ...defaultState().palette, hue: 260, hueRange: 120 },
      },
      { shape: 'polygon', orient: 'fixed', size: 12, shapeParams: { sides: 4 } },
    ),
    gridType: 'multigrid',
    showGrid: true,
  },
  'multigrid-sparse': {
    ...singleShapeState(
      {
        symmetry: 7,
        lineSpacing: 110,
        lineOffset: 0.3,
        gridExtent: 420,
        gridDensity: 0.12,
        palette: { ...defaultState().palette, hue: 150, hueRange: 120 },
      },
      { shape: 'star', orient: 'radial', size: 16, shapeParams: { points: 7, innerRatio: 0.42, roundness: 0 } },
    ),
    gridType: 'multigrid',
    showGrid: true,
  },
  'multigrid-octagrid': {
    ...singleShapeState(
      {
        symmetry: 8,
        lineSpacing: 110,
        lineOffset: 0.5,
        gridExtent: 420,
        palette: { ...defaultState().palette, hue: 320, hueRange: 140 },
      },
      { shape: 'polygon', orient: 'radial', size: 9, shapeParams: { sides: 8 } },
    ),
    gridType: 'multigrid',
    showGrid: true,
  },
  'spiral-golden': {
    ...singleShapeState(
      {
        rings: 6,
        spiralCount: 360,
        spiralAngle: 137.507,
        spiralScale: 24,
        palette: { ...defaultState().palette, hue: 45, hueRange: 130 },
      },
      { shape: 'circle', orient: 'radial', size: 10, shapeParams: {} },
    ),
    gridType: 'spiral',
  },
  'fibonacci-mandala': {
    ...singleShapeState(
      {
        rings: 6,
        fibStart: 4,
        baseRadius: 40,
        gap: 30,
        palette: { ...defaultState().palette, hue: 280, hueRange: 150 },
      },
      { shape: 'star', orient: 'radial', size: 12, shapeParams: { points: 5, innerRatio: 0.45, roundness: 0 } },
    ),
    gridType: 'fibonacci',
    showGrid: true,
  },
  'flower-of-life': (() => {
    const base = defaultState();
    const cfgs = Array.from({ length: 4 }, () =>
      defaultRingConfig({ shape: 'circle', size: 60, fill: false, stroke: true, shapeParams: { radius: 1 } }),
    );
    return {
      ...base,
      gridType: 'hex' as const,
      crossSpacing: 60,
      gridExtent: 60 * 3.05, // circles out to ~3 rings, then clipped -> outer petals
      clipRadius: 60 * 3,
      rings: 4,
      showGrid: false,
      palette: { ...base.palette, hue: 190, hueRange: 70, sat: 70 },
      ringConfigs: cfgs,
    };
  })(),
  'square-concentric': {
    ...singleShapeState(
      {
        rings: 5,
        baseRadius: 55,
        gap: 45,
        squarePerSide: 5,
        crossRotation: 0,
        palette: { ...defaultState().palette, hue: 30, hueRange: 120 },
      },
      { shape: 'polygon', orient: 'radial', size: 12, shapeParams: { sides: 3 } },
    ),
    gridType: 'square',
    showGrid: true,
  },
  'concentric-mix': (() => {
    const base = defaultState();
    const spec: Array<[string, 'single' | 'constant', number]> = [
      ['circle', 'single', 1], // one concentric circle
      ['circle', 'constant', 1], // 12 node circles
      ['circle', 'single', 1], // concentric circle
      ['star', 'constant', 1], // 12 stars
      ['circle', 'single', 1], // outer concentric circle
    ];
    const cfgs = spec.map(([shape, countMode], i) =>
      defaultRingConfig({
        shape,
        orient: 'radial',
        countMode,
        countDensity: 1,
        size: 12,
        fill: false,
        stroke: true,
        hueShift: i * 18,
        shapeParams: shape === 'star' ? { points: 6, innerRatio: 0.5, roundness: 0 } : {},
      }),
    );
    return {
      ...base,
      gridType: 'polar' as const,
      symmetry: 12,
      rings: 5,
      baseRadius: 50,
      gap: 45,
      showGrid: false,
      palette: { ...base.palette, hue: 45, hueRange: 120 },
      ringConfigs: cfgs,
    };
  })(),
  'layered-parts': (() => {
    const base = defaultState();
    const spec: Array<[string, number, string]> = [
      ['circle', 1, 'radial'], // 12
      ['star', 3, 'radial'], // 12x3 = 36
      ['circle', 1, 'radial'], // 12
      ['petal', 4, 'radial'], // 12x4 = 48
      ['circle', 1, 'radial'], // 12
    ];
    const cfgs = spec.map(([shape, density], i) =>
      defaultRingConfig({
        shape,
        orient: 'radial',
        countDensity: density,
        countMode: 'constant',
        size: 12 + i * 2,
        fill: false,
        stroke: true,
        hueShift: i * 20,
        shapeParams: shape === 'star' ? { points: 5, innerRatio: 0.45, roundness: 0 } : shape === 'petal' ? { width: 0.4, curve: 0.5 } : {},
      }),
    );
    return {
      ...base,
      gridType: 'polar' as const,
      symmetry: 12,
      rings: 5,
      baseRadius: 45,
      gap: 40,
      showGrid: false,
      palette: { ...base.palette, hue: 280, hueRange: 150 },
      ringConfigs: cfgs,
    };
  })(),
  '3d-solids': (() => {
    const base = defaultState();
    const cfgs = [
      defaultRingConfig({ shape: 'circle', size: 26, fill: true, stroke: false, rotate360: true, hueShift: 0 }),
      defaultRingConfig({
        shape: 'star',
        size: 22,
        fill: true,
        stroke: false,
        rotate360: true,
        hueShift: 40,
        shapeParams: { points: 6, innerRatio: 0.5, roundness: 0 },
      }),
    ];
    return {
      ...base,
      gridType: 'polar' as const,
      symmetry: 6,
      rings: 2,
      baseRadius: 70,
      gap: 70,
      tiltX: 52,
      tiltY: 8,
      perspective: 1400,
      showGrid: false,
      palette: { ...base.palette, hue: 30, hueRange: 120, sat: 75 },
      ringConfigs: cfgs,
    };
  })(),
  '3d-stack': (() => {
    const base = defaultState();
    const cfgs = Array.from({ length: 6 }, (_, i) =>
      defaultRingConfig({
        shape: 'circle',
        orient: 'radial',
        countMode: 'constant',
        countDensity: 1,
        size: 8,
        stroke: true,
        fill: false,
        hueShift: i * 20,
      }),
    );
    return {
      ...base,
      gridType: 'polar' as const,
      symmetry: 12,
      rings: 6,
      baseRadius: 40,
      gap: 35,
      tiltX: 58,
      tiltY: 12,
      perspective: 1400,
      layerDepth: 45,
      showGrid: true,
      palette: { ...base.palette, hue: 190, hueRange: 140 },
      ringConfigs: cfgs,
    };
  })(),
  'iris-eye': (() => {
    const base = defaultState();
    const cfgs = Array.from({ length: 6 }, (_, i) =>
      defaultRingConfig({
        shape: 'petal',
        orient: 'radial',
        size: 30 + i * 6,
        sizeScale: 1,
        countDensity: 2, // 2*N nodes per ring = dense fibers
        fill: false,
        stroke: true,
        hueShift: i * 12,
        shapeParams: { width: 0.22, curve: 0.5 },
      }),
    );
    return {
      ...base,
      gridType: 'polar' as const,
      symmetry: 24,
      rings: 6,
      baseRadius: 55, // empty center = pupil
      gap: 34,
      strokeWidth: 0.5,
      palette: { hue: 205, hueRange: 90, sat: 82, contrast: 62, reverse: false, background: '#05060a', transparent: false },
      ringConfigs: cfgs,
    };
  })(),
  'iris-aperture': (() => {
    const base = defaultState();
    const cfgs = [
      defaultRingConfig({
        shape: 'petal',
        orient: 'tangential',
        orientOffset: 55,
        size: 150,
        countDensity: 1,
        fill: true,
        stroke: true,
        shapeParams: { width: 0.9, curve: 0.2 },
      }),
    ];
    return {
      ...base,
      gridType: 'polar' as const,
      symmetry: 9,
      rings: 1,
      baseRadius: 60,
      gap: 0,
      strokeWidth: 0.6,
      palette: { hue: 25, hueRange: 40, sat: 70, contrast: 45, reverse: false, background: '#0a0705', transparent: false },
      ringConfigs: cfgs,
    };
  })(),
  'cross-rotated': {
    ...singleShapeState(
      {
        rings: 5,
        crossSpacing: 60,
        crossRotation: 30,
        gridExtent: 400,
        palette: { ...defaultState().palette, hue: 20, hueRange: 120 },
      },
      { shape: 'polygon', orient: 'fixed', size: 14, shapeParams: { sides: 4 } },
    ),
    gridType: 'cross',
    showGrid: true,
  },
  'spiral-thread': {
    ...singleShapeState(
      {
        rings: 5,
        spiralCount: 300,
        spiralAngle: 137.507,
        spiralScale: 24,
        connectNodes: true,
        palette: { ...defaultState().palette, hue: 210, hueRange: 120 },
      },
      { shape: 'circle', orient: 'radial', size: 5, shapeParams: {} },
    ),
    gridType: 'spiral',
  },
  'spiral-arm-archimedean': {
    ...singleShapeState(
      {
        rings: 6,
        spiralMode: 'archimedean',
        spiralCount: 120,
        spiralScale: 380,
        spiralTurns: 5,
        connectNodes: true,
        palette: { ...defaultState().palette, hue: 200, hueRange: 120 },
      },
      { shape: 'circle', orient: 'radial', size: 7, shapeParams: {} },
    ),
    gridType: 'spiral',
  },
  'spiral-arm-golden': {
    ...singleShapeState(
      {
        rings: 6,
        spiralMode: 'golden',
        spiralCount: 90,
        spiralScale: 400,
        spiralTurns: 4,
        connectNodes: true,
        palette: { ...defaultState().palette, hue: 35, hueRange: 130 },
      },
      { shape: 'circle', orient: 'radial', size: 8, shapeParams: {} },
    ),
    gridType: 'spiral',
  },
  'spiral-helix': {
    ...singleShapeState(
      {
        rings: 6,
        spiralCount: 260,
        spiralAngle: 99.5,
        spiralScale: 27,
        palette: { ...defaultState().palette, hue: 190, hueRange: 150 },
      },
      { shape: 'star', orient: 'spin', twist: 30, size: 11, shapeParams: { points: 5, innerRatio: 0.45, roundness: 0 } },
    ),
    gridType: 'spiral',
  },
};

describe('headless render snapshot + presets', () => {
  it('default state renders a non-empty, well-formed mandala', () => {
    const { svg, count } = serialize(defaultState());
    expect(count).toBeGreaterThan(50);
    const opens = (svg.match(/<g[\s>]/g) || []).length;
    const closes = (svg.match(/<\/g>/g) || []).length;
    expect(opens).toBe(closes);
    expect(svg).not.toMatch(/NaN|undefined/);
  });

  it('half-typed (NaN) numeric inputs never blank the canvas', () => {
    const s = defaultState();
    // simulate a cleared Symmetry field mid-edit
    (s as unknown as { symmetry: number }).symmetry = NaN;
    const { count, svg } = serialize(s);
    expect(count).toBeGreaterThan(0); // still renders with N coerced to 1
    expect(svg).not.toMatch(/NaN/);
  });

  it('emits all preset artifacts', () => {
    for (const [name, state] of Object.entries(PRESETS)) {
      const { svg, count } = serialize(state);
      expect(count, name).toBeGreaterThan(0);
      expect(svg, name).not.toMatch(/NaN|undefined/);
      writeFileSync(`${OUT_DIR}/preset-${name}.svg`, svg, 'utf8');
    }
  });
});
