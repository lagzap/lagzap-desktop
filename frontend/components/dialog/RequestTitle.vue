<script setup lang="ts">
import { Dialogs } from "@wailsio/runtime";
import { useLocale } from "vuetify";
import FlagImg from "~/components/common/FlagImg.vue";
import { NodeFlag } from "~/bindings/github.com/lagzap/zap/data";
import { displayAlert, displayError } from "~/composables/alert";
import { useTicketQuickAccess } from "~/composables/useTicketQuickAccess";
import {
  SendTitleCapture,
  StartTitleRecording,
  StopTitleRecording,
  TitleRecordingStatus,
} from "~/bindings/github.com/lagzap/lagzap-desktop/service";

type Step = "choose" | "name" | "pick" | "record" | "review" | "sending";
type SendStage = "request" | "recording" | "done" | "failed";

interface Recording {
  recording: boolean;
  exe_name: string;
  duration_ms: number;
  match_detected: boolean;
  servers: number;
  ports: number;
  rows: unknown[];
}

const dialog = defineModel<boolean>({
  required: true,
  default: false,
});

const locale = useLocale();
const { t } = locale;
const tickets = useTicketsStore();
const { visitTicket } = useTicketQuickAccess();

const step = ref<Step>("choose");
const helping = ref(false);
const titleName = ref("");
const body = ref("");
const path = ref("");
const live = ref<Recording | null>(null);
const report = ref<Recording | null>(null);
const submitting = ref(false);
const starting = ref(false);
const nothingYet = ref(false);
const form = ref();
const trouble = ref(false);
const relayId = ref("");
const sendStage = ref<SendStage>("request");
const sendError = ref("");
const sendDetail = ref("");
const failedAt = ref<"request" | "recording">("recording");
const ticketId = ref("");
const recordId = ref("");
const reportUuid = ref("");
const store = useStore();
let timer: ReturnType<typeof setInterval> | undefined;

const recording = computed(() => step.value === "record");

const relays = computed(() => {
  const seen = new Set<string>();
  return Object.values(store.nodes)
    .filter(
      (node) =>
        (node.flags & NodeFlag.NodeFlag_NODE_FLAG_RELAY) !== 0 &&
        (node.flags & NodeFlag.NodeFlag_NODE_FLAG_ROUTE_HIGH_TRAFFIC) !== 0 &&
        (node.flags & NodeFlag.NodeFlag_NODE_FLAG_MAINTENANCE) === 0,
    )
    .map((node) => ({
      id: node.id,
      city: String(store.localized(node.city) || node.country),
      country: node.country,
    }))
    .filter((item) => {
      const key = `${item.country}|${item.city}`;
      return seen.has(key) ? false : (seen.add(key), true);
    })
    .sort((a, b) => a.city.localeCompare(b.city));
});

const sendProgress = computed(
  () => ({ request: 10, recording: 55, done: 100, failed: 55 })[sendStage.value],
);
const canRetry = computed(() => sendStage.value === "failed");

function stageIcon(stage: "request" | "recording") {
  if (sendStage.value === "failed") {
    if (stage === failedAt.value) return "mdi-alert-circle-outline";
    return stage === "request" ? "mdi-check-circle-outline" : "mdi-circle-outline";
  }
  const order = { request: 0, recording: 1, done: 2 };
  const at = order[sendStage.value];
  const mine = order[stage];
  if (at > mine) return "mdi-check-circle-outline";
  return at === mine ? "mdi-progress-clock" : "mdi-circle-outline";
}
const isDirty = computed(
  () => !!titleName.value.trim() || !!body.value.trim() || !!path.value,
);

const rules = {
  required: (v: string) => !!v?.trim() || t("$vuetify.tickets.required"),
  subjectMax: (v: string) =>
    !v || v.length <= 120 || t("$vuetify.tickets.subjectTooLong"),
};

const stepNumber = computed(() => {
  if (step.value === "pick") return 2;
  if (step.value === "record" || step.value === "review" || step.value === "sending") return 3;
  return 1;
});

const status = computed(() => {
  if (live.value?.match_detected) return "InMatch";
  if (live.value?.rows.length) return "Connected";
  return "Waiting";
});

