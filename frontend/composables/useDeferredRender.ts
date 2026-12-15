import { onMounted, ref } from "vue";

/** Pages that have shown their content once this run: a return to one has no
 * placeholders, only the cards coming in. */
const shown = new Set<string>();

/** A heavy page shows at once: the route switches with its frame and
 * placeholders, and its content renders a frame later (rendering it all
 * first held the old page on screen for a few hundred ms). `seen`: the page
 * was shown before, so it needs no placeholders. */
export function useDeferredRenderState() {
  const key = String(useRoute().name ?? "");
  const seen = shown.has(key);
  const ready = ref(false);
  onMounted(() => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        ready.value = true;
        shown.add(key);
      }),
    );
  });
  return { ready, seen };
}

export function useDeferredRender() {
  return useDeferredRenderState().ready;
}
