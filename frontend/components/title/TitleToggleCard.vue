<script setup lang="ts">
import type { Title } from "~/bindings/github.com/lagzap/zap/data";
import TitleAvatar from "~/components/plan/TitleAvatar.vue";
import { usePlanAccess } from "~/composables/usePlanAccess";

/** A title's card as in Apps & Games: its icon and name, and a dot that turns
 * into a switch on hover. Turning it on or off is the global title state. */
const props = defineProps<{ title: Title; detail?: string; iconOnly?: boolean }>();
const store = useStore();
const { titleUnavailable } = usePlanAccess();

const on = computed(() => store.isTitleActive(props.title.id));
const disabled = computed(() => store.titleComingSoon(props.title.id) || titleUnavailable(props.title.id));

async function toggle() {
  if (disabled.value) return;
  try {
    await store.toggleTitleState(props.title);
  } catch (e) {
    console.error("title toggle card", e);
  }
}
</script>

<template>
  <button
    v-if="iconOnly"
    type="button"
    class="title-toggle-tile"
    :aria-label="store.titleName(title.name)"
    :aria-pressed="on"
    :disabled="disabled"
    @click="toggle"
  >
    <span class="title-toggle-tile__avatar">
      <TitleAvatar :size="40" :image="title.icon_url" />
      <span class="title-toggle-tile__badge" :class="{ 'title-toggle-tile__badge--on': on }" />
    </span>
    <span class="title-toggle-tile__name text-body-small text-truncate">{{ store.titleName(title.name) }}</span>
  </button>
  <v-card v-else class="title-toggle-card py-1 mb-1" :aria-label="store.titleName(title.name)">
    <v-list-item :title="iconOnly ? undefined : store.titleName(title.name)" :subtitle="iconOnly ? undefined : detail">
      <template #prepend>
        <TitleAvatar :size="40" :image="title.icon_url" class="me-4" />
      </template>
      <template #append>
        <span
          class="title-toggle-card__toggle"
          :class="{ 'title-toggle-card__toggle--disabled': disabled }"
          @click.stop.prevent="toggle"
        >
          <v-btn
            class="title-toggle-card__dot"
            :color="on ? 'green' : 'secondary'"
            :icon="on ? 'mdi-circle-medium' : 'mdi-circle-small'"
            variant="text"
            size="md"
            tabindex="-1"
            :disabled="disabled"
          />
          <v-switch
            class="title-toggle-card__switch"
            inset
            color="green"
            thumb-color="white"
            true-icon="mdi-check"
            :false-icon="null"
            density="compact"
            hide-details
            readonly
            :model-value="on"
            :disabled="disabled"
          />
        </span>
      </template>
    </v-list-item>
  </v-card>
</template>

<style scoped>
.title-toggle-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  width: 4.5rem;
  padding: 6px 4px;
  border: 0;
  border-radius: 10px;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
  transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1);
}

.title-toggle-tile:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.title-toggle-tile:disabled {
  cursor: default;
  opacity: 0.5;
}

.title-toggle-tile__avatar {
  position: relative;
  display: inline-flex;
}

.title-toggle-tile__badge {
  position: absolute;
  right: -2px;
  bottom: -2px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 2px solid rgb(var(--v-theme-surface));
  background: rgb(var(--v-theme-secondary));
}

.title-toggle-tile__badge--on {
  background: #4caf50;
}

.title-toggle-tile__name {
  max-width: 100%;
}

.title-toggle-card__toggle {
  position: relative;
  width: 36px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.title-toggle-card__toggle--disabled {
  cursor: default;
}

.title-toggle-card__dot,
.title-toggle-card__switch {
  transition:
    transform 200ms cubic-bezier(0.2, 0, 0, 1), opacity 200ms cubic-bezier(0.2, 0, 0, 1);
}

.title-toggle-card__dot {
  pointer-events: none;
}

.title-toggle-card__dot :deep(.v-icon) {
  font-size: 20px;
}

.title-toggle-card__switch {
  position: absolute;
  top: 50%;
  left: 50%;
  width: max-content;
  flex: none;
  margin: 0;
  opacity: 0;
  pointer-events: none;
  transform: translate(-50%, -50%) scale(0);
}

.title-toggle-card__switch :deep(.v-selection-control) {
  min-height: 0;
}

.title-toggle-card:hover .title-toggle-card__dot,
.title-toggle-card:focus-within .title-toggle-card__dot {
  opacity: 0;
  transform: scale(0);
}

.title-toggle-card:hover .title-toggle-card__switch,
.title-toggle-card:focus-within .title-toggle-card__switch {
  opacity: 1;
  transform: translate(-50%, -50%) scale(0.6);
}
</style>
