<script lang="ts" setup generic="T extends string">
/** Joined pills to pick one of a few values, like the theme. */
defineProps<{
  modelValue: T | null | undefined;
  items: { value: T; title: string; disabled?: boolean; locked?: boolean }[];
}>();
const emit = defineEmits<{ 'update:modelValue': [value: T] }>();
</script>

<template>
  <div class="setting-segmented" role="radiogroup">
    <button
      v-for="item in items"
      :key="item.value"
      type="button"
      role="radio"
      class="setting-segmented__item"
      :class="{ 'setting-segmented__item--on': modelValue === item.value }"
      :aria-checked="modelValue === item.value"
      :disabled="item.disabled"
      @click="modelValue !== item.value && emit('update:modelValue', item.value)"
    >
      {{ item.title }}
      <v-icon
        v-if="item.locked"
        icon="mdi-lock"
        size="12"
      />
    </button>
  </div>
</template>

<style scoped>
.setting-segmented {
  display: inline-flex;
  flex: none;
  padding: 3px;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 10px;
  background: rgb(var(--v-theme-background));
}

.setting-segmented__item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 11px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: rgba(var(--v-theme-on-surface), 0.72);
  font-size: 0.75rem;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}

.setting-segmented__item:hover:not(:disabled):not(.setting-segmented__item--on) {
  color: rgb(var(--v-theme-on-surface));
}

.setting-segmented__item:disabled {
  opacity: 0.45;
  cursor: default;
}

.setting-segmented__item:focus-visible {
  outline: 2px solid rgba(var(--v-theme-on-surface), 0.6);
  outline-offset: 1px;
}

.setting-segmented__item--on {
  background: rgba(var(--v-theme-on-surface), 0.14);
  color: rgb(var(--v-theme-on-surface));
  font-weight: 600;
}
</style>
