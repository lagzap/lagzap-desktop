import { onScopeDispose, ref, toValue, watch, type MaybeRefOrGetter } from "vue";
import { unrefElement, useResizeObserver, type MaybeComputedElementRef } from "@vueuse/core";

const SNACKBAR_GAP = 8;

/** Snackbars sit on a bottom edge; a floating widget on the same edge tells
 * them its height so they stack above it. Pass the edge (`center`, `start`
 * or `end`), the widget's element and its distance from the window's bottom. */
export function useBottomReserve(
  side: "center" | "start" | "end",
  target: MaybeComputedElementRef,
  bottom: MaybeRefOrGetter<number> = 16,
) {
  const name = `--lz-reserve-${side}`;
  const height = ref(0);

  function apply() {
    const el = unrefElement(target);
    height.value = el ? Math.ceil(el.getBoundingClientRect().height) + toValue(bottom) + SNACKBAR_GAP : 0;
  }

  useResizeObserver(target, apply);
  watch(() => unrefElement(target), apply, { flush: "post" });
  watch(height, (h) => document.documentElement.style.setProperty(name, `${h}px`), { immediate: true });
  onScopeDispose(() => document.documentElement.style.removeProperty(name));
}
