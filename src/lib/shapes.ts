// Shape registry. Each entry builds pure local-unit-coordinate geometry from params.
// +y is the "outward" reference axis (radial direction before rotation is applied by render.ts).

import { ref } from 'vue';

/** Bumped whenever a custom shape is registered, so UI shape lists recompute reactively. */
export const shapesVersion = ref(0);

export type SubPath =
  | { kind: 'circle'; cx: number; cy: number; r: number }
  | { kind: 'polygon'; points: [number, number][] }
  | { kind: 'path'; d: string; transform?: string }
  | { kind: 'image'; href: string; x: number; y: number; w: number; h: number };

export interface ParamRange {
  min: number;
  max: number;
  step: number;
}

export interface ShapeDef {
  id: string;
  label: string;
  defaults: Record<string, number>;
  ranges?: Record<string, ParamRange>;
  build(params: Record<string, number>): SubPath[];
}

function polarPoint(radius: number, angle: number): [number, number] {
  // angle measured from +y ("up"/outward), going clockwise in local unit space.
  return [radius * Math.sin(angle), radius * Math.cos(angle)];
}

function regularPolygonPoints(sides: number, radius = 1, rotation = 0): [number, number][] {
  const n = Math.max(3, Math.round(sides));
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    pts.push(polarPoint(radius, rotation + (2 * Math.PI * i) / n));
  }
  return pts;
}

// --- none (empty layer) ---------------------------------------------------

const noneShape: ShapeDef = {
  id: 'none',
  label: '— none',
  defaults: {},
  build: () => [],
};

// --- circle ---------------------------------------------------------------

const circleShape: ShapeDef = {
  id: 'circle',
  label: 'Circle',
  defaults: { radius: 1 },
  ranges: { radius: { min: 0.1, max: 2, step: 0.05 } },
  build(params) {
    const radius = params.radius ?? 1;
    return [{ kind: 'circle', cx: 0, cy: 0, r: radius }];
  },
};

// --- ellipse --------------------------------------------------------------

const ellipseShape: ShapeDef = {
  id: 'ellipse',
  label: 'Ellipse',
  defaults: { ratio: 1.6, angle: 0 },
  ranges: {
    ratio: { min: 0.2, max: 4, step: 0.05 },
    angle: { min: 0, max: 180, step: 1 },
  },
  build(params) {
    const ratio = params.ratio ?? 1.6;
    const rx = ratio;
    const ry = 1;
    const rot = ((params.angle ?? 0) * Math.PI) / 180;
    const d = `M ${rx},0 A ${rx},${ry} 0 1 0 ${-rx},0 A ${rx},${ry} 0 1 0 ${rx},0 Z`;
    return rot === 0
      ? [{ kind: 'path', d }]
      : [{ kind: 'path', d, transform: `rotate(${((params.angle ?? 0)).toFixed(2)})` }];
  },
};

// --- pie / wedge ------------------------------------------------------

const pieShape: ShapeDef = {
  id: 'pie',
  label: 'Pie / wedge',
  defaults: { sweep: 90, inner: 0 },
  ranges: {
    sweep: { min: 5, max: 360, step: 1 },
    inner: { min: 0, max: 0.95, step: 0.01 },
  },
  build(params) {
    const sweepDeg = Math.max(1, Math.min(360, params.sweep ?? 90));
    const sweep = (sweepDeg * Math.PI) / 180;
    const inner = Math.max(0, Math.min(0.95, params.inner ?? 0));
    const a0 = -sweep / 2;
    const a1 = sweep / 2;
    const n = Math.max(6, Math.round(sweepDeg / 6));
    const pts: [number, number][] = [];
    if (inner <= 0) pts.push([0, 0]); // center point for a solid pie
    for (let i = 0; i <= n; i++) pts.push(polarPoint(1, a0 + ((a1 - a0) * i) / n));
    if (inner > 0) {
      for (let i = n; i >= 0; i--) pts.push(polarPoint(inner, a0 + ((a1 - a0) * i) / n));
    }
    return [{ kind: 'polygon', points: pts }];
  },
};

// --- star -------------------------------------------------------------

