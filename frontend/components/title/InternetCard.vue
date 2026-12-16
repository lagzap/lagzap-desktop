<script setup lang="ts">
import { useLocale } from "vuetify";

// A setting about which internets a profile uses, as a card. Off: dashed, in
// the default color, its name and state only. On: solid and tinted, its
// internets listed inside (InternetRow, the default slot). Flat: no box, a
// row among a panel's other options.
const props = defineProps<{
  /** Open groups among its rows (a row group's value). */
  opened?: string[];
  on: boolean;
  title: string;
  icon: string;
  disabled?: boolean;
  /** Cannot be switched here (the state slot says why). */
  locked?: boolean;
  /** Not switched from its head (no checkbox): its rows choose. */
  noToggle?: boolean;
  /** Off here, but on through the settings: solid and lightly tinted. */
  inherited?: boolean;
  /** What the head's checkbox shows, when not the same as on (on through
   * the settings, or set here but off). */
  checked?: boolean;
  /** The checkbox shows neither: it follows the settings. */
  indeterminate?: boolean;
  /** Shows the refresh button (lists the internets again). */
  refresh?: boolean;
  loading?: boolean;
  /** Opened from a tip's Set up: stands out for a moment. */
  highlight?: boolean;
  /** Shows a cog to the Multi Internet page (the internets' own settings). */
  settingsLink?: boolean;
  flat?: boolean;
  /** A switch at the head's end in place of the checkbox. */
  switch?: boolean;
}>();
const emit = defineEmits<{ toggle: []; refresh: []; "update:opened": [list: string[]] }>();
const { t } = useLocale();

const clickable = computed(() => !props.disabled && !props.locked && !props.noToggle);
/** With a switch, only the switch toggles: the head is not a button. */
const headClickable = computed(() => clickable.value && !props.switch);
function onHeadKey(event: KeyboardEvent) {
  if (!headClickable.value) return;
  event.preventDefault();
  toggle();
}
const isChecked = computed(() => props.checked ?? props.on);
function toggle() {
  if (clickable.value) emit("toggle");
}
</script>

<template>
  <div
    :class="[
      'internet-card',
      on ? 'internet-card--on' : 'internet-card--off',
      { 'internet-card--inherited': inherited && !on, 'internet-card--disabled': disabled, 'internets-highlight': highlight, 'internet-card--flat': flat },
    ]"
  >
    <div
      v-ripple="headClickable"
      class="internet-card__head"
      :class="{ 'internet-card__head--click': headClickable, 'internet-card__head--plain': noToggle }"
      :role="headClickable ? 'switch' : undefined"
      :aria-checked="headClickable ? (indeterminate ? 'mixed' : isChecked) : undefined"
      :tabindex="headClickable ? 0 : undefined"
      @click="headClickable && toggle()"
      @keydown.enter="onHeadKey"
      @keydown.space="onHeadKey"
    >
      <v-checkbox-btn
        v-if="!noToggle && !props.switch"
        class="state-only flex-0-0"
        density="compact"
        :color="isChecked ? 'on-surface' : undefined"
        :model-value="isChecked"
        :indeterminate="indeterminate"
        :disabled="locked"
        tabindex="-1"
      />
      <v-icon
        size="20"
        class="ms-1 internet-card__icon">
        {{ icon }}
      </v-icon>
      <div class="internet-card__text">
        <div class="text-body-medium d-flex align-center ga-2">
          {{ title }}
          <slot name="title-append" />
        </div>
        <div class="text-body-small d-flex align-center">
          <slot name="state" />
        </div>
      </div>
      <slot name="action" />
      <v-tooltip
        v-if="refresh"
        :text="t('$vuetify.title.profile.server.directRefresh')"
        location="top"
        open-delay="200">
        <template #activator="{ props: tip }">
          <v-btn color="on-surface"
            v-bind="tip"
            icon
            size="x-small"
            variant="text"
            density="comfortable"
            :loading="loading"
            :disabled="disabled"
            @click.stop="emit('refresh')"
          >
            <v-icon size="15">
              mdi-refresh
            </v-icon>
          </v-btn>
        </template>
      </v-tooltip>
      <v-tooltip
        v-if="settingsLink"
        :text="t('$vuetify.title.profile.multiInternetSettingsLink')"
        location="top"
        open-delay="200">
        <template #activator="{ props: tip }">
          <v-btn color="on-surface"
            v-bind="tip"
            icon
            size="x-small"
            variant="text"
            density="comfortable"
            to="/monitoring"
            :aria-label="t('$vuetify.title.profile.multiInternetSettingsLink')"
            @click.stop
          >
            <v-icon size="15">
              mdi-cog-outline
            </v-icon>
          </v-btn>
        </template>
      </v-tooltip>
      <v-switch
        v-if="props.switch && !noToggle"
        class="flex-0-0 ms-2"
        density="compact"
        hide-details
        :aria-label="title"
        :model-value="isChecked"
        :indeterminate="indeterminate"
        :disabled="locked || disabled"
        @update:model-value="toggle"
      />
    </div>
    <v-list
      v-if="$slots.default"
      segmented
      bg-color="transparent"
      :opened="opened ?? []"
      @update:opened="emit('update:opened', $event as string[])"
      class="internet-card__rows">
      <slot />
    </v-list>
  </div>
</template>

<style scoped>
.internet-card {
  border-radius: 24px;
  transition:
    background-color 200ms cubic-bezier(0.2, 0, 0, 1), border-color 200ms cubic-bezier(0.2, 0, 0, 1);
}
.internet-card--off {
  border: 1.5px dashed rgba(var(--v-theme-on-surface), 0.25);
}
.internet-card--on {
  border: 1.5px solid rgba(var(--v-theme-on-surface), 0.5);
  background: rgba(var(--v-theme-on-surface), 0.07);
}
.internet-card--inherited {
  border-color: rgba(var(--v-theme-on-surface), 0.5);
  background: rgba(var(--v-theme-on-surface), 0.04);
}
/* A row among a panel's other options, with no box of its own. */
.internet-card--flat {
  border: none;
  background: none;
}
.internet-card--flat .internet-card__head {
  padding-inline: 0;
}
.internet-card--flat .internet-card__rows {
  margin: 2px 0 0;
  margin-inline-start: 28px;
}
.internet-card--disabled {
  opacity: 0.6;
}
/* The checkbox, icon and refresh stay level with the name's line when the
   state below it wraps. */
.internet-card__head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 20px 10px 6px;
  border-radius: 23px;
  position: relative;
  overflow: hidden;
  outline: none;
}
.internet-card__head--plain {
  padding-inline-start: 12px;
}
.internet-card__head--click {
  cursor: pointer;
}
.internet-card__head--click:focus-visible {
  box-shadow: inset 0 0 0 2px rgba(var(--v-theme-on-surface), 0.3);
}
.internet-card__icon {
  margin-top: 0;
}
.internet-card__text {
  flex: 1;
  min-width: 0;
  line-height: 1.3;
}
.internet-card__rows {
  margin: 0 10px 10px;
  padding: 0;
}
/* Shows the state only: the head takes the click. */
.state-only {
  pointer-events: none;
}

/* Opened from a tip's Set up: a pulse of the theme color. */
.internets-highlight {
  animation: internets-pulse 0.8s ease-in-out 3;
}
@keyframes internets-pulse {
  50% {
    background: rgba(var(--v-theme-on-surface), 0.22);
  }
}
</style>
