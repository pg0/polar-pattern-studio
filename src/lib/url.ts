// Compact state <-> query string codec + debounced history sync. See spec §7.

import { defaultRingConfig, defaultState, type AppState, type CountMode, type OrientMode, type RingConfig, type RingSpacing } from './state';

const SPACING_CODE: Record<RingSpacing, string> = { linear: 'l', golden: 'g', log: 'o', 'equal-area': 'e' };
const SPACING_FROM_CODE: Record<string, RingSpacing> = { l: 'linear', g: 'golden', o: 'log', e: 'equal-area' };

const ORIENT_CODE: Record<OrientMode, string> = { radial: 'r', tangential: 't', fixed: 'f', spin: 's', grid: 'd' };
const ORIENT_FROM_CODE: Record<string, OrientMode> = { r: 'radial', t: 'tangential', f: 'fixed', s: 'spin', d: 'grid' };

const COUNTMODE_CODE: Record<CountMode, string> = { constant: 'c', even: 'v', single: 's' };
const COUNTMODE_FROM_CODE: Record<string, CountMode> = { c: 'constant', v: 'even', s: 'single' };

function round(n: number, decimals = 3): number {
  const f = Math.pow(10, decimals);
  return Math.round(n * f) / f;
}

function packRingConfig(cfg: RingConfig): string {
  const params = Object.entries(cfg.shapeParams)
    .map(([k, v]) => `${k}:${round(v, 4)}`)
    .join(';');
  return [
    cfg.shape,
    ORIENT_CODE[cfg.orient],
    round(cfg.orientOffset, 2),
    round(cfg.twist, 3),
    round(cfg.size, 3),
    round(cfg.sizeScale, 4),
    round(cfg.countDensity, 3),
    COUNTMODE_CODE[cfg.countMode],
    round(cfg.ringRotation, 2),
    cfg.fill ? 1 : 0,
    cfg.stroke ? 1 : 0,
    round(cfg.hueShift, 2),
    { inherit: 'i', flat: 'f', billboard: 'b' }[cfg.orient3D] ?? 'i',
    round(cfg.spinSpeed, 2),
    round(cfg.elementTiltX, 2),
    round(cfg.elementTiltY, 2),
    cfg.mirrorX ? 1 : 0,
    cfg.mirrorY ? 1 : 0,
    round(cfg.shapeRotate, 2),
    round(cfg.shapeSpinSpeed, 2),
    round(cfg.thickness, 2),
    cfg.rotate360 ? 1 : 0,
    Math.round(cfg.copies),
    round(cfg.copyDistance, 2),
    params,
  ].join(',');
}

function unpackRingConfig(packed: string): RingConfig {
  const parts = packed.split(',');
  const [shape, orientCode, orientOffset, twist, size, sizeScale, countDensity, countModeCode, ringRotation, fill, stroke, hueShift, orient3DCode, spinSpeed, elementTiltX, elementTiltY, mirrorX, mirrorY, shapeRotate, shapeSpinSpeed, thickness, rotate360, copies, copyDistance, params] =
    parts;
  const shapeParams: Record<string, number> = {};
  if (params) {
    for (const entry of params.split(';')) {
      if (!entry) continue;
      const [k, v] = entry.split(':');
      if (k) shapeParams[k] = Number(v);
    }
  }
  return defaultRingConfig({
    shape: shape || 'circle',
    orient: ORIENT_FROM_CODE[orientCode] ?? 'radial',
    orientOffset: Number(orientOffset) || 0,
    twist: Number(twist) || 0,
    size: Number(size) || 18,
    sizeScale: sizeScale !== undefined ? Number(sizeScale) : 1,
    countDensity: Number(countDensity) || 1,
    countMode: COUNTMODE_FROM_CODE[countModeCode] ?? 'constant',
    ringRotation: Number(ringRotation) || 0,
    fill: fill === '1',
    stroke: stroke === '1',
    hueShift: Number(hueShift) || 0,
    orient3D: ({ i: 'inherit', f: 'flat', b: 'billboard' } as const)[orient3DCode ?? 'i'] ?? 'inherit',
    spinSpeed: Number(spinSpeed) || 0,
    elementTiltX: Number(elementTiltX) || 0,
    elementTiltY: Number(elementTiltY) || 0,
    mirrorX: mirrorX === '1',
    mirrorY: mirrorY === '1',
    shapeRotate: Number(shapeRotate) || 0,
    shapeSpinSpeed: Number(shapeSpinSpeed) || 0,
    thickness: Number(thickness) || 0,
    rotate360: rotate360 === '1',
    copies: Number(copies) || 1,
    copyDistance: Number(copyDistance) || 0,
    shapeParams,
  });
}

