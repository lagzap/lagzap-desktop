<script setup lang="ts">
import { computed } from "vue";
import CountryFlag from "vue-country-flag-next";
import { useStore } from "@/stores";

/** Where LagZap sees the connection, as plain text under the plan. Hovering
 * it shows the public IP after a short delay. */
const store = useStore();
const info = computed(() => store.clientInfo);
const location = computed(() =>
  [info.value?.City, info.value?.Region, info.value?.Country].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(", "),
);
const countryCode = computed(() => (/^[A-Za-z]{2}$/.test(info.value?.Country ?? "") ? info.value!.Country : ""));
</script>

<template>
  <v-tooltip v-if="location" :text="info?.IP || ''" :disabled="!info?.IP" location="bottom" open-delay="800">
    <template #activator="{ props: tip }">
      <div v-bind="tip" class="d-flex align-center ga-1 text-body-medium text-medium-emphasis px-1" style="align-self: flex-start; width: fit-content">
        <CountryFlag v-if="countryCode" :country="countryCode" size="small" />
        <span class="text-truncate">{{ location }}</span>
      </div>
    </template>
  </v-tooltip>
</template>
