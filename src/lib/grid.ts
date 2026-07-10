// Polar grid engine. Pure function: state -> Node[]. See spec §3.1.

import type { AppState, CountMode, RingConfig, RingSpacing } from './state';

export interface GridNode {
  ring: number; // 0-based ring index
  j: number; // 0-based node index within the ring
  count: number; // total node count in this ring
  radius: number;
  theta: number; // radians, final angle including ringRotation
  localAngle?: number; // multigrid: bisector angle of the two crossing lines (grid-aligned orient)
  x: number;
  y: number;
}

const PHI = (1 + Math.sqrt(5)) / 2;

/** Coerce a value that may be NaN/Infinity (e.g. a half-typed numeric input) to a safe fallback. */
function finite(v: number, fallback: number): number {
  return Number.isFinite(v) ? v : fallback;
}

/**
 * radius(r) for r = 1..R (1-indexed per spec §3.1). All modes anchor radius(1) = baseRadius so
 * `gap` consistently controls how fast rings grow outward regardless of spacing mode:
 *  - linear:     arithmetic growth, gap = constant radial step per ring.
 *  - golden:     geometric growth at the golden ratio; gap unused (the ratio is the point).
 *  - log:        "log-polar" -- exponential growth with a gap-derived rate, i.e. ring index is
 *                linear in log(radius).
 *  - equal-area: radius grows so successive annuli (rings) enclose equal area (radius^2 grows
 *                linearly with r), the classic equal-area / rose-diagram radial scale.
 */
export function ringRadius(spacing: RingSpacing, r: number, baseRadius: number, gap: number): number {
  switch (spacing) {
    case 'linear':
      return baseRadius + gap * (r - 1);
    case 'golden':
      return baseRadius * Math.pow(PHI, r - 1);
    case 'log': {
      const rate = Math.log(1 + Math.max(gap, 1e-6) / Math.max(baseRadius, 1e-6));
      return baseRadius * Math.exp(rate * (r - 1));
    }
    case 'equal-area':
      return baseRadius * Math.sqrt(1 + (gap / Math.max(baseRadius, 1e-6)) * (r - 1));
    default:
      return baseRadius + gap * (r - 1);
  }
}

/**
 * Node count for ring r (1-indexed), guaranteed to be a multiple of N by construction.
 *  - constant: N * round(density), same count every ring (spokes stay radial).
 *  - even:     N * round(density * r), count grows with ring index so angular spacing stays
 *              roughly uniform as radius grows.
 */
export function ringCount(N: number, density: number, mode: CountMode, r: number): number {
  const multiplier = mode === 'even' ? density * r : density;
  const rounded = Math.max(1, Math.round(multiplier));
  return N * rounded;
}

/** Dispatch on grid type. Every branch returns placement nodes for shapes. */
export function buildGrid(state: AppState): GridNode[] {
  switch (state.gridType) {
    case 'multigrid':
      return buildMultigrid(state);
    case 'spiral':
      return buildSpiralGrid(state);
    case 'fibonacci':
      return buildFibonacciGrid(state);
    case 'cross':
      return buildCrossGrid(state);
    case 'square':
      return buildSquareGrid(state);
    case 'hex':
      return buildHexGrid(state);
    case 'svgpath':
      return buildSvgPathGrid(state);
    default:
      return buildPolarGrid(state);
  }
}

/**
 * Square grid: R concentric square rings (not a filled lattice). Ring i is a square of half-size
 * baseRadius + gap*i, with `squarePerSide` nodes evenly spaced along each of its 4 sides. The whole
 * set is rotatable via crossRotation. Ring index maps to ring config.
 */
export function buildSquareGrid(state: AppState): GridNode[] {
  const R = Math.max(1, Math.round(finite(state.rings, 1)));
  const baseRadius = finite(state.baseRadius, 1);
  const gap = finite(state.gap, 0);
  const perSide = Math.max(1, Math.round(finite(state.squarePerSide, 6)));
  const rot = (finite(state.crossRotation, 0) * Math.PI) / 180;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);

  const nodes: GridNode[] = [];
  let j = 0;
  for (let i = 0; i < R; i++) {
    const h = baseRadius + gap * i; // half-side
    // walk the square perimeter: 4 sides, perSide segments each
    const corners: [number, number][] = [
      [-h, -h],
      [h, -h],
      [h, h],
      [-h, h],
    ];
    for (let side = 0; side < 4; side++) {
      const [ax, ay] = corners[side];
      const [bx, by] = corners[(side + 1) % 4];
      for (let s = 0; s < perSide; s++) {
        const t = s / perSide;
        const x0 = ax + (bx - ax) * t;
        const y0 = ay + (by - ay) * t;
        const x = x0 * cos - y0 * sin;
        const y = x0 * sin + y0 * cos;
        nodes.push({ ring: i, j: j++, count: perSide * 4, radius: Math.hypot(x, y), theta: Math.atan2(y, x), localAngle: rot, x, y });
      }
    }
  }
  return nodes;
}

