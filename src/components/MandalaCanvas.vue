<script setup lang="ts">
import { computed, ref } from 'vue';
import type { RenderItem, ProjectedGuide } from '../lib/render';
import type { SubPath } from '../lib/shapes';
import type { GridGuide } from '../lib/grid';

const props = defineProps<{
  items: RenderItem[];
  background: string;
  zoom: number;
  panX: number;
  panY: number;
  showGrid?: boolean;
  guide?: GridGuide | null;
  guide3D?: ProjectedGuide | null;
  gridColor?: string;
  connectPath?: string;
  connectColor?: string;
  strokeWidth?: number;
  clipRadius?: number;
  clipShape?: 'circle' | 'square' | 'star' | 'svg';
  clipStarPoints?: number;
  clipSvgD?: string;
  clipSvgTransform?: string;
  clip3D?: string | null;
  grain?: number;
  lutTransfer?: { r: string; g: string; b: string } | null;
  tiltX?: number;
  tiltY?: number;
}>();

// 3D is done via JS projection in render.ts (per-ring depth + tilt), so no CSS transform here.

const CLIP_ID = 'pps-clip';
const clipRef = computed(() => (props.clipRadius && props.clipRadius > 0 ? `url(#${CLIP_ID})` : undefined));

// star clip outline points (polygon), radius = clipRadius, inner ratio 0.5
const clipStarStr = computed(() => {
  const r = props.clipRadius ?? 0;
  const pts = Math.max(3, Math.round(props.clipStarPoints ?? 6));
  const inner = 0.5;
  const n = pts * 2;
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const rad = i % 2 === 0 ? r : r * inner;
    const a = (2 * Math.PI * i) / n - Math.PI / 2;
    out.push(`${(rad * Math.cos(a)).toFixed(2)},${(rad * Math.sin(a)).toFixed(2)}`);
  }
  return out.join(' ');
});
// svg clip: scale the unit-normalized path up to clipRadius
const clipSvgFullTransform = computed(() => `scale(${props.clipRadius ?? 0}) ${props.clipSvgTransform ?? ''}`);

// Radial spoke endpoints for the grid overlay: N lines from center out to the outer radius.
const spokeLines = computed(() => {
  const g = props.guide;
  if (!g || g.spokes < 1) return [] as { x2: number; y2: number }[];
  const lines: { x2: number; y2: number }[] = [];
  for (let k = 0; k < g.spokes; k++) {
    const a = (2 * Math.PI * k) / g.spokes;
    lines.push({ x2: g.outer * Math.cos(a), y2: g.outer * Math.sin(a) });
  }
  return lines;
});

const svgEl = ref<SVGSVGElement | null>(null);

function getSvgElement(): SVGSVGElement | null {
  return svgEl.value;
}

defineExpose({ getSvgElement });

const VIEW = 500;

function pointsToStr(points: [number, number][]): string {
  return points.map(([x, y]) => `${x},${y}`).join(' ');
}

function subPathKey(sp: SubPath, i: number): string {
  return `${sp.kind}-${i}`;
}

defineOptions({ inheritAttrs: false });
</script>

