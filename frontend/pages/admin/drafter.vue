<script setup lang="ts">
import { Events } from "@wailsio/runtime";
import { useDisplay } from "vuetify";
import CountryFlag from "vue-country-flag-next";
import Container from "~/components/layout/Container.vue";
import {
  DeleteProfileDraft,
  GetNodeGroups,
  GetNodes,
  GetProfileDrafts,
  GetProfiles,
  GetTitles,
  ClearProfileOverride,
  PreviewDraftRule,
  SaveProfileDraft,
  SetProfileOverride,
  StartDraftCapture,
  StopDraftCapture,
} from "~/bindings/github.com/lagzap/lagzap-desktop/service";
import type { NodeGroupInfo, ProfileDraft } from "~/bindings/github.com/lagzap/lagzap-desktop/models";
import { processMatch, suffixOf } from "~/utils/draftRule";

definePageMeta({ layout: "admin", sanctum: { excluded: true } });

/** Build a profile from real traffic: the rule runs live on every connection
 * of this PC (All Traffic, routed or not) and each row says whether the rule
 * would catch it. Capture applies the rule for real (direct, through a node
 * group or one relay); nothing else of the draft touches traffic. */
const CAPTURE_TAG = "draft-capture";
const FLAGS: { bit: number; label: string; group: string }[] = [
  { bit: 2, label: "Multipath", group: "Network & Routing" },
  { bit: 4, label: "Hijack DNS", group: "Network & Routing" },
  { bit: 8, label: "Game Packet", group: "Traffic Handling" },
  { bit: 16, label: "Proxy", group: "Traffic Handling" },
  { bit: 32, label: "Bypass Sanctions", group: "Traffic Handling" },
  { bit: 64, label: "Prevent Disconnect", group: "Traffic Handling" },
  { bit: 128, label: "High Traffic", group: "Traffic Handling" },
  { bit: 256, label: "Desktop", group: "Platforms" },
  { bit: 512, label: "Mobile", group: "Platforms" },
  { bit: 1024, label: "Console", group: "Platforms" },
  { bit: 2048, label: "Android", group: "Platforms" },
  { bit: 4096, label: "iOS", group: "Platforms" },
  { bit: 8192, label: "Windows", group: "Platforms" },
  { bit: 16384, label: "Default Enabled", group: "General" },
  { bit: 32768, label: "Allow Region Selection", group: "General" },
  { bit: 65536, label: "Restrict Profilables", group: "General" },
  { bit: 131072, label: "Hide Connections", group: "General" },
  { bit: 1, label: "Public", group: "General" },
];
const FLAG_GROUPS = [...new Set(FLAGS.map((flag) => flag.group))];
const CARRY_ITEMS = [
  { title: "Direct", value: "direct" },
  { title: "Node group", value: "group" },
  { title: "Relay", value: "relay" },
];

/** A row of the dry run: one connection of this PC and the rule's verdict. */
interface TrafficRow {
  network: string;
  local_port: number;
  remote_ip: string;
  remote_port: number;
  country_code: string;
  host: string;
  process: string;
  name: string;
  download_speed: number;
  upload_speed: number;
  routed: boolean;
  profile_id: string;
  start?: number;
  node_id?: string;
}
interface PreviewRow {
  connection: TrafficRow;
  verdict: string;
  rule_index: number;
  already: string;
}

const route = useRoute();
const store = useStore();
const { height } = useDisplay();
const { getNodeLabel } = useNodeLocationLabel();

const drafts = ref<ProfileDraft[]>([]);
const selectedId = ref("");
const draft = computed(() => drafts.value.find((item) => item.id === selectedId.value) ?? null);
const nodeGroups = ref<NodeGroupInfo[]>([]);
const tab = ref<"rule" | "profile">("rule");
const capturing = ref(false);
const captureError = ref("");
const ruleNote = ref("");
const previewError = ref("");
const previewRows = shallowRef<PreviewRow[]>([]);
const copied = ref(false);
const search = ref("");
const show = ref<"all" | "match" | "excluded" | "none">("all");
/** The open draft's live edit of its published profile is on. */
const live = ref(false);
const liveNote = ref("");
const openProfileId = ref<string | null>(null);

const EMPTY_RULE = JSON.stringify({ version: 1, rules: [] }, null, 2);

