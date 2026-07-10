// Import an uploaded SVG file into a custom node shape. Every drawable element is flattened into
// one path `d`, then normalized (centered + scaled) to unit local coordinates so it drops into the
// shape registry alongside circle/star/etc and places at grid nodes. Browser-only (uses getBBox).

import type { ShapeDef, SubPath } from './shapes';
import { registerShape } from './shapes';

function num(el: Element, attr: string, fallback = 0): number {
  const v = parseFloat(el.getAttribute(attr) ?? '');
  return Number.isFinite(v) ? v : fallback;
}

function ellipseToPath(cx: number, cy: number, rx: number, ry: number): string {
  // two arcs form a full ellipse
  return `M ${cx - rx},${cy} a ${rx},${ry} 0 1 0 ${2 * rx},0 a ${rx},${ry} 0 1 0 ${-2 * rx},0 Z`;
}

/** Flatten all supported SVG primitives in a document into a single path `d` string. */
function flattenToPath(doc: Document): string {
  const parts: string[] = [];
  doc.querySelectorAll('path').forEach((el) => {
    const d = el.getAttribute('d');
    if (d) parts.push(d);
  });
  doc.querySelectorAll('line').forEach((el) => {
    parts.push(`M ${num(el, 'x1')},${num(el, 'y1')} L ${num(el, 'x2')},${num(el, 'y2')}`);
  });
  doc.querySelectorAll('polyline, polygon').forEach((el) => {
    const pts = (el.getAttribute('points') ?? '').trim();
    if (!pts) return;
    const coords = pts.split(/[\s,]+/);
    let d = '';
    for (let i = 0; i + 1 < coords.length; i += 2) {
      d += i === 0 ? `M ${coords[i]},${coords[i + 1]} ` : `L ${coords[i]},${coords[i + 1]} `;
    }
    if (el.tagName.toLowerCase() === 'polygon') d += 'Z';
    parts.push(d.trim());
  });
  doc.querySelectorAll('rect').forEach((el) => {
    const x = num(el, 'x');
    const y = num(el, 'y');
    const w = num(el, 'width');
    const h = num(el, 'height');
    parts.push(`M ${x},${y} L ${x + w},${y} L ${x + w},${y + h} L ${x},${y + h} Z`);
  });
  doc.querySelectorAll('circle').forEach((el) => {
    const r = num(el, 'r');
    parts.push(ellipseToPath(num(el, 'cx'), num(el, 'cy'), r, r));
  });
  doc.querySelectorAll('ellipse').forEach((el) => {
    parts.push(ellipseToPath(num(el, 'cx'), num(el, 'cy'), num(el, 'rx'), num(el, 'ry')));
  });
  return parts.join(' ');
}

/** Measure a path's bounding box by briefly attaching it to an off-screen SVG. */
function measure(d: string): { x: number; y: number; w: number; h: number } | null {
  if (typeof document === 'undefined') return null;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('style', 'position:absolute;width:0;height:0;visibility:hidden');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', d);
  svg.appendChild(path);
  document.body.appendChild(svg);
  let box: { x: number; y: number; w: number; h: number } | null = null;
  try {
    const b = path.getBBox();
    if (b.width > 0 || b.height > 0) box = { x: b.x, y: b.y, w: b.width, h: b.height };
  } catch {
    box = null;
  }
  document.body.removeChild(svg);
  return box;
}

/**
 * Register a raster image (PNG/JPG data URL) as a node shape, sized to unit with aspect preserved
 * (the larger dimension spans ~2). Returns the shape def. Browser-only (uses Image to read size).
 */
/** Knock out an image's background: pixels near the corner (background) color -> transparent. */
function removeBackground(img: HTMLImageElement, tolerance: number): string {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d');
  if (!ctx) return img.src;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  const d = data.data;
  // background = average of the 4 corners
  const corners = [0, (c.width - 1) * 4, (c.height - 1) * c.width * 4, (c.width * c.height - 1) * 4];
  let br = 0;
  let bg = 0;
  let bb = 0;
  for (const p of corners) {
    br += d[p];
    bg += d[p + 1];
    bb += d[p + 2];
  }
  br /= 4;
  bg /= 4;
  bb /= 4;
  const thr = tolerance * 441; // max rgb distance ~441
  for (let i = 0; i < d.length; i += 4) {
    const dist = Math.hypot(d[i] - br, d[i + 1] - bg, d[i + 2] - bb);
    if (dist <= thr) d[i + 3] = 0;
  }
  ctx.putImageData(data, 0, 0);
  return c.toDataURL('image/png');
}

