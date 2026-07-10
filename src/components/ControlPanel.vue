<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import type { AppState, RingConfig, RingSpacing } from '../lib/state';
import { defaultRingConfig, defaultState } from '../lib/state';
import { shapesVersion } from '../lib/shapes';
import { importSvgShape, importSvgLine, importImageShape, normalizeSvgToUnitPath } from '../lib/svgImport';
import { addFavorite, deleteFavorite, listFavorites, type Favorite } from '../lib/favorites';
import { parseCube, type Lut3D } from '../lib/lut';
import RingConfigFields from './RingConfigFields.vue';

const props = defineProps<{
  state: AppState;
}>();

const emit = defineEmits<{
  (e: 'randomize-all'): void;
  (e: 'randomize-palette'): void;
  (e: 'export-svg'): void;
  (e: 'export-png', scale: 1 | 2 | 4): void;
  (e: 'export-jpg', scale: 1 | 2 | 4): void;
  (e: 'copy-share-url'): void;
  (e: 'apply-defaults-to-all', ringDefaults: RingConfig): void;
  (e: 'load-favorite', fav: Favorite): void;
  (e: 'load-lut', slot: number, lut: Lut3D | null): void;
}>();

const lutNames = reactive<Record<number, string>>({ 1: '', 2: '' });
async function onUploadLut(e: Event, slot: number) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  const lut = parseCube(await file.text());
  if (lut) {
    lutNames[slot] = file.name;
    emit('load-lut', slot, lut);
  } else {
    lutNames[slot] = 'invalid .cube';
    emit('load-lut', slot, null);
  }
  input.value = '';
}
function clearLut(slot: number) {
  lutNames[slot] = '';
  emit('load-lut', slot, null);
}

const favorites = ref<Favorite[]>(listFavorites());
const favName = ref('');
function saveFavorite() {
  favorites.value = addFavorite(favName.value, props.state);
  favName.value = '';
}
function removeFavorite(id: string) {
  favorites.value = deleteFavorite(id);
}

const SPACING_OPTIONS: RingSpacing[] = ['linear', 'golden', 'log', 'equal-area'];

// named palette presets (hsluv hue/range/sat/contrast + background)
type Pal = { hue: number; hueRange: number; sat: number; contrast: number; reverse: boolean; background: string };
const PALETTE_PRESETS: Record<string, Pal> = {
  retro: { hue: 35, hueRange: 55, sat: 65, contrast: 42, reverse: false, background: '#20140c' },
  cmyk: { hue: 200, hueRange: 300, sat: 92, contrast: 52, reverse: false, background: '#0a0a0a' },
  neon: { hue: 300, hueRange: 200, sat: 100, contrast: 55, reverse: false, background: '#05010a' },
  pastel: { hue: 340, hueRange: 180, sat: 45, contrast: 24, reverse: false, background: '#f4efe8' },
  mono: { hue: 210, hueRange: 0, sat: 0, contrast: 58, reverse: false, background: '#0b0b12' },
  ocean: { hue: 200, hueRange: 80, sat: 72, contrast: 50, reverse: false, background: '#04121a' },
  forest: { hue: 120, hueRange: 70, sat: 60, contrast: 48, reverse: false, background: '#0a140a' },
  fire: { hue: 18, hueRange: 60, sat: 92, contrast: 55, reverse: false, background: '#150502' },
  candy: { hue: 320, hueRange: 160, sat: 82, contrast: 40, reverse: false, background: '#160418' },
  gold: { hue: 45, hueRange: 28, sat: 76, contrast: 50, reverse: false, background: '#0f0d05' },
  vaporwave: { hue: 285, hueRange: 130, sat: 78, contrast: 46, reverse: false, background: '#100626' },
};
const palettePresetName = ref('');
function applyPalettePreset(name: string) {
  const p = PALETTE_PRESETS[name];
  if (!p) return;
  Object.assign(props.state.palette, p);
}

// double-click a parameter label to reset that field to its default
const DEF = defaultState();
function reset(key: keyof typeof DEF) {
  (props.state as unknown as Record<string, unknown>)[key as string] = DEF[key];
}
function resetP(key: keyof typeof DEF.palette) {
  (props.state.palette as unknown as Record<string, unknown>)[key as string] = DEF.palette[key];
}

