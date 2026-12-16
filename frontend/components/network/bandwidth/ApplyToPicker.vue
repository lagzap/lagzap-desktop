<script setup lang="ts">
import { useLocale } from "vuetify";

/** "Apply to": one card per choice (this app, this folder, or the whole PC),
 * each with its own path and its own Browse. The picked card is outlined. */
const props = defineProps<{
  exePath: string;
  folderPath: string;
  canGoUp?: boolean;
  allowPc?: boolean;
}>();
const emit = defineEmits<{ browseExe: []; browseFolder: []; up: [] }>();
const kind = defineModel<"exe" | "folder" | "pc">({ required: true });

const { t } = useLocale();
const bc = (key: string, ...params: unknown[]) => t(`$vuetify.bandwidthControl.${key}`, ...params);

/** A card picks itself; clicked again while picked, it opens its Browse. */
function pick(value: "exe" | "folder" | "pc") {
  if (kind.value !== value) {
    kind.value = value;
  } else if (value === "exe") {
    emit("browseExe");
  } else if (value === "folder") {
    emit("browseFolder");
  }
}

const cards = computed(() => [
  { value: "exe" as const, title: bc("thisApp"), path: props.exePath },
  { value: "folder" as const, title: bc("everyAppInFolder"), path: props.folderPath },
  ...(props.allowPc ? [{ value: "pc" as const, title: bc("wholePc"), path: "" }] : []),
]);
</script>

<template>
  <div>
    <div class="text-body-small text-medium-emphasis mb-2">
      {{ bc("applyTo") }}
    </div>
    <div
      class="apply-cards"
      role="radiogroup">
      <div
        v-for="card in cards"
        :key="card.value"
        role="radio"
        tabindex="0"
        :aria-checked="kind === card.value"
        class="apply-card"
        :class="{ 'apply-card--on': kind === card.value }"
        @click="pick(card.value)"
        @keydown.enter.prevent="pick(card.value)"
        @keydown.space.prevent="pick(card.value)">
        <span class="apply-card__radio" />
        <div class="apply-card__text">
          <div class="text-body-medium font-weight-medium">
            {{ card.title }}
          </div>
          <div
            v-if="card.value !== 'pc'"
            class="apply-card__path text-body-small text-medium-emphasis text-truncate">
            <span
              v-if="card.path"
              dir="ltr">{{ card.path }}</span>
            <template v-else>
              {{ bc("nothingPicked") }}
            </template>
          </div>
        </div>
        <v-btn
          v-if="card.value === 'folder' && folderPath"
          icon="mdi-arrow-up"
          size="small"
          variant="text"
          :disabled="!canGoUp"
          v-tooltip="bc('folderUp')"
          :aria-label="bc('folderUp')"
          @click.stop="kind = 'folder'; emit('up')" />
        <v-btn
          v-if="card.value !== 'pc'"
          :icon="card.value === 'folder' ? 'mdi-folder-search-outline' : 'mdi-file-search-outline'"
          size="small"
          variant="text"
          v-tooltip="bc('browse')"
          :aria-label="bc('browse')"
          @click.stop="card.value === 'folder' ? emit('browseFolder') : emit('browseExe')" />
      </div>
    </div>
    <div
      v-if="kind === 'folder'"
      class="text-body-small text-medium-emphasis mt-2">
      {{ bc("folderShared") }}
    </div>
  </div>
</template>

<style scoped>
.apply-cards {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.apply-card {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  padding: 10px 8px 10px 14px;
  border: thin solid rgba(var(--v-theme-on-surface), 0.12);
  border-radius: 16px;
  cursor: pointer;
  transition:
    background-color 150ms cubic-bezier(0.2, 0, 0, 1),
    border-color 150ms cubic-bezier(0.2, 0, 0, 1);
}

.apply-card:hover {
  background: rgba(var(--v-theme-on-surface), 0.04);
}

.apply-card--on {
  border-color: rgba(var(--v-theme-on-surface), 0.6);
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.apply-card__radio {
  flex: none;
  width: 18px;
  height: 18px;
  border: 2px solid rgba(var(--v-theme-on-surface), 0.5);
  border-radius: 50%;
  transition: border-color 150ms cubic-bezier(0.2, 0, 0, 1);
}

.apply-card--on .apply-card__radio {
  border-color: rgb(var(--v-theme-on-surface));
  background: radial-gradient(circle, rgb(var(--v-theme-on-surface)) 40%, transparent 45%);
}

.apply-card__text {
  flex: 1 1 auto;
  min-width: 0;
}
</style>
