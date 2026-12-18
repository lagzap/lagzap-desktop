<script lang="ts">
export type ThreadAttachment = {
  id: string;
  kind: string;
  name: string;
  size: number;
  durationMs: number;
  mime?: string;
  openable: boolean;
  /** Set while a reply typed here is still being sent: its own bytes. */
  localUrl?: string;
};

const urlCache = new Map<string, { url: string; at: number }>();
// The server's links last 5 minutes; ask again a little before.
const URL_TTL_MS = 240_000;
</script>

<script setup lang="ts">
import { Browser } from "@wailsio/runtime";
import { useLocale } from "vuetify";
import { TicketAttachmentBytes, TicketAttachmentURL } from "~/bindings/github.com/lagzap/lagzap-desktop/service";

const props = defineProps<{ ticketId: string; items: ThreadAttachment[] }>();
const { t } = useLocale();

const urls = ref<Record<string, string>>({});
const failed = ref<Record<string, boolean>>({});
const viewer = ref("");
const voices = ref<Record<string, { blob: Blob; url: string }>>({});

async function urlOf(item: ThreadAttachment): Promise<string> {
  if (item.localUrl) return item.localUrl;
  const hit = urlCache.get(item.id);
  if (hit && Date.now() - hit.at < URL_TTL_MS) return hit.url;
  const url = await TicketAttachmentURL(props.ticketId, item.id);
  urlCache.set(item.id, { url, at: Date.now() });
  return url;
}

async function load(item: ThreadAttachment) {
  if (urls.value[item.id] || failed.value[item.id]) return;
  try {
    urls.value[item.id] = await urlOf(item);
  } catch {
    failed.value[item.id] = true;
  }
}

watch(
  () => props.items,
  (items) => {
    for (const item of items) {
      if (item.kind === "image" && item.openable) void load(item);
      if (item.kind === "audio" && item.openable) void loadVoice(item);
    }
  },
  { immediate: true },
);

const images = computed(() => props.items.filter((i) => i.kind === "image"));
const others = computed(() => props.items.filter((i) => i.kind !== "image"));

const sizeOf = (n: number) => (n >= 1024 * 1024 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** A voice note's bytes, for its waveform; a note still being sent is read
 * from its local copy. */
async function loadVoice(item: ThreadAttachment) {
  if (voices.value[item.id] || failed.value[item.id]) return;
  try {
    let blob: Blob;
    if (item.localUrl) {
      blob = await (await fetch(item.localUrl)).blob();
    } else {
      const bin = atob(await TicketAttachmentBytes(props.ticketId, item.id));
      blob = new Blob([Uint8Array.from(bin, (c) => c.charCodeAt(0))], { type: item.mime || "audio/webm" });
    }
    voices.value[item.id] = { blob, url: URL.createObjectURL(blob) };
  } catch {
    failed.value[item.id] = true;
  }
}

async function openFile(item: ThreadAttachment) {
  try {
    void Browser.OpenURL(await urlOf(item));
  } catch {
    failed.value[item.id] = true;
  }
}

onBeforeUnmount(() => {
  for (const voice of Object.values(voices.value)) URL.revokeObjectURL(voice.url);
});
</script>

<template>
  <div class="ticket-files">
    <div v-if="images.length" class="ticket-files__images" :class="{ 'ticket-files__images--many': images.length > 1 }">
      <button
        v-for="item in images"
        :key="item.id"
        type="button"
        class="ticket-files__image"
        :disabled="!item.openable || !urls[item.id]"
        :aria-label="item.name"
        @pointerdown.stop
        @click="viewer = urls[item.id] ?? ''"
      >
        <img v-if="urls[item.id]" :src="urls[item.id]" :alt="item.name" draggable="false" />
        <v-icon v-else-if="failed[item.id] || !item.openable" icon="mdi-image-off-outline" />
        <v-progress-circular v-else indeterminate size="24" width="2" />
      </button>
    </div>

    <template v-for="item in others" :key="item.id">
      <v-audio
        v-if="item.kind === 'audio' && item.openable && !failed[item.id]"
        :src="voices[item.id]?.url"
        :gap="[0, 12]"
        actions="play progress elapsed"
        class="ticket-files__audio"
      >
        <template #progress="{ props: wave }">
          <v-audio-waveform v-bind="wave" :peaks-source="voices[item.id]?.blob" />
        </template>
      </v-audio>
      <v-chip v-else-if="item.kind === 'log'" variant="tonal" prepend-icon="mdi-text-box-check-outline" class="ticket-files__chip">
        {{ t("$vuetify.tickets.logsSent") }}
      </v-chip>
      <v-chip
        v-else-if="item.kind === 'file' && item.openable && !failed[item.id]"
        variant="tonal"
        prepend-icon="mdi-file-document-outline"
        class="ticket-files__chip"
        @pointerdown.stop
        @click="openFile(item)"
      >
        {{ item.name }}
        <span class="ticket-files__size">{{ sizeOf(item.size) }}</span>
      </v-chip>
      <v-chip v-else variant="tonal" prepend-icon="mdi-paperclip-off" class="ticket-files__chip">
        {{ t("$vuetify.tickets.attachmentGone") }}
      </v-chip>
    </template>

    <v-dialog :model-value="!!viewer" width="auto" :z-index="20100" @update:model-value="viewer = ''">
      <img :src="viewer" alt="" class="ticket-files__viewer" @click="viewer = ''" />
    </v-dialog>
  </div>
</template>

<style scoped>
.ticket-files {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 4px;
}
.ticket-files__images {
  display: grid;
  grid-template-columns: 1fr;
  gap: 4px;
}
.ticket-files__images--many {
  grid-template-columns: 1fr 1fr;
}
.ticket-files__image {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 96px;
  min-height: 96px;
  max-width: 280px;
  overflow: hidden;
  border-radius: 12px;
  background: rgba(var(--v-theme-on-surface), 0.08);
  cursor: zoom-in;
}
.ticket-files__image img {
  display: block;
  width: 100%;
  max-height: 280px;
  object-fit: cover;
}
.ticket-files__audio {
  min-width: 240px;
}
.ticket-files__chip {
  align-self: flex-start;
  max-width: 100%;
}
.ticket-files__size {
  margin-inline-start: 8px;
  opacity: 0.7;
}
.ticket-files__viewer {
  display: block;
  width: auto;
  height: auto;
  max-width: 92vw;
  max-height: 88vh;
  object-fit: contain;
  border-radius: 24px;
  cursor: zoom-out;
}
</style>