const HEX_MAX = 20000;

/**
 * Hexagonal (triangular) lattice within gridExtent -- the basis for a Flower of Life: use the
 * `circle` shape with size = crossSpacing so each circle passes through its neighbors' centers.
 * Rotatable via crossRotation; nodes banded by distance into `rings`.
 */
export function buildHexGrid(state: AppState): GridNode[] {
  const R = Math.max(1, Math.round(finite(state.rings, 1)));
  const spacing = Math.max(1, finite(state.crossSpacing, 60));
  const extent = Math.max(spacing, finite(state.gridExtent, 400));
  const rot = (finite(state.crossRotation, 0) * Math.PI) / 180;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const dx = spacing;
  const dy = spacing * Math.sqrt(3) / 2; // triangular row height
  const steps = Math.ceil(extent / Math.min(dx, dy)) + 1;
  const band = extent / R;

  const nodes: GridNode[] = [];
  let j = 0;
  for (let row = -steps; row <= steps; row++) {
    const offset = (row & 1) === 0 ? 0 : dx / 2; // stagger odd rows
    for (let col = -steps; col <= steps; col++) {
      const x0 = col * dx + offset;
      const y0 = row * dy;
      const x = x0 * cos - y0 * sin;
      const y = x0 * sin + y0 * cos;
      const dist = Math.hypot(x, y);
      if (dist > extent) continue;
      const ring = Math.min(R - 1, Math.floor(dist / Math.max(band, 1e-6)));
      nodes.push({ ring, j: j++, count: 0, radius: dist, theta: Math.atan2(y, x), localAngle: rot, x, y });
      if (nodes.length >= HEX_MAX) return nodes;
    }
  }
  return nodes;
}

/**
 * SVG-line grid: nodes are the points sampled along an uploaded SVG line (stored in state as
 * unit-normalized points). Scaled by svgPathScale, banded by distance into `rings`. Empty until a
 * line is uploaded.
 */
export function buildSvgPathGrid(state: AppState): GridNode[] {
  const pts = state.svgPathPoints ?? [];
  if (!pts.length) return [];
  const R = Math.max(1, Math.round(finite(state.rings, 1)));
  const scale = finite(state.svgPathScale, 300);
  let maxDist = 0;
  const scaled = pts.map(([px, py]) => {
    const x = px * scale;
    const y = py * scale;
    const d = Math.hypot(x, y);
    if (d > maxDist) maxDist = d;
    return { x, y, d };
  });
  const band = (maxDist || 1) / R;
  return scaled.map((p, i) => ({
    ring: Math.min(R - 1, Math.floor(p.d / Math.max(band, 1e-6))),
    j: i,
    count: scaled.length,
    radius: p.d,
    theta: Math.atan2(p.y, p.x),
    x: p.x,
    y: p.y,
  }));
}

const CROSS_MAX = 20000;

/**
 * Cross / square lattice: a regular Cartesian grid of points, rotatable as a whole. Points within
 * `gridExtent` of the center are kept and banded by distance into `rings`. crossRotation spins the
 * entire lattice. Gives the classic square/diagonal-net look absent from the radial grid types.
 */
