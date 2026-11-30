import { computed, ref } from "vue";
import { Events } from "@wailsio/runtime";
import { GetUpdateStatus, RestartToUpdate } from "~/bindings/github.com/lagzap/lagzap-desktop/service";
import type { UpdateStatus } from "~/bindings/github.com/lagzap/lagzap-desktop/models";

// Updates in the main window: the updater checks and downloads in the
// background (updater.go); this follows its events, and once an update is
// staged the app offers Restart & apply with the release notes.

const status = ref<UpdateStatus | null>(null);
/** Download progress, 0-100 (null when unknown). */
const progress = ref<number | null>(null);
const restarting = ref(false);
const restartError = ref("");
/** "Later" on this version: the banner stays away until the next one. */
const dismissedVersion = ref("");
let listening = false;

function first(data: unknown): any {
  return Array.isArray(data) ? data[0] : data;
}

async function refresh() {
  try {
    status.value = await GetUpdateStatus();
  } catch {
    // older service: nothing to show
  }
}

function listen() {
  if (listening) return;
  listening = true;
  void refresh();
  for (const name of [
    "check-started",
    "update-available",
    "no-update",
    "download-started",
    "download-complete",
    "verifying",
    "installing",
    "update-ready",
    "error",
  ]) {
    Events.On(`wails:updater:${name}`, () => {
      if (name === "download-started") progress.value = 0;
      void refresh();
    });
  }
  Events.On("wails:updater:download-progress", ({ data }) => {
    const p = first(data) as { written?: number; total?: number } | null;
    if (p?.total && p.total > 0) progress.value = Math.min(100, ((p.written ?? 0) / p.total) * 100);
  });
}

export function useUpdater() {
  listen();
  const state = computed(() => status.value?.state ?? "disabled");
  const working = computed(() => ["downloading", "verifying", "installing"].includes(state.value));
  const ready = computed(() => state.value === "ready");

  async function restart() {
    restarting.value = true;
    restartError.value = "";
    try {
      await RestartToUpdate();
    } catch (e) {
      restartError.value = e instanceof Error ? e.message : String(e);
      restarting.value = false;
    }
  }

  return { status, state, progress, working, ready, restarting, restartError, dismissedVersion, restart, refresh };
}
