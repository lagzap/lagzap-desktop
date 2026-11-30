<script setup lang="ts">
import ConnectionDetailsBody from "~/components/network/ConnectionDetailsBody.vue";
import type { Connection } from "~/types/monitoring";

/** One Connections row opened up, in a dialog (the body has the details). */
defineProps<{ connection: Connection | null }>();
const open = defineModel<boolean>({ default: false });
</script>

<template>
  <v-dialog v-model="open" max-width="720" scrollable>
    <v-card rounded="lg" class="connection-details">
      <ConnectionDetailsBody :connection="connection" :active="open">
        <template #actions>
          <v-btn icon="mdi-close" size="small" variant="text" color="on-surface" @click="open = false" />
        </template>
      </ConnectionDetailsBody>
    </v-card>
  </v-dialog>
</template>
