// Seeded randomize. See spec §7 / §9.

import seedrandom from 'seedrandom';
import { defaultRingConfig, type AppState, type CountMode, type OrientMode, type RingConfig, type RingSpacing } from './state';
import { listShapes } from './shapes';

export type Rng = () => number;

export function makeRng(seed: string): Rng {
  return seedrandom(seed);
}

export function randomSeed(): string {
  return Math.random().toString(36).slice(2, 10);
}

function pick<T>(rng: Rng, options: readonly T[]): T {
  return options[Math.floor(rng() * options.length) % options.length];
}

function range(rng: Rng, min: number, max: number): number {
  return min + rng() * (max - min);
}

const SPACINGS: readonly RingSpacing[] = ['linear', 'golden', 'log', 'equal-area'];
const ORIENTS: readonly OrientMode[] = ['radial', 'tangential', 'fixed', 'spin'];
const SYMMETRIES = [5, 6, 8, 9, 10, 12, 16];

function randomRingConfig(rng: Rng, ringIndex: number): RingConfig {
  const shapes = listShapes();
  const shape = pick(rng, shapes);
  const shapeParams: Record<string, number> = {};
  for (const [key, def] of Object.entries(shape.defaults)) {
    const r = shape.ranges?.[key];
    shapeParams[key] = r ? range(rng, r.min, r.max) : def;
  }

  const orient = pick(rng, ORIENTS);
  const countMode: CountMode = rng() < 0.3 ? 'even' : 'constant';

  return defaultRingConfig({
    shape: shape.id,
    shapeParams,
    orient,
    orientOffset: range(rng, 0, 30),
    twist: orient === 'spin' ? range(rng, -1.5, 1.5) : 0,
    size: range(rng, 8, 26),
    sizeScale: range(rng, 0.85, 1.15),
    countDensity: countMode === 'even' ? range(rng, 0.3, 1) : Math.round(range(rng, 1, 3)),
    countMode,
    ringRotation: range(rng, 0, 360),
    fill: rng() < 0.4,
    stroke: true,
    hueShift: ringIndex * range(rng, 10, 35),
  });
}

/** Randomize the whole pattern: grid params + every ring's shape/params. Keeps output "pretty"
 * by drawing shape params from each shape's declared plausible ranges rather than raw noise. */
export function randomizeAll(state: AppState, opts: { newSeed?: boolean } = {}): void {
  if (opts.newSeed !== false) state.seed = randomSeed();
  const rng = makeRng(state.seed);

  state.symmetry = pick(rng, SYMMETRIES);
  state.rings = Math.round(range(rng, 3, 7));
  state.ringSpacing = pick(rng, SPACINGS);
  state.baseRadius = range(rng, 30, 80);
  state.gap = range(rng, 30, 90);
  state.mirror = rng() < 0.3;
  // strokeWidth intentionally left untouched -- user controls it directly.

  const configs: RingConfig[] = [];
  for (let i = 0; i < state.rings; i++) {
    configs.push(randomRingConfig(rng, i));
  }
  state.ringConfigs = configs;
}

/** Randomize only the palette (hue/range/sat/contrast/reverse), leaving grid + rings intact. */
export function randomizePalette(state: AppState, opts: { newSeed?: boolean } = {}): void {
  if (opts.newSeed !== false) state.seed = randomSeed();
  const rng = makeRng(`${state.seed}:palette`);

  state.palette.hue = range(rng, 0, 360);
  state.palette.hueRange = range(rng, 30, 200);
  state.palette.sat = range(rng, 40, 95);
  state.palette.contrast = range(rng, 30, 80);
  state.palette.reverse = rng() < 0.5;
}
