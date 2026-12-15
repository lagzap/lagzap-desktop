<script setup lang="ts">
import type { Profile } from "~/bindings/github.com/lagzap/zap/data";
import RemovedServerAlert from "~/components/title/RemovedServerAlert.vue";

/** The title's location was removed: one alert. A profile that set its own
 * location, and lost it, gets its own. */
const props = defineProps<{ profiles: Profile[] }>();
const store = useStore();
const cards = computed(() => {
  const seen = new Set<string>();
  const list: { key: string; profile: Profile; own: boolean }[] = [];
  for (const profile of props.profiles) {
    if (store.getRemovedServers(profile.id).length === 0) continue;
    const own = store.ownsLocation(profile.id);
    const key = own ? profile.id : "title";
    if (seen.has(key)) continue;
    seen.add(key);
    list.push({ key, profile, own });
  }
  return list;
});
</script>

<template>
  <v-expand-transition group>
    <RemovedServerAlert
      v-for="card in cards"
      :key="card.key"
      :profile="card.profile"
      :own="card.own"
    />
  </v-expand-transition>
</template>
