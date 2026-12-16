<script setup lang="ts">
import { computed } from "vue";
import { useLocale } from "vuetify";
import { useAccessOffer } from "~/composables/useAccessOffer";
import { localDigits } from "~/utils/localeFormat";

/** The beta or free trial on offer, shown only while there is one to claim. */
const { t } = useLocale();
const { offer, open: offerOpen, screenOpen } = useAccessOffer();
const isTrial = computed(() => offer.value?.kind === "trial");
const title = computed(() =>
  t(
    isTrial.value ? "$vuetify.accessOffer.trialTitle" : "$vuetify.accessOffer.betaTitle",
    localDigits(offer.value?.duration_days ?? 0),
  ),
);
</script>

<template>
  <section v-if="offerOpen" class="lz-panel">
    <div class="lz-panel__head">
      <v-icon icon="mdi-gift-outline" size="20" />
      <span class="text-body-large font-weight-medium">{{ title }}</span>
    </div>
    <div class="text-body-medium text-medium-emphasis">{{ t("$vuetify.accessOffer.subtitle") }}</div>
    <v-btn variant="flat" color="primary" rounded="lg" prepend-icon="mdi-gift-outline" @click="screenOpen = true">
      {{ isTrial ? t("$vuetify.accessOffer.claimTrial") : t("$vuetify.accessOffer.claimBeta") }}
    </v-btn>
  </section>
</template>