export function buildCrossGrid(state: AppState): GridNode[] {
  const R = Math.max(1, Math.round(finite(state.rings, 1)));
  const spacing = Math.max(1, finite(state.crossSpacing, 70));
  const extent = Math.max(spacing, finite(state.gridExtent, 400));
  const rot = (finite(state.crossRotation, 0) * Math.PI) / 180;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const steps = Math.ceil(extent / spacing) + 1;
  const band = extent / R;

  const nodes: GridNode[] = [];
  let j = 0;
  for (let iy = -steps; iy <= steps; iy++) {
    for (let ix = -steps; ix <= steps; ix++) {
      const x0 = ix * spacing;
      const y0 = iy * spacing;
      const x = x0 * cos - y0 * sin;
      const y = x0 * sin + y0 * cos;
      const dist = Math.hypot(x, y);
      if (dist > extent) continue;
      const ring = Math.min(R - 1, Math.floor(dist / Math.max(band, 1e-6)));
      nodes.push({ ring, j: j++, count: 0, radius: dist, theta: Math.atan2(y, x), localAngle: rot, x, y });
      if (nodes.length >= CROSS_MAX) return nodes;
    }
  }
  return nodes;
}

/** n-th Fibonacci number (fib(1)=1, fib(2)=1, fib(3)=2, ...). Clamped non-negative. */
export function fib(n: number): number {
  const k = Math.max(1, Math.round(n));
  let a = 0;
  let b = 1;
  for (let i = 0; i < k; i++) {
    [a, b] = [b, a + b];
  }
  return a;
}

/**
 * Fibonacci mandala: R concentric rings where ring i holds fib(i + fibStart) evenly-spaced nodes
 * (3,5,8,13,21,...) and radii grow by the golden ratio. Distinct from polar (constant N per ring)
 * and from the phyllotaxis spiral (a single continuous arm). Ring index maps to ring config.
 */
export function buildFibonacciGrid(state: AppState): GridNode[] {
  const R = Math.max(1, Math.round(finite(state.rings, 1)));
  const baseRadius = finite(state.baseRadius, 1);
  const gap = finite(state.gap, 0);
  const start = Math.max(1, Math.round(finite(state.fibStart, 4)));

  const nodes: GridNode[] = [];
  for (let i = 0; i < R; i++) {
    const cfg: RingConfig | undefined = state.ringConfigs[i];
    const spinDeg = finite(cfg?.spinSpeed ?? 0, 0) * finite(state.animTime ?? 0, 0);
    const ringRotationRad = ((finite(cfg?.ringRotation ?? 0, 0) + spinDeg) * Math.PI) / 180;
    const radius = ringRadius('golden', i + 1, baseRadius, gap);
    if (cfg?.countMode === 'single') {
      nodes.push({ ring: i, j: 0, count: 1, radius, theta: 0, x: 0, y: 0 });
      continue;
    }
    const count = Math.max(1, fib(i + start));
    for (let j = 0; j < count; j++) {
      const theta = (2 * Math.PI * j) / count + ringRotationRad;
      nodes.push({
        ring: i,
        j,
        count,
        radius,
        theta,
        x: radius * Math.cos(theta),
        y: radius * Math.sin(theta),
      });
    }
  }
  return nodes;
}

const SPIRAL_MAX = 20000;

const GOLDEN_RATIO = (1 + Math.sqrt(5)) / 2;

/**
 * Spiral grid with three modes, nodes banded by index into `rings`:
 *  - archimedean: a single arm from center to edge, radius grows linearly with angle (even
 *    inside->outside winding).
 *  - golden: a single logarithmic (Fibonacci/nautilus) arm, radius multiplies by the golden ratio
 *    every quarter turn.
 *  - phyllotaxis: Vogel's sunflower scatter, point i at radius scale*sqrt(i), angle i*divergence.
 * The 'Connect nodes' toggle threads the arm into a continuous inside->outside spiral line.
 */
