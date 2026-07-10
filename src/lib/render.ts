// state -> RenderItem[]. Pure, testable; MandalaCanvas.vue just binds this array. See spec §6.

import { buildGrid, buildGridGuide } from './grid';
import { getShape, type SubPath } from './shapes';
import { orientationAngle, applyMirror, rad2deg } from './orient';
import { paletteColor } from './color';
import { buildSolidFaces, outlinesOf } from './solid';
import type { AppState, RingConfig } from './state';

export interface RenderItem {
  key: string;
  ring: number;
  transform: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
  subPaths: SubPath[];
  depth?: number; // projected z (for painter's-order sort in 3D)
}

/** Safety cap on total node count so a pathological state can't lock up the SVG DOM. */
export const MAX_NODES = 20000;

export interface Projected {
  px: number;
  py: number;
  scale: number; // perspective foreshortening factor at this point
  z: number; // rotated depth (larger = nearer the camera)
}

/** True when any 3D transform is active (tilt or per-ring depth). */
export function is3D(state: AppState): boolean {
  return state.tiltX !== 0 || state.tiltY !== 0 || (state.layerDepth ?? 0) !== 0;
}

/** Rotate a point about the origin (Z axis) by `deg`. */
function rotZ(x: number, y: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
}

type Mat3 = number[][];

/** 3x3 rotation Ry(ry)·Rx(rx) (tilt about X then Y), degrees. */
function tiltRot(rxDeg: number, ryDeg: number): Mat3 {
  const rx = (rxDeg * Math.PI) / 180;
  const ry = (ryDeg * Math.PI) / 180;
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  return [
    [cy, sy * sx, sy * cx],
    [0, cx, -sx],
    [-sy, cy * sx, cy * cx],
  ];
}

function mul3(A: Mat3, B: Mat3): Mat3 {
  const R: Mat3 = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) R[i][j] = A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j];
  return R;
}

/** Orthographic screen basis (SVG matrix a,b,c,d) from a 3x3 rotation: projected local X and Y axes. */
function basisFromRot(R: Mat3): string {
  return `matrix(${R[0][0].toFixed(5)},${R[1][0].toFixed(5)},${R[0][1].toFixed(5)},${R[1][1].toFixed(5)},0,0) `;
}

/**
 * Project a 3D point (x, y, z) to 2D: rotate about X (tilt), then Y (tilt/spin), then perspective
 * divide. Returns the projected position and a scale factor (closer = larger). z into the screen.
 */
export function project3D(x: number, y: number, z: number, state: AppState): Projected {
  const rx = (state.tiltX * Math.PI) / 180;
  const ry = (state.tiltY * Math.PI) / 180;
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const y1 = y * cx - z * sx;
  const z1 = y * sx + z * cx;
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const x2 = x * cy + z1 * sy;
  const z2 = -x * sy + z1 * cy;
  const persp = state.perspective > 0 ? state.perspective : 1e9;
  const scale = persp / Math.max(persp - z2, persp * 0.05); // clamp so points near/behind camera don't blow up
  return { px: x2 * scale, py: y1 * scale, scale, z: z2 };
}

/**
 * A single connected polyline threading the grid nodes in generation order (inside -> outside for
 * spiral/fibonacci). Returns an SVG path `d` string, or '' if there are too few nodes.
 */
export function buildConnectPath(state: AppState): string {
  const nodes = buildGrid(state);
  if (nodes.length < 2) return '';
  const capped = nodes.length > MAX_NODES ? nodes.slice(0, MAX_NODES) : nodes;
  const use3D = is3D(state);
  const depth = state.layerDepth ?? 0;
  const viewRot = state.viewRotate ?? 0;
  const pt = (n: (typeof capped)[number]): [number, number] => {
    const [bx, by] = viewRot !== 0 ? rotZ(n.x, n.y, viewRot) : [n.x, n.y];
    if (!use3D) return [bx, by];
    const p = project3D(bx, by, n.ring * depth, state);
    return [p.px, p.py];
  };
  const [x0, y0] = pt(capped[0]);
  let d = `M ${x0.toFixed(2)} ${y0.toFixed(2)}`;
  for (let i = 1; i < capped.length; i++) {
    const [x, y] = pt(capped[i]);
    d += ` L ${x.toFixed(2)} ${y.toFixed(2)}`;
  }
  return d;
}