function newDraft(path = ""): ProfileDraft {
  const who = path ? processMatch([path]) : {};
  return {
    id: crypto.randomUUID(),
    label: path ? (path.split(/[\\/]/).filter(Boolean).pop() ?? "New draft") : "New draft",
    paths: [],
    carry: "direct",
    node_group_id: "",
    node_id: "",
    title_id: "",
    route_action: "route",
    node_group_ids: [],
    name: { en: "", fa: "" },
    description: { en: "", fa: "" },
    flags: 16 | 256 | 8192,
    order: 100,
    rule: path ? JSON.stringify({ version: 1, rules: [who] }, null, 2) : EMPTY_RULE,
    builder: "",
    source_profile_id: "",
    updated_at: 0,
  } as ProfileDraft;
}

/** Saves a draft. A draft edited again while the save was on its way keeps
 * the newer local copy, so typing never jumps back. */
async function save(next: ProfileDraft) {
  try {
    const list = (await SaveProfileDraft(next)) ?? [];
    const mine = drafts.value.find((item) => item.id === next.id);
    drafts.value = list.map((item) => (item.id === next.id && mine && mine !== next ? mine : item));
  } catch {
    // service not running: the edit stays on the page
  }
}
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let pendingSave: ProfileDraft | null = null;
/** Edits save half a second after the last change. */
function update(patch: Partial<ProfileDraft>) {
  if (!draft.value) return;
  const next = { ...draft.value, ...patch } as ProfileDraft;
  drafts.value = drafts.value.map((item) => (item.id === next.id ? next : item));
  clearTimeout(saveTimer);
  pendingSave = next;
  saveTimer = setTimeout(() => {
    pendingSave = null;
    void save(next);
  }, 500);
}
function flushSave() {
  clearTimeout(saveTimer);
  if (pendingSave) void save(pendingSave);
  pendingSave = null;
}

async function addDraft(path = "") {
  flushSave();
  const created = newDraft(path);
  drafts.value = [...drafts.value, created];
  await save(created);
  await select(created.id);
}
/** A published profile's rule: bytes from the service (base64), shown as
 * indented JSON. */
function profileRuleText(rule: unknown): string {
  if (!rule) return EMPTY_RULE;
  let text = String(rule);
  try {
    const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
    text = new TextDecoder().decode(bytes);
  } catch {
    // already text
  }
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

/** Opens a published profile to edit live: its draft, or a new one. */
async function openProfile(profileId: string | null) {
  openProfileId.value = null;
  if (!profileId) return;
  const existing = drafts.value.find((item) => item.source_profile_id === profileId);
  if (existing) return select(existing.id);
  const profile: any = store.profiles.find((p) => p.id === profileId);
  if (!profile) return;
  flushSave();
  const created = {
    ...newDraft(),
    label: profileName(profileId),
    source_profile_id: profileId,
    title_id: profile.title_id ?? "",
    route_action: profile.route_action || "route",
    node_group_ids: [...(profile.node_group_ids ?? [])],
    name: { en: profile.name?.en ?? "", fa: profile.name?.fa ?? "" },
    description: { en: profile.description?.en ?? "", fa: profile.description?.fa ?? "" },
    flags: profile.flags ?? 0,
    order: profile.order ?? 0,
    rule: profileRuleText(profile.rule),
  } as ProfileDraft;
  drafts.value = [...drafts.value, created];
  await save(created);
  await select(created.id);
}
const profileItems = computed(() =>
  store.profiles
    .map((profile: any) => {
      const title = store.titles.find((t) => t.id === profile.title_id);
      const name = profileName(profile.id);
      return { title: title ? `${store.titleName(title.name)} · ${name}` : name, value: profile.id };
    })
    .sort((a, b) => a.title.localeCompare(b.title)),
);

async function startLive() {
  const d = draft.value;
  if (!d?.source_profile_id) return;
  liveNote.value = "";
  try {
    await SetProfileOverride({
      profile_id: d.source_profile_id,
      rule: d.rule,
      flags: d.flags,
      route_action: d.route_action,
      node_group_ids: d.node_group_ids ?? [],
      order: d.order,
    } as any);
    live.value = true;
  } catch (error) {
    const message = String((error as Error)?.message ?? error);
    // On, but its profile is off: it applies when the profile is turned on.
    live.value = message.includes("profile is off") || message.includes("no state yet");
    liveNote.value = message;
  }
}
async function stopLive(profileId = draft.value?.source_profile_id) {
  live.value = false;
  liveNote.value = "";
  if (!profileId) return;
  try {
    await ClearProfileOverride(profileId);
  } catch {
    // service not running: nothing is applied
  }
}
async function setLive(on: boolean | null) {
  if (on) await startLive();
  else await stopLive();
}
// A live edit follows the draft a moment after typing stops.
let liveTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => draft.value && JSON.stringify([draft.value.rule, draft.value.flags, draft.value.route_action, draft.value.node_group_ids, draft.value.order]),
  () => {
    if (!live.value) return;
    clearTimeout(liveTimer);
    liveTimer = setTimeout(() => live.value && void startLive(), 800);
  },
);

