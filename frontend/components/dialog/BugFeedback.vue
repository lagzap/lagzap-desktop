<script setup lang="ts">
import { useLocale } from "vuetify";
import { displayAlert, displayError } from "~/composables/alert";
import { SupportLogFile } from "~/bindings/github.com/lagzap/lagzap-desktop/service";
import { logDraft } from "~/composables/useTicketFiles";

const dialog = defineModel<boolean>({
  required: true,
  default: false,
});

/** Prefills the subject (a profile's report button). */
const props = defineProps<{ subject?: string }>();

const locale = useLocale();
const { t } = locale;
const route = useRoute();
const store = useStore();
const tickets = useTicketsStore();

const type = ref("bug");
const subject = ref("");
const body = ref("");
const TITLE_PICK = "title";
const about = ref(TITLE_PICK);
const step = ref(1);
/** Send the connection log of what the report is about, for support only. */
const attachLogs = ref(false);
const submitting = ref(false);
const form = ref();

const typeItems = computed(() => [
  { title: t("$vuetify.tickets.typeBug"), value: "bug", icon: "mdi-bug-outline" },
  {
    title: t("$vuetify.tickets.typeFeedback"),
    value: "feedback",
    icon: "mdi-message-star-outline",
  },
  {
    title: t("$vuetify.tickets.typeQuestion"),
    value: "support",
    icon: "mdi-help-circle-outline",
  },
  {
    title: t("$vuetify.tickets.typeSuggestion"),
    value: "request",
    icon: "mdi-lightbulb-outline",
  },
]);

const titleContext = computed(() => {
  if (route.name !== "title-id") {
    return null;
  }
  const id = route.params.id as string;
  const title = store.titles.find((item) => item.id === id);
  if (!title) {
    return null;
  }
  return {
    id: title.id,
    name: store.titleName(title.name) || title.id,
    icon: title.icon_url,
    // A profile named like its title is the title itself: not a second choice.
    profiles: store.profiles
      .filter((profile) => profile.title_id === title.id)
      .map((profile) => ({
        id: profile.id,
        name: String(store.localized(profile.name) || profile.id),
      }))
      .filter(
        (profile) =>
          profile.name !== (store.titleName(title.name) || title.id),
      ),
  };
});

/** "I have a bug related to Discord", by the kind picked, and one per other profile. */
const RELATED_KEYS: Record<string, string> = {
  bug: "relatedBug",
  feedback: "relatedFeedback",
  support: "relatedQuestion",
  request: "relatedSuggestion",
};
const aboutChoices = computed(() => {
  const context = titleContext.value;
  if (!context) {
    return [];
  }
  const key = `$vuetify.tickets.${RELATED_KEYS[type.value] ?? "relatedIssue"}`;
  return [
    {
      value: TITLE_PICK,
      icon: "mdi-gamepad-variant-outline",
      text: t(key, context.name),
    },
    ...context.profiles.map((profile) => ({
      value: profile.id,
      icon: "mdi-tune-variant",
      text: t(
        key,
        t("$vuetify.tickets.profileOfTitle", profile.name, context.name),
      ),
    })),
  ];
});

const hasChoices = computed(() => aboutChoices.value.length > 1);

/** A card picked: on to the kind, subject and details. */
function pickAbout(value: string) {
  about.value = value;
  setTimeout(() => (step.value = 2), 200);
}

const rules = {
  required: (v: string) => !!v?.trim() || t("$vuetify.tickets.required"),
  subjectMax: (v: string) =>
    !v || v.length <= 120 || t("$vuetify.tickets.subjectTooLong"),
};

// The subject follows the picked title or profile until the person types.
const autoSubject = computed(() => {
  const context = titleContext.value;
  if (!context) {
    return props.subject ?? "";
  }
  const profile = context.profiles.find((p) => p.id === about.value);
  const name = profile
    ? t("$vuetify.tickets.profileOfTitle", profile.name, context.name)
    : context.name;
  return t("$vuetify.tickets.reportSubject", name);
});
const subjectEdited = ref(false);
watch(autoSubject, (value) => {
  if (!subjectEdited.value) {
    subject.value = value;
  }
});

const isDirty = computed(
  () =>
    subject.value.trim() !== autoSubject.value.trim() ||
    !!body.value.trim() ||
    type.value !== "bug",
);

watch(dialog, (open) => {
  if (!open) {
    return;
  }
  type.value = "bug";
  body.value = "";
  attachLogs.value = false;
  about.value = hasChoices.value ? "" : TITLE_PICK;
  subjectEdited.value = false;
  subject.value = autoSubject.value;
  step.value = hasChoices.value ? 1 : 2;
});

