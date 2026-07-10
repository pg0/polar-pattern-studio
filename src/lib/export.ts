// SVG + PNG export from the live <svg> element. See spec §8. DOM-only, not unit-tested.

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Clone for export: ensure xmlns and drop the grid overlay (a viewing aid, never exported). */
function cloneForExport(svgEl: SVGSVGElement): SVGSVGElement {
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  if (!clone.getAttribute('xmlns')) clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.querySelectorAll('.grid-overlay').forEach((n) => n.remove());
  // strip the live grain preview (PNG applies real per-pixel grain; SVG stays clean)
  clone.querySelectorAll('.grain-overlay').forEach((n) => n.remove());
  const gf = clone.querySelector('#pps-grain');
  if (gf?.parentElement && gf.parentElement.children.length === 1) gf.parentElement.remove();
  else gf?.remove();
  // strip the live LUT preview filter (export applies the real LUT to pixels instead)
  clone.querySelectorAll('[filter="url(#pps-lut)"]').forEach((n) => n.removeAttribute('filter'));
  const lf = clone.querySelector('#pps-lut');
  if (lf?.parentElement && lf.parentElement.children.length === 1) lf.parentElement.remove();
  else lf?.remove();
  return clone;
}

function serialize(svgEl: SVGSVGElement): string {
  return new XMLSerializer().serializeToString(cloneForExport(svgEl));
}

/** Measure a clone's content bbox by briefly attaching it off-screen. */
function measureClone(clone: SVGSVGElement): { x: number; y: number; w: number; h: number } | null {
  if (typeof document === 'undefined') return null;
  const prevStyle = clone.getAttribute('style');
  clone.setAttribute('style', 'position:absolute;width:0;height:0;visibility:hidden');
  document.body.appendChild(clone);
  const box = contentBBox(clone);
  document.body.removeChild(clone);
  if (prevStyle === null) clone.removeAttribute('style');
  else clone.setAttribute('style', prevStyle);
  return box;
}

/** Bounding box of the content group in the svg's viewBox coordinates, or null if unavailable. */
function contentBBox(svgEl: SVGSVGElement): { x: number; y: number; w: number; h: number } | null {
  const group = svgEl.querySelector('g');
  if (!group) return null;
  try {
    const b = (group as SVGGraphicsElement).getBBox();
    if (b.width <= 0 && b.height <= 0) return null;
    // map the local bbox through the group's own transform into root (viewBox) coordinates
    const m = (group as SVGGraphicsElement).transform.baseVal.consolidate()?.matrix;
    const corners = [
      [b.x, b.y],
      [b.x + b.width, b.y],
      [b.x, b.y + b.height],
      [b.x + b.width, b.y + b.height],
    ];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [px, py] of corners) {
      const x = m ? m.a * px + m.c * py + m.e : px;
      const y = m ? m.b * px + m.d * py + m.f : py;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  } catch {
    return null;
  }
}

export type ExportCrop = 'shape' | 'view';

export interface SvgOptions {
  crop?: ExportCrop;
  filename?: string;
}

/**
 * Export SVG. crop='shape' (default): cropped tight to the shapes, transparent background (pan/zoom
 * don't affect it). crop='view': exports exactly the visible framed viewport, so Pan X/Y and Zoom
 * cut the output, background included.
 */
export function exportSVG(svgEl: SVGSVGElement, opts: SvgOptions = {}): void {
  const crop = opts.crop ?? 'shape';
  const filename = opts.filename ?? 'polar-pattern.svg';

  const clone = cloneForExport(svgEl);

  if (crop === 'shape') {
    // drop the background rect (first top-level <rect>) -> transparent, then crop to content
    const bg = clone.querySelector(':scope > rect');
    if (bg) bg.remove();

    const box = measureClone(clone); // measured with overlay already stripped -> tight to shapes
    if (box) {
      const pad = Math.max(box.w, box.h) * 0.02 + 1; // small margin so strokes aren't clipped
      const x = box.x - pad;
      const y = box.y - pad;
      const w = box.w + pad * 2;
      const h = box.h + pad * 2;
      clone.setAttribute('viewBox', `${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`);
      clone.setAttribute('width', w.toFixed(2));
      clone.setAttribute('height', h.toFixed(2));
      clone.removeAttribute('preserveAspectRatio');
    }
  }
  // crop === 'view': leave the clone as-is -> the fixed viewBox + pan/zoom transform + background,
  // i.e. exactly the framed viewport on screen.

  const svgStr = new XMLSerializer().serializeToString(clone);
  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  downloadBlob(blob, filename);
}

import type { Lut3D } from './lut';
import { applyLut } from './lut';

export interface PngOptions {
  scale?: 1 | 2 | 4;
  filename?: string;
  grain?: number; // 0..1 film-grain amount
  luts?: { lut: Lut3D; strength: number }[]; // 3D LUTs applied in sequence to the final pixels
  format?: 'png' | 'jpeg'; // output format (jpeg is opaque)
  quality?: number; // jpeg quality 0..1
  background?: string; // opaque fill for jpeg (no alpha)
}

/** Add monochrome film grain to a canvas in place. */
function applyGrain(ctx: CanvasRenderingContext2D, w: number, h: number, amount: number): void {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const amt = amount * 255 * 0.18; // peak noise amplitude
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue; // skip fully transparent pixels
    const n = (Math.random() - 0.5) * amt;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

export async function exportPNG(svgEl: SVGSVGElement, opts: PngOptions = {}): Promise<void> {
  const scale = opts.scale ?? 2;
  const format = opts.format ?? 'png';
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const filename = opts.filename ?? (format === 'jpeg' ? 'polar-pattern.jpg' : 'polar-pattern.png');
  const grain = opts.grain ?? 0;

  const viewBox = svgEl.viewBox.baseVal;
  const width = Math.round((viewBox?.width || svgEl.clientWidth || 1000) * scale);
  const height = Math.round((viewBox?.height || svgEl.clientHeight || 1000) * scale);

  const svgStr = serialize(svgEl);
  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Failed to rasterize SVG for PNG export'));
      img.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    if (format === 'jpeg') {
      // jpeg has no alpha -> paint an opaque background first
      ctx.fillStyle = opts.background || '#ffffff';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(img, 0, 0, width, height);
    const activeLuts = (opts.luts ?? []).filter((l) => l.lut && l.strength > 0);
    if (activeLuts.length) {
      const data = ctx.getImageData(0, 0, width, height);
      for (const { lut, strength } of activeLuts) applyLut(data, lut, strength);
      ctx.putImageData(data, 0, 0);
    }
    if (grain > 0) applyGrain(ctx, width, height, grain);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, opts.quality));
    if (!blob) throw new Error('Raster export failed');
    downloadBlob(blob, filename);
  } finally {
    URL.revokeObjectURL(url);
  }
}
