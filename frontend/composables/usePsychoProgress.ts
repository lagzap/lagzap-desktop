import { newProgressState, stepProgress, type ProgressState } from "~/utils/psychoProgress";

/**
 * Optimize progress that feels fast and stays honest (see
 * utils/psychoProgress): it follows the real work's pace, never stalls or
 * goes back, seems to speed up toward the end, and reaches 100 only when the
 * work is done.
 */
export function usePsychoProgress(
  realPct: Ref<number> | ComputedRef<number>,
  active: Ref<boolean> | ComputedRef<boolean>
) {
  const displayPct = ref(0);
  let state: ProgressState | null = null;
  let raf = 0;

  function stop() {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  function tick(ts: number) {
    if (!active.value || !state) {
      raf = 0;
      return;
    }
    displayPct.value = stepProgress(state, realPct.value, ts);
    raf = requestAnimationFrame(tick);
  }

  watch(
    active,
    (on) => {
      stop();
      displayPct.value = 0;
      state = null;
      if (on) {
        state = newProgressState(performance.now());
        raf = requestAnimationFrame(tick);
      }
    },
    { immediate: true }
  );

  onUnmounted(stop);

  return displayPct;
}
