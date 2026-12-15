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
/** An update found by the check that runs alongside the app start: the start
 * is canceled and the splash shows the download, then restarts to apply it. */
const startupUpdate = ref(false);
/** The start's own check has not answered yet. */
let startupWindow = true;
let startupWindowTimer: ReturnType<typeof setTimeout> | undefined;

function closeStartupWindow() {
  startupWindow = false;
  if (startupWindowTimer) clearTimeout(startupWindowTimer);
}

function first(data: unknown): any {
  return Array.isArray(data) ? data[0] : data;
}

async function refresh() {
  try {
    status.value = await GetUpdateStatus();
  } catch {
    // older service: nothing to show
    return;
  }
  const state = status.value?.state ?? "disabled";
  if (startupWindow) {
    if (["available", "downloading", "verifying", "installing", "ready"].includes(state)) {
      startupUpdate.value = true;
      closeStartupWindow();
    } else if (state === "disabled" || state === "up-to-date" || state === "error") {
      closeStartupWindow();
    }
  }
  if (startupUpdate.value && state === "ready") void restartNow();
}

function listen() {
  if (listening) return;
  listening = true;
  // Checks that never answer (offline hang): the start is not held for ever.
  startupWindowTimer = setTimeout(closeStartupWindow, 20_000);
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
      if (name === "no-update") closeStartupWindow();
      if (name === "error") {
        closeStartupWindow();
        startupUpdate.value = false;
      }
      void refresh();
    });
  }
  Events.On("wails:updater:download-progress", ({ data }) => {
    const p = first(data) as { written?: number; total?: number } | null;
    if (p?.total && p.total > 0) progress.value = Math.min(100, ((p.written ?? 0) / p.total) * 100);
  });
}

async function restartNow() {
  if (restarting.value) return;
  restarting.value = true;
  restartError.value = "";
  try {
    await RestartToUpdate();
  } catch (e) {
    restartError.value = e instanceof Error ? e.message : String(e);
    restarting.value = false;
    startupUpdate.value = false;
  }
}

export function useUpdater() {
  listen();
  const state = computed(() => status.value?.state ?? "disabled");
  const working = computed(() => ["downloading", "verifying", "installing"].includes(state.value));
  const ready = computed(() => state.value === "ready");

  return {
    status,
    state,
    progress,
    working,
    ready,
    restarting,
    restartError,
    dismissedVersion,
    startupUpdate,
    restart: restartNow,
    refresh,
  };
}