export function buildSpiralGrid(state: AppState): GridNode[] {
  const mode = state.spiralMode ?? 'archimedean';
  const R = Math.max(1, Math.round(finite(state.rings, 1)));
  const count = Math.max(1, Math.min(SPIRAL_MAX, Math.round(finite(state.spiralCount, 120))));
  const scale = finite(state.spiralScale, 380);
  const nodes: GridNode[] = [];

  if (mode === 'phyllotaxis') {
    const angle = (finite(state.spiralAngle, 137.507) * Math.PI) / 180;
    const k = scale / Math.sqrt(Math.max(1, count)); // so the outermost point ~= scale
    for (let i = 0; i < count; i++) {
      const r = k * Math.sqrt(i);
      const theta = i * angle;
      nodes.push({
        ring: Math.min(R - 1, Math.floor((i / count) * R)),
        j: i,
        count,
        radius: r,
        theta,
        localAngle: theta + Math.PI / 2,
        x: r * Math.cos(theta),
        y: r * Math.sin(theta),
      });
    }
    return nodes;
  }

  // single-arm spirals: theta sweeps 0 -> turns*2pi, node i evenly along that sweep
  const turns = Math.max(0.1, finite(state.spiralTurns, 5));
  const thetaMax = turns * 2 * Math.PI;
  // golden: r = scale * phi^((theta - thetaMax)/(pi/2)); grows x golden ratio per quarter turn
  const b = Math.log(GOLDEN_RATIO) / (Math.PI / 2);

  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 1 : i / (count - 1);
    const theta = t * thetaMax;
    const r = mode === 'golden' ? scale * Math.exp(b * (theta - thetaMax)) : scale * t;
    nodes.push({
      ring: Math.min(R - 1, Math.floor(t * R * 0.999)),
      j: i,
      count,
      radius: r,
      theta,
      localAngle: theta + Math.PI / 2, // spiral tangent
      x: r * Math.cos(theta),
      y: r * Math.sin(theta),
    });
  }
  return nodes;
}

/** Polar grid: shapes sit on concentric rings x radial spokes (the original engine). */
export function buildPolarGrid(state: AppState): GridNode[] {
  const nodes: GridNode[] = [];
  // Coerce every scalar so a half-typed input (NaN) never blanks the canvas mid-edit.
  const N = Math.max(1, Math.round(finite(state.symmetry, 1)));
  const R = Math.max(1, Math.round(finite(state.rings, 1)));
  const baseRadius = finite(state.baseRadius, 1);
  const gap = finite(state.gap, 0);

  for (let i = 0; i < R; i++) {
    const r = i + 1; // 1-indexed ring number for formulas
    const cfg: RingConfig | undefined = state.ringConfigs[i];
    const density = finite(cfg?.countDensity ?? 1, 1);
    const mode = cfg?.countMode ?? 'constant';
    const spinDeg = finite(cfg?.spinSpeed ?? 0, 0) * finite(state.animTime ?? 0, 0);
    const ringRotationRad = ((finite(cfg?.ringRotation ?? 0, 0) + spinDeg) * Math.PI) / 180;

    const radius = ringRadius(state.ringSpacing, r, baseRadius, gap);

    if (mode === 'single') {
      // one shape at the center, sized (in render) to this ring's radius -> a concentric circle
      nodes.push({ ring: i, j: 0, count: 1, radius, theta: 0, x: 0, y: 0 });
      continue;
    }

    const count = ringCount(N, density, mode, r);

    for (let j = 0; j < count; j++) {
      const theta = (2 * Math.PI * j) / count + ringRotationRad;
      nodes.push({
        ring: i,
        j,
        count,
        radius,
        theta,
        x: radius * Math.cos(theta),
        y: radius * Math.sin(theta),
      });
    }
  }

  return nodes;
}

/** One line of a multigrid family: family index and the line's signed index k. */
interface GridLine {
  family: number; // 0..N-1
  k: number; // signed line index within the family
  angle: number; // family normal angle (radians)
  offset: number; // signed distance from origin = (k + phase) * spacing
}

const MULTIGRID_EPS = 1e-6;

/** A family is enabled unless its mask entry is explicitly false. */
function familyEnabled(mask: boolean[] | undefined, family: number): boolean {
  return !mask || mask[family] !== false;
}

/** Build the set of lines for all enabled N families within the grid extent. */
function multigridLines(
  N: number,
  spacing: number,
  phase: number,
  extent: number,
  mask?: boolean[],
): GridLine[] {
  const lines: GridLine[] = [];
  const steps = Math.max(1, Math.ceil(extent / Math.max(spacing, 1e-3)) + 1);
  for (let family = 0; family < N; family++) {
    if (!familyEnabled(mask, family)) continue; // family switched off (e.g. remove diagonals)
    // spread N families over 180deg (not 360): lines are undirected, so normal angle and normal+180
    // are the SAME orientation. Using pi/N gives N distinct orientations with no redundant opposites.
    const angle = (family * Math.PI) / N; // family normal direction (undirected line set)
    for (let k = -steps; k <= steps; k++) {
      lines.push({ family, k, angle, offset: (k + phase) * spacing });
    }
  }
  return lines;
}

