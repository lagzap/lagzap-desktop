<script setup lang="ts">
import ConnectionDetailsBody from "~/components/network/ConnectionDetailsBody.vue";
import { similarConnections } from "~/utils/similarConnections";
import type { Connection } from "~/types/monitoring";

type Row = Connection & { closed: boolean; process_name: string; title_icon: string; title_name: string; profile_name: string };

/** Admin Connections: the clicked row's details beside the table (the table
 * stays usable), with its path, rule and connections like it. */
const props = defineProps<{ items: Row[] }>();
const selectedId = defineModel<string>("selectedId", { default: "" });
const { getNodeLabel } = useNodeLocationLabel();

const open = computed(() => !!selectedId.value);
/** The row as last seen, so a closed connection stays shown, greyed out, and
 * the drawer slides out with its content when the selection clears. */
const last = shallowRef<Row | null>(null);
const row = computed(() => props.items.find((item) => item.id === selectedId.value) ?? null);
watch(row, (value) => {
  if (value) last.value = value;
}, { immediate: true });
const shown = computed(() => row.value ?? last.value);
const similar = computed(() => (shown.value ? similarConnections(shown.value, props.items) : []));

/** Escape closes the panel, unless it is meant for a field or an open menu. */
function onKey(event: KeyboardEvent) {
  if (event.key !== "Escape" || !open.value || event.defaultPrevented) return;
  const target = event.target as HTMLElement | null;
  if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
  // An open menu or select list closes itself on Escape.
  if ((event.target as Element | null)?.closest?.(".v-overlay")) return;
  selectedId.value = "";
}
onMounted(() => window.addEventListener("keydown", onKey));
onUnmounted(() => window.removeEventListener("keydown", onKey));
</script>

<template>
  <!-- A plain column beside the table, not a v-navigation-drawer: a layout
       item inside v-main sent Vuetify's layout into an endless update when
       the page closed, so no other page would open. -->
  <Transition name="side-panel">
    <aside v-if="open && shown" class="side-panel">
    <div :class="{ 'side-panel--closed': shown.closed }">
      <!-- Shown only while open, so it stays live as it slides out. -->
      <ConnectionDetailsBody :connection="shown" :active="true" :show-log="true">
        <template #actions>
          <v-btn icon="mdi-close" size="small" variant="text" color="on-surface" @click="selectedId = ''" />
        </template>
      </ConnectionDetailsBody>
      <div class="px-4 pb-2">
        <div class="text-body-small text-medium-emphasis">Path</div>
        <div class="text-body-medium side-panel__wrap">{{ shown.process || "-" }}</div>
        <div class="text-body-small text-medium-emphasis mt-2">Rule</div>
        <div class="text-body-medium side-panel__wrap">{{ shown.rule || "-" }}</div>
        <div v-if="shown.host" class="text-body-small text-medium-emphasis mt-2">Host</div>
        <div v-if="shown.host" class="text-body-medium side-panel__wrap">{{ shown.host }}</div>
      </div>
      <v-divider class="my-2" />
      <div class="px-4 pb-4">
        <div class="text-title-small mb-1">
          Similar connections <span class="text-medium-emphasis">({{ similar.length }})</span>
        </div>
        <div v-if="!similar.length" class="text-body-medium text-medium-emphasis">None</div>
        <v-list v-else density="compact" class="bg-transparent pa-0">
          <v-list-item
            v-for="other in similar"
            :key="other.id"
            :class="{ 'side-panel--closed': other.closed }"
            rounded="lg"
            @click="selectedId = other.id"
          >
            <v-list-item-title class="text-body-medium">{{ other.host || `${other.destination_ip}:${other.destination_port}` }}</v-list-item-title>
            <v-list-item-subtitle class="text-body-small">
              {{ other.process_name }}   {{ other.network?.toUpperCase() }}   {{ useHumanSpeed((other.upload_speed || 0) + (other.download_speed || 0)) }}   {{ other.node_id ? getNodeLabel(other.node_id) || other.node_id : "Direct" }}
            </v-list-item-subtitle>
          </v-list-item>
        </v-list>
      </div>
    </div>
    </aside>
  </Transition>
</template>

<style scoped>
.side-panel {
  flex: 0 0 380px;
  width: 380px;
  height: 100%;
  overflow-y: auto;
  border-inline-start: thin solid rgba(var(--v-border-color), var(--v-border-opacity));
}

/* Slides in from the end edge; the table narrows as it comes. */
.side-panel-enter-active,
.side-panel-leave-active {
  transition: margin-inline-end 200ms cubic-bezier(0.2, 0, 0, 1), opacity 200ms cubic-bezier(0.2, 0, 0, 1);
}

.side-panel-enter-from,
.side-panel-leave-to {
  margin-inline-end: -380px;
  opacity: 0;
}

.side-panel__wrap {
  word-break: break-all;
}

.side-panel--closed {
  opacity: 0.5;
}
</style>
