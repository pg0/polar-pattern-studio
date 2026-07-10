<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import MandalaCanvas from './components/MandalaCanvas.vue';
import ControlPanel from './components/ControlPanel.vue';
import RingEditor from './components/RingEditor.vue';
import { defaultRingConfig, syncRingConfigs, type AppState } from './lib/state';
import {
  buildRenderItems,
  buildConnectPath,
  buildGuideProjected,
  buildClipProjected,
  computeStats,
  is3D,
  MAX_NODES,
} from './lib/render';
import { buildGrid, buildGridGuide } from './lib/grid';
import { paletteColor } from './lib/color';
import { lutsToTransfer, type Lut3D } from './lib/lut';
import { debouncedSyncUrl, encode, loadStateFromUrl } from './lib/url';
import { randomizeAll, randomizePalette } from './lib/random';
import { exportPNG, exportSVG } from './lib/export';

const state = reactive(loadStateFromUrl());

const canvasRef = ref<InstanceType<typeof MandalaCanvas> | null>(null);

const renderItems = computed(() => buildRenderItems(state));
const gridGuide = computed(() => buildGridGuide(state));
const connectPath = computed(() => (state.connectNodes ? buildConnectPath(state) : ''));
const connectColor = computed(() => paletteColor(state.palette, 0, state.rings, 0));
const canvasBackground = computed(() => (state.palette.transparent ? 'transparent' : state.palette.background));
const threeD = computed(() => is3D(state) || state.viewRotate !== 0);
const guide3D = computed(() => (threeD.value ? buildGuideProjected(state) : null)); // grid tilts/rotates with the art
const clip3D = computed(() => buildClipProjected(state)); // clip moves with the pattern in 3D
const nodeCount = computed(() => buildGrid(state).length);
const stats = computed(() => computeStats(state));
const nodeCountExceeded = computed(() => nodeCount.value > MAX_NODES);

watch(
  () => state.rings,
  () => syncRingConfigs(state),
);

watch(
  () => JSON.stringify(state),
  () => debouncedSyncUrl(state),
);

onMounted(() => {
  syncRingConfigs(state);
});

function goHome() {
  // load "/" fresh (drops the URL query -> default pattern), not an in-place param reset
  window.location.assign('/');
}

function onWheelZoom(e: WheelEvent) {
  const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
  state.zoom = Math.min(8, Math.max(0.1, state.zoom * factor));
}

const wrapRef = ref<HTMLElement | null>(null);
let dragging = false;
let dragMode: 'pan' | 'tilt' = 'pan';
let lastX = 0;
let lastY = 0;
// wrap tilt into (-180, 180] so it can spin freely past +/-90
const wrap180 = (v: number) => {
  let x = ((v + 180) % 360 + 360) % 360;
  return x - 180;
};

