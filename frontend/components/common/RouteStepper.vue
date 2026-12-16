<script setup lang="ts">
import { useLocale } from "vuetify";
import { localDigits } from "~/utils/localeFormat";

/** A route count: its name, a reset button while it has its own number,
 * then the number with small up and down buttons. */
const props = defineProps<{
  label: string;
  value: number;
  custom?: boolean;
  min?: number;
  max?: number;
  disabled?: boolean;
}>();
const emit = defineEmits<{ update: [value: number]; reset: [] }>();

const { t } = useLocale();

function step(v: number | null) {
  if (v != null && v !== props.value) emit("update", v);
}
</script>

<template>
  <div
    class="route-stepper"
    :class="{ 'route-stepper--disabled': disabled }">
    <div class="route-stepper__text">
      <span class="text-body-medium font-weight-medium">
        {{ label }}
      </span>
      <v-btn
        v-if="custom"
        v-tooltip="t('$vuetify.settings.multiInternetPage.routesReset')"
        icon="mdi-restore"
        size="x-small"
        variant="text"
        density="comfortable"
        :disabled="disabled"
        :aria-label="t('$vuetify.settings.multiInternetPage.routesReset')"
        @click="emit('reset')" />
    </div>
    <div class="route-stepper__control">
      <span class="route-stepper__value lz-num">
        {{ localDigits(value) }}
      </span>
      <v-number-input
        :model-value="value"
        :min="min ?? 0"
        :max="max"
        :disabled="disabled"
        :aria-label="label"
        variant="outlined"
        density="compact"
        hide-details
        hide-input
        @update:model-value="step" />
    </div>
  </div>
</template>

<style scoped>
.route-stepper {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.route-stepper--disabled {
  opacity: 0.6;
}

.route-stepper__text {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1 1 auto;
  min-width: 0;
}

.route-stepper__control {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

.route-stepper__value {
  min-width: 16px;
  text-align: end;
  font-size: 1rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.route-stepper__control :deep(.v-number-input) {
  flex: none;
}
</style>
