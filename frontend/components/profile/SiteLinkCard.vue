<script setup lang="ts">
import { computed, ref } from "vue";
import { useLocale } from "vuetify";
import { useStore } from "@/stores";
import { useAccountSite } from "~/composables/useAccountSite";
import { Browser } from "@wailsio/runtime";

/** A card that opens a LagZap site in the browser: lagzap.ir when the
 * connection is in Iran, lagzap.one otherwise. "wiki" opens its /wiki page. "account" opens the
 * account site already signed in (see useAccountSite), on `path` if given. */
const props = defineProps<{ kind: "website" | "wiki" | "account"; path?: string }>();
const { t } = useLocale();
const store = useStore();
const { host: accountHost, openAccount } = useAccountSite();

const tld = computed(() => (store.clientInfo?.Country?.toUpperCase() === "IR" ? "ir" : "one"));
const label = computed(() =>
  props.kind === "account" ? accountHost.value : `lagzap.${tld.value}${props.kind === "wiki" ? "/wiki" : ""}`,
);
const ICONS = { website: "mdi-web", wiki: "mdi-book-open-variant", account: "mdi-account-circle-outline" } as const;

const busy = ref(false);
async function open() {
  if (busy.value) return;
  if (props.kind !== "account") {
    void Browser.OpenURL(`https://${label.value}`);
    return;
  }
  busy.value = true;
  try {
    await openAccount(props.path);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="lz-panel summary-card" role="link" tabindex="0" @click="open" @keydown.enter="open">
    <div class="lz-panel__head">
      <v-icon :icon="ICONS[kind]" size="20" />
      <span class="text-body-large font-weight-medium">{{ t(`$vuetify.profile.${kind}`) }}</span>
      <v-spacer />
      <v-progress-circular v-if="busy" indeterminate size="16" width="2" />
      <v-icon v-else icon="mdi-open-in-new" size="18" class="summary-card__go" />
    </div>
  </section>
</template>

<style scoped>
.summary-card {
  cursor: pointer;
}
</style>