async function submit() {
  const { valid } = await form.value.validate();
  if (!valid || submitting.value) {
    return;
  }

  submitting.value = true;
  try {
    const context = titleContext.value;
    const isTitle = !about.value || about.value === TITLE_PICK;
    const requestableType = context ? (isTitle ? "title" : "profile") : null;
    const requestableID = context
      ? isTitle
        ? context.id
        : about.value
      : null;
    const files = [];
    if (attachLogs.value && context) {
      const ids = isTitle
        ? store.profiles.filter((p) => p.title_id === context.id).map((p) => p.id)
        : [about.value];
      try {
        files.push(logDraft((await SupportLogFile(ids)) ?? {}));
      } catch {
        // Nothing was logged lately: the report goes without.
      }
    }
    // The ticket popup opens on it at once and sends it from there, with its
    // retries; this dialog is done.
    tickets.openDraftTicket({
      type: type.value,
      subject: subject.value.trim(),
      body: body.value.trim(),
      requestableType,
      requestableID,
      files,
    });
    dialog.value = false;
  } catch (error) {
    displayError(error, locale);
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <v-dialog v-model="dialog" max-width="560">
    <v-form ref="form" @submit.prevent="submit">
      <v-stepper v-model="step" hide-actions rounded="xl">
        <div class="text-headline-small px-6 pt-6 pb-4">
          {{ t("$vuetify.tickets.bugFeedbackTitle") }}
        </div>
        <v-stepper-header v-if="hasChoices" elevation="0">
              <v-stepper-item
                :value="1"
                :title="t('$vuetify.tickets.stepAbout')"
                :complete="step > 1"
                color="on-surface"
                @click="step = 1"
              />
              <v-divider />
              <v-stepper-item
                :value="2"
                :title="t('$vuetify.tickets.body')"
                :disabled="step < 2"
                color="on-surface"
              />
            </v-stepper-header>
            <v-stepper-window v-model="step" class="mx-6 mt-4 mb-0">
              <!-- Step 1: the kind, then what it is about (one card each). -->
              <v-stepper-window-item :value="1">
                <v-chip-group v-model="type" mandatory filter class="mb-4">
                  <v-chip
                    v-for="item in typeItems"
                    :key="item.value"
                    :value="item.value"
                    :prepend-icon="item.icon"
                    :text="item.title"
                    variant="tonal"
                    size="large"
                  />
                </v-chip-group>
                <v-item-group v-model="about" class="d-flex flex-column ga-2">
                  <v-item
                    v-for="choice in aboutChoices"
                    :key="choice.value"
                    :value="choice.value"
                    v-slot="{ isSelected }"
                  >
                    <v-card
                      :variant="isSelected ? 'tonal' : 'flat'"
                      :color="isSelected ? 'on-surface' : 'surface-container-high'"
                      rounded="lg"
                      class="d-flex align-center ga-3 pa-3"
                      style="cursor: pointer"
                      @click="pickAbout(choice.value)"
                    >
                      <v-icon :icon="choice.icon" size="24" />
                      <span class="text-body-medium flex-grow-1">{{ choice.text }}</span>
                    </v-card>
                  </v-item>
                </v-item-group>
              </v-stepper-window-item>
              <!-- Step 2: subject and details (the kind too when step 1 is skipped). -->
              <v-stepper-window-item :value="2">
                <v-chip-group v-if="!hasChoices" v-model="type" mandatory filter class="mb-3">
                  <v-chip
                    v-for="item in typeItems"
                    :key="item.value"
                    :value="item.value"
                    :prepend-icon="item.icon"
                    :text="item.title"
                    variant="tonal"
                    size="large"
                  />
                </v-chip-group>
                <v-text-field
                  v-model="subject"
                  @update:model-value="subjectEdited = true"
                  :label="t('$vuetify.tickets.subject')"
                  :rules="[rules.required, rules.subjectMax]"
                  variant="outlined"
                  density="comfortable"
                  maxlength="120"
                  counter
                />
                <v-textarea
                  v-model="body"
                  :label="t('$vuetify.tickets.body')"
                  :rules="[rules.required]"
                  variant="outlined"
                  density="comfortable"
                  rows="3"
                  no-resize
                />
                <v-checkbox
                  v-if="titleContext"
                  v-model="attachLogs"
                  density="comfortable"
                  hide-details
                  :label="t('$vuetify.tickets.attachLogs')"
                />
                <div v-if="titleContext && attachLogs" class="text-body-small text-medium-emphasis ps-10">
                  {{ t("$vuetify.tickets.attachLogsHint") }}
                </div>
              </v-stepper-window-item>
            </v-stepper-window>
      <v-card-actions class="pa-6">
        <v-spacer />
        <v-btn variant="text" :disabled="submitting" @click="dialog = false">
          {{ t("$vuetify.tickets.cancel") }}
        </v-btn>
        <v-btn v-if="hasChoices && step === 2" variant="text" :disabled="submitting" @click="step = 1">
          {{ t("$vuetify.tickets.back") }}
        </v-btn>
        <v-btn v-if="step === 2" color="primary" :loading="submitting" @click="submit">
          {{ t("$vuetify.tickets.submit") }}
        </v-btn>
      </v-card-actions>
      </v-stepper>
    </v-form>
  </v-dialog>
</template>
