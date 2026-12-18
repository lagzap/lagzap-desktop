<script setup lang="ts">
import { useLocale } from "vuetify";

const dialog = defineModel<boolean>({
  required: true,
  default: false,
});

/** The subject when the report is not about a title (a profile's report button). */
const props = defineProps<{ subject?: string }>();

const locale = useLocale();
const { t } = locale;
const route = useRoute();
const store = useStore();
const tickets = useTicketsStore();

// Only the kind and what it is about are asked here: the ticket opens its
// chat at once with a first line saying so, and the details (words, voice,
// pictures, logs) are sent from there.
const type = ref("bug");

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
  {
    title: t("$vuetify.tickets.typeIssue"),
    value: "issue",
    icon: "mdi-alert-circle-outline",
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
  const name = store.titleName(title.name) || title.id;
  return {
    id: title.id,
    name,
    // A profile named like its title is the title itself: not a second choice.
    profiles: store.profiles
      .filter((profile) => profile.title_id === title.id)
      .map((profile) => ({
        id: profile.id,
        name: String(store.localized(profile.name) || profile.id),
      }))
      .filter((profile) => profile.name !== name),
  };
});

/** "I would like to report a bug related to Discord", by the kind picked. */
const RELATED_KEYS: Record<string, [string, string]> = {
  bug: ["relatedBug", "generalBug"],
  feedback: ["relatedFeedback", "generalFeedback"],
  support: ["relatedQuestion", "generalQuestion"],
  request: ["relatedSuggestion", "generalSuggestion"],
  issue: ["relatedIssue", "generalIssue"],
};
const keyOf = (kind: 0 | 1) => {
  const keys = RELATED_KEYS[type.value];
  return `$vuetify.tickets.${keys ? keys[kind] : kind === 0 ? "relatedIssue" : "generalIssue"}`;
};

const TITLE_PICK = "title";
const GENERAL_PICK = "general";

/** The app's own pages a report can be about, and the pages related to each
 * (a question on Bandwidth Control may be about Internet Routing). */
const PAGES: Record<string, { key: string; icon: string; related: string[] }> = {
  index: { key: "dashboard", icon: "mdi-view-dashboard-outline", related: [] },
  titles: { key: "titles", icon: "mdi-gamepad", related: [] },
  monitoring: { key: "monitoring", icon: "mdi-router-network", related: ["bandwidth-control", "connections"] },
  "bandwidth-control": { key: "bandwidthControl", icon: "mdi-speedometer", related: ["monitoring"] },
  connections: { key: "connections", icon: "mdi-swap-horizontal", related: ["monitoring"] },
  "multi-internet": { key: "multiInternet", icon: "mdi-lan", related: ["monitoring"] },
  plans: { key: "plans", icon: "mdi-star-circle-outline", related: [] },
  settings: { key: "settings", icon: "mdi-cog-outline", related: [] },
};
const pageId = computed(() => {
  const name = String(route.name ?? "");
  const id = name.startsWith("monitoring") ? "monitoring" : name;
  return id in PAGES ? id : "";
});
const pageLabel = (id: string) => t(`$vuetify.navigation.${PAGES[id]!.key}`);

/** First a card for anything else (not about this page or title), then the
 * title and its profiles, or this page and the pages related to it. */
const aboutChoices = computed(() => {
  const context = titleContext.value;
  const here = pageId.value;
  const named: { value: string; icon: string; name: string }[] = [];
  if (context) {
    named.push(
      { value: TITLE_PICK, icon: "mdi-gamepad-variant-outline", name: context.name },
      ...context.profiles.map((profile) => ({
        value: profile.id,
        icon: "mdi-tune-variant",
        name: t("$vuetify.tickets.profileOfTitle", profile.name, context.name),
      })),
    );
  } else if (here) {
    for (const id of [here, ...PAGES[here]!.related]) {
      named.push({ value: `page:${id}`, icon: PAGES[id]!.icon, name: pageLabel(id) });
    }
  }
  const scope = context ? context.name : here ? pageLabel(here) : "";
  return [
    {
      value: GENERAL_PICK,
      icon: "mdi-dots-horizontal-circle-outline",
      name: "",
      text: t(keyOf(1)),
      hint: scope ? t("$vuetify.tickets.aboutGeneralHint", scope) : "",
    },
    ...named.map((choice) => ({ ...choice, text: t(keyOf(0), choice.name), hint: "" })),
  ];
});

/** A card picked: the ticket is created and its chat opens, its first message
 * the card's sentence. */
function openChat(choice: { value: string; name: string; text: string }) {
  const context = titleContext.value;
  const isTitle = !!context && choice.value === TITLE_PICK;
  const isProfile = !!context && choice.value !== TITLE_PICK && choice.value !== GENERAL_PICK;
  tickets.openDraftTicket({
    // An issue is a general support ticket: the server has no type of its own.
    type: type.value === "issue" ? "support" : type.value,
    subject:
      choice.value === GENERAL_PICK
        ? props.subject || choice.text
        : t("$vuetify.tickets.reportSubject", choice.name),
    body: choice.text,
    requestableType: isTitle ? "title" : isProfile ? "profile" : null,
    requestableID: isTitle ? context!.id : isProfile ? choice.value : null,
    files: [],
  });
  dialog.value = false;
}

watch(dialog, (open) => {
  if (open) {
    type.value = "bug";
  }
});
</script>

<template>
  <v-dialog v-model="dialog" max-width="560" :z-index="20100">
    <v-card :title="t('$vuetify.tickets.bugFeedbackTitle')" rounded="xl">
      <v-card-text class="pt-2">
        <!-- The kind of report. -->
        <v-chip-group v-model="type" mandatory filter class="mb-4">
          <v-chip
            v-for="item in typeItems"
            :key="item.value"
            :value="item.value"
            :prepend-icon="item.icon"
            :text="item.title"
            variant="tonal"
            size="large"
            class="text-body-medium"
          />
        </v-chip-group>
        <!-- What it is about, one card each: picking one opens the chat. -->
        <div class="d-flex flex-column ga-2">
          <div class="text-body-medium text-medium-emphasis">
            {{ t("$vuetify.tickets.stepAbout") }}
          </div>
          <v-card
            v-for="choice in aboutChoices"
            :key="choice.value"
            variant="flat"
            color="surface-container-high"
            rounded="lg"
            class="d-flex align-center ga-3 pa-3"
            style="cursor: pointer"
            @click="openChat(choice)"
          >
            <v-icon :icon="choice.icon" size="24" />
            <div class="flex-grow-1">
              <div class="text-body-medium">{{ choice.text }}</div>
              <div v-if="choice.hint" class="text-body-small text-medium-emphasis">{{ choice.hint }}</div>
            </div>
          </v-card>
        </div>
      </v-card-text>
      <v-card-actions class="px-6 pb-6">
        <v-spacer />
        <v-btn variant="text" color="on-surface" @click="dialog = false">
          {{ t("$vuetify.tickets.cancel") }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