function formatDuration(ms: number) {
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function stopPolling() {
  if (timer) {
    clearInterval(timer);
    timer = undefined;
  }
}

async function poll() {
  try {
    live.value = (await TitleRecordingStatus()) as unknown as Recording;
  } catch {
    // next tick retries
  }
}

async function endRecording() {
  stopPolling();
  try {
    return (await StopTitleRecording()) as unknown as Recording;
  } catch (error) {
    displayError(error, locale);
    return null;
  }
}

/** A request being written (its name, details, folder or recording review):
 * closing the dialog keeps it, and opening again carries on from there. A
 * sent, discarded or cancelled-at-the-start one begins anew. */
const resumable = computed(
  () => isDirty.value && !ticketId.value && (step.value === "name" || step.value === "pick" || step.value === "review"),
);

watch(dialog, async (open) => {
  if (open) {
    if (resumable.value) return;
    step.value = "choose";
    helping.value = false;
    titleName.value = "";
    body.value = "";
    path.value = "";
    trouble.value = false;
    relayId.value = "";
    ticketId.value = "";
    recordId.value = "";
    reportUuid.value = "";
    sendError.value = "";
    sendDetail.value = "";
    live.value = null;
    report.value = null;
    nothingYet.value = false;
    return;
  }
  if (recording.value) {
    await endRecording();
  }
});

onBeforeUnmount(() => {
  stopPolling();
  if (recording.value) {
    void StopTitleRecording();
  }
});

async function browse(folder: boolean) {
  try {
    const picked = await Dialogs.OpenFile({
      Title: t("$vuetify.tickets.requestPickTitle"),
      CanChooseFiles: !folder,
      CanChooseDirectories: folder,
      Filters: folder
        ? undefined
        : [{ DisplayName: "Game (*.exe)", Pattern: "*.exe" }],
    });
    if (typeof picked === "string" && picked) {
      path.value = picked;
    }
  } catch {
    // dialog closed
  }
}

async function nextFromName() {
  const { valid } = await form.value.validate();
  if (!valid) {
    return;
  }
  if (helping.value) {
    step.value = "pick";
    return;
  }
  await submit();
}

async function startRecording() {
  if (starting.value) {
    return;
  }
  if (!path.value) {
    displayAlert(t("$vuetify.tickets.requestPickFirst"), "warning");
    return;
  }
  if (trouble.value && !relayId.value) {
    displayAlert(t("$vuetify.tickets.requestPickRelayFirst"), "warning");
    return;
  }
  starting.value = true;
  try {
    await StartTitleRecording(path.value, trouble.value ? relayId.value : "");
    live.value = null;
    nothingYet.value = false;
    step.value = "record";
    timer = setInterval(poll, 1000);
  } catch (error) {
    displayError(error, locale);
  } finally {
    starting.value = false;
  }
}

async function finish() {
  await poll();
  if (!live.value?.rows.length) {
    nothingYet.value = true;
    return;
  }
  const last = await endRecording();
  if (!last) {
    return;
  }
  report.value = last;
  step.value = "review";
}

async function discard() {
  await endRecording();
  step.value = "choose";
  dialog.value = false;
}

async function submit() {
  if (submitting.value) {
    return;
  }
  submitting.value = true;
  try {
    const ticket = await tickets.createTicket(
      "request",
      titleName.value.trim(),
      body.value.trim(),
      null,
      null,
    );
    displayAlert(t("$vuetify.tickets.requestSubmitted"), "success");
    step.value = "choose";
    dialog.value = false;
    if (ticket?.id) {
      void visitTicket(ticket.id);
      tickets.openTicketPopup(ticket.id);
    }
  } catch (error) {
    displayError(error, locale);
  } finally {
    submitting.value = false;
  }
}

function uploadRecording(id: string, recorded: Recording | null) {
  return SendTitleCapture(
    id,
    titleName.value.trim(),
    reportUuid.value,
    recorded as never,
  );
}

async function sendRecording() {
  if (submitting.value) {
    return;
  }
  submitting.value = true;
  step.value = "sending";
  sendError.value = "";
  sendDetail.value = "";
  reportUuid.value ||= crypto.randomUUID();
  try {
    if (!ticketId.value) {
      sendStage.value = "request";
      const ticket = await tickets.createTicket(
        "request",
        titleName.value.trim(),
        body.value.trim(),
        null,
        null,
      );
      ticketId.value = ticket?.id ?? "";
    }
    sendStage.value = "recording";
    recordId.value = String(await uploadRecording(ticketId.value, report.value));
    sendStage.value = "done";
  } catch (error) {
    failedAt.value = sendStage.value === "request" ? "request" : "recording";
    sendStage.value = "failed";
    const raw = error instanceof Error ? error.message : String(error);
    if (raw.includes("upload_unavailable")) {
      sendError.value = t("$vuetify.tickets.requestUploadUnavailable");
      sendDetail.value =
        "this app version has no message for sending recordings (CREATE_TITLE_CAPTURE), nothing was sent to the server";
    } else {
      sendError.value = t("$vuetify.tickets.requestSendFailed");
      sendDetail.value = raw;
    }
    console.error("title capture send failed at", failedAt.value, raw);
  } finally {
    submitting.value = false;
  }
}

function openRequest() {
  const id = ticketId.value;
  dialog.value = false;
  if (id) {
    void visitTicket(id);
    tickets.openTicketPopup(id);
  }
}

function back() {
  step.value = step.value === "pick" ? "name" : "choose";
}

function choose(help: boolean) {
  helping.value = help;
  step.value = "name";
}
</script>

<template>
  <v-dialog
    v-model="dialog"
    max-width="560"
    :persistent="isDirty || submitting || recording || step === 'sending'"
  >
    <v-card
      :title="t('$vuetify.tickets.requestTitleDialog')"
      :subtitle="
        step !== 'choose' && step !== 'name'
          ? t('$vuetify.tickets.requestStepOf', stepNumber, 3)
          : t('$vuetify.tickets.requestTitleHint')
      "
    >
      <template #append>
        <v-btn color="on-surface"
          icon="mdi-close"
          variant="text"
          :disabled="submitting || step === 'sending'"
          :aria-label="t('$vuetify.close')"
          @click="dialog = false"
        />
      </template>
      <v-card-text>
        <v-window
          v-model="step"
          :touch="false">
          <v-window-item value="choose">
            <v-card
              variant="text"
              prepend-icon="mdi-send-outline"
              :title="t('$vuetify.tickets.requestNameOnlyTitle')"
              :subtitle="t('$vuetify.tickets.requestNameOnlyText')"
              @click="choose(false)"
            />
            <v-card
              variant="text"
              prepend-icon="mdi-radar"
              @click="choose(true)"
            >
              <template #title>
                <span class="d-flex align-center ga-2">
                  {{ t("$vuetify.tickets.requestHelpTitle") }}
                  <v-chip
                    size="x-small"
                    variant="tonal"
                  >
                    {{ t("$vuetify.tickets.requestRecommended") }}
                  </v-chip>
                </span>
              </template>
              <template #subtitle>
                <span class="text-wrap">
                  {{ t("$vuetify.tickets.requestHelpText") }}
                </span>
              </template>
            </v-card>
          </v-window-item>
          <v-window-item value="name">
            <v-form
              ref="form"
              @submit.prevent="nextFromName"
            >
              <v-text-field color="on-surface"
                v-model="titleName"
                :label="t('$vuetify.tickets.requestTitleName')"
                :rules="[rules.required, rules.subjectMax]"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                class="mt-2 mb-3"
                maxlength="120"
                counter
              />
              <v-textarea color="on-surface"
                v-if="!helping"
                v-model="body"
                :label="t('$vuetify.tickets.requestTitleDetails')"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                rows="3"
                auto-grow
                :hint="t('$vuetify.tickets.requestTitleDetailsHint')"
                persistent-hint
              />
            </v-form>
          </v-window-item>
          <v-window-item value="pick">
            <p class="text-body-medium text-medium-emphasis mb-3">
              {{ t("$vuetify.tickets.requestPickHint") }}
            </p>
            <div class="d-flex ga-2 mb-3">
              <v-btn color="on-surface"
                variant="tonal"
                prepend-icon="mdi-folder-open-outline"
                @click="browse(true)"
              >
                {{ t("$vuetify.tickets.requestChooseFolder") }}
              </v-btn>
              <v-btn color="on-surface"
                variant="tonal"
                prepend-icon="mdi-application-outline"
                @click="browse(false)"
              >
                {{ t("$vuetify.tickets.requestChooseExe") }}
              </v-btn>
            </div>
            <v-sheet
              v-if="path"
              rounded
              class="pa-3 text-body-medium"
              color="surface-variant">
              <div
                class="text-break"
                dir="ltr">
                {{ path }}
              </div>
            </v-sheet>
            <div class="mt-4">
              <div class="text-body-medium mb-2">
                {{ t("$vuetify.tickets.requestTrouble") }}
              </div>
              <v-btn-toggle color="on-surface"
                v-model="trouble"
                mandatory
                variant="tonal"
                divided>
                <v-btn :value="false">
                  {{ t("$vuetify.tickets.requestNo") }}
                </v-btn>
                <v-btn :value="true">
                  {{ t("$vuetify.tickets.requestYes") }}
                </v-btn>
              </v-btn-toggle>
              <template v-if="trouble">
                <p class="text-body-medium text-medium-emphasis mt-3 mb-2">
                  {{ t("$vuetify.tickets.requestTroubleHint") }}
                </p>
                <v-select color="on-surface"
                  v-model="relayId"
                  :items="relays"
                  item-title="city"
                  item-value="id"
                  :label="t('$vuetify.tickets.requestPickRelay')"
                  variant="outlined"
                  hide-details
                  :no-data-text="t('$vuetify.tickets.requestNoRelays')"
                >
                  <template #item="{ props: itemProps, item }">
                    <v-list-item
                      v-bind="itemProps"
                      :title="item.city">
                      <template #prepend>
                        <FlagImg
                          :country="item.country"
                          :height="16"
                          class="me-3"
                        />
                      </template>
                    </v-list-item>
                  </template>
                  <template #selection="{ item }">
                    <FlagImg
                      :country="item.country"
                      :height="16"
                      class="me-3"
                    />
                    {{ item.city }}
                  </template>
                </v-select>
              </template>
            </div>
          </v-window-item>
          <v-window-item value="record">
            <v-sheet
              rounded
              class="d-flex align-center ga-4 pa-4 mb-3"
              color="surface-variant">
              <v-progress-circular color="on-surface"
                v-if="status === 'Waiting'"
                indeterminate
                size="28"
                width="3" />
              <v-icon
                v-else
                size="28"
                :icon="status === 'InMatch' ? 'mdi-gamepad-variant-outline' : 'mdi-access-point'" />
              <div>
                <div class="text-body-large">
                  {{ t(`$vuetify.tickets.request${status}`) }}
                </div>
                <div class="text-body-medium text-medium-emphasis">
                  {{ t(`$vuetify.tickets.request${status}Hint`) }}
                </div>
              </div>
            </v-sheet>
            <div class="d-flex ga-2">
              <v-chip
                variant="tonal"
                label>
                {{ live?.servers ?? 0 }} {{ t("$vuetify.tickets.requestServers") }}
              </v-chip>
              <v-chip
                variant="tonal"
                label>
                {{ formatDuration(live?.duration_ms ?? 0) }}
              </v-chip>
            </div>
            <p
              v-if="nothingYet"
              class="text-body-medium mt-3">
              {{ t("$vuetify.tickets.requestNothingYet") }}
            </p>
          </v-window-item>
          <v-window-item value="review">
            <p class="text-body-medium text-medium-emphasis mb-3">
              {{ t("$vuetify.tickets.requestReviewText") }}
            </p>
            <div class="d-flex ga-2 mb-3">
              <v-chip
                variant="tonal"
                label>
                {{ formatDuration(report?.duration_ms ?? 0) }}
                {{ t("$vuetify.tickets.requestRecorded") }}
              </v-chip>
              <v-chip
                variant="tonal"
                label>
                {{
                  report?.match_detected
                    ? t("$vuetify.tickets.requestMatchYes")
                    : t("$vuetify.tickets.requestMatchNo")
                }}
              </v-chip>
            </div>
            <v-list
              density="compact"
              class="pa-0">
              <v-list-item
                prepend-icon="mdi-check"
                :title="t('$vuetify.tickets.requestPrivacyChat')"
              />
              <v-list-item
                prepend-icon="mdi-check"
                :title="t('$vuetify.tickets.requestPrivacyIp')"
              />
            </v-list>
          </v-window-item>
          <v-window-item value="sending">
            <v-progress-linear color="on-surface"
              :model-value="sendProgress"
              :indeterminate="submitting"
              rounded
              class="mb-3"
            />
            <v-list
              density="compact"
              class="pa-0 mb-2">
              <v-list-item
                :prepend-icon="stageIcon('request')"
                :title="t('$vuetify.tickets.requestStageRequest')"
              />
              <v-list-item
                :prepend-icon="stageIcon('recording')"
                :title="t('$vuetify.tickets.requestStageRecording')"
              />
            </v-list>
            <p
              v-if="sendStage === 'done'"
              class="text-body-medium">
              {{ t("$vuetify.tickets.requestSentDone", recordId) }}
            </p>
            <p
              v-else-if="sendStage === 'failed'"
              class="text-body-medium">
              {{ sendError }}
            </p>
            <p
              v-if="sendStage === 'failed' && sendDetail"
              class="text-body-small text-medium-emphasis mt-2 text-break">
              {{ t("$vuetify.tickets.requestReason") }}: {{ sendDetail }}
            </p>
          </v-window-item>
        </v-window>
      </v-card-text>

      <v-card-actions v-if="step !== 'choose'">
        <v-spacer />
        <template v-if="step === 'name'">
          <v-btn color="on-surface"
            variant="text"
            :disabled="submitting"
            @click="back">
            {{ t("$vuetify.tickets.requestBack") }}
          </v-btn>
          <v-btn color="on-surface"
            variant="tonal"
            :loading="submitting"
            @click="nextFromName">
            {{
              helping
                ? t("$vuetify.tickets.requestContinue")
                : t("$vuetify.tickets.submit")
            }}
          </v-btn>
        </template>
        <template v-else-if="step === 'pick'">
          <v-btn color="on-surface"
            variant="text"
            @click="back">
            {{ t("$vuetify.tickets.requestBack") }}
          </v-btn>
          <v-btn color="on-surface"
            variant="tonal"
            :loading="starting"
            @click="startRecording">
            {{ t("$vuetify.tickets.requestStartRecording") }}
          </v-btn>
        </template>
        <template v-else-if="step === 'record'">
          <v-btn color="on-surface"
            variant="text"
            @click="discard">
            {{ t("$vuetify.tickets.requestDiscard") }}
          </v-btn>
          <v-btn color="on-surface"
            variant="tonal"
            @click="finish">
            {{ t("$vuetify.tickets.requestFinish") }}
          </v-btn>
        </template>
        <template v-else-if="step === 'sending'">
          <v-btn color="on-surface"
            v-if="canRetry"
            variant="text"
            @click="sendRecording">
            {{ t("$vuetify.tickets.requestRetry") }}
          </v-btn>
          <v-btn color="on-surface"
            v-if="!submitting && ticketId"
            variant="tonal"
            @click="openRequest">
            {{ t("$vuetify.tickets.requestOpenTicket") }}
          </v-btn>
          <v-btn color="on-surface"
            v-if="!submitting"
            variant="text"
            @click="dialog = false">
            {{ t("$vuetify.tickets.requestClose") }}
          </v-btn>
        </template>
        <template v-else>
          <v-btn color="on-surface"
            variant="text"
            :disabled="submitting"
            @click="dialog = false">
            {{ t("$vuetify.tickets.requestDontSend") }}
          </v-btn>
          <v-btn color="on-surface"
            variant="tonal"
            :loading="submitting"
            @click="sendRecording">
            {{ t("$vuetify.tickets.requestSend") }}
          </v-btn>
        </template>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
