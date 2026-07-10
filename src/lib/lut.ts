// 3D LUT (.cube) parsing + application, for grading the PNG export. Trilinear interpolation.

export interface Lut3D {
  size: number;
  data: Float32Array; // size^3 * 3, red varies fastest (standard .cube order)
}

/** Parse an Adobe .cube 3D LUT. Returns null if it isn't a usable 3D LUT. */
export function parseCube(text: string): Lut3D | null {
  let size = 0;
  const vals: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const t = raw.trim();
    if (!t || t.startsWith('#')) continue;
    if (/^LUT_3D_SIZE/i.test(t)) {
      size = parseInt(t.split(/\s+/)[1], 10);
      continue;
    }
    if (/^LUT_1D_SIZE/i.test(t)) return null; // 1D LUTs not supported
    if (/^[-\d.]/.test(t)) {
      const p = t.split(/\s+/).map(Number);
      if (p.length >= 3 && p.every((n) => Number.isFinite(n))) vals.push(p[0], p[1], p[2]);
    }
    // TITLE / DOMAIN_MIN / DOMAIN_MAX ignored
  }
  if (!size || vals.length !== size * size * size * 3) return null;
  return { size, data: Float32Array.from(vals) };
}

/** Trilinearly sample the LUT at normalized rgb (0..1), returning rgb 0..1. */
export function sampleTrilinear(lut: Lut3D, rn: number, gn: number, bn: number): [number, number, number] {
  const N = lut.size - 1;
  const rf = Math.max(0, Math.min(1, rn)) * N;
  const gf = Math.max(0, Math.min(1, gn)) * N;
  const bf = Math.max(0, Math.min(1, bn)) * N;
  const r0 = Math.floor(rf);
  const g0 = Math.floor(gf);
  const b0 = Math.floor(bf);
  const r1 = Math.min(N, r0 + 1);
  const g1 = Math.min(N, g0 + 1);
  const b1 = Math.min(N, b0 + 1);
  const dr = rf - r0;
  const dg = gf - g0;
  const db = bf - b0;
  const c: number[] = [0, 0, 0];
  const t: number[] = [0, 0, 0];
  const c000: number[] = [0, 0, 0];
  const c100: number[] = [0, 0, 0];
  const c010: number[] = [0, 0, 0];
  const c110: number[] = [0, 0, 0];
  const c001: number[] = [0, 0, 0];
  const c101: number[] = [0, 0, 0];
  const c011: number[] = [0, 0, 0];
  const c111: number[] = [0, 0, 0];
  sample(lut, r0, g0, b0, c000);
  sample(lut, r1, g0, b0, c100);
  sample(lut, r0, g1, b0, c010);
  sample(lut, r1, g1, b0, c110);
  sample(lut, r0, g0, b1, c001);
  sample(lut, r1, g0, b1, c101);
  sample(lut, r0, g1, b1, c011);
  sample(lut, r1, g1, b1, c111);
  for (let k = 0; k < 3; k++) {
    const x00 = c000[k] + (c100[k] - c000[k]) * dr;
    const x10 = c010[k] + (c110[k] - c010[k]) * dr;
    const x01 = c001[k] + (c101[k] - c001[k]) * dr;
    const x11 = c011[k] + (c111[k] - c011[k]) * dr;
    const y0 = x00 + (x10 - x00) * dg;
    const y1 = x01 + (x11 - x01) * dg;
    c[k] = y0 + (y1 - y0) * db;
    t[k] = 0;
  }
  return [c[0], c[1], c[2]];
}

/** Approximate the LUT as three 1D transfer tables (neutral-axis response), for a live SVG
 * feComponentTransfer preview. Blended toward identity by `strength`. */
export function lutToTransfer(lut: Lut3D, strength = 1, n = 33): { r: string; g: string; b: string } {
  const s = Math.max(0, Math.min(1, strength));
  const r: number[] = [];
  const g: number[] = [];
  const b: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const [rr, gg, bb] = sampleTrilinear(lut, t, t, t);
    r.push(t + (rr - t) * s);
    g.push(t + (gg - t) * s);
    b.push(t + (bb - t) * s);
  }
  const fmt = (a: number[]) => a.map((v) => v.toFixed(4)).join(' ');
  return { r: fmt(r), g: fmt(g), b: fmt(b) };
}

