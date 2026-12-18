<script setup lang="ts">
import { useLocale } from "vuetify";
import type { Profile } from "~/bindings/github.com/lagzap/zap/data";
import { displayPingMsForRelay } from "~/composables/relayPingDisplay";
import { useRegionSelection } from "~/composables/useRegionSelection";
import Ping from "~/components/network/Ping.vue";
import FlagImg from "~/components/common/FlagImg.vue";

/** A profile's picked server, city or country is gone from the server list:
 * says so, and offers the fastest place, Automatic and the location picker. */
const props = defineProps<{ profile: Profile; own?: boolean }>();

const { t } = useLocale();
const store = useStore();
const sel = useRegionSelection(props.profile);
const { routeProbeHistory } = useMonitoringStore();
const p = (key: string, ...params: unknown[]) => t(`$vuetify.title.profile.${key}`, ...params);

const suggestions = computed(() =>
  Object.keys(sel.cityMap.value)
    .map((key) => {
      const route = sel.lowestPingForCity(key);
      const ms = route ? displayPingMsForRelay(route.tag, route, routeProbeHistory.value) : null;
      return { key, tag: route?.tag ?? "", label: sel.getCityLabel(key), country: sel.cityMap.value[key]?.[0]?.country ?? "", ms: ms != null && ms > 0 ? ms : Infinity };
    })
    .filter((c) => Number.isFinite(c.ms))
    .sort((a, b) => a.ms - b.ms)
    .slice(0, 1),
);

const router = useRouter();
const { request } = useTitleMenu();
/** The title page's full location picker. */
function otherLocation() {
  const id = props.profile.title_id ?? "";
  request(id, "location");
  void router.push({ name: "title-id", params: { id } });
}

const busy = ref(false);
async function use(city = "") {
  busy.value = true;
  try {
    await store.setProfileLocation(props.profile.id, city);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="pb-3">
  <v-alert type="warning" variant="tonal" density="compact" rounded="xl" icon="mdi-server-off">
    <div class="d-flex align-center flex-wrap ga-2">
      <div class="flex-grow-1">
        <div class="font-weight-medium">{{ p("serverRemoved") }}</div>
        <div class="text-body-medium">{{ own ? p("serverRemovedProfileHint", store.localized(profile.name)) : p("serverRemovedHint", store.localized(profile.name)) }}</div>
      </div>
      <v-btn
        v-for="city in suggestions"
        :key="city.key"
        variant="tonal"
        color="on-surface"
        size="small"
        class="text-none removed-btn"
        :disabled="!store.appReady || busy"
        @click="use(city.key)"
      >
        <FlagImg v-if="city.country" :country="city.country" :height="12" class="me-2" />
        {{ city.label }}
        <Ping :tag="city.tag" :latency-ms="city.ms" class="ms-2" />
      </v-btn>
      <v-btn
        variant="text"
        color="on-surface"
        size="small"
        class="text-none removed-btn"
        prepend-icon="mdi-lightning-bolt"
        :disabled="!store.appReady || busy"
        @click="use()"
      >
        {{ p("serverAutomatic") }}
      </v-btn>
      <v-btn
        variant="text"
        color="on-surface"
        size="small"
        class="text-none removed-btn"
        prepend-icon="mdi-map-marker-outline"
        :disabled="!store.appReady"
        @click="otherLocation"
      >
        {{ p("serverOther") }}
      </v-btn>
    </div>
  </v-alert>
  </div>
</template>

<style scoped>
.removed-btn {
  color: rgb(var(--v-theme-on-surface));
}

.removed-btn.v-btn--variant-tonal {
  background: rgba(var(--v-theme-on-surface), 0.08);
}

.removed-btn.v-btn--variant-tonal :deep(.v-btn__underlay) {
  background: transparent;
}
</style>
