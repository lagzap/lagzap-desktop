<script setup lang="ts">
import { ref } from "vue";
import { useLocale } from "vuetify";

/** Redeem a code: the card opens a popup where the code is entered and
 * accepted. The server checks the code and applies what it gives. */
const { t } = useLocale();
const client = useSanctumClient();
const { refreshIdentity } = useSanctumAuth<DataResponse>();

const open = ref(false);
const code = ref("");
const busy = ref(false);
const error = ref("");
const done = ref(false);

function show() {
  code.value = "";
  error.value = "";
  done.value = false;
  open.value = true;
}

async function redeem() {
  const value = code.value.trim();
  if (!value || busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    await client("/redeem", { method: "POST", body: { code: value } });
    done.value = true;
    void refreshIdentity().catch(() => undefined);
  } catch (e: any) {
    const key = e?.data?.message ?? "unknown";
    const text = t(`$vuetify.profile.redeem.errors.${key}`);
    error.value = text === `$vuetify.profile.redeem.errors.${key}` ? t("$vuetify.profile.redeem.errors.unknown") : text;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <button type="button" class="lz-panel summary-card redeem-card" @click="show">
    <div class="lz-panel__head">
      <v-icon icon="mdi-ticket-percent-outline" size="20" />
      <span class="text-body-large font-weight-medium">{{ t("$vuetify.profile.redeem.title") }}</span>
      <v-spacer />
      <v-icon icon="mdi-chevron-right" size="20" class="summary-card__go" />
    </div>
    <div class="text-body-medium text-medium-emphasis">{{ t("$vuetify.profile.redeem.hint") }}</div>
  </button>

  <v-dialog v-model="open" max-width="420">
    <v-card rounded="xl">
      <v-card-title class="pt-5 px-6">{{ t("$vuetify.profile.redeem.title") }}</v-card-title>
      <v-card-text class="d-flex flex-column ga-3 px-6">
        <template v-if="done">
          <div class="d-flex align-center ga-3">
            <v-icon icon="mdi-check-circle-outline" color="success" size="28" />
            <div class="text-body-large">{{ t("$vuetify.profile.redeem.accepted") }}</div>
          </div>
        </template>
        <template v-else>
          <div class="text-body-medium text-medium-emphasis">{{ t("$vuetify.profile.redeem.body") }}</div>
          <v-text-field
            v-model="code"
            :label="t('$vuetify.profile.redeem.label')"
            :error-messages="error"
            variant="solo-filled"
            flat
            density="comfortable"
            hide-details="auto"
            autofocus
            autocomplete="off"
            @update:model-value="error = ''"
            @keydown.enter="redeem"
          />
        </template>
      </v-card-text>
      <v-card-actions class="px-6 pb-5 ga-2">
        <v-btn variant="text" class="text-none" @click="open = false">
          {{ done ? t("$vuetify.profile.redeem.close") : t("$vuetify.profile.redeem.cancel") }}
        </v-btn>
        <v-spacer />
        <v-btn v-if="!done" variant="tonal" rounded="lg" class="text-none" :loading="busy" :disabled="!code.trim()" @click="redeem">
          {{ t("$vuetify.profile.redeem.accept") }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.redeem-card {
  width: 100%;
  font: inherit;
  text-align: start;
  cursor: pointer;
}
</style>
