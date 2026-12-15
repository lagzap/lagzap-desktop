<script setup lang="ts">
import { useLocale } from "vuetify";
import AppLimitDialog from "~/components/network/bandwidth/AppLimitDialog.vue";
import AppRouteDialog from "~/components/network/bandwidth/AppRouteDialog.vue";
import AppTunnelDialog from "~/components/network/bandwidth/AppTunnelDialog.vue";
import type { AppLimit, AppRoute, AppTunnel } from "~/utils/indexedDB";

/** One popup for an app: a speed cap, another internet, or a Dedicated IP
 * (a saved WireGuard config), each on its own tab. Each tab is the same form
 * its own dialog used to be. */
defineProps<{
  name: string;
  limit: { path: string; name: string; limit: AppLimit | null; speed?: number };
  route: { path: string; name: string; route: AppRoute | null };
  tunnel: { path: string; name: string; tunnel: AppTunnel | null; wholePc: boolean };
}>();
const emit = defineEmits<{
  saveLimit: [AppLimit];
  removeLimit: [string];
  saveRoute: [AppRoute];
  removeRoute: [string];
  saveTunnel: [AppTunnel];
  removeTunnel: [string];
}>();
const open = defineModel<boolean>({ default: false });
const tab = defineModel<"cap" | "internet" | "dedicated">("tab", { default: "cap" });

const { t } = useLocale();
const bc = (key: string, ...params: unknown[]) => t(`$vuetify.bandwidthControl.${key}`, ...params);

/** A tab's form closes itself after saving: that closes the popup. */
const closes = (value: boolean) => {
  if (!value) open.value = false;
};
</script>

<template>
  <v-dialog
    v-model="open"
    max-width="520">
    <v-card rounded="xl">
      <v-card-title class="pt-5 px-6 text-truncate">
        {{ name }}
      </v-card-title>
      <v-tabs
        v-model="tab"
        class="px-3"
        density="comfortable">
        <v-tab
          value="cap"
          class="text-none">
          {{ bc("tabCap") }}
        </v-tab>
        <v-tab
          value="internet"
          class="text-none">
          {{ bc("tabInternet") }}
        </v-tab>
        <v-tab
          value="dedicated"
          class="text-none">
          {{ bc("tabDedicated") }}
        </v-tab>
      </v-tabs>
      <v-divider />
      <v-tabs-window v-model="tab">
        <v-tabs-window-item
          value="cap"
          eager>
          <AppLimitDialog
            embedded
            :model-value="open"
            :path="limit.path"
            :name="limit.name"
            :limit="limit.limit"
            :speed="limit.speed"
            @update:model-value="closes"
            @save="emit('saveLimit', $event)"
            @remove="emit('removeLimit', $event)" />
        </v-tabs-window-item>
        <v-tabs-window-item
          value="internet"
          eager>
          <AppRouteDialog
            embedded
            :model-value="open"
            :path="route.path"
            :name="route.name"
            :route="route.route"
            @update:model-value="closes"
            @save="emit('saveRoute', $event)"
            @remove="emit('removeRoute', $event)" />
        </v-tabs-window-item>
        <v-tabs-window-item
          value="dedicated"
          eager>
          <AppTunnelDialog
            embedded
            :model-value="open"
            :path="tunnel.path"
            :name="tunnel.name"
            :tunnel="tunnel.tunnel"
            :whole-pc="tunnel.wholePc"
            @update:model-value="closes"
            @save="emit('saveTunnel', $event)"
            @remove="emit('removeTunnel', $event)" />
        </v-tabs-window-item>
      </v-tabs-window>
    </v-card>
  </v-dialog>
</template>