<template>
  <svg
    ref="svgEl"
    class="mandala-canvas"
    :viewBox="`-${VIEW} -${VIEW} ${VIEW * 2} ${VIEW * 2}`"
    xmlns="http://www.w3.org/2000/svg"
    preserveAspectRatio="xMidYMid meet"
  >
    <rect :x="-VIEW" :y="-VIEW" :width="VIEW * 2" :height="VIEW * 2" :fill="props.background" />
    <defs v-if="props.lutTransfer">
      <filter id="pps-lut" color-interpolation-filters="sRGB">
        <feComponentTransfer>
          <feFuncR type="table" :tableValues="props.lutTransfer.r" />
          <feFuncG type="table" :tableValues="props.lutTransfer.g" />
          <feFuncB type="table" :tableValues="props.lutTransfer.b" />
        </feComponentTransfer>
      </filter>
    </defs>
    <defs v-if="props.grain && props.grain > 0">
      <filter id="pps-grain" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" result="n" />
        <feColorMatrix in="n" type="saturate" values="0" />
      </filter>
    </defs>
    <defs v-if="props.clipRadius && props.clipRadius > 0">
      <clipPath :id="CLIP_ID">
        <path v-if="props.clip3D" :d="props.clip3D" />
        <rect
          v-else-if="props.clipShape === 'square'"
          :x="-props.clipRadius"
          :y="-props.clipRadius"
          :width="props.clipRadius * 2"
          :height="props.clipRadius * 2"
        />
        <polygon v-else-if="props.clipShape === 'star'" :points="clipStarStr" />
        <path v-else-if="props.clipShape === 'svg' && props.clipSvgD" :d="props.clipSvgD" :transform="clipSvgFullTransform" />
        <circle v-else cx="0" cy="0" :r="props.clipRadius" />
      </clipPath>
    </defs>
    <g
      :transform="`translate(${props.panX},${props.panY}) scale(${props.zoom})`"
      :filter="props.lutTransfer ? 'url(#pps-lut)' : undefined"
    >
      <g
        v-if="props.showGrid && props.guide"
        class="grid-overlay"
        fill="none"
        :stroke="props.gridColor ?? '#39395a'"
        stroke-width="1"
        vector-effect="non-scaling-stroke"
      >
        <template v-if="props.guide3D">
          <path v-for="(d, i) in props.guide3D.paths" :key="`pg-${i}`" :d="d" />
          <line v-for="(l, i) in props.guide3D.lines" :key="`pgl-${i}`" :x1="l.x1" :y1="l.y1" :x2="l.x2" :y2="l.y2" />
        </template>
        <template v-else>
          <circle v-for="(r, i) in props.guide.radii" :key="`ring-${i}`" cx="0" cy="0" :r="r" />
          <line v-for="(l, i) in spokeLines" :key="`spoke-${i}`" x1="0" y1="0" :x2="l.x2" :y2="l.y2" />
          <line v-for="(l, i) in props.guide.lines" :key="`gl-${i}`" :x1="l.x1" :y1="l.y1" :x2="l.x2" :y2="l.y2" />
        </template>
      </g>
      <g :clip-path="clipRef">
        <path
          v-if="props.connectPath"
          class="connect-line"
          :d="props.connectPath"
          fill="none"
          :stroke="props.connectColor ?? '#ffffff'"
          :stroke-width="(props.strokeWidth ?? 0.5) * 3"
          stroke-linejoin="round"
          stroke-linecap="round"
          vector-effect="non-scaling-stroke"
        />
        <g
          v-for="item in props.items"
          :key="item.key"
          :transform="item.transform"
          :fill="item.fill"
          :stroke="item.stroke"
          :stroke-width="item.strokeWidth"
          vector-effect="non-scaling-stroke"
        >
          <template v-for="(sp, i) in item.subPaths" :key="subPathKey(sp, i)">
            <circle v-if="sp.kind === 'circle'" :cx="sp.cx" :cy="sp.cy" :r="sp.r" />
            <polygon v-else-if="sp.kind === 'polygon'" :points="pointsToStr(sp.points)" />
            <image
              v-else-if="sp.kind === 'image'"
              :href="sp.href"
              :x="sp.x"
              :y="sp.y"
              :width="sp.w"
              :height="sp.h"
              preserveAspectRatio="xMidYMid meet"
            />
            <path v-else :d="sp.d" :transform="sp.transform" />
          </template>
        </g>
      </g>
      <g
        v-if="props.clipRadius && props.clipRadius > 0"
        fill="none"
        :stroke="props.connectColor ?? '#ffffff'"
        :stroke-width="(props.strokeWidth ?? 0.5) * 2"
        vector-effect="non-scaling-stroke"
      >
        <path v-if="props.clip3D" :d="props.clip3D" />
        <template v-else-if="props.clipShape === 'square'">
          <rect :x="-props.clipRadius" :y="-props.clipRadius" :width="props.clipRadius * 2" :height="props.clipRadius * 2" />
        </template>
        <polygon v-else-if="props.clipShape === 'star'" :points="clipStarStr" />
        <path v-else-if="props.clipShape === 'svg' && props.clipSvgD" :d="props.clipSvgD" :transform="clipSvgFullTransform" />
        <template v-else>
          <circle cx="0" cy="0" :r="props.clipRadius" />
          <circle cx="0" cy="0" :r="props.clipRadius * 1.06" />
        </template>
      </g>
    </g>
    <rect
      v-if="props.grain && props.grain > 0"
      class="grain-overlay"
      :x="-VIEW"
      :y="-VIEW"
      :width="VIEW * 2"
      :height="VIEW * 2"
      filter="url(#pps-grain)"
      :opacity="Math.min(0.85, props.grain * 0.9)"
      style="mix-blend-mode: overlay; pointer-events: none"
    />
  </svg>
</template>


<style scoped>
.mandala-canvas {
  width: 100%;
  height: 100%;
  display: block;
}
</style>
