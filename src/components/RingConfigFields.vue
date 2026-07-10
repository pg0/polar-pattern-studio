<script setup lang="ts">
import { computed } from 'vue';
import { defaultRingConfig, type RingConfig, type CountMode, type OrientMode } from '../lib/state';
import { listShapes, shapesVersion } from '../lib/shapes';
import ShapeParamInputs from './ShapeParamInputs.vue';

const props = defineProps<{
  cfg: RingConfig;
  symmetry: number;
  ringIndex?: number; // for the "N parts" count display; defaults treat as ring 0
  showGrowth?: boolean; // show "Size scale / ring" (used in ring defaults, not per-ring)
}>();

// eslint-disable-next-line @typescript-eslint/no-unused-expressions
const shapes = computed(() => (shapesVersion.value, listShapes()));
const ORIENT_OPTIONS: OrientMode[] = ['radial', 'tangential', 'fixed', 'spin', 'grid'];
const COUNT_MODE_OPTIONS: CountMode[] = ['constant', 'even', 'single'];

const DR = defaultRingConfig();
function resetR(key: keyof RingConfig) {
  (props.cfg as unknown as Record<string, unknown>)[key as string] = DR[key];
}
function onShapeParamsUpdate(value: Record<string, number>) {
  props.cfg.shapeParams = value;
}
function nodeCount(): number {
  if (props.cfg.countMode === 'single') return 1;
  const n = Math.max(1, Math.round(props.symmetry));
  const i = props.ringIndex ?? 0;
  const mult = props.cfg.countMode === 'even' ? props.cfg.countDensity * (i + 1) : props.cfg.countDensity;
  return n * Math.max(1, Math.round(mult));
}
</script>

<template>
  <label class="field">
    <span>Shape</span>
    <select v-model="cfg.shape">
      <option v-for="s in shapes" :key="s.id" :value="s.id">{{ s.label }}</option>
    </select>
  </label>

  <ShapeParamInputs :shape-id="cfg.shape" :model-value="cfg.shapeParams" @update:model-value="onShapeParamsUpdate" />

  <label class="field">
    <span @dblclick="resetR('size')">Size</span>
    <input type="number" v-model.number="cfg.size" step="1" min="0" />
  </label>
  <label v-if="showGrowth" class="field">
    <span @dblclick="resetR('sizeScale')">Size scale / ring</span>
    <input type="number" v-model.number="cfg.sizeScale" step="0.01" title="growth per ring index across all rings" />
  </label>

  <label class="field">
    <span>Orient</span>
    <select v-model="cfg.orient">
      <option v-for="o in ORIENT_OPTIONS" :key="o" :value="o">{{ o }}</option>
    </select>
  </label>
  <label class="field">
    <span @dblclick="resetR('orientOffset')">Orient offset (deg)</span>
    <input type="number" v-model.number="cfg.orientOffset" step="1" />
  </label>
  <label v-if="cfg.orient === 'spin'" class="field">
    <span @dblclick="resetR('twist')">Twist</span>
    <input type="number" v-model.number="cfg.twist" step="0.05" />
  </label>

  <label class="field">
    <span>Count mode</span>
    <select v-model="cfg.countMode">
      <option v-for="m in COUNT_MODE_OPTIONS" :key="m" :value="m">{{ m }}</option>
    </select>
  </label>
  <label class="field">
    <span>Count x ({{ nodeCount() }} parts)</span>
    <input type="number" v-model.number="cfg.countDensity" step="1" min="0.1" />
  </label>

  <label class="field">
    <span @dblclick="resetR('ringRotation')">Ring rotation (deg)</span>
    <input type="number" v-model.number="cfg.ringRotation" step="1" />
  </label>
  <label class="field">
    <span @dblclick="resetR('hueShift')">Hue shift (deg)</span>
    <input type="number" v-model.number="cfg.hueShift" step="1" />
  </label>

  <label class="field">
    <span>3D orient</span>
    <select v-model="cfg.orient3D">
      <option value="inherit">inherit</option>
      <option value="flat">lie on plane</option>
      <option value="billboard">face viewer</option>
    </select>
  </label>

  <label class="field">
    <span @dblclick="resetR('spinSpeed')">Spin ({{ Math.round(cfg.spinSpeed) }}°/s)</span>
    <input type="range" v-model.number="cfg.spinSpeed" min="-180" max="180" step="5" />
  </label>
  <label class="field">
    <span @dblclick="resetR('elementTiltX')">Element tilt X ({{ Math.round(cfg.elementTiltX) }}°)</span>
    <input type="range" v-model.number="cfg.elementTiltX" min="-89" max="89" step="1" />
  </label>
  <label class="field">
    <span @dblclick="resetR('elementTiltY')">Element tilt Y ({{ Math.round(cfg.elementTiltY) }}°)</span>
    <input type="range" v-model.number="cfg.elementTiltY" min="-89" max="89" step="1" />
  </label>
  <label class="field">
    <span @dblclick="resetR('shapeRotate')">Shape rotate ({{ Math.round(cfg.shapeRotate) }}°)</span>
    <input type="range" v-model.number="cfg.shapeRotate" min="0" max="360" step="1" />
  </label>
  <label class="field">
    <span @dblclick="resetR('shapeSpinSpeed')">Shape spin ({{ Math.round(cfg.shapeSpinSpeed) }}°/s)</span>
    <input type="range" v-model.number="cfg.shapeSpinSpeed" min="-180" max="180" step="5" />
  </label>
  <label class="field">
    <span @dblclick="resetR('thickness')">3D thickness ({{ Math.round(cfg.thickness) }})</span>
    <input type="range" v-model.number="cfg.thickness" min="0" max="120" step="2" />
  </label>

  <div class="field-row">
    <label class="checkbox"><input type="checkbox" v-model="cfg.rotate360" /><span>360° revolve (solid)</span></label>
  </div>

  <label class="field">
    <span @dblclick="resetR('copies')">3D copies</span>
    <input type="number" v-model.number="cfg.copies" min="1" max="60" step="1" />
  </label>
  <label v-if="cfg.copies > 1" class="field">
    <span @dblclick="resetR('copyDistance')">Copy distance</span>
    <input type="number" v-model.number="cfg.copyDistance" step="1" />
  </label>

  <div class="field-row">
    <label class="checkbox"><input type="checkbox" v-model="cfg.fill" /><span>Fill</span></label>
    <label class="checkbox"><input type="checkbox" v-model="cfg.stroke" /><span>Stroke</span></label>
    <label class="checkbox"><input type="checkbox" v-model="cfg.mirrorX" /><span>Mirror X</span></label>
    <label class="checkbox"><input type="checkbox" v-model="cfg.mirrorY" /><span>Flip Y</span></label>
  </div>
</template>

<style scoped>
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
  gap: 1rem;
  flex-wrap: wrap;
}
.checkbox {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.8rem;
}
</style>
