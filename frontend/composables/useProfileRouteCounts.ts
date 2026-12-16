import { computed } from "vue";
import { useStore } from "@/stores";
import {
  MAX_ROUTES,
  DEFAULT_TCP_ROUTES,
  DEFAULT_UDP_ROUTES,
  normalizeRouteCounts,
  effectiveRouteConnections,
  resolveProfileRouteCounts,
  splitRouteCap,
  routeStepMax,
  roomFor,
} from "~/composables/routeCountUtils";
import { useNetworkAdapterSettings } from "~/composables/useNetworkAdapterSettings";
import { usePlanAccess } from "~/composables/usePlanAccess";
import type { ProfileState } from "~/bindings/github.com/lagzap/zap/data";

/** A profile's route counts: the Smart cap (one total, the coordinator
 * splits it) or a TCP/UDP split of its own, else the adapters' defaults.
 * Route Settings and the title page's top bar both edit them. `target`:
 * another state to edit instead (the title's). */
export function useProfileRouteCounts(
  profileId: () => string,
  target?: () => Partial<ProfileState> | undefined,
) {
  const store = useStore();
  const plan = usePlanAccess();

  /** The plan's route limit, within what the inputs offer anyway. */
  const routeMax = computed(() => {
    const max = plan.limits.value?.max_routes ?? 0;
    return max > 0 ? Math.min(MAX_ROUTES, max) : MAX_ROUTES;
  });

  const {
    resolvedGlobalTcp: defaultTcpRoutes,
    resolvedGlobalUdp: defaultUdpRoutes,
    smartRoutes: globalSmart,
    smartRouteCount: globalSmartCount,
    ensureLoaded,
  } = useNetworkAdapterSettings();

  const state = (): Partial<ProfileState> | undefined => (target ? target() : store.profileStates[profileId()]);

  const profileUsesCustomRoutes = computed(() => {
    const st = state();
    return st?.route_connections != null || st?.tcp_connections != null || st?.udp_connections != null;
  });

  /** Simple mode: persist unified cap; coordinator allocates TCP/UDP. */
  function applySimpleRouteCap(total: number | null) {
    const st = state();
    if (!st) return;
    delete st.tcp_connections;
    delete st.udp_connections;
    delete st.relay_transport_fallback;
    if (total === null) {
      delete st.route_connections;
      return;
    }
    st.route_connections = Math.max(1, Math.min(MAX_ROUTES, Math.round(total) || 1));
  }

  function applyRouteCounts(tcp: number | null, udp: number | null, changed: "tcp" | "udp") {
    const st = state();
    if (!st) return;
    // Advanced explicit split replaces unified cap.
    delete st.route_connections;
    if (changed === "tcp" && tcp === null) {
      delete st.tcp_connections;
      return;
    }
    if (changed === "udp" && udp === null) {
      delete st.udp_connections;
      return;
    }
    const nextTcp = tcp ?? st.tcp_connections ?? defaultTcpRoutes.value;
    const nextUdp = udp ?? st.udp_connections ?? defaultUdpRoutes.value;
    const normalized = normalizeRouteCounts(nextTcp, nextUdp, changed);
    if (normalized.tcp !== null) st.tcp_connections = normalized.tcp;
    else delete st.tcp_connections;
    if (normalized.udp !== null) st.udp_connections = normalized.udp;
    else delete st.udp_connections;
  }

  /** TCP and UDP share the plan's route limit (0: none). */
  const planRouteCap = computed(() => plan.limits.value?.max_routes ?? 0);
  const resolvedCounts = computed(() => {
    const st = state();
    const smart = effectiveRouteConnections(st, { on: globalSmart.value, count: globalSmartCount.value });
    const counts = resolveProfileRouteCounts(st ? { ...st, route_connections: smart } : { route_connections: smart }, {
      tcp: defaultTcpRoutes.value ?? DEFAULT_TCP_ROUTES,
      udp: defaultUdpRoutes.value ?? DEFAULT_UDP_ROUTES,
    });
    const cap = planRouteCap.value;
    if (cap <= 0) return counts;
    if (counts.unified) return { ...counts, total: Math.min(counts.total, cap) };
    const split = splitRouteCap(counts.tcp, counts.udp, cap);
    return { ...counts, ...split, total: split.tcp + split.udp };
  });

  /** Always the effective counts (profile override or settings default). */
  const tcpRoutes = computed({
    get: () => resolvedCounts.value.tcp,
    set: (value: number | null) => {
      if (value === null) {
        applyRouteCounts(null, state()?.udp_connections ?? null, "tcp");
        return;
      }
      const udp = roomFor(value, resolvedCounts.value.udp, planRouteCap.value);
      applyRouteCounts(value, udp ?? state()?.udp_connections ?? defaultUdpRoutes.value, "tcp");
    },
  });
  const udpRoutes = computed({
    get: () => resolvedCounts.value.udp,
    set: (value: number | null) => {
      if (value === null) {
        applyRouteCounts(state()?.tcp_connections ?? null, null, "udp");
        return;
      }
      const tcp = roomFor(value, resolvedCounts.value.tcp, planRouteCap.value);
      applyRouteCounts(tcp ?? state()?.tcp_connections ?? defaultTcpRoutes.value, value, "udp");
    },
  });

  /** One of the two always carries at least one route. */
  const tcpRoutesMin = computed(() => (profileUsesCustomRoutes.value && udpRoutes.value === 0 ? 1 : 0));
  const udpRoutesMin = computed(() => (profileUsesCustomRoutes.value && tcpRoutes.value === 0 ? 1 : 0));

  const tcpRoutesMax = computed(() => routeStepMax(planRouteCap.value));
  const udpRoutesMax = tcpRoutesMax;

  return {
    routeMax,
    tcpRoutesMax,
    udpRoutesMax,
    ensureLoaded,
    globalSmart,
    globalSmartCount,
    profileUsesCustomRoutes,
    applySimpleRouteCap,
    applyRouteCounts,
    resolvedCounts,
    tcpRoutes,
    udpRoutes,
    tcpRoutesMin,
    udpRoutesMin,
  };
}
