// 3D solids from a 2D shape outline: extrusion (thickness -> prism) and revolution (rotate360 ->
// lathe: circle -> ball, star -> spiky ball). Produces shaded, depth-sorted polygon RenderItems.

import type { AppState } from './state';
import type { SubPath } from './shapes';

type Vec3 = [number, number, number];
type Face = { verts: Vec3[] };

function sampleCircle(cx: number, cy: number, r: number, n = 48): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

/** Flatten an SVG path `d` (M L H V C Q A Z, abs+rel) into a polyline of points. No DOM needed. */
export function flattenPathD(d: string): [number, number][] {
  const toks = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g);
  if (!toks) return [];
  const pts: [number, number][] = [];
  let i = 0;
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let cmd = '';
  const num = () => Number(toks[i++]);
  const push = (x: number, y: number) => {
    cx = x;
    cy = y;
    pts.push([x, y]);
  };
  const cubic = (x1: number, y1: number, x2: number, y2: number, x: number, y: number) => {
    const x0 = cx;
    const y0 = cy;
    for (let t = 1; t <= 12; t++) {
      const u = t / 12;
      const m = 1 - u;
      const px = m * m * m * x0 + 3 * m * m * u * x1 + 3 * m * u * u * x2 + u * u * u * x;
      const py = m * m * m * y0 + 3 * m * m * u * y1 + 3 * m * u * u * y2 + u * u * u * y;
      pts.push([px, py]);
    }
    cx = x;
    cy = y;
  };
  const quad = (x1: number, y1: number, x: number, y: number) => {
    const x0 = cx;
    const y0 = cy;
    for (let t = 1; t <= 10; t++) {
      const u = t / 10;
      const m = 1 - u;
      pts.push([m * m * x0 + 2 * m * u * x1 + u * u * x, m * m * y0 + 2 * m * u * y1 + u * u * y]);
    }
    cx = x;
    cy = y;
  };
  const arc = (rx: number, ry: number, phi: number, laf: number, sf: number, x: number, y: number) => {
    // endpoint -> center parametrization (SVG spec), then sample
    const x0 = cx;
    const y0 = cy;
    if (rx === 0 || ry === 0) return push(x, y);
    const rad = (phi * Math.PI) / 180;
    const cosp = Math.cos(rad);
    const sinp = Math.sin(rad);
    const dx = (x0 - x) / 2;
    const dy = (y0 - y) / 2;
    const x1p = cosp * dx + sinp * dy;
    const y1p = -sinp * dx + cosp * dy;
    let rxx = Math.abs(rx);
    let ryy = Math.abs(ry);
    const lam = (x1p * x1p) / (rxx * rxx) + (y1p * y1p) / (ryy * ryy);
    if (lam > 1) {
      const s = Math.sqrt(lam);
      rxx *= s;
      ryy *= s;
    }
    const sign = laf === sf ? -1 : 1;
    const num2 = rxx * rxx * ryy * ryy - rxx * rxx * y1p * y1p - ryy * ryy * x1p * x1p;
    const den = rxx * rxx * y1p * y1p + ryy * ryy * x1p * x1p;
    const co = sign * Math.sqrt(Math.max(0, num2 / den));
    const cxp = (co * rxx * y1p) / ryy;
    const cyp = (-co * ryy * x1p) / rxx;
    const ccx = cosp * cxp - sinp * cyp + (x0 + x) / 2;
    const ccy = sinp * cxp + cosp * cyp + (y0 + y) / 2;
    const ang = (ux: number, uy: number, vx: number, vy: number) => {
      const dot = ux * vx + uy * vy;
      const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
      let a = Math.acos(Math.max(-1, Math.min(1, dot / len)));
      if (ux * vy - uy * vx < 0) a = -a;
      return a;
    };
    const theta1 = ang(1, 0, (x1p - cxp) / rxx, (y1p - cyp) / ryy);
    let dtheta = ang((x1p - cxp) / rxx, (y1p - cyp) / ryy, (-x1p - cxp) / rxx, (-y1p - cyp) / ryy);
    if (!sf && dtheta > 0) dtheta -= 2 * Math.PI;
    if (sf && dtheta < 0) dtheta += 2 * Math.PI;
    for (let t = 1; t <= 16; t++) {
      const th = theta1 + (dtheta * t) / 16;
      const ex = ccx + rxx * Math.cos(th) * cosp - ryy * Math.sin(th) * sinp;
      const ey = ccy + rxx * Math.cos(th) * sinp + ryy * Math.sin(th) * cosp;
      pts.push([ex, ey]);
    }
    cx = x;
    cy = y;
  };
  while (i < toks.length) {
    const t = toks[i];
    if (/[a-zA-Z]/.test(t)) {
      cmd = t;
      i++;
    }
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? cx : 0;
    const oy = rel ? cy : 0;
    switch (cmd.toUpperCase()) {
      case 'M':
        push(num() + ox, num() + oy);
        sx = cx;
        sy = cy;
        cmd = rel ? 'l' : 'L';
        break;
      case 'L':
        push(num() + ox, num() + oy);
        break;
      case 'H':
        push(num() + ox, cy);
        break;
      case 'V':
        push(cx, num() + oy);
        break;
      case 'C':
        cubic(num() + ox, num() + oy, num() + ox, num() + oy, num() + ox, num() + oy);
        break;
      case 'Q':
        quad(num() + ox, num() + oy, num() + ox, num() + oy);
        break;
      case 'A':
        arc(num(), num(), num(), num(), num(), num() + ox, num() + oy);
        break;
      case 'Z':
        push(sx, sy);
        break;
      default:
        i++; // skip unsupported (S/T)
    }
  }
  return pts;
}

