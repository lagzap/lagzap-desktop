<script setup lang="ts">
import Container from "~/components/layout/Container.vue";
import { useLocale } from "vuetify";

const { t } = useLocale();
</script>

<template>
  <div>
    <Container>
      <template #header>
        <v-app-bar-title class="text-body-large">
          {{ t("$vuetify.navigation.overview") }}
        </v-app-bar-title>
      </template>

      <NetworkOverview />
    </Container>
  </div>
</template>
