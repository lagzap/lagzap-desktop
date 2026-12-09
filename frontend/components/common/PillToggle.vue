<script setup lang="ts" generic="T extends string">
/** Pick one value with Material filter chips (tonal, with a check on the
 * chosen one), like ChipChoice. color tints the chosen chip (a theme color).
 * A locked item can't be picked and shows a lock. Clicking the chosen chip
 * runs its onClick. */
defineProps<{
  items: { value: T; title: string; icon?: string; locked?: boolean; onClick?: () => void }[];
  disabled?: boolean;
  color?: string;
}>();
const value = defineModel<T>({ required: true });

function pick(item: { value: T; onClick?: () => void }) {
  if (value.value === item.value) item.onClick?.();
  else value.value = item.value;
}
</script>

<template>
  <!-- The chips show the value only: the group's own pick is ignored, so a
       click that saves nothing (a dialog closed) leaves no tick behind. -->
  <v-chip-group
    :model-value="value"
    filter
    mandatory
    :disabled="disabled"
    class="pill-toggle"
    @update:model-value="() => {}"
  >
    <v-chip
      v-for="item in items"
      :key="item.value"
      :value="item.value"
      :color="value === item.value ? color : undefined"
      :disabled="disabled || item.locked"
      :prepend-icon="item.icon"
      variant="tonal"
      size="small"
      @click="pick(item)"
    >
      {{ item.title }}
      <v-icon
        v-if="item.locked"
        icon="mdi-lock"
        size="12"
        end />
    </v-chip>
  </v-chip-group>
</template>

<style scoped>
.pill-toggle {
  flex-wrap: nowrap;
  padding: 0;
}
</style>
