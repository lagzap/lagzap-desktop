<script setup lang="ts" generic="T extends string">
/** Pick one of a few values with Material filter chips: tonal, neutral, and a
 * check on the chosen one. */
defineProps<{
  items: { value: T; title: string }[];
}>();
const value = defineModel<T>({ required: true });
</script>

<template>
  <v-chip-group
    v-model="value"
    filter
    mandatory
    class="chip-choice"
  >
    <v-chip
      v-for="item in items"
      :key="item.value"
      :value="item.value"
      variant="tonal"
      size="small"
    >
      {{ item.title }}
    </v-chip>
  </v-chip-group>
</template>

<style scoped>
.chip-choice {
  flex-wrap: nowrap;
  padding: 0;
}
</style>