async function removeDraft(id: string) {
  if (capturing.value && id === selectedId.value) await stopCapture();
  if (live.value && id === selectedId.value) await stopLive();
  if (pendingSave?.id === id) {
    clearTimeout(saveTimer);
    pendingSave = null;
  }
  try {
    drafts.value = (await DeleteProfileDraft(id)) ?? [];
  } catch {
    return; // service not running
  }
  if (selectedId.value === id) {
    if (drafts.value[0]) await select(drafts.value[0].id);
    else selectedId.value = "";
  }
}
async function select(id: string) {
  if (capturing.value && id !== selectedId.value) await stopCapture();
  if (live.value && id !== selectedId.value) await stopLive();
  flushSave();
  selectedId.value = id;
  captureError.value = "";
  ruleNote.value = "";
  closedRows.value = new Map();
  void runPreview();
}

/** A draft's line in the list: the programs its rule names. */
function draftSummary(item: ProfileDraft): string {
  try {
    const found: string[] = [];
    const walk = (rule: any) => {
      if (!rule || typeof rule !== "object") return;
      for (const key of ["process_name", "process_path", "process_path_regex"]) {
        if (Array.isArray(rule[key])) found.push(...rule[key]);
      }
      if (Array.isArray(rule.rules)) rule.rules.forEach(walk);
    };
    walk(JSON.parse(item.rule));
    return found.join(", ");
  } catch {
    return "";
  }
}

/** Adds a value to the rule: to its first plain rule, or a new one. */
function addToRule(field: "process_name" | "process_path_regex" | "domain_suffix", value: string) {
  if (!draft.value || !value) return;
  let set: any;
  try {
    set = JSON.parse(draft.value.rule || EMPTY_RULE);
  } catch {
    ruleNote.value = "Fix the rule set's JSON first.";
    return;
  }
  if (!Array.isArray(set.rules)) set.rules = [];
  let target = set.rules.find((rule: any) => rule && typeof rule === "object" && rule.type !== "logical");
  if (!target) {
    target = {};
    set.rules.push(target);
  }
  const list: string[] = Array.isArray(target[field]) ? target[field] : [];
  if (!list.includes(value)) target[field] = [...list, value];
  set.version = 1;
  ruleNote.value = "";
  update({ rule: JSON.stringify(set, null, 2) });
}

async function startCapture() {
  const d = draft.value;
  if (!d) return;
  captureError.value = "";
  try {
    await StartDraftCapture({ id: d.id, rule: d.rule, carry: d.carry, node_group_id: d.node_group_id, node_id: d.node_id } as any);
    capturing.value = true;
  } catch (error) {
    capturing.value = false;
    captureError.value = String((error as Error)?.message ?? error);
  }
}
async function stopCapture() {
  capturing.value = false;
  try {
    await StopDraftCapture();
  } catch {
    // service not running: nothing is captured
  }
}
async function setCapture(on: boolean | null) {
  if (on) await startCapture();
  else await stopCapture();
}
// A running capture follows the rule and the carry (a moment after typing
// stops).
let recaptureTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => draft.value && [draft.value.rule, draft.value.carry, draft.value.node_group_id, draft.value.node_id].join("#"),
  () => {
    if (!capturing.value) return;
    clearTimeout(recaptureTimer);
    recaptureTimer = setTimeout(() => capturing.value && void startCapture(), 800);
  },
);

// Dry run on every connection of this PC: at once when the rule changes,
// and each second for the live list (not while the window is hidden).
let previewRunning = false;
/** A connection that left the list stays a short while, dimmed. */
const CLOSED_KEEP_MS = 20_000;
const rowKey = (row: PreviewRow) => `${row.connection.network}/${row.connection.local_port}`;
const closedRows = shallowRef(new Map<string, { row: PreviewRow; at: number }>());
function keepClosedRows(previous: PreviewRow[], next: PreviewRow[]) {
  const now = Date.now();
  const live = new Set(next.map(rowKey));
  const kept = new Map(closedRows.value);
  for (const row of previous) {
    const key = rowKey(row);
    if (!live.has(key) && !kept.has(key)) kept.set(key, { row, at: now });
  }
  for (const [key, entry] of kept) {
    if (live.has(key) || now - entry.at > CLOSED_KEEP_MS) kept.delete(key);
  }
  closedRows.value = kept;
}

