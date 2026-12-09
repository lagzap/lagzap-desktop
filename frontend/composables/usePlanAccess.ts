import { computed, ref } from "vue";
import { Events } from "@wailsio/runtime";
import { GetPlanAccess } from "~/bindings/github.com/lagzap/lagzap-desktop/service";
import type { PlanAccess } from "~/bindings/github.com/lagzap/lagzap/adapter/models";
import { planStartedRule } from "~/utils/planStart";

// What the user's plan makes locked or hidden, and its limits. Go decides it
// (coordinator/plan_access.go) and already leaves hidden titles, profiles and
// servers out of what the UI gets; this shows locks and the unlock offer.

const LOCKED = "locked";
const UNAVAILABLE = "unavailable";

const access = ref<PlanAccess | null>(null);
let listening = false;

async function refresh() {
  try {
    access.value = (await GetPlanAccess()) ?? null;
  } catch {
    // service not running yet: "service-started" refreshes
  }
}

/** The app signs in to the servers only at startup, and only with a plan:
 * a plan that starts later goes through the splash again, which reloads the
 * service and signs in everywhere. */
async function restartFromSplash() {
  const router = useRouter();
  if (router.currentRoute.value.path.startsWith("/start-service")) return;
  await router.replace({ name: "start-service" });
}

export function usePlanAccess() {
  if (!listening) {
    listening = true;
    const nuxtApp = useNuxtApp();
    Events.On("plan-access", ({ data }) => {
      const next = (Array.isArray(data) ? data[0] : data) as PlanAccess;
      const started = planStartedRule(access.value?.status, next?.active);
      access.value = next;
      if (started) void nuxtApp.runWithContext(() => restartFromSplash());
    });
    Events.On("service-started", () => void refresh());
    void refresh();
  }

  /** Games are routed: an active, trial or admin plan. */
  const active = computed(() => access.value?.active ?? false);
  /** active | trial | admin | expired | none | loading | unavailable */
  const status = computed(() => access.value?.status ?? "loading");
  const admin = computed(() => status.value === "admin");
  const limits = computed(() => access.value?.limits);
  /** At most the Basic route level (free routing and no plan are below it):
   * no live route switching, no transport switching on failure, analysis up
   * to Medium. Go enforces it too (coordinator basicPlan). */
  const basicRouteLevel = computed(() => {
    if (admin.value) return false;
    const l = limits.value;
    return !!l && (l.free_routing || (l.max_hops ?? 0) <= 1);
  });
  /** The Plans screen is always there to buy from. */
  const canUpgrade = computed(() => true);

  /** Locked: a plan offers it, so it can be purchased. */
  const titleLocked = (id: string) => access.value?.titles?.[id] === LOCKED;
  const profileLocked = (id: string) => access.value?.profiles?.[id] === LOCKED;
  /** Unavailable: no plan offers it yet; shown, but nothing to purchase. */
  const titleUnavailable = (id: string) => access.value?.titles?.[id] === UNAVAILABLE;
  const profileUnavailable = (id: string) => access.value?.profiles?.[id] === UNAVAILABLE;
  /** Cannot be turned on: locked or unavailable. */
  const titleBlocked = (id: string) => titleLocked(id) || titleUnavailable(id);
  const profileBlocked = (id: string) => profileLocked(id) || profileUnavailable(id);
  const nodeLocked = (id: string) => access.value?.nodes?.[id] === LOCKED;
  /** Admins have every feature. */
  const hasFeature = (feature: string) =>
    admin.value || (access.value?.features ?? []).includes(feature);

  /** Opens the Plans screen. need names the limit that would unlock what
   * the user tried (max_internets 3, ...), so the plan that has it is
   * picked; click handlers may pass their event, which is ignored. */
  const openUpgrade = (need?: { option: string; value: number } | Event) => {
    const query: Record<string, string> = {};
    if (need && !(need instanceof Event) && need.option) query.need = `${need.option}:${need.value}`;
    void navigateTo({ name: "plans", query });
  };

  return {
    access,
    active,
    status,
    admin,
    limits,
    basicRouteLevel,
    canUpgrade,
    titleLocked,
    profileLocked,
    titleUnavailable,
    profileUnavailable,
    titleBlocked,
    profileBlocked,
    nodeLocked,
    hasFeature,
    openUpgrade,
    refresh,
  };
}