export interface RenderStats {
  shapes: number; // placed shapes (grid nodes with geometry)
  lines: number; // straight segments (polygon edges, path L/H/V, grid + connect lines)
  arcs: number; // curved elements (circles, path C/S/Q/T/A, grid ring circles)
  points: number; // vertices / anchor points
}

/** Tally geometry counts for the current pattern, reflecting what is actually drawn. */
export function computeStats(state: AppState): RenderStats {
  const items = buildRenderItems(state);
  let lines = 0;
  let arcs = 0;
  let points = 0;

  for (const it of items) {
    for (const sp of it.subPaths) {
      if (sp.kind === 'circle') {
        arcs += 1;
        points += 1;
      } else if (sp.kind === 'polygon') {
        lines += sp.points.length; // closed polygon -> one edge per vertex
        points += sp.points.length;
      } else if (sp.kind === 'image') {
        points += 1;
      } else {
        const d = sp.d;
        const l = (d.match(/[LHV]/gi) || []).length;
        const c = (d.match(/[CSQTA]/gi) || []).length;
        const m = (d.match(/M/gi) || []).length;
        lines += l;
        arcs += c;
        points += l + c + m;
      }
    }
  }

  if (state.showGrid) {
    const g = buildGridGuide(state);
    lines += g.lines.length + g.spokes;
    arcs += g.radii.length;
    points += g.lines.length * 2 + g.radii.length;
  }
  if (state.connectNodes) {
    lines += Math.max(0, buildGrid(state).length - 1);
  }

  return { shapes: items.length, lines, arcs, points };
}

export interface ProjectedGuide {
  paths: string[]; // ring circles projected into path outlines
  lines: { x1: number; y1: number; x2: number; y2: number }[]; // spokes + grid lines projected
}

/** Project the grid overlay (ring circles, spokes, lines) through the 3D transform so it tilts too. */
export function buildGuideProjected(state: AppState): ProjectedGuide {
  const g = buildGridGuide(state);
  const depth = state.layerDepth ?? 0;
  const vr = state.viewRotate ?? 0;
  const paths: string[] = [];
  const lines: ProjectedGuide['lines'] = [];
  const proj = (x: number, y: number, z: number) => {
    const [bx, by] = vr !== 0 ? rotZ(x, y, vr) : [x, y];
    return project3D(bx, by, z, state);
  };

  g.radii.forEach((r, i) => {
    const z = i * depth;
    const steps = 64;
    let d = '';
    for (let s = 0; s <= steps; s++) {
      const a = (2 * Math.PI * s) / steps;
      const p = proj(r * Math.cos(a), r * Math.sin(a), z);
      d += (s === 0 ? 'M ' : ' L ') + `${p.px.toFixed(2)} ${p.py.toFixed(2)}`;
    }
    paths.push(d + ' Z');
  });
  for (let k = 0; k < g.spokes; k++) {
    const a = (2 * Math.PI * k) / g.spokes;
    const p0 = proj(0, 0, 0);
    const p1 = proj(g.outer * Math.cos(a), g.outer * Math.sin(a), 0);
    lines.push({ x1: p0.px, y1: p0.py, x2: p1.px, y2: p1.py });
  }
  for (const l of g.lines) {
    const a = proj(l.x1, l.y1, 0);
    const b = proj(l.x2, l.y2, 0);
    lines.push({ x1: a.px, y1: a.py, x2: b.px, y2: b.py });
  }
  return { paths, lines };
}

