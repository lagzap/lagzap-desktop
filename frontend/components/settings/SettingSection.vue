<script lang="ts" setup>
import {
  PAGE_SECTIONS,
  SECTION_ROWS,
  SETTINGS_QUERY,
  createVisibilityRegistry,
} from '~/components/settings/settingsSearch'

defineProps<{
  id: string;
  title: string;
}>();

const query = inject(SETTINGS_QUERY, null);
const page = inject(PAGE_SECTIONS, null);
const rows = createVisibilityRegistry();
provide(SECTION_ROWS, rows);

const visible = computed(() => !query?.value || rows.anyVisible.value);
const key = Symbol('settingSection');
page?.register(key, visible);
onBeforeUnmount(() => page?.unregister(key));
</script>

<template>
  <section
    v-show="visible"
    :id="id"
    class="setting-section"
  >
    <h2 class="setting-section__title">
      {{ title }}
    </h2>
    <slot />
  </section>
</template>

<style scoped>
.setting-section {
  padding: 4px 0;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.06);
  border-radius: 14px;
  background: rgb(var(--v-theme-surface));
  overflow: hidden;
  scroll-margin-top: 16px;
}

.setting-section + .setting-section {
  margin-top: 14px;
}

.setting-section__title {
  margin: 12px 16px 4px;
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  line-height: 1.4;
  text-transform: uppercase;
  color: rgba(var(--v-theme-on-surface), 0.6);
}
</style>