export function encode(state: AppState): string {
  const p = new URLSearchParams();
  p.set('sd', state.seed);
  const GT_CODE: Record<string, string> = {
    multigrid: 'm',
    spiral: 's',
    fibonacci: 'f',
    cross: 'x',
    square: 'q',
    hex: 'h',
    svgpath: 'v',
    polar: 'p',
  };
  p.set('gt', GT_CODE[state.gridType] ?? 'p');
  p.set('lsp', String(round(state.lineSpacing, 2)));
  p.set('lof', String(round(state.lineOffset, 3)));
  if (state.mgFamilyMask.length) p.set('mgf', state.mgFamilyMask.map((b) => (b === false ? '0' : '1')).join(''));
  p.set('gex', String(round(state.gridExtent, 1)));
  p.set('gd', String(round(state.gridDensity, 3)));
  const SPM_CODE: Record<string, string> = { archimedean: 'a', golden: 'g', phyllotaxis: 'p' };
  p.set('spm', SPM_CODE[state.spiralMode] ?? 'a');
  p.set('spc', String(Math.round(state.spiralCount)));
  p.set('spa', String(round(state.spiralAngle, 3)));
  p.set('sps', String(round(state.spiralScale, 2)));
  p.set('spt', String(round(state.spiralTurns, 3)));
  p.set('fs', String(Math.round(state.fibStart)));
  p.set('cs', String(round(state.crossSpacing, 2)));
  p.set('cr', String(round(state.crossRotation, 2)));
  p.set('sqp', String(Math.round(state.squarePerSide)));
  p.set('svs', String(round(state.svgPathScale, 1)));
  p.set('sy', String(Math.round(state.symmetry)));
  p.set('rg', String(Math.round(state.rings)));
  p.set('rs', SPACING_CODE[state.ringSpacing]);
  p.set('br', String(round(state.baseRadius, 2)));
  p.set('gp', String(round(state.gap, 2)));
  p.set('mr', state.mirror ? '1' : '0');
  p.set('sw', String(round(state.strokeWidth, 2)));
  p.set('cn', state.connectNodes ? '1' : '0');
  p.set('clr', String(round(state.clipRadius, 1)));
  p.set('sg', state.showGrid ? '1' : '0');
  p.set('gc', state.gridColor.replace(/^#/, ''));
  p.set('zm', String(round(state.zoom, 3)));
  p.set('px', String(round(state.panX, 2)));
  p.set('py', String(round(state.panY, 2)));
  p.set('tx', String(round(state.tiltX, 1)));
  p.set('ty', String(round(state.tiltY, 1)));
  p.set('pv', String(Math.round(state.perspective)));
  p.set('ld', String(round(state.layerDepth, 1)));
  p.set('vr', String(round(state.viewRotate, 1)));
  p.set('s3', state.shape3D === 'billboard' ? 'b' : 'f');
  p.set('cls', { circle: 'c', square: 'q', star: 't', svg: 'v' }[state.clipShape] ?? 'c');
  p.set('csp', String(Math.round(state.clipStarPoints)));
  p.set('ph', String(round(state.palette.hue, 1)));
  p.set('phr', String(round(state.palette.hueRange, 1)));
  p.set('ps', String(round(state.palette.sat, 1)));
  p.set('pc', String(round(state.palette.contrast, 1)));
  p.set('pr', state.palette.reverse ? '1' : '0');
  p.set('pb', state.palette.background.replace(/^#/, ''));
  p.set('pt', state.palette.transparent ? '1' : '0');
  p.set('rc', state.ringConfigs.map(packRingConfig).join('|'));
  return p.toString();
}

export function decode(query: string): Partial<AppState> {
  const search = query.startsWith('?') ? query.slice(1) : query;
  const p = new URLSearchParams(search);
  const out: Partial<AppState> = {};

  if (p.has('sd')) out.seed = p.get('sd') ?? undefined;
  if (p.has('gt')) {
    const GT_FROM: Record<string, AppState['gridType']> = {
      m: 'multigrid',
      s: 'spiral',
      f: 'fibonacci',
      x: 'cross',
      q: 'square',
      h: 'hex',
      v: 'svgpath',
      p: 'polar',
    };
    out.gridType = GT_FROM[p.get('gt') ?? 'p'] ?? 'polar';
  }
  if (p.has('lsp')) out.lineSpacing = Number(p.get('lsp'));
  if (p.has('lof')) out.lineOffset = Number(p.get('lof'));
  if (p.has('mgf')) out.mgFamilyMask = (p.get('mgf') ?? '').split('').map((c) => c !== '0');
  if (p.has('gex')) out.gridExtent = Number(p.get('gex'));
  if (p.has('gd')) out.gridDensity = Number(p.get('gd'));
  if (p.has('spm')) {
    const m = p.get('spm');
    out.spiralMode = m === 'g' ? 'golden' : m === 'p' ? 'phyllotaxis' : 'archimedean';
  }
  if (p.has('spc')) out.spiralCount = Number(p.get('spc'));
  if (p.has('spa')) out.spiralAngle = Number(p.get('spa'));
  if (p.has('sps')) out.spiralScale = Number(p.get('sps'));
  if (p.has('spt')) out.spiralTurns = Number(p.get('spt'));
  if (p.has('fs')) out.fibStart = Number(p.get('fs'));
  if (p.has('cs')) out.crossSpacing = Number(p.get('cs'));
  if (p.has('cr')) out.crossRotation = Number(p.get('cr'));
  if (p.has('sqp')) out.squarePerSide = Number(p.get('sqp'));
  if (p.has('svs')) out.svgPathScale = Number(p.get('svs'));
  if (p.has('sy')) out.symmetry = Number(p.get('sy'));
  if (p.has('rg')) out.rings = Number(p.get('rg'));
  if (p.has('rs')) out.ringSpacing = SPACING_FROM_CODE[p.get('rs') ?? 'l'] ?? 'linear';
  if (p.has('br')) out.baseRadius = Number(p.get('br'));
  if (p.has('gp')) out.gap = Number(p.get('gp'));
  if (p.has('mr')) out.mirror = p.get('mr') === '1';
  if (p.has('sw')) out.strokeWidth = Number(p.get('sw'));
  if (p.has('cn')) out.connectNodes = p.get('cn') === '1';
  if (p.has('clr')) out.clipRadius = Number(p.get('clr'));
  if (p.has('sg')) out.showGrid = p.get('sg') === '1';
  if (p.has('gc')) out.gridColor = `#${p.get('gc')}`;
  if (p.has('zm')) out.zoom = Number(p.get('zm'));
  if (p.has('px')) out.panX = Number(p.get('px'));
  if (p.has('py')) out.panY = Number(p.get('py'));
  if (p.has('tx')) out.tiltX = Number(p.get('tx'));
  if (p.has('ty')) out.tiltY = Number(p.get('ty'));
  if (p.has('pv')) out.perspective = Number(p.get('pv'));
  if (p.has('ld')) out.layerDepth = Number(p.get('ld'));
  if (p.has('vr')) out.viewRotate = Number(p.get('vr'));
  if (p.has('s3')) out.shape3D = p.get('s3') === 'b' ? 'billboard' : 'flat';
  if (p.has('cls')) {
    const m: Record<string, AppState['clipShape']> = { c: 'circle', q: 'square', t: 'star', v: 'svg' };
    out.clipShape = m[p.get('cls') ?? 'c'] ?? 'circle';
  }
  if (p.has('csp')) out.clipStarPoints = Number(p.get('csp'));

  const hasPalette = ['ph', 'phr', 'ps', 'pc', 'pr', 'pb', 'pt'].some((k) => p.has(k));
  if (hasPalette) {
    const base = defaultState().palette;
    out.palette = {
      hue: p.has('ph') ? Number(p.get('ph')) : base.hue,
      hueRange: p.has('phr') ? Number(p.get('phr')) : base.hueRange,
      sat: p.has('ps') ? Number(p.get('ps')) : base.sat,
      contrast: p.has('pc') ? Number(p.get('pc')) : base.contrast,
      reverse: p.has('pr') ? p.get('pr') === '1' : base.reverse,
      background: p.has('pb') ? `#${p.get('pb')}` : base.background,
      transparent: p.has('pt') ? p.get('pt') === '1' : base.transparent,
    };
  }

  if (p.has('rc')) {
    const raw = p.get('rc') ?? '';
    out.ringConfigs = raw.length ? raw.split('|').map(unpackRingConfig) : [];
  }

  return out;
}

/** Merge a partial (decoded) state over a full base state, deep-merging palette. */
export function mergeState(base: AppState, partial: Partial<AppState>): AppState {
  return {
    ...base,
    ...partial,
    palette: partial.palette ? { ...base.palette, ...partial.palette } : base.palette,
    ringConfigs: partial.ringConfigs && partial.ringConfigs.length ? partial.ringConfigs : base.ringConfigs,
  };
}

/** Load state from the current browser URL (or a given query string), merged over defaults. */
export function loadStateFromUrl(query: string = typeof location !== 'undefined' ? location.search : ''): AppState {
  return mergeState(defaultState(), decode(query));
}

let syncTimer: ReturnType<typeof setTimeout> | undefined;

/** Debounced history.replaceState(...) so rapid slider drags don't spam browser history. */
export function debouncedSyncUrl(state: AppState, delayMs = 200): void {
  if (typeof window === 'undefined') return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    const qs = encode(state);
    const url = `${location.pathname}?${qs}${location.hash}`;
    window.history.replaceState(window.history.state, '', url);
  }, delayMs);
}
