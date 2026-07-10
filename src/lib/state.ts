// Typed application state + defaults. Single reactive source of truth (see App.vue).

export type RingSpacing = 'linear' | 'golden' | 'log' | 'equal-area';
export type CountMode = 'constant' | 'even' | 'single';
export type OrientMode = 'radial' | 'tangential' | 'fixed' | 'spin' | 'grid';
export type SpiralMode = 'archimedean' | 'golden' | 'phyllotaxis';
export type GridType = 'polar' | 'multigrid' | 'spiral' | 'fibonacci' | 'cross' | 'square' | 'hex' | 'svgpath';

/**
 * Per-ring configuration. Extends the exact field list shown in spec §4 with two fields
 * that §3.1 explicitly requires as inputs to buildGrid() (grid-level, not orientation-level):
 *  - countMode: §3.1 says "Per ring, countMode: constant | even" -- kept per-ring so each ring
 *    can independently choose whether its node count scales with radius.
 *  - ringRotation: §3.1's node formula is `theta(r,j) = 2pi*j/count(r) + ringRotation(r)`, a
 *    grid-level per-ring angular offset distinct from the `twist` used by orient.ts's 'spin'
 *    mode (which rotates the *shape*, not the *node lattice*).
 */
export interface RingConfig {
  shape: string; // shape registry id
  shapeParams: Record<string, number>;
  orient: OrientMode;
  orientOffset: number; // degrees
  twist: number; // degrees of extra shape rotation per unit of radius, used by 'spin' orient
  size: number; // base size (scale factor)
  sizeScale: number; // multiplier applied per ring index (geometric: size * sizeScale^ringIndex)
  countDensity: number; // nodes = N * density (constant) or N * round(density * r) (even)
  countMode: CountMode;
  ringRotation: number; // degrees, static angular offset for this ring's node lattice
  fill: boolean;
  stroke: boolean;
  hueShift: number; // degrees, offset into palette hue for this ring
  orient3D: 'inherit' | 'flat' | 'billboard'; // per-ring 3D shape orientation (inherit = use global shape3D)
  spinSpeed: number; // ring rotation animation, degrees/second (sign = direction); 0 = static
  elementTiltX: number; // tilt the shapes on this ring about their local X axis (deg, real 3D)
  elementTiltY: number; // tilt the shapes on this ring about their local Y axis (deg, real 3D)
  mirrorX: boolean; // flip the shape geometry horizontally
  mirrorY: boolean; // flip the shape geometry vertically
  shapeRotate: number; // rotate the shape's own geometry in its local face (deg), not the plane
  shapeSpinSpeed: number; // animate the shape's own rotation (deg/s, sign = direction); 0 = static
  thickness: number; // 3D extrusion height (solid prism); 0 = flat
  rotate360: boolean; // revolve the shape 360 into a solid (circle -> ball, star -> spiky ball)
  copies: number; // repeat the shape this many times stacked along Z
  copyDistance: number; // Z distance between stacked copies
}

export interface PaletteState {
  hue: number; // 0-360 base hue
  hueRange: number; // degrees spread across the ring sequence
  sat: number; // 0-100
  contrast: number; // 0-100, controls lightness spread across rings
  reverse: boolean; // reverse the lightness ramp direction
  background: string; // hex color
  transparent: boolean; // transparent canvas background (ignores `background`)
}

export interface AppState {
  seed: string;
  gridType: GridType; // 'polar' = concentric rings; 'multigrid' = de-Bruijn line lattice
  symmetry: number; // N: rings' rotational fold (polar) OR number of line families (multigrid)
  rings: number; // R, ring count (polar) / number of radial shape bands (multigrid)
  ringSpacing: RingSpacing;
  baseRadius: number;
  gap: number;
  // multigrid params (used when gridType === 'multigrid')
  lineSpacing: number; // distance between adjacent parallel lines in a family
  lineOffset: number; // phase offset of every family (Pattern Collider's "pattern" knob)
  mgFamilyMask: boolean[]; // per-family on/off (index = family); missing/empty entry => enabled
  gridExtent: number; // max radius: intersections beyond this are dropped
  gridDensity: number; // 0..1: fraction of multigrid intersections to keep (thins shape count)
  // spiral / phyllotaxis params (used when gridType === 'spiral')
  spiralMode: SpiralMode; // archimedean/golden = single arm inside->out; phyllotaxis = sunflower scatter
  spiralCount: number; // number of points on the spiral
  spiralAngle: number; // phyllotaxis divergence angle in degrees (137.507 = sunflower)
  spiralScale: number; // outer radius scale
  spiralTurns: number; // archimedean/golden: number of full turns from center to edge
  fibStart: number; // fibonacci grid: starting Fibonacci index for ring node counts
  // cross / square / hex grid params
  crossSpacing: number; // lattice cell size (cross + hex)
  crossRotation: number; // rotation of the lattice in degrees (cross + square + hex)
  squarePerSide: number; // square grid: nodes per side of each concentric square ring
  // svgpath grid: points sampled along an uploaded SVG line (normalized to unit, scaled at build)
  svgPathPoints: [number, number][];
  svgPathScale: number; // overall scale applied to the normalized svg-path points
  mirror: boolean; // dihedral reflection across nearest spoke
  strokeWidth: number;
  connectNodes: boolean; // draw one connected line threading the nodes inside -> outside
  clipRadius: number; // 0 = off; >0 clips the art to a shape of this radius + draws boundary
  clipShape: 'circle' | 'square' | 'star' | 'svg'; // clip mask shape
  clipStarPoints: number; // points for the star clip
  clipSvgD: string; // path data for the svg clip (empty until uploaded)
  clipSvgTransform: string; // normalize transform (unit fit) for the svg clip path
  exportCrop: 'shape' | 'view'; // SVG export: crop tight to shapes, or export the framed viewport
  grain: number; // 0..1 film-grain amount applied to PNG export
  lutStrength: number; // 0..1 strength of LUT slot 1
  lutStrength2: number; // 0..1 strength of LUT slot 2
  lutPreview: boolean; // approximate the LUTs live on the canvas (SVG filter)
  showGrid: boolean; // overlay the polar grid (ring circles + spokes)
  gridColor: string; // hex color for the grid overlay
  zoom: number;
  panX: number;
  panY: number;
  tiltX: number; // 3D view tilt about the X axis (deg); CSS perspective, view-only (not exported)
  tiltY: number; // 3D view tilt about the Y axis (deg)
  perspective: number; // CSS perspective distance in px (smaller = stronger perspective)
  autoRotate: boolean; // spin the 3D view about the Y axis (turntable)
  rotateSpeed: number; // spin speed in degrees per second
  viewRotate: number; // global in-plane rotation of the whole pattern (deg, Z axis)
  viewSpin: number; // plane-spin speed (deg/s) when viewSpinOn
  viewSpinOn: boolean; // play/pause the in-plane rotation animation
  layerDepth: number; // Z distance between consecutive rings (0 = flat); enables per-ring 3D stack
  shape3D: 'flat' | 'billboard'; // in 3D: shapes lie on the tilted plane, or stay upright facing viewer
  palette: PaletteState;
  ringConfigs: RingConfig[];
  animTime: number; // animation clock in seconds (driven by rAF; not persisted in the URL)
}

