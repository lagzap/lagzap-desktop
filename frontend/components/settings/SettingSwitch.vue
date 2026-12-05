<script lang="ts" setup>
/** The settings page's compact on/off switch. */
const props = defineProps<{
  modelValue: boolean | null | undefined;
  disabled?: boolean;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();

function toggle() {
  if (!props.disabled) emit('update:modelValue', !props.modelValue);
}
</script>

<template>
  <button
    type="button"
    role="switch"
    class="setting-switch"
    :class="{ 'setting-switch--on': !!modelValue }"
    :aria-checked="!!modelValue"
    :disabled="disabled"
    @click="toggle"
  >
    <span class="setting-switch__thumb" />
  </button>
</template>

<style scoped>
.setting-switch {
  position: relative;
  flex: none;
  width: 38px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: 11px;
  background: rgba(var(--v-theme-on-surface), 0.16);
  cursor: pointer;
  transition: background-color 160ms ease;
}

.setting-switch:disabled {
  opacity: 0.4;
  cursor: default;
}

.setting-switch:focus-visible {
  outline: 2px solid rgba(var(--v-theme-on-surface), 0.6);
  outline-offset: 2px;
}

.setting-switch__thumb {
  position: absolute;
  top: 3px;
  inset-inline-start: 3px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: rgba(var(--v-theme-on-surface), 0.8);
  transition: inset-inline-start 160ms ease, background-color 160ms ease;
}

.setting-switch--on {
  background: #4a4528;
}

.setting-switch--on .setting-switch__thumb {
  inset-inline-start: 19px;
  background: #e6d785;
}
</style>
