<script setup lang="ts">
import { localDigits } from "~/utils/localeFormat";

/** A chart's time range (1m, 5m, 15m, 60m): x-small filter chips, one picked. */
defineProps<{ ranges: readonly string[] }>();
const range = defineModel<string>({ required: true });
</script>

<template>
  <v-chip-group
    v-model="range"
    mandatory
    selected-class="range-tabs__chip--on"
    class="range-tabs"
  >
    <v-chip
      v-for="item in ranges"
      :key="item"
      :value="item"
      variant="tonal"
      size="x-small"
      class="range-tabs__chip"
    >
      {{ localDigits(item) }}
    </v-chip>
  </v-chip-group>
</template>

<style scoped>
.range-tabs {
  flex: none;
  flex-wrap: nowrap;
  padding: 0;
}

.range-tabs__chip {
  font-variant-numeric: tabular-nums;
  opacity: 0.7;
}

.range-tabs__chip--on {
  opacity: 1;
  font-weight: 600;
}
</style>