/**
 * Project the clip outline through viewRotate + tilt (at z=0) so the clip mask moves with the
 * pattern instead of being a fixed screen-space window. Returns an SVG path `d`, or null when the
 * clip should stay static (no 3D, or svg clip which we can't sample without the DOM).
 */
export function buildClipProjected(state: AppState): string | null {
  if (!state.clipRadius || state.clipRadius <= 0) return null;
  if (!is3D(state) && (state.viewRotate ?? 0) === 0) return null;
  if (state.clipShape === 'svg') return null; // svg clip stays static (can't sample its path here)

  const r = state.clipRadius;
  const vr = state.viewRotate ?? 0;
  const pts: [number, number][] = [];
  if (state.clipShape === 'square') {
    const corners: [number, number][] = [
      [-r, -r],
      [r, -r],
      [r, r],
      [-r, r],
    ];
    for (let e = 0; e < 4; e++) {
      const [ax, ay] = corners[e];
      const [bx, by] = corners[(e + 1) % 4];
      for (let s = 0; s < 12; s++) pts.push([ax + ((bx - ax) * s) / 12, ay + ((by - ay) * s) / 12]);
    }
  } else if (state.clipShape === 'star') {
    const p = Math.max(3, Math.round(state.clipStarPoints ?? 6));
    const n = p * 2;
    for (let i = 0; i < n; i++) {
      const rad = i % 2 === 0 ? r : r * 0.5;
      const a = (2 * Math.PI * i) / n - Math.PI / 2;
      pts.push([rad * Math.cos(a), rad * Math.sin(a)]);
    }
  } else {
    for (let s = 0; s < 96; s++) {
      const a = (2 * Math.PI * s) / 96;
      pts.push([r * Math.cos(a), r * Math.sin(a)]);
    }
  }

  let d = '';
  pts.forEach(([x, y], i) => {
    const [bx, by] = vr !== 0 ? rotZ(x, y, vr) : [x, y];
    const pp = is3D(state) ? project3D(bx, by, 0, state) : { px: bx, py: by };
    d += (i === 0 ? 'M ' : ' L ') + `${pp.px.toFixed(2)} ${pp.py.toFixed(2)}`;
  });
  return d + ' Z';
}

