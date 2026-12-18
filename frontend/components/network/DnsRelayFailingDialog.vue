<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { Events } from "@wailsio/runtime";
import { useLocale } from "vuetify";

/** Asks what to do when several DNS lookups fail through the relay the user
 * picked by hand in Settings. The backend decides when it has failed enough
 * and sends "dns-relay-failing"; this only reports it. */
interface Failing {
  id: string;
  name: string;
}

const locale = useLocale();
const { t } = locale;
const { getNodeLabel } = useNodeLocationLabel();
const { setDnsRelay } = useSettings(locale);

const failing = ref<Failing | null>(null);
const open = ref(false);

function asFailing(data: unknown): Failing | null {
  const raw = Array.isArray(data) && data.length === 1 ? data[0] : data;
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Partial<Failing>;
  return value.id ? { id: value.id, name: value.name ?? "" } : null;
}

function close() {
  open.value = false;
}

async function useAutomatic() {
  close();
  await setDnsRelay("");
}

const offs: Array<() => void> = [];
onMounted(() => {
  offs.push(
    Events.On("dns-relay-failing", ({ data }: any) => {
      const next = asFailing(data);
      if (!next) return;
      failing.value = next;
      open.value = true;
    }),
  );
});
onUnmounted(() => offs.forEach((off) => off()));
</script>

<template>
  <v-dialog v-model="open" max-width="400" persistent>
    <v-card
      rounded="xl"
      prepend-icon="mdi-dns"
      :title="t('$vuetify.status.dnsRelayFailingTitle')"
      :subtitle="failing ? getNodeLabel(failing.id) || failing.name : ''"
    >
      <v-card-text>
        {{ t("$vuetify.status.dnsRelayFailingBody") }}
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="close">{{ t("$vuetify.status.dnsRelayFailingKeep") }}</v-btn>
        <v-btn variant="tonal" @click="useAutomatic">{{ t("$vuetify.status.dnsRelayFailingAuto") }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
