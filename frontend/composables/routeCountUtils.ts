export const MAX_ROUTES = 4

/** One TCP and one UDP route per adapter unless the user sets others. */
export const DEFAULT_TCP_ROUTES = 1
export const DEFAULT_UDP_ROUTES = 1

/** The plan's route limit covers TCP and UDP together (0: none), as Go
 * applies it (coordinator splitRouteCap): the larger side is lowered first,
 * TCP on a tie, and a side that had routes keeps one while there is room. */
export function splitRouteCap(tcp: number, udp: number, cap: number): { tcp: number; udp: number } {
  if (cap <= 0 || tcp + udp <= cap) return { tcp, udp }
  if (cap === 1) return udp > 0 ? { tcp: 0, udp: 1 } : { tcp: 1, udp: 0 }
  while (tcp + udp > cap) {
    if ((tcp >= udp && tcp > 1) || udp <= 1) tcp--
    else udp--
  }
  return { tcp, udp }
}

/** The most one side can take: the whole limit, taken from the other side
 * (roomFor) when both would pass it. */
export function routeStepMax(cap: number): number {
  return cap > 0 ? Math.min(MAX_ROUTES, cap) : MAX_ROUTES
}

/** What the other side drops to so value fits the plan's limit with it;
 * null when it already fits. */
export function roomFor(value: number | null, other: number, cap: number): number | null {
  if (value === null || cap <= 0 || value + other <= cap) return null
  return Math.max(0, cap - value)
}

export interface RouteCountPair {
  tcp: number | null
  udp: number | null
}

export interface ResolvedRouteCounts {
  tcp: number
  udp: number
  total: number
  /** Simple mode: coordinator ranks path×TCP and path×UDP and picks top N. */
  unified: boolean
}

function clampRouteCap(cap: number): number {
  let n = Math.round(cap) || 0
  if (n <= 0) n = 1
  if (n > MAX_ROUTES) n = MAX_ROUTES
  return n
}

/**
 * UI never invents a TCP/UDP split for simple mode.
 * total = route cap; tcp/udp stay 0 until live routes show the scored mix.
 */
/** The Smart cap a profile reads: its own, else the global Smart routes when
 * the profile sets no routes at all (Manual is a split of its own). */
export function effectiveRouteConnections(
  state: {
    route_connections?: number | null
    tcp_connections?: number | null
    udp_connections?: number | null
  } | null | undefined,
  global: { on: boolean; count: number },
): number | null {
  if (state?.route_connections != null) return state.route_connections
  if (!global.on || state?.tcp_connections != null || state?.udp_connections != null) return null
  return global.count
}

export function resolveProfileRouteCounts(
  state: {
    route_connections?: number | null
    tcp_connections?: number | null
    udp_connections?: number | null
  } | null | undefined,
  defaults: { tcp: number; udp: number },
): ResolvedRouteCounts {
  if (state?.route_connections != null) {
    const total = clampRouteCap(state.route_connections)
    return { tcp: 0, udp: 0, total, unified: true }
  }
  const tcp = state?.tcp_connections ?? defaults.tcp
  const udp = state?.udp_connections ?? defaults.udp
  const total = Math.max(1, tcp + udp)
  return { tcp, udp, total, unified: false }
}

export function normalizeRouteCounts(
  tcp: number | null,
  udp: number | null,
  changed: 'tcp' | 'udp',
): RouteCountPair {
  if (tcp === null && udp === null) {
    return { tcp: null, udp: null }
  }

  let nextTcp = tcp ?? DEFAULT_TCP_ROUTES
  let nextUdp = udp ?? DEFAULT_UDP_ROUTES

  nextTcp = Math.max(0, Math.min(MAX_ROUTES, Math.round(nextTcp) || 0))
  nextUdp = Math.max(0, Math.min(MAX_ROUTES, Math.round(nextUdp) || 0))

  const excess = nextTcp + nextUdp - MAX_ROUTES
  if (excess > 0) {
    if (changed === 'tcp') {
      nextUdp = Math.max(0, nextUdp - excess)
    } else {
      nextTcp = Math.max(0, nextTcp - excess)
    }
  }

  if (nextTcp + nextUdp < 1) {
    if (changed === 'tcp') {
      nextUdp = nextTcp === 0 ? 1 : nextTcp
      if (nextTcp === 0) {
        nextTcp = DEFAULT_TCP_ROUTES
      }
    } else if (nextUdp === 0) {
      nextTcp = 1
    } else {
      nextUdp = 1
    }
  }

  return { tcp: nextTcp, udp: nextUdp }
}

export function formatRouteDefaultLabel(
  tcp: number | null,
  udp: number | null,
  t: (key: string, params?: unknown[]) => string,
): string {
  const resolvedTcp = tcp ?? DEFAULT_TCP_ROUTES
  const resolvedUdp = udp ?? DEFAULT_UDP_ROUTES
  return t('$vuetify.settings.routeCounts.defaultValue', [resolvedTcp, resolvedUdp])
}
