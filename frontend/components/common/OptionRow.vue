<script setup lang="ts">
/** One option on a panel: its label and hint at the start, its control at the
 * end, and anything under both (like a plan lock) below. */
defineProps<{ label: string; hint?: string }>();
</script>

<template>
  <div class="option-row">
    <div class="option-row__main">
      <div class="option-row__text">
        <div class="d-flex align-center ga-2">
          <span class="text-body-medium font-weight-medium">
            {{ label }}
          </span>
          <slot name="label-append" />
        </div>
        <div
          v-if="hint"
          class="text-body-small text-medium-emphasis">
          {{ hint }}
        </div>
      </div>
      <div class="option-row__control">
        <slot />
      </div>
    </div>
    <slot name="below" />
  </div>
</template>

<style scoped>
.option-row__main {
  display: flex;
  align-items: center;
  gap: 16px;
}

.option-row__text {
  flex: 1 1 auto;
  min-width: 0;
}

.option-row__control {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

.option-row__control :deep(.option-select) {
  width: 240px;
  max-width: 50vw;
  flex: none;
}
</style>