/** Extract a closed 2D outline per drawable subpath (unit coords). Multi-subpath shapes (flower-cell,
 * ring) yield one outline each. Image subpaths are skipped. */
export function outlinesOf(subPaths: SubPath[]): [number, number][][] {
  const out: [number, number][][] = [];
  for (const s of subPaths) {
    if (s.kind === 'polygon' && s.points.length >= 3) out.push(s.points.map(([x, y]) => [x, y]));
    else if (s.kind === 'path') {
      const f = flattenPathD(s.d);
      if (f.length >= 3) out.push(f);
    } else if (s.kind === 'circle') out.push(sampleCircle(s.cx, s.cy, s.r));
  }
  return out;
}

/** Extrude the outline along local Z by height (centered), returning triangle/quad faces. */
function extrude(outline: [number, number][], height: number): Face[] {
  const h = height / 2;
  const n = outline.length;
  const faces: Face[] = [];
  // side walls
  for (let i = 0; i < n; i++) {
    const [x0, y0] = outline[i];
    const [x1, y1] = outline[(i + 1) % n];
    faces.push({
      verts: [
        [x0, y0, -h],
        [x1, y1, -h],
        [x1, y1, h],
        [x0, y0, h],
      ],
    });
  }
  // caps
  faces.push({ verts: outline.map(([x, y]) => [x, y, h] as Vec3) });
  faces.push({ verts: outline.map(([x, y]) => [x, y, -h] as Vec3).reverse() });
  return faces;
}

/** Revolve the outline around the Y axis (radius = |x|), returning quad faces. */
function revolve(outline: [number, number][], steps: number): Face[] {
  const n = outline.length;
  const faces: Face[] = [];
  const ring = (i: number, j: number): Vec3 => {
    const [x, y] = outline[i % n];
    const a = (2 * Math.PI * j) / steps;
    return [x * Math.cos(a), y, x * Math.sin(a)];
  };
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < steps; j++) {
      faces.push({ verts: [ring(i, j), ring(i + 1, j), ring(i + 1, j + 1), ring(i, j + 1)] });
    }
  }
  return faces;
}

function rot3(m: number[][], v: Vec3): Vec3 {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}

function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * f)));
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

const LIGHT: Vec3 = (() => {
  const v: Vec3 = [0.4, -0.6, 0.7];
  const m = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / m, v[1] / m, v[2] / m];
})();

export interface SolidFace {
  key: string;
  transform: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
  subPaths: SubPath[];
  depth: number;
}

/**
 * Build shaded, depth-sorted polygon faces for a 3D solid at a node. `globalRot` is the plane's
 * 3x3 rotation (tilt); vertices are placed at (bx,by,zbase), rotated by it, then perspective-projected.
 */
export function buildSolidFaces(opts: {
  outline: [number, number][];
  revolveOn: boolean;
  thickness: number;
  size: number;
  bx: number;
  by: number;
  zbase: number;
  globalRot: number[][];
  colorHex: string;
  strokeWidth: number;
  fillOn: boolean;
  keyPrefix: string;
  rotate2D?: number; // in-face rotation (radians): node orientation + shape rotate
  state: AppState;
}): SolidFace[] {
  const { outline, revolveOn, thickness, size, bx, by, zbase, globalRot, colorHex, state } = opts;
  const rot = opts.rotate2D ?? 0;
  const ol =
    rot !== 0
      ? outline.map(([x, y]): [number, number] => [x * Math.cos(rot) - y * Math.sin(rot), x * Math.sin(rot) + y * Math.cos(rot)])
      : outline;
  const faces = revolveOn ? revolve(ol, 24) : extrude(ol, Math.max(1, thickness) / Math.max(size, 1e-6));

  const out: SolidFace[] = [];
  faces.forEach((face, fi) => {
    // world = globalRot * ( size*localVertex + (bx,by,zbase) ), then perspective
    const rotated: Vec3[] = face.verts.map((v) => {
      const world: Vec3 = [v[0] * size + bx, v[1] * size + by, v[2] * size + zbase];
      return rot3(globalRot, world);
    });
    // face normal (camera space) for backface cull + lambert shading
    const e1: Vec3 = [rotated[1][0] - rotated[0][0], rotated[1][1] - rotated[0][1], rotated[1][2] - rotated[0][2]];
    const e2: Vec3 = [rotated[2][0] - rotated[0][0], rotated[2][1] - rotated[0][1], rotated[2][2] - rotated[0][2]];
    let nx = e1[1] * e2[2] - e1[2] * e2[1];
    let ny = e1[2] * e2[0] - e1[0] * e2[2];
    let nz = e1[0] * e2[1] - e1[1] * e2[0];
    const nm = Math.hypot(nx, ny, nz) || 1;
    nx /= nm;
    ny /= nm;
    nz /= nm;
    if (nz <= 0) return; // backface cull (normal facing away from camera)
    const lambert = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
    const fill = opts.fillOn ? shade(colorHex, 0.35 + 0.65 * lambert) : 'none';

    // project (perspective) — reuse the same perspective divide as project3D
    const persp = state.perspective > 0 ? state.perspective : 1e9;
    let depth = 0;
    const pts2d: [number, number][] = rotated.map((rv) => {
      const s = persp / Math.max(persp - rv[2], persp * 0.05);
      depth += rv[2];
      return [rv[0] * s, rv[1] * s];
    });
    depth /= rotated.length;

    out.push({
      key: `${opts.keyPrefix}-f${fi}`,
      transform: '',
      fill,
      stroke: opts.fillOn ? fill : colorHex,
      strokeWidth: opts.strokeWidth,
      subPaths: [{ kind: 'polygon', points: pts2d }],
      depth,
    });
  });
  return out;
}
