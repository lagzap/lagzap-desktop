<script setup lang="ts">
import { computed, toRef } from "vue";
import { useLocale } from "vuetify";
import { usePsychoProgress } from "~/composables/usePsychoProgress";
import { localDigits } from "~/utils/localeFormat";

/** One internet's row in the Optimize popup. Like the popup's own bar, its
 * number always inches forward (real progress only raises it) and reaches
 * 100 only when this internet is done. */
const props = defineProps<{
  iface: { name?: string; phase?: string; progress?: number };
  running: boolean;
}>();

const { t } = useLocale();

const done = computed(() => props.iface.phase === "done");
const realPct = computed(() => (done.value ? 100 : Math.min(99, Number(props.iface.progress ?? 0))));
const shown = usePsychoProgress(realPct, toRef(props, "running"));
</script>

<template>
  <div class="optimize-ifaces__row">
    <div class="d-flex align-center ga-2 mb-1">
      <v-icon
        :icon="done ? 'mdi-check' : 'mdi-lan'"
        :color="done ? 'success' : undefined"
        size="16"
        class="optimize-ifaces__icon"
      />
      <span class="text-body-medium text-truncate flex-grow-1">
        {{ iface.name || t("$vuetify.routeAnalysis.defaultInterface") }}
      </span>
      <span class="text-body-small text-medium-emphasis lz-num">
        {{ localDigits(Math.floor(shown)) }}%
      </span>
    </div>
    <v-progress-linear
      :color="done ? 'success' : 'on-surface'"
      bg-opacity="0.1"
      height="3"
      rounded="xl"
      :model-value="shown"
    />
  </div>
</template>
