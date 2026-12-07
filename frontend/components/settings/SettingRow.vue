<script lang="ts" setup>
import { SECTION_ROWS, SETTINGS_QUERY } from '~/components/settings/settingsSearch'

const props = defineProps<{
  label: string;
  hint?: string;
  /** Indented under the option above it, like "Start minimized". */
  sub?: boolean;
  /** Left out of the settings search, like the "Show more options" row. */
  noSearch?: boolean;
}>();

const query = inject(SETTINGS_QUERY, null);
const section = inject(SECTION_ROWS, null);

const matches = computed(() => {
  const q = query?.value ?? '';
  if (!q) return true;
  if (props.noSearch) return false;
  return `${props.label} ${props.hint ?? ''}`.toLowerCase().includes(q);
});

const id = Symbol('settingRow');
section?.register(id, matches);
onBeforeUnmount(() => section?.unregister(id));
</script>

<template>
  <div
    v-show="matches"
    class="setting-row"
    :class="{ 'setting-row--sub': sub }"
  >
    <div class="setting-row__main">
      <div class="setting-row__text">
        <div class="setting-row__label">
          {{ label }}
        </div>
        <div
          v-if="hint"
          class="setting-row__hint"
        >
          {{ hint }}
        </div>
      </div>
      <div class="setting-row__control">
        <slot />
      </div>
    </div>
    <slot name="below" />
  </div>
</template>

<style scoped>
.setting-row {
  padding: 12px 16px;
}

.setting-row + .setting-row {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.05);
}

.setting-row--sub {
  padding-inline-start: 40px;
  background: rgba(var(--v-theme-background), 0.5);
}

.setting-row__main {
  display: flex;
  align-items: center;
  gap: 16px;
}

.setting-row__text {
  flex: 1 1 auto;
  min-width: 0;
}

.setting-row__label {
  font-size: 0.875rem;
  font-weight: 500;
  line-height: 1.4;
}

.setting-row__hint {
  margin-top: 2px;
  font-size: 0.75rem;
  line-height: 1.4;
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}

.setting-row__control {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

/* The same filled field as Internet Routing. */
.setting-row__control :deep(.setting-select) {
  width: 240px;
  max-width: 50vw;
  flex: none;
}

.setting-row__control :deep(.v-btn) {
  letter-spacing: normal;
  text-transform: none;
  font-size: 0.8125rem;
  border-radius: 9px;
}
</style>
