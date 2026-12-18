<script setup lang="ts">
import { useLocale } from "vuetify";
import type { DeviceLimit } from "~/utils/httpError";

const { t } = useLocale();

const props = defineProps<{ limit: DeviceLimit | null; loading: boolean }>();
const emit = defineEmits<{ replace: [ids: string[]]; cancel: [] }>();

const picked = ref<string[]>([]);
const open = computed(() => props.limit != null);
const single = computed(() => props.limit?.devices.length === 1);
const ready = computed(() => single.value || picked.value.length === props.limit?.required);

watch(() => props.limit, () => (picked.value = []));

function seen(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

function confirm() {
  const ids = single.value ? [props.limit!.devices[0].id] : picked.value;
  emit("replace", ids);
}
</script>

<template>
  <v-dialog :model-value="open" max-width="500" persistent>
    <v-card
      :title="t('$vuetify.auth.deviceLimit.title')"
      :text="single
        ? t('$vuetify.auth.deviceLimit.single', limit?.devices[0]?.name ?? '')
        : t('$vuetify.auth.deviceLimit.pick', limit?.required ?? 1)"
    >
      <v-list v-if="!single" v-model:selected="picked" select-strategy="leaf" lines="two">
        <v-list-item
          v-for="device in limit?.devices"
          :key="device.id"
          :value="device.id"
          :title="device.name"
          :subtitle="seen(device.last_seen_at)"
        />
      </v-list>
      <template #actions>
        <v-btn color="on-surface" variant="text" rounded="xl" :disabled="loading" @click="emit('cancel')">
          {{ t('$vuetify.auth.deviceLimit.cancel') }}
        </v-btn>
        <v-spacer />
        <v-btn color="on-surface" variant="tonal" rounded="xl" :disabled="!ready" :loading="loading" @click="confirm">
          {{ t('$vuetify.auth.deviceLimit.replace') }}
        </v-btn>
      </template>
    </v-card>
  </v-dialog>
</template>