async function runPreview() {
  if (!draft.value || previewRunning) return;
  previewRunning = true;
  try {
    const result: any = await PreviewDraftRule(draft.value.rule);
    const next: PreviewRow[] = Array.isArray(result?.rows) ? result.rows : [];
    keepClosedRows(previewRows.value, next);
    previewRows.value = next;
    previewError.value = result?.error ?? "";
  } catch {
    // service not running
  } finally {
    previewRunning = false;
  }
}
let previewTimer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => draft.value?.rule,
  () => {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(runPreview, 250);
  },
);
const previewLoop = setInterval(() => !document.hidden && void runPreview(), 1000);

const profileName = (id: string) => {
  const profile = store.profiles.find((p) => p.id === id);
  return profile ? String(store.localized(profile.name) || profile.name?.en || id) : id;
};
const VERDICTS: Record<string, { label: string; dot: string }> = {
  match: { label: "Matches", dot: "success" },
  excluded: { label: "Excluded", dot: "warning" },
  none: { label: "No match", dot: "" },
};
const SHOW_ITEMS = [
  { title: "All", value: "all" },
  { title: "Matches", value: "match" },
  { title: "Excluded", value: "excluded" },
  { title: "No match", value: "none" },
];

/** The value just copied from a cell: it shows a check for a moment. */
const copiedCell = ref("");
let copiedCellTimer: ReturnType<typeof setTimeout> | undefined;
async function copy(value: string | undefined) {
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    return; // clipboard refused
  }
  copiedCell.value = value;
  clearTimeout(copiedCellTimer);
  copiedCellTimer = setTimeout(() => (copiedCell.value = ""), 1200);
}

/** The table: matches first, then the busiest. */
const rows = computed(() => {
  const order: Record<string, number> = { match: 0, excluded: 1, none: 2, "": 3 };
  return [
    ...previewRows.value.map((row) => ({ row, closed: false })),
    ...[...closedRows.value.values()].map(({ row }) => ({ row, closed: true })),
  ]
    .filter(({ row }) => show.value === "all" || row.verdict === show.value)
    .map(({ row, closed }) => {
      const c = row.connection;
      return {
        key: `${c.network}/${c.local_port}`,
        closed,
        verdict: row.verdict,
        // The published profile's name: sorted and searched by it.
        already: row.already ? profileName(row.already) : "",
        start: c.start || 0,
        network: c.network,
        name: c.name || c.process?.split(/[\\/]/).pop() || "-",
        process: c.process,
        host: c.host,
        country: c.country_code,
        destination: `${c.remote_ip.includes(":") ? `[${c.remote_ip}]` : c.remote_ip}:${c.remote_port}`,
        // A closed connection moves nothing any more.
        speed: closed ? 0 : (c.download_speed || 0) + (c.upload_speed || 0),
        relayId: c.node_id ?? "",
        relay: c.node_id ? getNodeLabel(c.node_id) || c.node_id : c.routed ? "Direct" : "-",
        routedBy: c.profile_id === CAPTURE_TAG ? "Capture" : c.profile_id ? profileName(c.profile_id) : c.routed ? "Routed" : "Not routed",
      };
    })
    .sort((a, b) => Number(a.closed) - Number(b.closed) || (order[a.verdict] ?? 3) - (order[b.verdict] ?? 3) || b.speed - a.speed);
});
const rowProps = ({ item }: { item: { closed: boolean } }) => ({ class: item.closed ? "row-closed" : "" });
const counts = computed(() => {
  const out = { match: 0, excluded: 0, none: 0 };
  for (const row of previewRows.value) if (row.verdict in out) out[row.verdict as keyof typeof out]++;
  return out;
});
const headers = [
  { title: "", key: "verdict", width: "110px", sortable: false },
  { title: "App", key: "name", width: "180px" },
  { title: "Host", key: "host", width: "240px" },
  { title: "Destination", key: "destination", width: "200px" },
  { title: "Relay", key: "relay", width: "170px" },
  { title: "Routed by", key: "routedBy", width: "150px" },
  { title: "Already", key: "already", width: "150px" },
  { title: "Started", key: "start", width: "110px" },
  { title: "Speed", key: "speed", width: "100px" },
  { title: "", key: "actions", width: "90px", sortable: false, align: "end" as const },
];