const starShape: ShapeDef = {
  id: 'star',
  label: 'Star',
  defaults: { points: 5, innerRatio: 0.5, roundness: 0 },
  ranges: {
    points: { min: 3, max: 16, step: 1 },
    innerRatio: { min: 0.1, max: 0.95, step: 0.01 },
    roundness: { min: 0, max: 1, step: 0.05 },
  },
  build(params) {
    const points = Math.max(3, Math.round(params.points ?? 5));
    const innerRatio = params.innerRatio ?? 0.5;
    const roundness = params.roundness ?? 0;
    const n = points * 2;
    const verts: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const radius = i % 2 === 0 ? 1 : innerRatio;
      verts.push(polarPoint(radius, (2 * Math.PI * i) / n));
    }
    if (roundness <= 0) {
      return [{ kind: 'polygon', points: verts }];
    }
    // Rounded tips: replace each vertex with a quadratic-curve notch toward its neighbors.
    const k = Math.min(0.45, roundness * 0.45);
    let d = '';
    for (let i = 0; i < n; i++) {
      const prev = verts[(i - 1 + n) % n];
      const cur = verts[i];
      const next = verts[(i + 1) % n];
      const a: [number, number] = [cur[0] + (prev[0] - cur[0]) * k, cur[1] + (prev[1] - cur[1]) * k];
      const b: [number, number] = [cur[0] + (next[0] - cur[0]) * k, cur[1] + (next[1] - cur[1]) * k];
      d += i === 0 ? `M ${a[0]},${a[1]} ` : `L ${a[0]},${a[1]} `;
      d += `Q ${cur[0]},${cur[1]} ${b[0]},${b[1]} `;
    }
    d += 'Z';
    return [{ kind: 'path', d }];
  },
};

// --- polygon ----------------------------------------------------------

const polygonShape: ShapeDef = {
  id: 'polygon',
  label: 'Polygon',
  defaults: { sides: 6 },
  ranges: { sides: { min: 3, max: 16, step: 1 } },
  build(params) {
    return [{ kind: 'polygon', points: regularPolygonPoints(params.sides ?? 6) }];
  },
};

// --- petal --------------------------------------------------------------

const petalShape: ShapeDef = {
  id: 'petal',
  label: 'Petal',
  defaults: { width: 0.6, curve: 0.5 },
  ranges: {
    width: { min: 0.1, max: 1.5, step: 0.05 },
    curve: { min: 0.1, max: 1.5, step: 0.05 },
  },
  build(params) {
    const width = params.width ?? 0.6;
    const curve = params.curve ?? 0.5;
    const cx = width;
    const cy = curve;
    const d = `M 0,0 C ${cx},${cy} ${cx},${1 - cy} 0,1 C ${-cx},${1 - cy} ${-cx},${cy} 0,0 Z`;
    return [{ kind: 'path', d }];
  },
};

// --- lens / vesica -------------------------------------------------------

const lensShape: ShapeDef = {
  id: 'lens',
  label: 'Lens / Vesica',
  defaults: { overlap: 0.5 },
  ranges: { overlap: { min: 0.05, max: 0.95, step: 0.05 } },
  build(params) {
    const overlap = Math.min(0.98, Math.max(0.02, params.overlap ?? 0.5));
    const d0 = 1 - overlap; // half-distance between the two unit-radius circle centers
    const xi = Math.sqrt(Math.max(0, 1 - d0 * d0));
    // Two proximal arcs of the unit circles centered at (0,-d0) and (0,d0), each bulging
    // toward the other center -- their union bounds the vesica piscis lens shape.
    const d = [
      `M ${xi},0`,
      `A 1,1 0 0 1 ${-xi},0`,
      `A 1,1 0 0 1 ${xi},0`,
      'Z',
    ].join(' ');
    return [{ kind: 'path', d }];
  },
};

// --- ring / annulus --------------------------------------------------

const ringShape: ShapeDef = {
  id: 'ring',
  label: 'Ring',
  defaults: { thickness: 0.15, count: 1 },
  ranges: {
    thickness: { min: 0.02, max: 0.5, step: 0.01 },
    count: { min: 1, max: 6, step: 1 },
  },
  build(params) {
    const thickness = params.thickness ?? 0.15;
    const count = Math.max(1, Math.round(params.count ?? 1));
    const innerR = Math.max(0.05, 1 - thickness);
    const subPaths: SubPath[] = [];
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 1 : innerR + ((1 - innerR) * i) / (count - 1);
      subPaths.push({ kind: 'circle', cx: 0, cy: 0, r: t });
    }
    return subPaths;
  },
};

