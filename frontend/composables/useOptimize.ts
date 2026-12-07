import { computed, onUnmounted, ref, watch } from "vue";
import { useLocale } from "vuetify";
import { GetOptimizeProgress, StartOptimizing } from "~/bindings/github.com/lagzap/lagzap-desktop/service";
import { useStore } from "@/stores";
import { localDigits } from "~/utils/localeFormat";

/** Find the best routes now (the Optimize button): one run at a time, then a
 * minute's cooldown. The progress shows in the Route Analysis panel. */
export function useOptimize() {
  const store = useStore();
  const { t } = useLocale();

  /** Optimize can run again a minute after the last run ends. */
  const OPTIMIZE_COOLDOWN_MS = 60_000;
  const nowMs = ref(Date.now());
  let cooldownTimer: ReturnType<typeof setInterval> | undefined;
  const cooldownLeft = computed(() => Math.max(0, Math.ceil((store.optimizeCooldownUntil - nowMs.value) / 1000)));
  watch(
    () => store.optimizeCooldownUntil,
    (until) => {
      clearInterval(cooldownTimer);
      nowMs.value = Date.now();
      if (until <= nowMs.value) return;
      cooldownTimer = setInterval(() => {
        nowMs.value = Date.now();
        if (nowMs.value >= store.optimizeCooldownUntil) clearInterval(cooldownTimer);
      }, 1000);
    },
    { immediate: true },
  );
  onUnmounted(() => clearInterval(cooldownTimer));
  const optimizeLabel = computed(() =>
    cooldownLeft.value > 0 && !store.optimizing
      ? t("$vuetify.networkLatency.servers.optimizeCooldown", localDigits(cooldownLeft.value))
      : t("$vuetify.networkLatency.servers.optimize"),
  );

  async function optimize() {
    if (store.optimizing || Date.now() < store.optimizeCooldownUntil) return;
    store.optimizeCooldownUntil = Date.now() + OPTIMIZE_COOLDOWN_MS;
    try {
      await runOptimize();
    } finally {
      store.optimizeCooldownUntil = Date.now() + OPTIMIZE_COOLDOWN_MS;
    }
  }

  async function runOptimize() {
    store.optimizeMinimized = false;
    store.optimizeProgress = {
      total_tests: 100,
      completed_tests: 0,
      is_complete: false,
      progress: 0,
      phase: "probe",
      probe_total: 0,
      probe_completed: 0,
      verify_total: 0,
      verify_completed: 0,
      interfaces: [],
    } as any;

    await StartOptimizing();

    // Poll RPC — Wails may wrap event payloads; this keeps the bar moving.
    // Ignore a premature is_complete until we've seen real work from this run
    // (stale completed snapshot from the previous optimize used to flash the panel).
    // Do not touch optimizeMinimized here — progress events used to force-expand.
    let sawLiveWork = false;
    const deadline = Date.now() + 180_000;
    while (Date.now() < deadline) {
      try {
        const progress = await GetOptimizeProgress();
        if (progress) {
          const probeTotal =
            progress.probe_total ?? (progress as any).probeTotal ?? 0;
          const probeDone =
            progress.probe_completed ?? (progress as any).probeCompleted ?? 0;
          const verifyTotal =
            progress.verify_total ?? (progress as any).verifyTotal ?? 0;
          const verifyDone =
            progress.verify_completed ?? (progress as any).verifyCompleted ?? 0;
          const pct = progress.progress ?? 0;
          if (probeTotal > 0 || probeDone > 0 || verifyTotal > 0 || verifyDone > 0 || pct > 0) {
            sawLiveWork = true;
          }
          const isComplete = !!(
            progress.is_complete ?? (progress as any).isComplete
          );
          if (isComplete && !sawLiveWork) {
            await new Promise((r) => setTimeout(r, 250));
            continue;
          }
          store.optimizeProgress = {
            total_tests:
              progress.total_tests ?? (progress as any).totalTests ?? 100,
            completed_tests:
              progress.completed_tests ?? (progress as any).completedTests ?? 0,
            is_complete: isComplete,
            progress: pct,
            phase: progress.phase || "probe",
            probe_total: probeTotal,
            probe_completed: probeDone,
            verify_total: verifyTotal,
            verify_completed: verifyDone,
            interfaces: progress.interfaces ?? [],
          } as any;
          if (isComplete) {
            break;
          }
        }
      } catch {
        // ignore transient RPC errors
      }
      if (
        !store.optimizing &&
        (store.optimizeProgress as any)?.probe_total > 0
      ) {
        break;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  return { optimize, cooldownLeft, optimizeLabel };
}
