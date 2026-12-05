import { computed, shallowReactive, type InjectionKey, type Ref } from 'vue'

/** Children report whether they match the settings search; the parent hides
 * itself when none do. */
export type VisibilityRegistry = {
  register: (id: symbol, visible: Ref<boolean>) => void
  unregister: (id: symbol) => void
  anyVisible: Ref<boolean>
}

export function createVisibilityRegistry(): VisibilityRegistry {
  const entries = shallowReactive(new Map<symbol, Ref<boolean>>())
  return {
    register: (id, visible) => void entries.set(id, visible),
    unregister: (id) => void entries.delete(id),
    anyVisible: computed(() => [...entries.values()].some((visible) => visible.value)),
  }
}

/** Lower-cased search text typed on the settings page; empty shows all. */
export const SETTINGS_QUERY: InjectionKey<Ref<string>> = Symbol('settingsQuery')
export const SECTION_ROWS: InjectionKey<VisibilityRegistry> = Symbol('sectionRows')
export const PAGE_SECTIONS: InjectionKey<VisibilityRegistry> = Symbol('pageSections')