export function importImageShape(
  dataUrl: string,
  id: string,
  label: string,
  opts: { removeBg?: boolean; tolerance?: number } = {},
): Promise<ShapeDef> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const href = opts.removeBg ? removeBackground(img, opts.tolerance ?? 0.15) : dataUrl;
      const ar = img.naturalWidth / Math.max(1, img.naturalHeight);
      const w = ar >= 1 ? 2 : 2 * ar;
      const h = ar >= 1 ? 2 / ar : 2;
      const subPaths: SubPath[] = [{ kind: 'image', href, x: -w / 2, y: -h / 2, w, h }];
      const shape: ShapeDef = { id, label, defaults: {}, build: () => subPaths };
      registerShape(shape);
      resolve(shape);
    };
    img.onerror = () => reject(new Error('Could not load image.'));
    img.src = dataUrl;
  });
}

export interface LineResult {
  ok: boolean;
  points?: [number, number][];
  error?: string;
}

/**
 * Sample `count` points evenly along an uploaded SVG line/path, normalized so the larger extent
 * spans ~1 unit centered on the origin. Feeds the 'svgpath' grid (shapes distribute along the line).
 * Browser-only (uses getTotalLength/getPointAtLength).
 */
export function importSvgLine(svgText: string, count: number): LineResult {
  if (typeof document === 'undefined') return { ok: false, error: 'No DOM available.' };
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  if (doc.querySelector('parsererror')) return { ok: false, error: 'Invalid SVG file.' };

  const d = flattenToPath(doc);
  if (!d.trim()) return { ok: false, error: 'No line/path found in the SVG.' };

  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('style', 'position:absolute;width:0;height:0;visibility:hidden');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', d);
  svg.appendChild(path);
  document.body.appendChild(svg);

  let points: [number, number][] = [];
  try {
    const len = path.getTotalLength();
    const n = Math.max(2, Math.round(count));
    const raw: [number, number][] = [];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      const pt = path.getPointAtLength((len * i) / (n - 1));
      raw.push([pt.x, pt.y]);
      minX = Math.min(minX, pt.x);
      minY = Math.min(minY, pt.y);
      maxX = Math.max(maxX, pt.x);
      maxY = Math.max(maxY, pt.y);
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const s = 1 / Math.max(maxX - minX, maxY - minY, 1e-6);
    points = raw.map(([x, y]) => [(x - cx) * s, (y - cy) * s]);
  } catch {
    document.body.removeChild(svg);
    return { ok: false, error: 'Could not sample the line.' };
  }
  document.body.removeChild(svg);
  return { ok: true, points };
}

export interface ImportResult {
  ok: boolean;
  shape?: ShapeDef;
  error?: string;
}

/**
 * Parse SVG text, build a normalized custom shape, register it, and return it. The shape spans
 * roughly a unit circle (max extent ~2) centered on the origin so ring `size` scales it like any
 * built-in shape.
 */
/** Parse an SVG file into a single path `d` normalized to unit coords (span ~2, centered). */
export function normalizeSvgToUnitPath(svgText: string): { d: string; transform: string } | null {
  const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  if (doc.querySelector('parsererror')) return null;
  const d = flattenToPath(doc);
  if (!d.trim()) return null;
  const box = measure(d);
  if (!box) return null;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const s = 2 / Math.max(box.w, box.h, 1e-6); // fit the larger extent into ~2 units (radius ~1)
  const transform = `scale(${s.toFixed(6)}) translate(${(-cx).toFixed(4)},${(-cy).toFixed(4)})`;
  return { d, transform };
}

export function importSvgShape(svgText: string, id: string, label: string): ImportResult {
  const norm = normalizeSvgToUnitPath(svgText);
  if (!norm) return { ok: false, error: 'No drawable shapes found in the SVG.' };
  const { d, transform } = norm;

  const subPaths: SubPath[] = [{ kind: 'path', d, transform }];
  const shape: ShapeDef = {
    id,
    label,
    defaults: {},
    build: () => subPaths,
  };
  registerShape(shape);
  return { ok: true, shape };
}
