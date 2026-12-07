import { computed } from "vue";
import { useLocalStorage } from "@vueuse/core";

/** Titles turned on once stay in the sidebar until removed; removing one also
 * hides it from Recent until it is turned on again. Saved on this PC. */
const kept = useLocalStorage<string[]>("lz-kept-titles", []);
const hidden = useLocalStorage<string[]>("lz-recent-hidden", []);

export function useKeptTitles() {
  const keptIds = computed(() => new Set(kept.value));
  const hiddenIds = computed(() => new Set(hidden.value));

  /** Turned on: kept in the sidebar, back in Recent. */
  function noteActive(ids: string[]) {
    const add = ids.filter((id) => !keptIds.value.has(id));
    if (add.length) kept.value = [...kept.value, ...add];
    if (ids.some((id) => hiddenIds.value.has(id))) {
      hidden.value = hidden.value.filter((id) => !ids.includes(id));
    }
  }

  function removeFromRecent(id: string) {
    kept.value = kept.value.filter((other) => other !== id);
    if (!hiddenIds.value.has(id)) hidden.value = [...hidden.value, id];
  }

  return {
    isKept: (id: string) => keptIds.value.has(id),
    isHiddenFromRecent: (id: string) => hiddenIds.value.has(id),
    noteActive,
    removeFromRecent,
  };
}