function hasFlag(bit: number) {
  return ((draft.value?.flags ?? 0) & bit) !== 0;
}
function setFlag(bit: number, on: boolean | null) {
  if (!draft.value) return;
  update({ flags: on ? draft.value.flags | bit : draft.value.flags & ~bit });
}

/** The profile as the admin CP takes it. */
let copiedTimer: ReturnType<typeof setTimeout> | undefined;
async function copyProfile() {
  const d = draft.value;
  if (!d) return;
  let rule: unknown = d.rule;
  try {
    rule = JSON.parse(d.rule);
  } catch {
    // keep the text
  }
  const profile = {
    title_id: d.title_id,
    route_action: d.route_action,
    node_group_ids: d.node_group_ids,
    name: d.name,
    description: d.description,
    flags: d.flags,
    order: d.order,
    rule,
  };
  try {
    await navigator.clipboard.writeText(JSON.stringify(profile, null, 2));
  } catch {
    return; // clipboard refused
  }
  copied.value = true;
  clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => (copied.value = false), 1200);
}

const nodeItems = computed(() =>
  Object.values(store.nodes ?? {})
    .map((node: any) => ({ title: [node.name, node.country].filter(Boolean).join(" · "), value: node.id }))
    .sort((a, b) => a.title.localeCompare(b.title)),
);
const titleItems = computed(() => store.titles.map((title) => ({ title: store.titleName(title.name), value: title.id })));
const groupItems = computed(() => nodeGroups.value.map((group) => ({ title: `${group.name} (${group.nodes})`, value: group.id })));
const profileGroupItems = computed(() => nodeGroups.value.map((group) => ({ title: group.name, value: group.id })));

let unmounted = false;
let offStarted: (() => void) | undefined;
onMounted(async () => {
  // The service restarted: the capture is gone; put it back.
  offStarted = Events.On("service-started", () => capturing.value && void startCapture());
  try {
    if (!store.titles.length) store.titles = Object.values(await GetTitles());
    if (!store.profiles.length) store.profiles = Object.values(await GetProfiles());
    if (!Object.keys(store.nodes).length) store.nodes = await GetNodes();
    nodeGroups.value = (await GetNodeGroups()) ?? [];
  } catch {
    // service not running yet
  }
  try {
    const list = (await GetProfileDrafts()) ?? [];
    if (unmounted) return;
    drafts.value = list;
  } catch {
    // service not running yet: no drafts to show
  }
  if (unmounted) return;
  const path = typeof route.query.path === "string" ? route.query.path : "";
  if (path) await addDraft(path);
  else if (drafts.value[0]) await select(drafts.value[0].id);
});
onUnmounted(() => {
  unmounted = true;
  clearInterval(previewLoop);
  clearTimeout(previewTimer);
  clearTimeout(recaptureTimer);
  clearTimeout(copiedTimer);
  offStarted?.();
  flushSave();
  // Leaving the page ends the capture: coming back starts with it off.
  if (capturing.value) void stopCapture();
  // And a live edit: the published profile is back.
  clearTimeout(liveTimer);
  if (live.value) void stopLive();
});
</script>