export function buildRenderItems(state: AppState): RenderItem[] {
  const nodes = buildGrid(state);
  const items: RenderItem[] = [];
  const use3D = is3D(state);
  const depth = state.layerDepth ?? 0;
  const viewRot = state.viewRotate ?? 0;
  const globalRot = tiltRot(state.tiltX, state.tiltY); // shared plane orientation for flat shapes

  for (const node of nodes.length > MAX_NODES ? nodes.slice(0, MAX_NODES) : nodes) {
    const ringCfg: RingConfig | undefined = state.ringConfigs[node.ring] ?? state.ringConfigs[0];
    if (!ringCfg) continue;

    const shape = getShape(ringCfg.shape);
    const params = { ...shape.defaults, ...ringCfg.shapeParams };
    const subPaths = shape.build(params);
    if (subPaths.length === 0) continue; // 'none' shape -> empty layer, draw nothing

    let angle = orientationAngle(node, ringCfg);
    if (state.mirror) {
      angle = applyMirror(node.theta, angle, Math.max(1, Math.round(state.symmetry)));
    }
    // the whole plane rotates by viewRotate, so shape orientation must follow it too
    angle += (viewRot * Math.PI) / 180;

    // 'single' layers are one centered shape sized to the ring radius (a concentric circle)
    const size =
      ringCfg.countMode === 'single' ? node.radius : ringCfg.size * Math.pow(ringCfg.sizeScale, node.ring);
    const color = paletteColor(state.palette, node.ring, state.rings, ringCfg.hueShift);

    // global in-plane rotation of the whole pattern, before any 3D projection
    const [bx, by] = viewRot !== 0 ? rotZ(node.x, node.y, viewRot) : [node.x, node.y];

    const mode3D = ringCfg.orient3D && ringCfg.orient3D !== 'inherit' ? ringCfg.orient3D : state.shape3D;
    const flat = use3D && mode3D !== 'billboard';
    const etxBase = ringCfg.elementTiltX ?? 0;
    const etyBase = ringCfg.elementTiltY ?? 0;

    const solidMode = use3D && (ringCfg.rotate360 || (ringCfg.thickness ?? 0) > 0);
    const outlines = solidMode ? outlinesOf(subPaths) : [];

    // shape self-rotation; with rotate360 (no solid outline) it folds into a 3D X flip
    const sr = (ringCfg.shapeRotate ?? 0) + (ringCfg.shapeSpinSpeed ?? 0) * (state.animTime ?? 0);
    const etx = etxBase + (ringCfg.rotate360 && outlines.length === 0 ? sr : 0);
    const ety = etyBase;
    const hasElem = etx !== 0 || ety !== 0;
    let basis = '';
    if (flat && hasElem) basis = basisFromRot(mul3(globalRot, tiltRot(etx, ety)));
    else if (flat) basis = basisFromRot(globalRot);
    else if (hasElem) basis = basisFromRot(tiltRot(etx, ety));
    const shapeRot = !(ringCfg.rotate360 && outlines.length === 0) && sr !== 0 ? `rotate(${sr.toFixed(3)}) ` : '';

    // repeat the shape stacked along Z (copies + distance)
    const copies = use3D ? Math.max(1, Math.round(ringCfg.copies ?? 1)) : 1;
    const copyDist = ringCfg.copyDistance ?? 0;

    for (let ci = 0; ci < copies; ci++) {
      const zbase = node.ring * depth + (use3D ? ci * copyDist : 0);

      if (solidMode && outlines.length) {
        const rotEff = flat ? mul3(globalRot, tiltRot(etxBase, etyBase)) : tiltRot(etxBase, etyBase);
        outlines.forEach((ol, oi) => {
          const faces = buildSolidFaces({
            outline: ol,
            revolveOn: !!ringCfg.rotate360,
            thickness: ringCfg.thickness ?? 0,
            size,
            bx,
            by,
            zbase,
            globalRot: rotEff,
            colorHex: color,
            strokeWidth: state.strokeWidth,
            fillOn: ringCfg.fill,
            keyPrefix: `${node.ring}-${node.j}-${ci}-${oi}`,
            rotate2D: angle + (sr * Math.PI) / 180,
            state,
          });
          for (const f of faces) items.push({ ...f, ring: node.ring });
        });
        continue;
      }

      let tx = bx;
      let ty = by;
      let effSize = size;
      let depthKey: number | undefined;
      if (use3D) {
        const p = project3D(bx, by, zbase, state);
        tx = p.px;
        ty = p.py;
        effSize = size * p.scale;
        depthKey = p.z;
      }
      const mx = ringCfg.mirrorX ? -effSize : effSize;
      const my = ringCfg.mirrorY ? -effSize : effSize;
      const transform =
        `translate(${tx.toFixed(3)},${ty.toFixed(3)}) ` +
        basis +
        `rotate(${rad2deg(angle).toFixed(3)}) ` +
        shapeRot +
        `scale(${mx.toFixed(4)},${my.toFixed(4)})`;

      items.push({
        key: `${node.ring}-${node.j}-${ci}`,
        ring: node.ring,
        transform,
        fill: ringCfg.fill ? color : 'none',
        stroke: ringCfg.stroke ? color : 'none',
        strokeWidth: state.strokeWidth,
        subPaths,
        depth: depthKey,
      });
    }
  }

  // painter's order in 3D: draw far (smaller z) first so nearer rings overlay
  if (use3D) items.sort((a, b) => (a.depth ?? 0) - (b.depth ?? 0));

  return items;
}