/** Chain multiple LUTs (each with strength) into transfer tables sampled along the neutral axis. */
export function lutsToTransfer(
  luts: { lut: Lut3D; strength: number }[],
  n = 33,
): { r: string; g: string; b: string } | null {
  const active = luts.filter((l) => l.lut);
  if (!active.length) return null;
  const r: number[] = [];
  const g: number[] = [];
  const b: number[] = [];
  for (let i = 0; i < n; i++) {
    let rr = i / (n - 1);
    let gg = rr;
    let bb = rr;
    for (const { lut, strength } of active) {
      const s = Math.max(0, Math.min(1, strength));
      const [or, og, ob] = sampleTrilinear(lut, rr, gg, bb);
      rr = rr + (or - rr) * s;
      gg = gg + (og - gg) * s;
      bb = bb + (ob - bb) * s;
    }
    r.push(rr);
    g.push(gg);
    b.push(bb);
  }
  const fmt = (a: number[]) => a.map((v) => v.toFixed(4)).join(' ');
  return { r: fmt(r), g: fmt(g), b: fmt(b) };
}

function sample(lut: Lut3D, r: number, g: number, b: number, out: number[]): void {
  const i = (r + g * lut.size + b * lut.size * lut.size) * 3;
  out[0] = lut.data[i];
  out[1] = lut.data[i + 1];
  out[2] = lut.data[i + 2];
}

/** Apply a 3D LUT to canvas image data in place, trilinearly interpolated. `strength` 0..1 blends
 * between the original and graded pixels. */
export function applyLut(img: ImageData, lut: Lut3D, strength = 1): void {
  const d = img.data;
  const N = lut.size - 1;
  const s = Math.max(0, Math.min(1, strength));
  const c000: number[] = [0, 0, 0];
  const c100: number[] = [0, 0, 0];
  const c010: number[] = [0, 0, 0];
  const c110: number[] = [0, 0, 0];
  const c001: number[] = [0, 0, 0];
  const c101: number[] = [0, 0, 0];
  const c011: number[] = [0, 0, 0];
  const c111: number[] = [0, 0, 0];
  for (let p = 0; p < d.length; p += 4) {
    if (d[p + 3] === 0) continue;
    const rf = (d[p] / 255) * N;
    const gf = (d[p + 1] / 255) * N;
    const bf = (d[p + 2] / 255) * N;
    const r0 = Math.floor(rf);
    const g0 = Math.floor(gf);
    const b0 = Math.floor(bf);
    const r1 = Math.min(N, r0 + 1);
    const g1 = Math.min(N, g0 + 1);
    const b1 = Math.min(N, b0 + 1);
    const dr = rf - r0;
    const dg = gf - g0;
    const db = bf - b0;
    sample(lut, r0, g0, b0, c000);
    sample(lut, r1, g0, b0, c100);
    sample(lut, r0, g1, b0, c010);
    sample(lut, r1, g1, b0, c110);
    sample(lut, r0, g0, b1, c001);
    sample(lut, r1, g0, b1, c101);
    sample(lut, r0, g1, b1, c011);
    sample(lut, r1, g1, b1, c111);
    for (let k = 0; k < 3; k++) {
      const x00 = c000[k] + (c100[k] - c000[k]) * dr;
      const x10 = c010[k] + (c110[k] - c010[k]) * dr;
      const x01 = c001[k] + (c101[k] - c001[k]) * dr;
      const x11 = c011[k] + (c111[k] - c011[k]) * dr;
      const y0 = x00 + (x10 - x00) * dg;
      const y1 = x01 + (x11 - x01) * dg;
      const graded = (y0 + (y1 - y0) * db) * 255;
      const orig = d[p + k];
      d[p + k] = Math.max(0, Math.min(255, Math.round(orig + (graded - orig) * s)));
    }
  }
}