<template>
  <div>
    <Container>
      <Teleport
        defer
        to="#admin-bar-actions">
        <v-autocomplete
          :model-value="openProfileId"
          :items="profileItems"
          placeholder="Edit a published profile"
          prepend-inner-icon="mdi-file-document-edit-outline"
          variant="solo-filled"
          flat
          rounded="xl"
          density="compact"
          hide-details
          single-line
          style="width: 300px"
          @update:model-value="openProfile" />
        <v-btn
          variant="tonal"
          color="on-surface"
          prepend-icon="mdi-plus"
          class="text-none"
          @click="addDraft()">
          New draft
        </v-btn>
      </Teleport>
      <div
        class="drafter"
        :style="{ height: `${height - 64}px` }">
        <aside class="drafter__list">
          <div
            v-if="!drafts.length"
            class="text-body-2 text-medium-emphasis pa-2">
            No drafts yet.
          </div>
          <v-list
            density="compact"
            nav
            color="on-surface"
            class="bg-transparent pa-0">
            <v-list-item
              v-for="item in drafts"
              :key="item.id"
              :active="item.id === selectedId"
              :title="item.label || 'Untitled'"
              :subtitle="draftSummary(item)"
              rounded="lg"
              @click="select(item.id)"
            >
              <template #append>
                <v-btn
                  icon="mdi-delete-outline"
                  size="x-small"
                  variant="text"
                  color="on-surface"
                  @click.stop="removeDraft(item.id)" />
              </template>
            </v-list-item>
          </v-list>
        </aside>

        <section
          v-if="draft"
          class="drafter__main">
          <div class="d-flex align-center ga-3 flex-wrap">
            <v-text-field
              :model-value="draft.label"
              label="Draft"
              density="compact"
              hide-details
              style="max-width: 260px"
              @update:model-value="update({ label: $event })" />
            <template v-if="draft.source_profile_id">
              <v-switch
                :model-value="live"
                label="Live"
                color="on-surface"
                density="compact"
                hide-details
                inset
                @update:model-value="setLive" />
              <span class="text-body-2 text-medium-emphasis">
                Edits {{ profileName(draft.source_profile_id) }} on this PC; off puts the published one back.
              </span>
            </template>
            <v-switch
              v-if="!draft.source_profile_id"
              :model-value="capturing"
              label="Capture"
              color="on-surface"
              density="compact"
              hide-details
              inset
              @update:model-value="setCapture" />
            <v-select
              v-if="!draft.source_profile_id"
              :model-value="draft.carry"
              :items="CARRY_ITEMS"
              label="Through"
              density="compact"
              hide-details
              style="max-width: 160px"
              @update:model-value="update({ carry: $event })"
            />
            <v-select
              v-if="!draft.source_profile_id && draft.carry === 'group'"
              :model-value="draft.node_group_id"
              :items="groupItems"
              label="Node group"
              density="compact"
              hide-details
              style="max-width: 260px"
              @update:model-value="update({ node_group_id: $event })"
            />
            <v-autocomplete
              v-if="!draft.source_profile_id && draft.carry === 'relay'"
              :model-value="draft.node_id"
              :items="nodeItems"
              label="Relay"
              density="compact"
              hide-details
              style="max-width: 260px"
              @update:model-value="update({ node_id: $event })"
            />
          </div>
          <div
            v-if="liveNote"
            class="d-flex align-center ga-1 text-body-2 mt-2">
            <v-icon
              icon="mdi-alert-outline"
              color="warning"
              size="16" />{{ liveNote }}
          </div>
          <div
            v-if="captureError"
            class="d-flex align-center ga-1 text-body-2 mt-2">
            <v-icon
              icon="mdi-alert-outline"
              color="warning"
              size="16" />{{ captureError }}
          </div>

          <v-tabs
            v-model="tab"
            density="compact"
            color="on-surface"
            class="mt-3">
            <v-tab
              value="rule"
              class="text-none">
              Rule &amp; connections
            </v-tab>
            <v-tab
              value="profile"
              class="text-none">
              Profile
            </v-tab>
          </v-tabs>

          <v-window
            v-model="tab"
            class="mt-2">
            <v-window-item value="rule">
              <div class="drafter__rule">
                <div>
                  <div class="text-subtitle-2 mb-1">
                    Rule set
                  </div>
                  <v-textarea
                    :model-value="draft.rule"
                    rows="16"
                    auto-grow
                    variant="outlined"
                    hide-details
                    spellcheck="false"
                    class="rule-json"
                    @update:model-value="update({ rule: $event })"
                  />
                  <div
                    v-if="previewError || ruleNote"
                    class="d-flex align-center ga-1 text-body-2 mt-1">
                    <v-icon
                      icon="mdi-alert-outline"
                      color="warning"
                      size="16" />{{ ruleNote || previewError }}
                  </div>
                  <div class="text-caption text-medium-emphasis mt-2">
                    The rule runs on every connection of this PC as you type. Capture applies it for real.
                  </div>
                </div>
                <div class="drafter__table">
                  <div class="d-flex align-center ga-2 flex-wrap mb-1">
                    <v-btn-toggle
                      v-model="show"
                      density="compact"
                      color="on-surface"
                      variant="tonal"
                      mandatory
                      divided>
                      <v-btn
                        v-for="item in SHOW_ITEMS"
                        :key="item.value"
                        :value="item.value"
                        size="small"
                        class="text-none">
                        {{ item.title }}<span
                          v-if="item.value !== 'all'"
                          class="text-medium-emphasis ms-1">{{ counts[item.value as 'match' | 'excluded' | 'none'] }}</span>
                      </v-btn>
                    </v-btn-toggle>
                    <v-spacer />
                    <v-text-field
                      v-model="search"
                      placeholder="Search"
                      prepend-inner-icon="mdi-magnify"
                      density="compact"
                      variant="solo-filled"
                      flat
                      rounded="xl"
                      hide-details
                      single-line
                      clearable
                      style="max-width: 240px" />
                  </div>
                  <v-data-table-virtual
                    :headers="headers"
                    :items="rows"
                    :search="search"
                    item-value="key"
                    density="compact"
                    fixed-header
                    hide-default-footer
                    :height="Math.max(320, height - 300)"
                    class="bg-transparent"
                    :row-props="rowProps"
                  >
                    <template #item.verdict="{ item }">
                      <span
                        v-if="item.verdict"
                        class="text-no-wrap">
                        <v-icon
                          v-if="VERDICTS[item.verdict]?.dot"
                          icon="mdi-circle"
                          size="8"
                          :color="VERDICTS[item.verdict].dot"
                          class="me-1" />{{ VERDICTS[item.verdict]?.label ?? item.verdict }}
                      </span>
                      <span
                        v-else
                        class="text-medium-emphasis">-</span>
                    </template>
                    <template #item.name="{ item }">
                      <div class="d-flex align-center ga-1">
                        <NetworkLabel
                          :network="item.network"
                          class="net-cell" />
                        <span
                          v-tooltip="item.process"
                          class="text-truncate cell-md copyable"
                          @click="copy(item.process || item.name)">{{ item.name }}</span>
                        <v-icon
                          v-if="copiedCell && copiedCell === (item.process || item.name)"
                          icon="mdi-check"
                          size="14"
                          color="success" />
                      </div>
                    </template>
                    <template #item.host="{ item }">
                      <span
                        v-tooltip="item.host"
                        :class="['text-truncate', 'd-inline-block', 'cell-lg', { copyable: item.host }]"
                        @click="item.host && copy(item.host)">{{ item.host || "-" }}</span>
                      <v-icon
                        v-if="item.host && copiedCell === item.host"
                        icon="mdi-check"
                        size="14"
                        color="success" />
                    </template>
                    <template #item.destination="{ item }">
                      <span class="d-flex align-center ga-1 text-no-wrap">
                        <CountryFlag
                          v-if="item.country"
                          :country="item.country"
                          size="small" /><span
                            class="copyable"
                            @click="copy(item.destination)">{{ item.destination }}</span>
                        <v-icon
                          v-if="copiedCell === item.destination"
                          icon="mdi-check"
                          size="14"
                          color="success" />
                      </span>
                    </template>
                    <template #item.relay="{ item }">
                      <span class="d-flex align-center ga-1 text-no-wrap">
                        <CountryFlag
                          v-if="item.relayId && store.nodes[item.relayId]?.country"
                          :country="store.nodes[item.relayId].country"
                          size="small" />
                        <span :class="{ 'text-medium-emphasis': !item.relayId }">
                          {{ item.relay }}
                        </span>
                      </span>
                    </template>
                    <template #item.already="{ item }">
                      <span class="text-truncate d-inline-block cell-md">
                        {{ item.already || "-" }}
                      </span>
                    </template>
                    <template #item.start="{ item }">
                      <span class="text-no-wrap">
                        {{ item.start ? new Date(item.start).toLocaleTimeString() : "-" }}
                      </span>
                    </template>
                    <template #item.speed="{ item }">
                      <span class="text-no-wrap">
                        {{ useHumanSpeed(item.speed) }}
                      </span>
                    </template>
                    <template #item.actions="{ item }">
                      <div class="d-flex justify-end">
                        <v-btn
                          v-tooltip="`Add ${item.name} to the rule`"
                          icon="mdi-application-outline"
                          size="x-small"
                          variant="text"
                          color="on-surface"
                          :disabled="!item.process"
                          @click="addToRule('process_name', item.name)" />
                        <v-btn
                          v-tooltip="item.host ? `Add *.${suffixOf(item.host)} to the rule` : 'No host seen'"
                          icon="mdi-web"
                          size="x-small"
                          variant="text"
                          color="on-surface"
                          :disabled="!item.host"
                          @click="addToRule('domain_suffix', suffixOf(item.host))" />
                      </div>
                    </template>
                    <template #no-data>
                      <div class="text-body-2 text-medium-emphasis pa-4">
                        No connections.
                      </div>
                    </template>
                  </v-data-table-virtual>
                </div>
              </div>
            </v-window-item>

            <v-window-item value="profile">
              <div class="drafter__profile">
                <v-autocomplete
                  :model-value="draft.title_id"
                  :items="titleItems"
                  label="Title"
                  density="compact"
                  @update:model-value="update({ title_id: $event })" />
                <v-select
                  :model-value="draft.route_action"
                  :items="['route', 'direct', 'block']"
                  label="Route Action"
                  density="compact"
                  @update:model-value="update({ route_action: $event })" />
                <v-select
                  :model-value="draft.node_group_ids"
                  :items="profileGroupItems"
                  label="Node groups"
                  multiple
                  chips
                  closable-chips
                  density="compact"
                  class="span-2"
                  @update:model-value="update({ node_group_ids: $event })"
                />
                <v-text-field
                  :model-value="draft.name.en"
                  label="Name (English)"
                  density="compact"
                  @update:model-value="update({ name: { ...draft.name, en: $event } })" />
                <v-text-field
                  :model-value="draft.name.fa"
                  label="Name (Persian)"
                  density="compact"
                  dir="rtl"
                  @update:model-value="update({ name: { ...draft.name, fa: $event } })" />
                <v-textarea
                  :model-value="draft.description.en"
                  label="Description (English)"
                  rows="2"
                  density="compact"
                  @update:model-value="update({ description: { ...draft.description, en: $event } })" />
                <v-textarea
                  :model-value="draft.description.fa"
                  label="Description (Persian)"
                  rows="2"
                  density="compact"
                  dir="rtl"
                  @update:model-value="update({ description: { ...draft.description, fa: $event } })" />
                <div
                  v-for="group in FLAG_GROUPS"
                  :key="group"
                  class="span-2">
                  <div class="text-subtitle-2">
                    {{ group }}
                  </div>
                  <div class="d-flex flex-wrap ga-x-4">
                    <v-checkbox
                      v-for="flag in FLAGS.filter((item) => item.group === group)"
                      :key="flag.bit"
                      :model-value="hasFlag(flag.bit)"
                      :label="flag.label"
                      density="compact"
                      hide-details
                      color="on-surface"
                      @update:model-value="setFlag(flag.bit, $event)"
                    />
                  </div>
                </div>
                <v-text-field
                  :model-value="draft.order"
                  label="Order"
                  type="number"
                  density="compact"
                  @update:model-value="update({ order: Number($event) || 0 })" />
                <div class="d-flex align-center">
                  <v-btn
                    variant="tonal"
                    color="on-surface"
                    class="text-none"
                    :prepend-icon="copied ? 'mdi-check' : 'mdi-content-copy'"
                    @click="copyProfile">
                    Copy profile JSON
                  </v-btn>
                </div>
              </div>
            </v-window-item>
          </v-window>
        </section>
        <section
          v-else
          class="drafter__main text-body-2 text-medium-emphasis pa-6">
          Make a draft to start.
        </section>
      </div>
    </Container>
  </div>
