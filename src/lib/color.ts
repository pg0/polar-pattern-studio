// HSLuv-based palette sampling. See spec §5.

import { Hsluv } from 'hsluv';
import type { PaletteState } from './state';

function normalizeHue(hue: number): number {
  return ((hue % 360) + 360) % 360;
}

export function hsluvToHex(h: number, s: number, l: number): string {
  const conv = new Hsluv();
  conv.hsluv_h = normalizeHue(h);
  conv.hsluv_s = Math.min(100, Math.max(0, s));
  conv.hsluv_l = Math.min(100, Math.max(0, l));
  conv.hsluvToHex();
  return conv.hex;
}

/**
 * Ring color = palette sampled by ring index (0-based) across `ringCount` rings, plus the
 * ring's own hueShift. `contrast` spreads lightness from dark to light across the ring
 * sequence; `reverse` flips the direction.
 */
export function paletteColor(palette: PaletteState, ringIndex: number, ringCount: number, hueShift = 0): string {
  const t = ringCount > 1 ? ringIndex / (ringCount - 1) : 0;
  const hue = normalizeHue(palette.hue + palette.hueRange * t + hueShift);
  const spread = palette.contrast / 2;
  const dir = palette.reverse ? -1 : 1;
  const lightness = Math.min(95, Math.max(5, 50 + dir * spread * (t * 2 - 1)));
  return hsluvToHex(hue, palette.sat, lightness);
}
