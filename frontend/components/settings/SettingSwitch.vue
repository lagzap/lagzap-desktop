<script lang="ts" setup>
/** The settings on/off switch, the same inset switch as Internet Routing. */
defineProps<{
  modelValue: boolean | null | undefined;
  disabled?: boolean;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();
</script>

<template>
  <v-switch
    :model-value="!!modelValue"
    :disabled="disabled"
    density="compact"
    hide-details
    inset
    class="flex-grow-0"
    @update:model-value="(on) => emit('update:modelValue', !!on)"
  />
</template>