</template>

<style scoped>
/* Plain columns, no Vuetify layout items: a drawer inside a page sent the
   layout into an endless update (see ConnectionSidePanel). */
.drafter {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  gap: 16px;
  padding: 12px 16px;
  min-height: 0;
}

.drafter__list,
.drafter__main {
  min-height: 0;
  overflow-y: auto;
  /* Room above the first row: the fields' floating labels sit above them and
     the scroll area cut them off. */
  padding-top: 12px;
}

/* The rule beside the live table it is tried on. */
.drafter__rule {
  display: grid;
  grid-template-columns: minmax(280px, 380px) minmax(0, 1fr);
  gap: 16px;
}

.drafter__table {
  min-width: 0;
}

.drafter__profile {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 8px 16px;
  max-width: 820px;
}

.span-2 {
  grid-column: 1 / -1;
}

.rule-json :deep(textarea) {
  font-family: ui-monospace, Consolas, monospace;
  font-size: 0.8125rem;
}

.net-cell {
  font-size: 0.5625rem;
  letter-spacing: 0.02em;
}

.cell-md {
  max-width: 160px;
}

.cell-lg {
  max-width: 230px;
}

/* A connection that closed a moment ago: still listed, dimmed. */
/* Click to copy; underlined on hover (no colour). */
.copyable {
  cursor: pointer;
}

.copyable:hover {
  text-decoration: underline;
}

:deep(.row-closed) {
  opacity: 0.4;
}
</style>
