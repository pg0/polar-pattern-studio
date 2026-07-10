<script setup lang="ts">
import { computed } from 'vue';
import { getShape } from '../lib/shapes';

const props = defineProps<{
  shapeId: string;
  modelValue: Record<string, number>;
}>();

const emit = defineEmits<{ (e: 'update:modelValue', value: Record<string, number>): void }>();

const shape = computed(() => getShape(props.shapeId));

const paramKeys = computed(() => Object.keys(shape.value.defaults));

function valueFor(key: string): number {
  return props.modelValue[key] ?? shape.value.defaults[key] ?? 0;
}

function rangeFor(key: string) {
  return shape.value.ranges?.[key] ?? { min: 0, max: Math.max(2, valueFor(key) * 2 || 2), step: 0.01 };
}

function onInput(key: string, raw: string) {
  const value = Number(raw);
  if (Number.isNaN(value)) return;
  emit('update:modelValue', { ...props.modelValue, [key]: value });
}
</script>

<template>
  <div class="shape-params">
    <label v-for="key in paramKeys" :key="key" class="param-row">
      <span class="param-label">{{ key }}</span>
      <input
        type="range"
        :min="rangeFor(key).min"
        :max="rangeFor(key).max"
        :step="rangeFor(key).step"
        :value="valueFor(key)"
        @input="onInput(key, ($event.target as HTMLInputElement).value)"
      />
      <input
        type="number"
        class="param-number"
        :min="rangeFor(key).min"
        :max="rangeFor(key).max"
        :step="rangeFor(key).step"
        :value="valueFor(key)"
        @input="onInput(key, ($event.target as HTMLInputElement).value)"
      />
    </label>
    <p v-if="paramKeys.length === 0" class="param-empty">No parameters for this shape.</p>
  </div>
</template>

<style scoped>
.shape-params {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.param-row {
  display: grid;
  grid-template-columns: 5.5rem 1fr 3.5rem;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.8rem;
}
.param-label {
  text-transform: capitalize;
  color: var(--text-dim);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.param-number {
  width: 100%;
}
.param-empty {
  color: var(--text-dim);
  font-size: 0.8rem;
  margin: 0;
}
</style>