export function defaultRingConfig(overrides: Partial<RingConfig> = {}): RingConfig {
  return {
    shape: 'circle',
    shapeParams: {},
    orient: 'radial',
    orientOffset: 0,
    twist: 0,
    size: 18,
    sizeScale: 1,
    countDensity: 1,
    countMode: 'constant',
    ringRotation: 0,
    fill: false,
    stroke: true,
    hueShift: 0,
    orient3D: 'inherit',
    spinSpeed: 0,
    elementTiltX: 0,
    elementTiltY: 0,
    mirrorX: false,
    mirrorY: false,
    shapeRotate: 0,
    shapeSpinSpeed: 0,
    thickness: 0,
    rotate360: false,
    copies: 1,
    copyDistance: 30,
    ...overrides,
  };
}

/**
 * Default first-load pattern per spec §13: symmetry N=12, rings R=5, mixed shapes across
 * rings, a legible attractive start.
 */
export function defaultState(): AppState {
  const mixed: Array<[string, Record<string, number>]> = [
    ['flower-cell', { petals: 6 }],
    ['star', { points: 12, innerRatio: 0.5, roundness: 0 }],
    ['petal', { width: 0.6, curve: 0.5 }],
    ['polygon', { sides: 6 }],
    ['ring', { thickness: 0.12, count: 1 }],
  ];

  const ringConfigs: RingConfig[] = mixed.map(([shape, shapeParams], i) =>
    defaultRingConfig({
      shape,
      shapeParams,
      orient: i % 2 === 0 ? 'radial' : 'tangential',
      size: 14 + i * 2,
      sizeScale: 1.08,
      countDensity: 1,
      countMode: 'constant',
      stroke: true,
      fill: false,
      hueShift: i * 22,
    }),
  );

  return {
    seed: 'polar-pattern-studio',
    gridType: 'polar',
    symmetry: 12,
    rings: ringConfigs.length,
    ringSpacing: 'linear',
    baseRadius: 60,
    gap: 65,
    lineSpacing: 90,
    lineOffset: 0.2,
    mgFamilyMask: [],
    gridExtent: 420,
    gridDensity: 0.5,
    spiralMode: 'archimedean',
    spiralCount: 120,
    spiralAngle: 137.507,
    spiralScale: 380,
    spiralTurns: 5,
    fibStart: 4,
    crossSpacing: 70,
    crossRotation: 0,
    squarePerSide: 6,
    svgPathPoints: [],
    svgPathScale: 320,
    mirror: false,
    strokeWidth: 0.1,
    connectNodes: false,
    clipRadius: 0,
    clipShape: 'circle',
    clipStarPoints: 6,
    clipSvgD: '',
    clipSvgTransform: '',
    exportCrop: 'shape',
    grain: 0,
    lutStrength: 1,
    lutStrength2: 1,
    lutPreview: true,
    showGrid: true,
    gridColor: '#39395a',
    zoom: 1,
    panX: 0,
    panY: 0,
    tiltX: 0,
    tiltY: 0,
    perspective: 1200,
    autoRotate: false,
    rotateSpeed: 30,
    viewRotate: 0,
    viewSpin: 30,
    viewSpinOn: false,
    layerDepth: 0,
    shape3D: 'flat',
    palette: {
      hue: 260,
      hueRange: 140,
      sat: 65,
      contrast: 55,
      reverse: false,
      background: '#0b0b12',
      transparent: false,
    },
    ringConfigs,
    animTime: 0,
  };
}

/** Keep ringConfigs array length in sync with state.rings, preserving existing entries. */
export function syncRingConfigs(state: AppState): void {
  const n = Math.max(1, Math.round(state.rings));
  state.rings = n;
  while (state.ringConfigs.length < n) {
    const proto = state.ringConfigs[state.ringConfigs.length - 1];
    state.ringConfigs.push(defaultRingConfig(proto ? { ...proto, shapeParams: { ...proto.shapeParams } } : {}));
  }
  if (state.ringConfigs.length > n) {
    state.ringConfigs.length = n;
  }
}