const ringDefaults = reactive(defaultRingConfig());
const pngScale = reactive({ value: 2 as 1 | 2 | 4 });

const uploadError = ref('');
const linePointCount = ref(200);
const removeBg = ref(false);
const bgTolerance = ref(0.15);

const familyCount = computed(() => Math.max(1, Math.round(props.state.symmetry)));
function familyAngle(i: number): number {
  return Math.round((i * 180) / familyCount.value) % 180;
}
function familyOn(i: number): boolean {
  return props.state.mgFamilyMask[i] !== false;
}
function toggleFamily(i: number) {
  const n = familyCount.value;
  const m = props.state.mgFamilyMask.slice();
  while (m.length < n) m.push(true);
  m[i] = m[i] === false;
  props.state.mgFamilyMask = m;
}

async function onUploadLine(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  uploadError.value = '';
  try {
    const text = await file.text();
    const res = importSvgLine(text, linePointCount.value);
    if (res.ok && res.points) {
      props.state.svgPathPoints = res.points;
    } else {
      uploadError.value = res.error ?? 'Import failed.';
    }
  } catch {
    uploadError.value = 'Could not read the file.';
  }
  input.value = '';
}

/**
 * One-click Flower of Life: the classic 19-circle figure (center + 2 hex rings). Circle radius =
 * spacing so each circle passes through its neighbors' centers; extent clamped to 2*spacing so it
 * stops at 19 circles instead of tiling the whole plane; stroke-only.
 */
async function onUploadClipSvg(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  uploadError.value = '';
  try {
    const norm = normalizeSvgToUnitPath(await file.text());
    if (norm) {
      props.state.clipSvgD = norm.d;
      props.state.clipSvgTransform = norm.transform;
      props.state.clipShape = 'svg';
      if (props.state.clipRadius <= 0) props.state.clipRadius = 300;
    } else {
      uploadError.value = 'No usable shape in the SVG.';
    }
  } catch {
    uploadError.value = 'Could not read the file.';
  }
  input.value = '';
}

/** One-click hash / graph-paper grid: N=2 multigrid (H+V lines) with axis-aligned squares. */
function applyHashGrid() {
  props.state.gridType = 'multigrid';
  props.state.symmetry = 2;
  props.state.lineOffset = 0;
  props.state.mgFamilyMask = [];
  props.state.rings = 1;
  props.state.ringConfigs = [
    defaultRingConfig({
      shape: 'polygon',
      orient: 'grid',
      orientOffset: 45,
      size: 24,
      fill: false,
      stroke: true,
      shapeParams: { sides: 4 },
    }),
  ];
}

function applyFlowerOfLife() {
  const size = props.state.crossSpacing;
  // circles out to ~3 rings, then clip to a bounding circle so the outer circles become the
  // classic outward-pointing petals, framed by the 2 boundary rings the clip draws.
  props.state.gridExtent = size * 3.05;
  props.state.clipRadius = size * 3;
  props.state.rings = 4;
  props.state.crossRotation = 0;
  props.state.showGrid = false;
  props.state.connectNodes = false;
  props.state.ringConfigs = Array.from({ length: 4 }, () =>
    defaultRingConfig({ shape: 'circle', size, fill: false, stroke: true, shapeParams: { radius: 1 } }),
  );
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('read failed'));
    r.readAsDataURL(file);
  });
}

