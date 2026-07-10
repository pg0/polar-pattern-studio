<script setup lang="ts">
import { reactive } from 'vue';
import type { RingConfig } from '../lib/state';
import RingConfigFields from './RingConfigFields.vue';

const props = defineProps<{
  ringConfigs: RingConfig[];
  symmetry: number;
}>();

/** Resulting node count for a polar ring (shown in the header). */
function nodeCount(cfg: RingConfig, i: number): number {
  if (cfg.countMode === 'single') return 1;
  const n = Math.max(1, Math.round(props.symmetry));
  const mult = cfg.countMode === 'even' ? cfg.countDensity * (i + 1) : cfg.countDensity;
  return n * Math.max(1, Math.round(mult));
}

const emit = defineEmits<{
  (e: 'remove-ring', index: number): void;
  (e: 'add-ring'): void;
}>();

const open = reactive<Record<number, boolean>>({ 0: true });
function toggle(index: number) {
  open[index] = !open[index];
}
</script>

<template>
  <div class="ring-editor">
    <div v-for="(cfg, i) in props.ringConfigs" :key="i" class="ring-item">
      <div class="ring-header">
        <button type="button" class="ring-toggle" @click="toggle(i)">
          <span>Ring {{ i + 1 }} - {{ cfg.shape }} <span class="ring-count">· {{ nodeCount(cfg, i) }}</span></span>
          <span class="chev">{{ open[i] ? '−' : '+' }}</span>
        </button>
        <button
          type="button"
          class="ring-x"
          title="Remove this ring"
          :disabled="props.ringConfigs.length <= 1"
          @click="emit('remove-ring', i)"
        >
          ✕
        </button>
      </div>
      <div v-show="open[i]" class="ring-body">
        <RingConfigFields :cfg="cfg" :symmetry="props.symmetry" :ring-index="i" />
        <button type="button" class="btn-danger" @click="emit('remove-ring', i)">Remove ring</button>
      </div>
    </div>

    <button type="button" class="btn-add" @click="emit('add-ring')">+ Add ring</button>
  </div>
</template>

<style scoped>
.ring-editor {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.ring-item {
  border: 1px solid var(--border);
  border-radius: 6px;
  overflow: hidden;
}
.ring-header {
  display: flex;
  align-items: stretch;
  background: var(--panel-alt);
}
.ring-count {
  color: var(--text-dim);
  font-weight: 400;
}
.ring-toggle {
  flex: 1;
  min-width: 0;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.5rem 0.75rem;
  background: transparent;
  color: var(--text);
  border: none;
  cursor: pointer;
  font-size: 0.85rem;
  text-transform: capitalize;
}
.ring-x {
  flex-shrink: 0;
  width: 2rem;
  border: none;
  border-left: 1px solid var(--border);
  background: transparent;
  color: #e07a7a;
  cursor: pointer;
  font-size: 0.8rem;
  line-height: 1;
}
.ring-x:hover:not(:disabled) {
  background: #3a2020;
}
.ring-x:disabled {
  color: var(--text-dim);
  opacity: 0.4;
  cursor: not-allowed;
}
.ring-body {
  padding: 0.6rem 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  background: var(--panel);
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
  gap: 1rem;
}
.checkbox {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.8rem;
}
.btn-danger {
  align-self: flex-start;
  background: transparent;
  color: #e07a7a;
  border: 1px solid #5c2a2a;
  border-radius: 4px;
  padding: 0.25rem 0.6rem;
  cursor: pointer;
  font-size: 0.75rem;
}
.btn-add {
  background: var(--accent);
  color: #0b0b12;
  border: none;
  border-radius: 6px;
  padding: 0.5rem;
  cursor: pointer;
  font-weight: 600;
  font-size: 0.85rem;
}
</style>
