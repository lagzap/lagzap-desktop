<script setup lang="ts">
import type { DataTableHeader } from "vuetify";
import CountryFlag from "vue-country-flag-next";
import { Events } from "@wailsio/runtime";
import Container from "~/components/layout/Container.vue";
import { GetProfiles, GetTitles, SetAllTrafficWatch } from "~/bindings/github.com/lagzap/lagzap-desktop/service";
import type { TrafficConnection } from "~/bindings/github.com/lagzap/lagzap/adapter";

definePageMeta({ layout: "admin", sanctum: { excluded: true } });

/** Every program's connections on this PC, routed by LagZap or not. One row
 * per local port; the remote is the far end last seen on it. */
const store = useStore();
const router = useRouter();
const rows = shallowRef<TrafficConnection[]>([]);
const running = ref(true);
const watcherId = "admin-all-traffic";
const search = ref("");
const onlyNotRouted = ref(false);

let unmounted = false;
// Start and stop calls run one after another, so a late start can never land
// after the stop and leave the watcher on in the core.
let pending: Promise<void> = Promise.resolve();
function setWatch(on: boolean) {
  pending = pending.then(async () => {
    try {
      const list = await SetAllTrafficWatch(watcherId, on);
      if (on && !unmounted) rows.value = list ?? [];
    } catch {
      if (!unmounted) running.value = false;
    }
  });
  return pending;
}
function onVisibility() {
  void setWatch(!document.hidden);
}
let off: (() => void)[] = [];
onMounted(async () => {
  // Listeners and the watch start before any await, so onUnmounted always
  // finds them to remove.
  document.addEventListener("visibilitychange", onVisibility);
  off = [
    Events.On("all-traffic", ({ data }: any) => {
      const list = Array.isArray(data) && Array.isArray(data[0]) ? data[0] : data;
      running.value = true;
      rows.value = (list ?? []) as TrafficConnection[];
    }),
    Events.On("service-started", () => !document.hidden && setWatch(true)),
    Events.On("service-stopped", () => {
      running.value = false;
      rows.value = [];
    }),
  ];
  if (!document.hidden) void setWatch(true);
  try {
    if (!store.titles.length) {
      const titles = Object.values(await GetTitles());
      if (unmounted) return;
      store.titles = titles;
    }
    if (!store.profiles.length) {
      const profiles = Object.values(await GetProfiles());
      if (unmounted) return;
      store.profiles = profiles;
    }
  } catch {
    // service not running: rows show without profile names
  }
});
onUnmounted(() => {
  unmounted = true;
  document.removeEventListener("visibilitychange", onVisibility);
  off.forEach((stop) => stop());
  void setWatch(false);
});

const profileName = (id: string) => {
  const profile = store.profiles.find((p) => p.id === id);
  return profile ? String(store.localized(profile.name) || profile.name?.en || id) : id;
};
const titleIcon = (id: string) => store.titles.find((t) => t.id === id)?.icon_url ?? "";

const items = computed(() =>
  rows.value
    .filter((row) => !onlyNotRouted.value || !row.routed)
    .map((row) => ({
      ...row,
      key: `${row.network}/${row.local_port}`,
      remote: row.remote_ip ? `${row.remote_ip.includes(":") ? `[${row.remote_ip}]` : row.remote_ip}:${row.remote_port}` : "",
      usage: row.download + row.upload,
      speed: row.download_speed + row.upload_speed,
      routed_by: row.routed ? (row.profile_id ? profileName(row.profile_id) : "Routed") : "Not routed",
    })),
);

const headers: DataTableHeader[] = [
  { title: "", key: "network", align: "center", nowrap: true, width: "48px", sortable: false },
  { title: "App", key: "name", align: "start", nowrap: true },
  { title: "Local", key: "local_port", align: "end", nowrap: true, width: "80px" },
  { title: "Remote", key: "remote", align: "start", nowrap: true, width: "230px" },
  { title: "Host", key: "host", align: "start", nowrap: true, width: "240px" },
  { title: "Usage", key: "usage", align: "center", nowrap: true, width: "110px" },
  { title: "Speed", key: "speed", align: "center", nowrap: true, width: "110px" },
  { title: "Routed", key: "routed_by", align: "start", nowrap: true, width: "200px" },
];
</script>

<template>
  <div>
    <Container>
      <Teleport
        defer
        to="#admin-bar-actions">
        <v-checkbox
          v-model="onlyNotRouted"
          label="Not routed only"
          density="compact"
          hide-details
          color="on-surface" />
        <v-text-field
          v-model="search"
          variant="solo-filled"
          flat
          rounded="xl"
          density="compact"
          placeholder="Search"
          prepend-inner-icon="mdi-magnify"
          hide-details
          single-line
          clearable
          style="width: 280px"
        />
      </Teleport>
      <div
        v-if="!running"
        class="pa-6 text-medium-emphasis">
        LagZap is not running.
      </div>
      <v-data-table-virtual
        v-else
        :search="search"
        :filter-keys="['name', 'process', 'local_port', 'remote', 'host', 'country_code', 'routed_by']"
        :headers="headers"
        :items="items"
        item-value="key"
        density="compact"
        fixed-header
        hide-default-footer
        :height="$vuetify.display.height - 64"
        class="bg-transparent"
      >
        <template #item.network="{ item }">
          <NetworkLabel
            :network="item.network"
            class="net-cell" />
        </template>
        <template #item.name="{ item }">
          <div class="d-flex align-center ga-1 app-cell">
            <span
              v-tooltip="item.process"
              class="text-body-medium text-truncate app-cell__name">
              {{ item.name || item.process || "-" }}
            </span>
            <v-btn
              v-if="item.process && !item.process.startsWith(':')"
              v-tooltip="'Draft a profile from this exe'"
              icon="mdi-file-document-edit-outline"
              size="x-small"
              variant="text"
              color="on-surface"
              @click.stop="router.push({ name: 'admin-drafter', query: { path: item.process } })"
            />
          </div>
        </template>
        <template #item.remote="{ item }">
          <div class="d-flex align-center ga-1">
            <CountryFlag
              v-if="item.country_code"
              :country="item.country_code"
              size="small" />
            <span class="text-truncate">
              {{ item.remote || "-" }}
            </span>
          </div>
        </template>
        <template #item.host="{ item }">
          <span
            v-if="item.host"
            v-tooltip="item.host"
            class="d-inline-block text-truncate host-cell">
            {{ item.host }}
          </span>
          <span
            v-else
            class="text-medium-emphasis">
            -
          </span>
        </template>
        <template #item.usage="{ item }">
          {{ useHumanSize(item.usage) }}
        </template>
        <template #item.speed="{ item }">
          {{ useHumanSpeed(item.speed) }}
        </template>
        <template #item.routed_by="{ item }">
          <div class="d-flex align-center ga-2">
            <v-avatar
              v-if="item.title_id && titleIcon(item.title_id)"
              size="18"
              rounded="sm">
              <v-img :src="titleIcon(item.title_id)" />
            </v-avatar>
            <span
              class="text-truncate"
              :class="{ 'text-medium-emphasis': !item.routed }">
              {{ item.routed_by }}
            </span>
          </div>
        </template>
      </v-data-table-virtual>
    </Container>
  </div>
</template>

<style scoped>
.net-cell {
  font-size: 0.5625rem;
  letter-spacing: 0.02em;
}

.app-cell {
  max-width: 240px;
}

.app-cell__name {
  min-width: 0;
}

.host-cell {
  max-width: 230px;
  vertical-align: middle;
}
</style>