async function onUploadSvg(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  uploadError.value = '';
  const base = file.name.replace(/\.[^.]+$/, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'shape';
  const id = `custom-${base}-${shapesVersion.value}`;
  const label = `⬆ ${file.name.replace(/\.[^.]+$/, '')}`;
  try {
    const isImage = /image\/(png|jpe?g|webp|gif)/i.test(file.type) || /\.(png|jpe?g|webp|gif)$/i.test(file.name);
    if (isImage) {
      const shape = await importImageShape(await readAsDataUrl(file), id, label, {
        removeBg: removeBg.value,
        tolerance: bgTolerance.value,
      });
      ringDefaults.shape = shape.id;
    } else {
      const res = importSvgShape(await file.text(), id, label);
      if (res.ok && res.shape) ringDefaults.shape = res.shape.id;
      else uploadError.value = res.error ?? 'Import failed.';
    }
  } catch {
    uploadError.value = 'Could not read the file.';
  }
  input.value = '';
}
</script>

<template>
  <div class="control-panel">
    <section class="panel-section">
      <h2>Grid</h2>
      <label class="field">
        <span>Grid type</span>
        <select v-model="props.state.gridType">
          <option value="polar">polar (concentric)</option>
          <option value="multigrid">multigrid (lattice)</option>
          <option value="spiral">spiral (phyllotaxis)</option>
          <option value="fibonacci">fibonacci (mandala)</option>
          <option value="cross">cross (square lattice)</option>
          <option value="square">square (concentric)</option>
          <option value="hex">hex (flower of life)</option>
          <option value="svgpath">svg line (upload)</option>
        </select>
      </label>
      <label v-if="props.state.gridType === 'polar' || props.state.gridType === 'multigrid'" class="field">
        <span @dblclick="reset('symmetry')">{{ props.state.gridType === 'multigrid' ? 'Line families (N)' : 'Symmetry (N)' }}</span>
        <input type="number" v-model.number="props.state.symmetry" min="2" max="48" step="1" />
      </label>
      <label v-if="props.state.gridType !== 'spiral'" class="field">
        <span @dblclick="reset('rings')">{{ ['polar', 'fibonacci', 'square'].includes(props.state.gridType) ? 'Rings (R)' : 'Shape bands (R)' }}</span>
        <input type="number" v-model.number="props.state.rings" min="1" max="24" step="1" />
      </label>

      <template v-if="props.state.gridType === 'polar'">
        <label class="field">
          <span>Ring spacing</span>
          <select v-model="props.state.ringSpacing">
            <option v-for="s in SPACING_OPTIONS" :key="s" :value="s">{{ s }}</option>
          </select>
        </label>
        <label class="field">
          <span>Base radius</span>
          <input type="number" v-model.number="props.state.baseRadius" min="1" step="1" />
        </label>
        <label class="field">
          <span>Gap</span>
          <input type="number" v-model.number="props.state.gap" min="0" step="1" />
        </label>
      </template>

      <template v-else-if="props.state.gridType === 'multigrid'">
        <label class="field">
          <span>Line spacing</span>
          <input type="number" v-model.number="props.state.lineSpacing" min="5" step="1" />
        </label>
        <label class="field">
          <span>Line offset (phase)</span>
          <input type="range" v-model.number="props.state.lineOffset" min="0" max="1" step="0.01" />
        </label>
        <label class="field">
          <span>Grid extent</span>
          <input type="number" v-model.number="props.state.gridExtent" min="50" step="10" />
        </label>
        <label class="field">
          <span>Density ({{ Math.round(props.state.gridDensity * 100) }}%)</span>
          <input type="range" v-model.number="props.state.gridDensity" min="0.02" max="1" step="0.02" />
        </label>
        <div class="field">
          <span>Line families</span>
          <div class="families">
            <label v-for="i in familyCount" :key="i - 1" class="fam" :title="`family ${i - 1} @ ${familyAngle(i - 1)}°`">
              <input type="checkbox" :checked="familyOn(i - 1)" @change="toggleFamily(i - 1)" />
              <span>{{ familyAngle(i - 1) }}°</span>
            </label>
          </div>
        </div>
        <button type="button" class="btn" title="N=2 (H+V lines), axis-aligned squares" @click="applyHashGrid">
          Hash grid preset
        </button>
      </template>

      <template v-else-if="props.state.gridType === 'spiral'">
        <label class="field">
          <span>Spiral mode</span>
          <select v-model="props.state.spiralMode">
            <option value="archimedean">archimedean (even arm)</option>
            <option value="golden">golden / fibonacci arm</option>
            <option value="phyllotaxis">phyllotaxis (sunflower)</option>
          </select>
        </label>
        <label class="field">
          <span>Points</span>
          <input type="number" v-model.number="props.state.spiralCount" min="1" max="5000" step="5" />
        </label>
        <label class="field">
          <span>Outer radius</span>
          <input type="number" v-model.number="props.state.spiralScale" min="1" step="5" />
        </label>
        <label v-if="props.state.spiralMode !== 'phyllotaxis'" class="field">
          <span>Turns</span>
          <input type="number" v-model.number="props.state.spiralTurns" min="0.25" step="0.25" />
        </label>
        <template v-else>
          <label class="field">
            <span>Divergence angle</span>
            <input type="number" v-model.number="props.state.spiralAngle" step="0.1" />
          </label>
          <button type="button" class="btn" @click="props.state.spiralAngle = 137.507">Golden angle (137.507°)</button>
        </template>
        <label class="checkbox">
          <input type="checkbox" v-model="props.state.connectNodes" />
          <span>Connect into spiral line</span>
        </label>
      </template>

      <template v-else-if="props.state.gridType === 'fibonacci'">
        <label class="field">
          <span>Fib start index</span>
          <input type="number" v-model.number="props.state.fibStart" min="1" max="12" step="1" />
        </label>
        <label class="field">
          <span>Base radius</span>
          <input type="number" v-model.number="props.state.baseRadius" min="1" step="1" />
        </label>
        <label class="field">
          <span>Gap</span>
          <input type="number" v-model.number="props.state.gap" min="0" step="1" />
        </label>
      </template>

      <template v-else-if="props.state.gridType === 'cross'">
        <label class="field">
          <span>Cell spacing</span>
          <input type="number" v-model.number="props.state.crossSpacing" min="5" step="1" />
        </label>
        <label class="field">
          <span>Rotation ({{ Math.round(props.state.crossRotation) }}°)</span>
          <input type="range" v-model.number="props.state.crossRotation" min="0" max="90" step="1" />
        </label>
        <label class="field">
          <span>Grid extent</span>
          <input type="number" v-model.number="props.state.gridExtent" min="50" step="10" />
        </label>
      </template>

      <template v-else-if="props.state.gridType === 'square'">
        <label class="field">
          <span>Nodes per side</span>
          <input type="number" v-model.number="props.state.squarePerSide" min="1" max="40" step="1" />
        </label>
        <label class="field">
          <span>Base half-size</span>
          <input type="number" v-model.number="props.state.baseRadius" min="1" step="1" />
        </label>
        <label class="field">
          <span>Gap</span>
          <input type="number" v-model.number="props.state.gap" min="0" step="1" />
        </label>
        <label class="field">
          <span>Rotation ({{ Math.round(props.state.crossRotation) }}°)</span>
          <input type="range" v-model.number="props.state.crossRotation" min="0" max="90" step="1" />
        </label>
      </template>

      <template v-else-if="props.state.gridType === 'hex'">
        <label class="field">
          <span>Spacing</span>
          <input type="number" v-model.number="props.state.crossSpacing" min="5" step="1" />
        </label>
        <label class="field">
          <span>Grid extent</span>
          <input type="number" v-model.number="props.state.gridExtent" min="50" step="10" />
        </label>
        <label class="field">
          <span>Rotation ({{ Math.round(props.state.crossRotation) }}°)</span>
          <input type="range" v-model.number="props.state.crossRotation" min="0" max="90" step="1" />
        </label>
        <button type="button" class="btn" title="Set circle shape sized to the spacing on all rings" @click="applyFlowerOfLife">
          Flower of Life preset
        </button>
      </template>

      <template v-else-if="props.state.gridType === 'svgpath'">
        <label class="field">
          <span>Upload line (SVG)</span>
          <input type="file" accept=".svg,image/svg+xml" @change="onUploadLine" />
        </label>
        <label class="field">
          <span>Points</span>
          <input type="number" v-model.number="linePointCount" min="2" max="2000" step="1" />
        </label>
        <label class="field">
          <span>Scale</span>
          <input type="number" v-model.number="props.state.svgPathScale" min="10" step="10" />
        </label>
        <p v-if="props.state.svgPathPoints.length" class="count-note">{{ props.state.svgPathPoints.length }} points loaded</p>
        <p v-if="uploadError" class="upload-error">{{ uploadError }}</p>
      </template>

      <template v-else>
        <label class="field">
          <span>Cell spacing</span>
          <input type="number" v-model.number="props.state.crossSpacing" min="5" step="1" />
        </label>
      </template>
      <label class="checkbox">
        <input type="checkbox" v-model="props.state.mirror" />
        <span>Mirror (dihedral)</span>
      </label>
      <label class="field">
        <span @dblclick="reset('strokeWidth')">Stroke width</span>
        <input type="number" v-model.number="props.state.strokeWidth" min="0.1" step="0.1" />
      </label>
    </section>

    <section class="panel-section">
      <h2>View</h2>
      <label class="checkbox">
        <input type="checkbox" v-model="props.state.connectNodes" />
        <span>Connect nodes (thread)</span>
      </label>
      <label class="checkbox">
        <input type="checkbox" v-model="props.state.showGrid" />
        <span>Show grid overlay</span>
      </label>
      <label class="field">
        <span @dblclick="reset('clipRadius')">Clip radius (0=off)</span>
        <input type="number" v-model.number="props.state.clipRadius" min="0" step="10" />
      </label>
      <template v-if="props.state.clipRadius > 0">
        <label class="field">
          <span>Clip shape</span>
          <select v-model="props.state.clipShape">
            <option value="circle">circle</option>
            <option value="square">square</option>
            <option value="star">star</option>
            <option value="svg">svg upload</option>
          </select>
        </label>
        <label v-if="props.state.clipShape === 'star'" class="field">
          <span>Star points</span>
          <input type="number" v-model.number="props.state.clipStarPoints" min="3" max="20" step="1" />
        </label>
        <label v-if="props.state.clipShape === 'svg'" class="field">
          <span>Clip SVG</span>
          <input type="file" accept=".svg,image/svg+xml" @change="onUploadClipSvg" />
        </label>
      </template>
      <label class="field">
        <span>Grid color</span>
        <input type="color" v-model="props.state.gridColor" />
      </label>
      <label class="field">
        <span @dblclick="reset('zoom')">Zoom</span>
        <input type="range" v-model.number="props.state.zoom" min="0.1" max="8" step="0.05" />
      </label>
      <label class="field">
        <span @dblclick="reset('panX')">Pan X ({{ Math.round(props.state.panX) }})</span>
        <input type="range" v-model.number="props.state.panX" min="-500" max="500" step="2" />
      </label>
      <label class="field">
        <span @dblclick="reset('panY')">Pan Y ({{ Math.round(props.state.panY) }})</span>
        <input type="range" v-model.number="props.state.panY" min="-500" max="500" step="2" />
      </label>
      <label class="field">
        <span @dblclick="reset('tiltX')">Tilt X ({{ Math.round(props.state.tiltX) }}°)</span>
        <input type="range" v-model.number="props.state.tiltX" min="-180" max="180" step="1" />
      </label>
      <label class="field">
        <span @dblclick="reset('tiltY')">Tilt Y ({{ Math.round(props.state.tiltY) }}°)</span>
        <input type="range" v-model.number="props.state.tiltY" min="-180" max="180" step="1" />
      </label>
      <label class="field">
        <span @dblclick="reset('layerDepth')">Layer depth ({{ Math.round(props.state.layerDepth) }})</span>
        <input type="range" v-model.number="props.state.layerDepth" min="0" max="150" step="2" />
      </label>
      <label class="field">
        <span>3D shapes</span>
        <select v-model="props.state.shape3D">
          <option value="flat">lie on plane</option>
          <option value="billboard">face viewer</option>
        </select>
      </label>
      <label class="field">
        <span @dblclick="reset('perspective')">Perspective</span>
        <input type="range" v-model.number="props.state.perspective" min="300" max="3000" step="50" />
      </label>
      <label class="field">
        <span @dblclick="reset('viewRotate')">Plane rotate ({{ Math.round(props.state.viewRotate) }}°)</span>
        <input type="range" v-model.number="props.state.viewRotate" min="0" max="360" step="1" />
      </label>
      <div class="field-row">
        <button type="button" class="btn play" @click="props.state.viewSpinOn = !props.state.viewSpinOn">
          {{ props.state.viewSpinOn ? '⏸' : '▶' }} Plane spin
        </button>
        <input type="range" v-model.number="props.state.viewSpin" min="-180" max="180" step="5" title="plane spin speed °/s" />
      </div>
      <div class="field-row">
        <button type="button" class="btn play" @click="props.state.autoRotate = !props.state.autoRotate">
          {{ props.state.autoRotate ? '⏸' : '▶' }} 3D turntable
        </button>
        <input type="range" v-model.number="props.state.rotateSpeed" min="-180" max="180" step="5" title="turntable speed °/s" />
      </div>
    </section>

    <section class="panel-section">
      <h2>Palette</h2>
      <label class="field">
        <span>Preset</span>
        <select v-model="palettePresetName" @change="applyPalettePreset(palettePresetName)">
          <option value="" disabled>pick…</option>
          <option v-for="(_, name) in PALETTE_PRESETS" :key="name" :value="name">{{ name }}</option>
        </select>
      </label>
      <label class="field">
        <span @dblclick="resetP('hue')">Hue</span>
        <input type="range" v-model.number="props.state.palette.hue" min="0" max="360" step="1" />
      </label>
      <label class="field">
        <span @dblclick="resetP('hueRange')">Hue range</span>
        <input type="range" v-model.number="props.state.palette.hueRange" min="0" max="360" step="1" />
      </label>
      <label class="field">
        <span @dblclick="resetP('sat')">Saturation</span>
        <input type="range" v-model.number="props.state.palette.sat" min="0" max="100" step="1" />
      </label>
      <label class="field">
        <span @dblclick="resetP('contrast')">Contrast</span>
        <input type="range" v-model.number="props.state.palette.contrast" min="0" max="100" step="1" />
      </label>
      <label class="checkbox">
        <input type="checkbox" v-model="props.state.palette.reverse" />
        <span>Reverse</span>
      </label>
      <label class="checkbox">
        <input type="checkbox" v-model="props.state.palette.transparent" />
        <span>Transparent background</span>
      </label>
      <label class="field">
        <span>Background</span>
        <input type="color" v-model="props.state.palette.background" :disabled="props.state.palette.transparent" />
      </label>
      <button type="button" class="btn" @click="emit('randomize-palette')">Randomize palette</button>
    </section>

    <section class="panel-section">
      <h2>Randomize</h2>
      <label class="field">
        <span>Seed</span>
        <input type="text" v-model="props.state.seed" />
      </label>
      <button type="button" class="btn btn-primary" @click="emit('randomize-all')">Randomize all</button>
    </section>

    <section class="panel-section">
      <h2>Ring / shape defaults</h2>
      <RingConfigFields :cfg="ringDefaults" :symmetry="props.state.symmetry" :show-growth="true" />
      <label class="field">
        <span>Upload shape (SVG/PNG/JPG)</span>
        <input type="file" accept=".svg,image/svg+xml,image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" @change="onUploadSvg" />
      </label>
      <label class="checkbox">
        <input type="checkbox" v-model="removeBg" />
        <span>Remove background (PNG/JPG)</span>
      </label>
      <label v-if="removeBg" class="field">
        <span>BG tolerance ({{ Math.round(bgTolerance * 100) }}%)</span>
        <input type="range" v-model.number="bgTolerance" min="0.01" max="0.6" step="0.01" />
      </label>
      <p v-if="uploadError" class="upload-error">{{ uploadError }}</p>
      <button type="button" class="btn btn-primary" @click="emit('apply-defaults-to-all', ringDefaults)">Apply to all rings</button>
    </section>

    <section class="panel-section">
      <h2>Saved patterns</h2>
      <div class="field-row">
        <input type="text" v-model="favName" placeholder="name this pattern" @keyup.enter="saveFavorite" />
        <button type="button" class="btn" @click="saveFavorite">Save</button>
      </div>
      <ul v-if="favorites.length" class="fav-list">
        <li v-for="f in favorites" :key="f.id" class="fav-item">
          <button type="button" class="fav-load" :title="`Load ${f.name}`" @click="emit('load-favorite', f)">
            {{ f.name }}
          </button>
          <button type="button" class="fav-x" title="Delete" @click="removeFavorite(f.id)">✕</button>
        </li>
      </ul>
      <p v-else class="count-note">No saved patterns yet.</p>
    </section>

    <section class="panel-section">
      <h2>Export</h2>
      <label class="field">
        <span>SVG crop</span>
        <select v-model="props.state.exportCrop">
          <option value="shape">fit to shape (transparent)</option>
          <option value="view">current view (pan/zoom)</option>
        </select>
      </label>
      <button type="button" class="btn" @click="emit('export-svg')">Download SVG</button>
      <label class="field">
        <span @dblclick="reset('grain')">Grain ({{ Math.round(props.state.grain * 100) }}%)</span>
        <input type="range" v-model.number="props.state.grain" min="0" max="1" step="0.02" />
      </label>
      <label class="field">
        <span>LUT 1 (.cube)</span>
        <input type="file" accept=".cube" @change="(e) => onUploadLut(e, 1)" />
      </label>
      <p v-if="lutNames[1]" class="count-note">
        {{ lutNames[1] }} <button type="button" class="link-btn" @click="clearLut(1)">clear</button>
      </p>
      <label v-if="lutNames[1]" class="field">
        <span>LUT 1 strength ({{ Math.round(props.state.lutStrength * 100) }}%)</span>
        <input type="range" v-model.number="props.state.lutStrength" min="0" max="1" step="0.02" />
      </label>

      <label class="field">
        <span>LUT 2 (.cube)</span>
        <input type="file" accept=".cube" @change="(e) => onUploadLut(e, 2)" />
      </label>
      <p v-if="lutNames[2]" class="count-note">
        {{ lutNames[2] }} <button type="button" class="link-btn" @click="clearLut(2)">clear</button>
      </p>
      <label v-if="lutNames[2]" class="field">
        <span>LUT 2 strength ({{ Math.round(props.state.lutStrength2 * 100) }}%)</span>
        <input type="range" v-model.number="props.state.lutStrength2" min="0" max="1" step="0.02" />
      </label>

      <p v-if="lutNames[1] || lutNames[2]" class="count-note">Live preview approx; PNG/JPG export exact (1 → 2 chained)</p>
      <div class="field-row">
        <select v-model.number="pngScale.value">
          <option :value="1">1x</option>
          <option :value="2">2x</option>
          <option :value="4">4x</option>
        </select>
        <button type="button" class="btn" @click="emit('export-png', pngScale.value)">Download PNG</button>
        <button type="button" class="btn" @click="emit('export-jpg', pngScale.value)">Download JPG</button>
      </div>
      <button type="button" class="btn" @click="emit('copy-share-url')">Copy share URL</button>
    </section>
  </div>
</template>

<style scoped>
.control-panel {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.panel-section {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding-bottom: 0.75rem;
  border-bottom: 1px solid var(--border);
}
.panel-section:last-child {
  border-bottom: none;
}
h2 {
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text-dim);
  margin: 0 0 0.2rem;
}
.field {
  display: grid;
  grid-template-columns: 8.5rem 1fr;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.8rem;
}
.field > span {
  user-select: none;
}
.field-row {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}
.play {
  flex-shrink: 0;
  white-space: nowrap;
}
.field-row input[type='range'] {
  flex: 1;
  min-width: 0;
}
.checkbox {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.8rem;
}
.btn {
  background: var(--panel-alt);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 0.5rem;
  cursor: pointer;
  font-size: 0.82rem;
}
.btn:hover {
  border-color: var(--accent);
}
.btn-primary {
  background: var(--accent);
  color: #0b0b12;
  border-color: var(--accent);
  font-weight: 600;
}
.upload-error {
  color: #e07a7a;
  font-size: 0.75rem;
  margin: 0;
}
.count-note {
  color: var(--text-dim);
  font-size: 0.75rem;
  margin: 0;
}
.link-btn {
  background: none;
  border: none;
  color: var(--accent);
  cursor: pointer;
  font-size: 0.75rem;
  padding: 0;
  text-decoration: underline;
}
.fav-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}
.fav-item {
  display: flex;
  gap: 0.25rem;
}
.fav-load {
  flex: 1;
  text-align: left;
  background: var(--panel-alt);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 0.35rem 0.5rem;
  cursor: pointer;
  font-size: 0.8rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fav-load:hover {
  border-color: var(--accent);
}
.fav-x {
  flex-shrink: 0;
  width: 1.8rem;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: transparent;
  color: #e07a7a;
  cursor: pointer;
  font-size: 0.75rem;
}
.families {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.6rem;
}
.fam {
  display: flex;
  align-items: center;
  gap: 0.2rem;
  font-size: 0.75rem;
}
</style>