/**
 * Multigrid (de-Bruijn) lattice: N families of evenly-rotated parallel lines. Every pair of
 * non-parallel lines meets at a point; those intersection points are the placement nodes. Unlike
 * the polar grid these do NOT lie on concentric circles -- they form a quasiperiodic lattice
 * (pentagrid, octagrid, ...), exactly like the grid in Pattern Collider. Shapes are banded into
 * `rings` radial bands so the per-ring shape/color config still applies.
 */
export function buildMultigrid(state: AppState): GridNode[] {
  const N = Math.max(2, Math.round(finite(state.symmetry, 2)));
  const R = Math.max(1, Math.round(finite(state.rings, 1)));
  const spacing = Math.max(1, finite(state.lineSpacing, 90));
  const phase = finite(state.lineOffset, 0);
  const extent = Math.max(spacing, finite(state.gridExtent, 400));

  // density (0..1) thins the intersection set: keep every `stride`-th intersection deterministically
  // so the shape count is controllable instead of "every intersection in the extent".
  const density = Math.min(1, Math.max(0.01, finite(state.gridDensity, 1)));
  const stride = Math.max(1, Math.round(1 / density));

  const lines = multigridLines(N, spacing, phase, extent, state.mgFamilyMask);
  const band = extent / R; // radial band width for mapping a node to a ring config
  const nodes: GridNode[] = [];
  let seen = 0; // total intersections encountered (for stride subsampling)
  let j = 0;

  for (let a = 0; a < lines.length; a++) {
    const la = lines[a];
    for (let b = a + 1; b < lines.length; b++) {
      const lb = lines[b];
      if (la.family === lb.family) continue; // parallel: never intersect

      // solve  cos(a)x + sin(a)y = offA ;  cos(b)x + sin(b)y = offB
      const det = Math.cos(la.angle) * Math.sin(lb.angle) - Math.cos(lb.angle) * Math.sin(la.angle);
      if (Math.abs(det) < MULTIGRID_EPS) continue;

      const x = (la.offset * Math.sin(lb.angle) - lb.offset * Math.sin(la.angle)) / det;
      const y = (lb.offset * Math.cos(la.angle) - la.offset * Math.cos(lb.angle)) / det;

      const dist = Math.hypot(x, y);
      if (dist > extent) continue;

      if (seen++ % stride !== 0) continue; // subsample by density

      const ring = Math.min(R - 1, Math.floor(dist / Math.max(band, 1e-6)));
      nodes.push({
        ring,
        j: j++,
        count: 0,
        radius: dist,
        theta: Math.atan2(y, x),
        // world-axis aligned: 'grid' orient keeps shapes squared to the lattice (e.g. hash grid)
        localAngle: 0,
        x,
        y,
      });

      if (nodes.length >= MULTIGRID_MAX) return nodes;
    }
  }

  return nodes;
}

/** Hard cap so a dense multigrid can't produce an unbounded node list. */
const MULTIGRID_MAX = 20000;

export interface GridLineSeg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface GridGuide {
  radii: number[]; // polar: one circle radius per ring (empty for multigrid)
  spokes: number; // polar: radial spoke count (= N); 0 for multigrid
  outer: number; // outermost radius
  lines: GridLineSeg[]; // multigrid: the actual grid lines to draw (empty for polar)
}

/**
 * Geometry for the visible grid overlay. Polar -> concentric circles + spokes. Multigrid -> the
 * actual family lines (clipped to the extent), i.e. the Pattern-Collider grid itself.
 */
