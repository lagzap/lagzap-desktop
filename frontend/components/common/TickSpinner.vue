<script setup lang="ts">
/* A small loading ring that turns in eighths, eight times a second, from a
 * timer. Vuetify's indeterminate progress circular animates its stroke on
 * the page itself at the display's refresh rate (170 frames a second on a
 * fast screen, style, paint and commit on every one); this draws 8 small
 * frames a second and nothing between them. */
const props = withDefaults(defineProps<{ color?: string; size?: number; width?: number }>(), {
  color: undefined,
  size: 16,
  width: 2,
});

const STEPS = 8;
const STEP_MS = 125;

const ring = ref<HTMLElement | null>(null);
let timer: ReturnType<typeof setInterval> | null = null;
let step = 0;

onMounted(() => {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  timer = setInterval(() => {
    if (document.hidden || !ring.value) return;
    step = (step + 1) % STEPS;
    ring.value.style.transform = `rotate(${(step * 360) / STEPS}deg)`;
  }, STEP_MS);
});
onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
});

const colorClass = computed(() => (props.color ? `text-${props.color}` : undefined));
</script>

<template>
  <span
    ref="ring"
    class="tick-spinner"
    :class="colorClass"
    role="progressbar"
    :style="{ width: `${size}px`, height: `${size}px`, borderWidth: `${width}px` }" />
</template>

<style scoped>
.tick-spinner {
  display: inline-block;
  box-sizing: border-box;
  border-style: solid;
  border-radius: 50%;
  border-color: color-mix(in srgb, currentColor 25%, transparent);
  border-top-color: currentColor;
  will-change: transform;
}
</style>
