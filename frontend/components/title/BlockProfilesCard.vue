<script setup lang="ts">
import { useLocale } from "vuetify";
import type { Profile } from "~/bindings/github.com/lagzap/zap/data";
import { useStore } from "@/stores";

const props = defineProps<{ profiles: Profile[] }>();

const { t } = useLocale();
const store = useStore();

const allOn = computed(() => props.profiles.every((p) => store.isProfileActive(p.id)));

async function setProfile(p: Profile, on: boolean) {
  if (!store.appReady || on === store.isProfileActive(p.id)) return;
  await (on ? store.activateProfile(p.id) : store.deactivateProfile(p.id));
}
async function setAll(on: boolean) {
  for (const p of props.profiles) await setProfile(p, on);
}
</script>

<template>
  <v-card variant="flat" class="block-card">
    <template #title>
      <div class="d-flex align-center">
        <span class="text-title-medium flex-grow-1">{{ t("$vuetify.title.blockProfiles") }}</span>
        <v-switch
          inset
          color="info"
          hide-details
          class="flex-grow-0"
          :model-value="allOn"
          :disabled="!store.appReady"
          @update:model-value="setAll(!!$event)"
        />
      </div>
    </template>
    <v-list lines="one" class="pa-0 bg-transparent">
      <template v-for="(p, i) in profiles" :key="p.id">
        <v-divider v-if="i > 0" />
        <v-list-item :title="store.localized(p.name)">
          <template #append>
            <v-switch
              inset
              color="info"
              hide-details
              :model-value="store.isProfileActive(p.id)"
              :disabled="!store.appReady"
              @update:model-value="setProfile(p, !!$event)"
            />
          </template>
        </v-list-item>
      </template>
    </v-list>
  </v-card>
</template>