export function buildGridGuide(state: AppState): GridGuide {
  const N = Math.max(1, Math.round(finite(state.symmetry, 1)));

  if (state.gridType === 'svgpath' || state.gridType === 'hex') {
    // svgpath: trace the uploaded line; hex: no meaningful line overlay
    const segs: GridLineSeg[] = [];
    if (state.gridType === 'svgpath') {
      const pts = buildSvgPathGrid(state);
      for (let i = 1; i < pts.length; i++) {
        segs.push({ x1: pts[i - 1].x, y1: pts[i - 1].y, x2: pts[i].x, y2: pts[i].y });
      }
    }
    return { radii: [], spokes: 0, outer: 0, lines: segs };
  }

  if (state.gridType === 'square') {
    const R = Math.max(1, Math.round(finite(state.rings, 1)));
    const baseRadius = finite(state.baseRadius, 1);
    const gap = finite(state.gap, 0);
    const rot = (finite(state.crossRotation, 0) * Math.PI) / 180;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const rp = (x: number, y: number): [number, number] => [x * cos - y * sin, x * sin + y * cos];
    const segs: GridLineSeg[] = [];
    for (let i = 0; i < R; i++) {
      const h = baseRadius + gap * i;
      const c: [number, number][] = [rp(-h, -h), rp(h, -h), rp(h, h), rp(-h, h)];
      for (let s = 0; s < 4; s++) {
        const [x1, y1] = c[s];
        const [x2, y2] = c[(s + 1) % 4];
        segs.push({ x1, y1, x2, y2 });
      }
    }
    return { radii: [], spokes: 0, outer: baseRadius + gap * (R - 1), lines: segs };
  }

  if (state.gridType === 'fibonacci') {
    const R = Math.max(1, Math.round(finite(state.rings, 1)));
    const baseRadius = finite(state.baseRadius, 1);
    const gap = finite(state.gap, 0);
    const radii: number[] = [];
    for (let i = 0; i < R; i++) radii.push(ringRadius('golden', i + 1, baseRadius, gap));
    return { radii, spokes: 0, outer: radii.length ? Math.max(...radii) : baseRadius, lines: [] };
  }

  if (state.gridType === 'cross') {
    const spacing = Math.max(1, finite(state.crossSpacing, 70));
    const extent = Math.max(spacing, finite(state.gridExtent, 400));
    const rot = (finite(state.crossRotation, 0) * Math.PI) / 180;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const steps = Math.ceil(extent / spacing) + 1;
    const L = extent * 1.5;
    const rotPt = (x: number, y: number): [number, number] => [x * cos - y * sin, x * sin + y * cos];
    const segs: GridLineSeg[] = [];
    for (let i = -steps; i <= steps; i++) {
      const c = i * spacing;
      const [hx1, hy1] = rotPt(-L, c);
      const [hx2, hy2] = rotPt(L, c);
      segs.push({ x1: hx1, y1: hy1, x2: hx2, y2: hy2 }); // line of constant y
      const [vx1, vy1] = rotPt(c, -L);
      const [vx2, vy2] = rotPt(c, L);
      segs.push({ x1: vx1, y1: vy1, x2: vx2, y2: vy2 }); // line of constant x
    }
    return { radii: [], spokes: 0, outer: extent, lines: segs };
  }

  if (state.gridType === 'spiral') {
    // draw the spiral itself as a connected polyline through the points
    const pts = buildSpiralGrid(state);
    const segs: GridLineSeg[] = [];
    for (let i = 1; i < pts.length; i++) {
      segs.push({ x1: pts[i - 1].x, y1: pts[i - 1].y, x2: pts[i].x, y2: pts[i].y });
    }
    const outer = pts.length ? pts[pts.length - 1].radius : 0;
    return { radii: [], spokes: 0, outer, lines: segs };
  }

  if (state.gridType === 'multigrid') {
    const spacing = Math.max(1, finite(state.lineSpacing, 90));
    const phase = finite(state.lineOffset, 0);
    const extent = Math.max(spacing, finite(state.gridExtent, 400));
    const lines = multigridLines(Math.max(2, N), spacing, phase, extent, state.mgFamilyMask);
    const segs: GridLineSeg[] = lines.map((l) => {
      // point on the line closest to origin, then extend +/- along the line direction
      const cx = Math.cos(l.angle) * l.offset;
      const cy = Math.sin(l.angle) * l.offset;
      const dx = -Math.sin(l.angle);
      const dy = Math.cos(l.angle);
      const half = extent * 1.5;
      return { x1: cx - dx * half, y1: cy - dy * half, x2: cx + dx * half, y2: cy + dy * half };
    });
    return { radii: [], spokes: 0, outer: extent, lines: segs };
  }

  const R = Math.max(1, Math.round(finite(state.rings, 1)));
  const baseRadius = finite(state.baseRadius, 1);
  const gap = finite(state.gap, 0);
  const radii: number[] = [];
  for (let i = 0; i < R; i++) {
    radii.push(ringRadius(state.ringSpacing, i + 1, baseRadius, gap));
  }
  const outer = radii.length ? Math.max(...radii) : baseRadius;
  return { radii, spokes: N, outer, lines: [] };
}