// --- spiral ----------------------------------------------------------

const spiralShape: ShapeDef = {
  id: 'spiral',
  label: 'Spiral',
  defaults: { turns: 2, arms: 1 },
  ranges: {
    turns: { min: 0.5, max: 6, step: 0.25 },
    arms: { min: 1, max: 8, step: 1 },
  },
  build(params) {
    const turns = params.turns ?? 2;
    const arms = Math.max(1, Math.round(params.arms ?? 1));
    const steps = 64;
    const subPaths: SubPath[] = [];
    for (let a = 0; a < arms; a++) {
      const armOffset = (2 * Math.PI * a) / arms;
      let d = '';
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const radius = t;
        const angle = t * turns * 2 * Math.PI + armOffset;
        const [x, y] = polarPoint(radius, angle);
        d += s === 0 ? `M ${x},${y} ` : `L ${x},${y} `;
      }
      subPaths.push({ kind: 'path', d: d.trim() });
    }
    return subPaths;
  },
};

// --- enneagram / n-gram star polygon {p/q} ----------------------------

const ngramShape: ShapeDef = {
  id: 'ngram',
  label: 'Enneagram / n-gram',
  defaults: { points: 9, step: 2 },
  ranges: {
    points: { min: 5, max: 16, step: 1 },
    step: { min: 2, max: 7, step: 1 },
  },
  build(params) {
    const p = Math.max(5, Math.round(params.points ?? 9));
    const q = Math.max(2, Math.round(params.step ?? 2)) % p || 1;
    const base = regularPolygonPoints(p);
    // Star polygon {p/q}: visit vertices stepping by q. If gcd(p,q) > 1 the walk closes early
    // and misses vertices, still valid geometry (a compound-like star) -- acceptable for a
    // generative art tool.
    const order: [number, number][] = [];
    let idx = 0;
    for (let i = 0; i < p; i++) {
      order.push(base[idx]);
      idx = (idx + q) % p;
    }
    return [{ kind: 'polygon', points: order }];
  },
};

// --- flower-cell (flower-of-life style overlapping circles) ----------

const flowerCellShape: ShapeDef = {
  id: 'flower-cell',
  label: 'Flower cell',
  defaults: { petals: 6 },
  ranges: { petals: { min: 3, max: 36, step: 1 } },
  build(params) {
    const petals = Math.max(3, Math.round(params.petals ?? 6));
    const r = 0.5;
    const subPaths: SubPath[] = [{ kind: 'circle', cx: 0, cy: 0, r }];
    for (let i = 0; i < petals; i++) {
      const angle = (2 * Math.PI * i) / petals;
      const [x, y] = polarPoint(r, angle);
      subPaths.push({ kind: 'circle', cx: x, cy: y, r });
    }
    return subPaths;
  },
};

// --- heart ------------------------------------------------------------

const heartShape: ShapeDef = {
  id: 'heart',
  label: 'Heart',
  defaults: {},
  build() {
    // classic parametric heart, sampled and normalized to unit; SVG y flipped so it sits upright
    const pts: [number, number][] = [];
    const steps = 64;
    const s = 1 / 17;
    for (let i = 0; i < steps; i++) {
      const t = (2 * Math.PI * i) / steps;
      const x = 16 * Math.sin(t) ** 3;
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      pts.push([x * s, -y * s]);
    }
    return [{ kind: 'polygon', points: pts }];
  },
};

// --- registry ----------------------------------------------------------

const registry = new Map<string, ShapeDef>();
for (const shape of [
  noneShape,
  circleShape,
  ellipseShape,
  pieShape,
  starShape,
  polygonShape,
  petalShape,
  lensShape,
  ringShape,
  spiralShape,
  ngramShape,
  flowerCellShape,
  heartShape,
]) {
  registry.set(shape.id, shape);
}

export function registerShape(shape: ShapeDef): void {
  registry.set(shape.id, shape);
  shapesVersion.value++;
}

export function hasShape(id: string): boolean {
  return registry.has(id);
}

export function getShape(id: string): ShapeDef {
  return registry.get(id) ?? circleShape;
}

export function listShapes(): ShapeDef[] {
  return Array.from(registry.values());
}
