<script lang="ts" setup generic="T extends string">
import PillToggle from '~/components/common/PillToggle.vue'

/** Pick one of a few values, with the same pills as Internet Routing. A
 * disabled or locked item can't be picked; a locked one shows a lock. */
defineProps<{
  modelValue: T | null | undefined;
  items: { value: T; title: string; disabled?: boolean; locked?: boolean }[];
}>();
const emit = defineEmits<{ 'update:modelValue': [value: T] }>();
</script>

<template>
  <PillToggle
    :model-value="(modelValue ?? '') as T"
    :items="items.map((item) => ({ value: item.value, title: item.title, locked: item.locked || item.disabled }))"
    @update:model-value="(value: T) => emit('update:modelValue', value)"
  />
</template>