function onDragStart(e: PointerEvent) {
  if (e.button === 1) {
    dragMode = 'tilt'; // middle mouse = tilt
    e.preventDefault();
  } else if (e.button === 0) {
    dragMode = 'pan'; // left mouse = pan
  } else {
    return;
  }
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
  (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
}
function onDragMove(e: PointerEvent) {
  if (!dragging || !wrapRef.value) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  if (dragMode === 'tilt') {
    const k = 0.35; // degrees per pixel
    state.tiltX = wrap180(state.tiltX - dy * k); // up/down -> tilt X
    state.tiltY = wrap180(state.tiltY + dx * k); // left/right -> tilt Y
  } else {
    const r = wrapRef.value.getBoundingClientRect();
    const ratio = 1000 / Math.max(1, Math.min(r.width, r.height));
    state.panX += dx * ratio;
    state.panY += dy * ratio;
  }
  lastX = e.clientX;
  lastY = e.clientY;
}
function onDragEnd() {
  dragging = false;
}

// animation loop: drives the shared anim clock (per-ring spin) + the 3D auto-rotate. rAF, no deps.
let rafId = 0;
let lastT = 0;
const animating = computed(
  () =>
    state.autoRotate ||
    (state.viewSpinOn && state.viewSpin !== 0) ||
    state.ringConfigs.some((c) => c.spinSpeed !== 0 || c.shapeSpinSpeed !== 0),
);
function tick(t: number) {
  if (!animating.value) {
    rafId = 0;
    return;
  }
  if (lastT) {
    const dt = (t - lastT) / 1000;
    state.animTime += dt;
    if (state.autoRotate) state.tiltY = (state.tiltY + state.rotateSpeed * dt) % 360;
    if (state.viewSpinOn) state.viewRotate = (state.viewRotate + state.viewSpin * dt + 360) % 360;
  }
  lastT = t;
  rafId = requestAnimationFrame(tick);
}
watch(animating, (on) => {
  if (on && !rafId) {
    lastT = 0;
    rafId = requestAnimationFrame(tick);
  }
});
onUnmounted(() => {
  if (rafId) cancelAnimationFrame(rafId);
});

function handleRandomizeAll() {
  randomizeAll(state);
}

function handleRandomizePalette() {
  randomizePalette(state);
}

function handleLoadFavorite(fav: { state: AppState }) {
  Object.assign(state, JSON.parse(JSON.stringify(fav.state)));
  syncRingConfigs(state);
}

function handleApplyDefaultsToAll(ringDefaults: ReturnType<typeof defaultRingConfig>) {
  state.ringConfigs = state.ringConfigs.map(() => ({
    ...ringDefaults,
    shapeParams: { ...ringDefaults.shapeParams },
  }));
}

function handleAddRing() {
  state.rings += 1;
}

function handleRemoveRing(index: number) {
  if (state.ringConfigs.length <= 1) return;
  state.ringConfigs.splice(index, 1);
  state.rings = state.ringConfigs.length;
}

function handleExportSvg() {
  const svg = canvasRef.value?.getSvgElement();
  if (svg) exportSVG(svg, { crop: state.exportCrop });
}

const lut1 = ref<Lut3D | null>(null);
const lut2 = ref<Lut3D | null>(null);
function handleLoadLut(slot: number, l: Lut3D | null) {
  if (slot === 2) lut2.value = l;
  else lut1.value = l;
}
const activeLuts = computed(() =>
  [
    { lut: lut1.value, strength: state.lutStrength },
    { lut: lut2.value, strength: state.lutStrength2 },
  ].filter((x): x is { lut: Lut3D; strength: number } => !!x.lut),
);
const lutTransfer = computed(() => (state.lutPreview ? lutsToTransfer(activeLuts.value) : null));

async function handleExportPng(scale: 1 | 2 | 4) {
  const svg = canvasRef.value?.getSvgElement();
  if (svg) await exportPNG(svg, { scale, grain: state.grain, luts: activeLuts.value });
}

async function handleExportJpg(scale: 1 | 2 | 4) {
  const svg = canvasRef.value?.getSvgElement();
  if (svg)
    await exportPNG(svg, {
      scale,
      grain: state.grain,
      luts: activeLuts.value,
      format: 'jpeg',
      quality: 0.95,
      background: state.palette.transparent ? '#ffffff' : state.palette.background,
    });
}

async function handleCopyShareUrl() {
  const url = `${location.origin}${location.pathname}?${encode(state)}`;
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    // Clipboard API can be unavailable (insecure context, permissions); the URL is already
    // reflected in the address bar via debouncedSyncUrl, so this is a soft failure.
  }
}
</script>

