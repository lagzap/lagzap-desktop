<script setup lang="ts">
import { useLocale } from "vuetify";

// One internet inside an InternetCard: picked or not (a checkbox, or a radio
// when only one can be used), its icon and name, what the append slot shows,
// and its share of the traffic as a bar along its bottom when given.
const props = defineProps<{
  name: string;
  icon: string;
  picked: boolean;
  radio?: boolean;
  /** A switch where the checkbox or radio would be: an option, not a pick. */
  switch?: boolean;
  /** Not connected now (or, with missingText, another problem). */
  missing?: boolean;
  /** What is wrong, instead of "Not connected". */
  missingText?: string;
  disabled?: boolean;
  /** 0..100: its share of new connections. */
  share?: number;
}>();
const emit = defineEmits<{ pick: [] }>();
const { t } = useLocale();

function pick() {
  if (!props.disabled) emit("pick");
}
const color = computed(() => (props.missing ? "warning" : "on-surface"));
</script>

<template>
  <v-list-item
    :class="['internet-row', { 'internet-row--missing': missing }]"
    :disabled="disabled"
    role="checkbox"
    :aria-checked="picked"
    @click="pick"
  >
    <template #prepend>
      <slot name="prepend" />
      <v-icon
        size="20"
        :class="{ 'text-medium-emphasis': !picked && !missing, 'text-warning': missing }">
        {{ icon }}
      </v-icon>
    </template>
    <v-list-item-title
      class="text-body-medium"
      :class="{ 'text-medium-emphasis': !picked && !missing, 'text-warning': missing }">
      {{ name }}
    </v-list-item-title>
    <template #append>
      <span class="internet-row__end">
      <span
        v-if="missing"
        class="text-body-small text-warning">
        {{ missingText || t("$vuetify.title.profile.server.adapterGone") }}
      </span>
      <slot name="append" />
      <v-switch
        v-if="props.switch"
        class="state-only flex-0-0"
        density="compact"
        hide-details
        readonly
        tabindex="-1"
        :model-value="picked"
      />
      <v-radio
        v-else-if="radio"
        hide-details
        class="state-only flex-0-0"
        density="compact"
        :color="color"
        :model-value="picked"
        tabindex="-1"
      />
      <v-checkbox-btn
        v-else
        class="state-only flex-0-0"
        density="compact"
        :color="color"
        :model-value="picked"
        tabindex="-1"
      />
      </span>
    </template>
    <div
      v-if="share !== undefined"
      class="internet-row__share">
      <div
        class="internet-row__share-fill"
        :style="{ width: `${Math.max(0, Math.min(100, share))}%` }" />
    </div>
  </v-list-item>
</template>

<style scoped>
.internet-row {
  --v-list-prepend-gap: 12px;
  overflow: hidden;
  padding-inline: 16px 12px;
  background: rgba(var(--v-theme-on-surface), 0.04);
}
/* Prepend (a drag handle, then the icon) and the end (its notes, ping, then
   the control) are each one even row. */
.internet-row :deep(.v-list-item__prepend) {
  gap: 12px;
}
.internet-row__end {
  display: flex;
  align-items: center;
  gap: 12px;
}
.internet-row--missing {
  background: rgba(var(--v-theme-warning), 0.1);
}
/* Its share of the traffic, inside the row along its bottom. */
.internet-row__share {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 3px;
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.internet-row__share-fill {
  height: 100%;
  background: rgba(var(--v-theme-on-surface), 0.55);
  transition: width 400ms cubic-bezier(0.2, 0, 0, 1);
}
.state-only {
  pointer-events: none;
}
</style>