<template>
  <div class="app">
    <header class="app-header">
      <h1 class="title" title="Load / (fresh start)" @click="goHome">Polar Pattern Studio</h1>
      <span v-if="nodeCountExceeded" class="warning">
        {{ nodeCount.toLocaleString() }} exceeds {{ MAX_NODES.toLocaleString() }} cap - rendering truncated.
      </span>
    </header>
    <main class="app-body">
      <div
        ref="wrapRef"
        class="canvas-wrap"
        @wheel.prevent="onWheelZoom"
        @pointerdown="onDragStart"
        @pointermove="onDragMove"
        @pointerup="onDragEnd"
        @pointercancel="onDragEnd"
        @auxclick.prevent
        @mousedown.middle.prevent
      >
        <MandalaCanvas
          ref="canvasRef"
          :items="renderItems"
          :background="canvasBackground"
          :zoom="state.zoom"
          :pan-x="state.panX"
          :pan-y="state.panY"
          :show-grid="state.showGrid"
          :guide="gridGuide"
          :guide3-d="guide3D"
          :grid-color="state.gridColor"
          :connect-path="connectPath"
          :connect-color="connectColor"
          :stroke-width="state.strokeWidth"
          :clip-radius="state.clipRadius"
          :clip-shape="state.clipShape"
          :clip-star-points="state.clipStarPoints"
          :clip-svg-d="state.clipSvgD"
          :clip-svg-transform="state.clipSvgTransform"
          :clip3-d="clip3D"
          :grain="state.grain"
          :lut-transfer="lutTransfer"
          :tilt-x="state.tiltX"
          :tilt-y="state.tiltY"
        />
      </div>
      <aside class="sidebar">
        <ControlPanel
          :state="state"
          @randomize-all="handleRandomizeAll"
          @randomize-palette="handleRandomizePalette"
          @export-svg="handleExportSvg"
          @export-png="handleExportPng"
          @export-jpg="handleExportJpg"
          @copy-share-url="handleCopyShareUrl"
          @apply-defaults-to-all="(d) => handleApplyDefaultsToAll(d)"
          @load-favorite="handleLoadFavorite"
          @load-lut="handleLoadLut"
        />
        <RingEditor
          :ring-configs="state.ringConfigs"
          :symmetry="state.symmetry"
          @add-ring="handleAddRing"
          @remove-ring="handleRemoveRing"
        />
      </aside>
    </main>
    <footer class="app-footer">
      <span><strong>{{ stats.shapes.toLocaleString() }}</strong> shapes</span>
      <span><strong>{{ stats.lines.toLocaleString() }}</strong> lines</span>
      <span><strong>{{ stats.arcs.toLocaleString() }}</strong> arcs</span>
      <span><strong>{{ stats.points.toLocaleString() }}</strong> points</span>
      <a class="gh-link" href="https://github.com/pg0/polar-pattern-studio" target="_blank" rel="noopener">
        github.com/pg0/polar-pattern-studio
      </a>
    </footer>
  </div>
</template>

<style scoped>
.app {
  display: flex;
  flex-direction: column;
  height: 100vh;
}
.app-header {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.6rem 1rem;
  border-bottom: 1px solid var(--border);
}
h1 {
  font-size: 1rem;
  margin: 0;
  font-weight: 600;
  letter-spacing: 0.02em;
}
.title {
  cursor: pointer;
  user-select: none;
}
.title:hover {
  color: var(--accent);
}
.count {
  color: var(--text-dim);
  font-size: 0.8rem;
}
.warning {
  color: #e0b45a;
  font-size: 0.8rem;
}
.app-body {
  flex: 1;
  display: flex;
  min-height: 0;
}
.app-footer {
  display: flex;
  gap: 1.5rem;
  padding: 0.4rem 1rem;
  border-top: 1px solid var(--border);
  font-size: 0.8rem;
  color: var(--text-dim);
  flex-shrink: 0;
}
.app-footer strong {
  color: var(--text);
  font-weight: 600;
}
.gh-link {
  margin-left: auto;
  color: var(--text-dim);
  text-decoration: none;
}
.gh-link:hover {
  color: var(--accent);
  text-decoration: underline;
}
.canvas-wrap {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  overflow: hidden; /* clip the tilted plane so it can't spill over the sidebar */
  cursor: grab;
  touch-action: none;
}
.canvas-wrap:active {
  cursor: grabbing;
}
.sidebar {
  width: 320px;
  flex-shrink: 0;
  overflow-y: auto;
  padding: 1rem;
  border-left: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

@media (max-width: 768px) {
  .app-body {
    flex-direction: column;
    overflow-y: auto;
  }
  .sidebar {
    width: auto;
    border-left: none;
    border-top: 1px solid var(--border);
  }
}
</style>
