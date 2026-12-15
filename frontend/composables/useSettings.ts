import { ref, readonly, shallowRef, toRaw } from 'vue'
import { Events, System } from '@wailsio/runtime'
import type { ThemeInstance } from 'vuetify'
import { ClientSettings, PreferredTransport } from '~/bindings/github.com/lagzap/zap/data/models'
import {
  GetClientSettings,
  GetInternetPingTarget,
  IsReady,
  SetClientSettings,
  SetInternetPingTarget,
  SetAdapterOrder,
  SetDNSRelay,
  SetDNSResolver,
  SetDNSLookupProtocol,
  SetGamingPriority,
  SetLoadBalanceWeights,
  SetRoutingSettings,
  SetVirtualAdapter,
} from '~/bindings/github.com/lagzap/lagzap-desktop/service'
import { getSettingsValue, putSettingsValue } from '~/utils/settingsDB'

export type RouteAccuracySetting = 'veryLow' | 'low' | 'medium' | 'high'
export type RouteProtocolSetting = 'tcpUdp' | 'icmp' | 'tcp' | 'udp'
export type RouteIPSetting = 'dualstack' | 'ipv4' | 'ipv6'
/** How DNS lookups travel: Auto asks over UDP and falls back to TCP; Off keeps them off LagZap. */
export type DnsLookupProtocol = 'auto' | 'tcp' | 'udp' | 'off'
/** Prevent-disconnect profiles' transport: Auto picks the better one. */
export type PreferredTransportSetting = 'auto' | 'tcp' | 'udp'

const PREFERRED_TRANSPORT: Record<PreferredTransportSetting, PreferredTransport> = {
  auto: PreferredTransport.PreferredTransport_PREFERRED_TRANSPORT_AUTO,
  tcp: PreferredTransport.PreferredTransport_PREFERRED_TRANSPORT_TCP,
  udp: PreferredTransport.PreferredTransport_PREFERRED_TRANSPORT_UDP,
}
/** The setting for a stored value (unset or unknown: Auto). */
export function preferredTransportSetting(value: PreferredTransport | null | undefined): PreferredTransportSetting {
  if (value === PreferredTransport.PreferredTransport_PREFERRED_TRANSPORT_TCP) return 'tcp'
  if (value === PreferredTransport.PreferredTransport_PREFERRED_TRANSPORT_UDP) return 'udp'
  return 'auto'
}
export function preferredTransportValue(setting: PreferredTransportSetting): PreferredTransport {
  return PREFERRED_TRANSPORT[setting]
}
import { DEFAULT_INTERNET_PING_TARGET, type InternetPingTargetId } from '~/composables/internetPingTargets'

export const MAX_FAVORITE_TITLES = 10
export const MAX_FAVORITE_TICKETS = 10
export const MAX_RECENT_TICKETS = 8

export type AppThemeSetting = 'system' | 'light' | 'dark'

export type RecentTicketEntry = {
  id: string
  visitedAt: number
}

interface AppSettings {
  language?: string
  theme?: AppThemeSetting
  isFirstTime?: boolean
  allowSendDebugInfo?: boolean
  allowSendAnonymousData?: boolean
  launchOnStartup?: boolean
  launchOnStartupMinimize?: boolean
  activeOnStart?: boolean
  fastStart?: boolean
  gpuAcceleration?: boolean
  routeAccuracy?: RouteAccuracySetting
  routeProtocol?: RouteProtocolSetting
  routeIp?: RouteIPSetting
  realtimeOptimization?: boolean
  /** Follows dnsLookupProtocol: false only when it is off. */
  proxyDnsRequests?: boolean
  dnsLookupProtocol?: DnsLookupProtocol
  /** The user's DNS provider id; unset follows the default for their country. */
  dnsResolver?: string
  /** Mark Gaming Traffic profiles as real-time traffic, for routers and
   * networks that prioritize it. */
  gamingPriority?: boolean
  /** Load balancing weight per adapter (1..10) set by the user; adapters
   * left out follow their speed. */
  loadBalanceWeights?: Record<string, number>
  internetPingTarget?: InternetPingTargetId
  relayTransportFallback?: boolean
  /** Prevent-disconnect profiles that do not set their own. */
  preferredTransport?: PreferredTransportSetting
  /** Domestic route paths for every profile that does not set its own. */
  allowLocalRoutes?: boolean
  /** Show game and app names in English while the UI is in another language. */
  englishTitleNames?: boolean
  /** Latin digits and English units (36 ms, KB/s) while the UI is in another language. */
  latinNumbers?: boolean
  /** Tips on profiles (another internet, a faster internet): on by default. */
  suggestions?: boolean
  /** Tips the user closed, by key; Settings brings them back. */
  dismissedHints?: string[]
  /** Show LagZap and the game it is optimizing as the user's Discord status. */
  discordPresence?: boolean
  /** Windows: capture games through LagZap's virtual adapter instead of the
   * NDIS driver, so adapters can be unplugged or disabled mid-game. */
  virtualAdapter?: boolean
  /** Multi Internet card order: the failover order, Default first. */
  adapterOrder?: string[]
  dnsRelay?: string
  /** Ordered title IDs for Quick Access favorites (max MAX_FAVORITE_TITLES). */
  favoriteTitleIds?: string[]
  /** Quick Access favorites as a grid of icons (the default) or a list. */
  favoritesView?: 'grid' | 'list'
  /** Ordered ticket IDs for Quick Access favorites (max MAX_FAVORITE_TICKETS). */
  favoriteTicketIds?: string[]
  /** Recently opened tickets (max MAX_RECENT_TICKETS). */
  recentTickets?: RecentTicketEntry[]
  /** Titles screen: the selected category's slug ('' or unset is All). */
  titleCategorySlug?: string
  /** Settings the user turned on or off themselves; the others follow
   * their defaults (ON_BY_DEFAULT stays on until the user turns it off). */
  userChosen?: string[]
}

/** On unless the user turned them off: values saved before they became
 * defaults (and never touched) are switched on. */
const ON_BY_DEFAULT = [
  'allowSendDebugInfo',
  'allowSendAnonymousData',
  'realtimeOptimization',
  'gamingPriority',
  'discordPresence',
  'latinNumbers',
  'suggestions',
] as const satisfies readonly (keyof AppSettings)[]

function withDefaultsOn(value: AppSettings): AppSettings {
  const chosen = new Set(value.userChosen ?? [])
  const next = { ...value }
  for (const key of ON_BY_DEFAULT) {
    if (!chosen.has(key)) next[key] = true
  }
  return next
}

const APP_SETTINGS_KEY = 'app-settings'

const defaultRoutingSettings: Required<
  Pick<
    AppSettings,
    | 'routeAccuracy'
    | 'routeProtocol'
    | 'routeIp'
    | 'realtimeOptimization'
    | 'proxyDnsRequests'
    | 'dnsLookupProtocol'
    | 'gamingPriority'
    | 'internetPingTarget'
    | 'relayTransportFallback'
    | 'preferredTransport'
    | 'allowLocalRoutes'
  >
> = {
  routeAccuracy: 'low',
  routeProtocol: 'tcpUdp',
  routeIp: 'dualstack',
  realtimeOptimization: true,
  proxyDnsRequests: true,
  dnsLookupProtocol: 'auto',
  gamingPriority: true,
  internetPingTarget: DEFAULT_INTERNET_PING_TARGET,
  relayTransportFallback: false,
  preferredTransport: 'auto',
  allowLocalRoutes: true,
}

const settings = shallowRef<AppSettings>({
  language: undefined,
  theme: 'system',
  isFirstTime: true,
  allowSendDebugInfo: true,
  allowSendAnonymousData: true,
  launchOnStartup: false,
  launchOnStartupMinimize: false,
  activeOnStart: true,
  fastStart: true,
  gpuAcceleration: true,
  discordPresence: true,
  favoriteTitleIds: [],
  favoritesView: 'grid',
  favoriteTicketIds: [],
  recentTickets: [],
  ...defaultRoutingSettings,
})

const isLoaded = ref(false)
let settingsHydrated = false

function cloneAppSettings(value: AppSettings): AppSettings {
  return JSON.parse(JSON.stringify(toRaw(value))) as AppSettings
}

async function persistAppSettings(): Promise<void> {
  await putSettingsValue(APP_SETTINGS_KEY, cloneAppSettings(settings.value))
}

export async function syncThemeFromSetting(
  themeSetting: AppThemeSetting,
  theme?: ThemeInstance
) {
  if (!theme) {
    return
  }
  if (themeSetting === 'system') {
    try {
      const isDark = await System.IsDarkMode()
      theme.change(isDark ? 'dark' : 'light')
      return
    } catch {
      theme.change(
        window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
      )
      return
    }
  }
  theme.change(themeSetting)
}

const accuracyToEnum: Record<RouteAccuracySetting, number> = {
  veryLow: 0,
  low: 1,
  medium: 2,
  high: 3,
}

const protocolToEnum: Record<RouteProtocolSetting, number> = {
  tcpUdp: 0,
  icmp: 1,
  tcp: 2,
  udp: 3,
}

const ipToEnum: Record<RouteIPSetting, number> = {
  dualstack: 0,
  ipv4: 1,
  ipv6: 2,
}

export const useSettings = (locale?: any, theme?: any) => {
  const applyTheme = (themeSetting: AppThemeSetting) => {
    if (!theme) {
      return
    }
    void syncThemeFromSetting(themeSetting, theme)
  }

  const applyThemeAsync = async (themeSetting: AppThemeSetting) => {
    await syncThemeFromSetting(themeSetting, theme)
  }

  const applyLocale = (language: string) => {
    try {
      if (locale?.current) {
        locale.current.value = language
      }
    } catch (error) {
      console.warn('Could not apply locale:', error)
    }
  }

  const applyClientSettingsFromBackend = (
    clientSettings: ClientSettings,
    options?: { applyUiPrefs?: boolean }
  ) => {
    const applyUiPrefs = options?.applyUiPrefs ?? false
    const patch: Partial<AppSettings> = {}

    if (applyUiPrefs && clientSettings.language) {
      patch.language = clientSettings.language
    }
    if (applyUiPrefs && clientSettings.theme) {
      const theme = clientSettings.theme
      if (theme === 'system' || theme === 'light' || theme === 'dark') {
        patch.theme = theme
      }
    }
    if (applyUiPrefs && clientSettings.allow_send_debug_info !== undefined) {
      patch.allowSendDebugInfo = !!clientSettings.allow_send_debug_info
    }
    if (applyUiPrefs && clientSettings.allow_send_annonymos_data !== undefined) {
      patch.allowSendAnonymousData = !!clientSettings.allow_send_annonymos_data
    }
    if (applyUiPrefs && clientSettings.launch_on_startup !== undefined) {
      patch.launchOnStartup = !!clientSettings.launch_on_startup
    }
    if (applyUiPrefs && clientSettings.launch_on_startup_minimize !== undefined) {
      patch.launchOnStartupMinimize = !!clientSettings.launch_on_startup_minimize
    }
    if (applyUiPrefs && clientSettings.active_on_start !== undefined) {
      patch.activeOnStart = !!clientSettings.active_on_start
    }
    if (applyUiPrefs && clientSettings.gpu_acceleration !== undefined) {
      patch.gpuAcceleration = !!clientSettings.gpu_acceleration
    }
    if (clientSettings.relay_transport_fallback !== undefined) {
      patch.relayTransportFallback = !!clientSettings.relay_transport_fallback
    }
    if (clientSettings.preferred_transport !== undefined) {
      patch.preferredTransport = preferredTransportSetting(clientSettings.preferred_transport)
    }
    if (clientSettings.allow_local_routes !== undefined && clientSettings.allow_local_routes !== null) {
      patch.allowLocalRoutes = !!clientSettings.allow_local_routes
    }
    if (clientSettings.internet_ping_target) {
      patch.internetPingTarget = clientSettings.internet_ping_target as InternetPingTargetId
    }
    if (clientSettings.dns_resolver) {
      patch.dnsResolver = clientSettings.dns_resolver
    }

    if (Object.keys(patch).length > 0) {
      settings.value = { ...settings.value, ...patch }
    }
  }

  const buildClientSettingsPayload = async () => {
    const existing = await GetClientSettings()
    const next = existing ? new ClientSettings(existing) : new ClientSettings()
    if (settings.value.language) {
      next.language = settings.value.language
    }
    if (settings.value.theme) {
      next.theme = settings.value.theme
    }
    next.allow_send_debug_info = settings.value.allowSendDebugInfo ?? true
    next.allow_send_annonymos_data = settings.value.allowSendAnonymousData ?? true
    next.launch_on_startup = settings.value.launchOnStartup ?? false
    next.launch_on_startup_minimize = settings.value.launchOnStartupMinimize ?? false
    next.active_on_start = settings.value.activeOnStart ?? true
    next.gpu_acceleration = settings.value.gpuAcceleration ?? true
    next.relay_transport_fallback = settings.value.relayTransportFallback ?? false
    next.preferred_transport = preferredTransportValue(settings.value.preferredTransport ?? 'auto')
    next.allow_local_routes = settings.value.allowLocalRoutes ?? true
    next.internet_ping_target = settings.value.internetPingTarget ?? DEFAULT_INTERNET_PING_TARGET
    next.proxy_dns_requests = settings.value.proxyDnsRequests ?? true
    next.dns_resolver = settings.value.dnsResolver ?? ''
    next.tcp_routes = existing?.tcp_routes
    next.udp_routes = existing?.udp_routes
    next.default_interface = existing?.default_interface ?? ''
    next.multi_internet_interfaces = existing?.multi_internet_interfaces ?? []
    next.backup_interfaces = existing?.backup_interfaces ?? []
    next.interface_route_settings = existing?.interface_route_settings ?? []
    return next
  }

  const syncRoutingSettingsToBackend = async () => {
    try {
      // Kept by the service and applied when the routing service starts.
      await SetLoadBalanceWeights(settings.value.loadBalanceWeights ?? {})
      if (!(await IsReady())) {
        return
      }
      await SetRoutingSettings(
        accuracyToEnum[settings.value.routeAccuracy ?? 'low'],
        protocolToEnum[settings.value.routeProtocol ?? 'tcpUdp'],
        ipToEnum[settings.value.routeIp ?? 'dualstack'],
        settings.value.realtimeOptimization ?? true,
        settings.value.proxyDnsRequests ?? true,
      )
      await SetDNSLookupProtocol(
        settings.value.dnsLookupProtocol && settings.value.dnsLookupProtocol !== 'off'
          ? settings.value.dnsLookupProtocol
          : 'auto',
      )
      await SetClientSettings(await buildClientSettingsPayload())
      await SetDNSResolver(settings.value.dnsResolver ?? '')
      await SetInternetPingTarget(settings.value.internetPingTarget ?? DEFAULT_INTERNET_PING_TARGET)
      await SetAdapterOrder(settings.value.adapterOrder ?? [])
      await SetDNSRelay(settings.value.dnsRelay ?? '')
      await SetGamingPriority(settings.value.gamingPriority ?? true)
    } catch (error) {
      console.warn('Could not sync routing settings to backend:', error)
    }
  }

  const applyPresentation = async () => {
    if (settings.value.language) {
      applyLocale(settings.value.language)
    }

    if (theme) {
      await applyThemeAsync(settings.value.theme || 'system')
    } else {
      applyTheme(settings.value.theme || 'system')
    }
  }

  const loadSettings = async (): Promise<void> => {
    if (settingsHydrated) {
      await applyPresentation()
      return
    }

    try {
      const result = await getSettingsValue<AppSettings>(APP_SETTINGS_KEY)

      const hadLocalPrefs = !!result
      if (result) {
        settings.value = { ...settings.value, ...result }
      }

      try {
        const backendSettings = await GetClientSettings()
        if (backendSettings) {
          applyClientSettingsFromBackend(backendSettings, {
            applyUiPrefs: !hadLocalPrefs,
          })
        }
        // The service starts on Best ping until it is told the saved target,
        // so its answer only counts when nothing was saved here.
        const pingTarget = result?.internetPingTarget ? '' : await GetInternetPingTarget()
        if (pingTarget) {
          settings.value = {
            ...settings.value,
            internetPingTarget: pingTarget as InternetPingTargetId,
          }
        }
      } catch (error) {
        console.warn('Could not load client settings from backend:', error)
      }

      // The old DNS through LagZap switch: off becomes the Off protocol.
      if (!result?.dnsLookupProtocol) {
        const turnedOff = result?.proxyDnsRequests === false && !!result.userChosen?.includes('proxyDnsRequests')
        settings.value = { ...settings.value, dnsLookupProtocol: turnedOff ? 'off' : 'auto' }
      }
      settings.value = { ...settings.value, proxyDnsRequests: settings.value.dnsLookupProtocol !== 'off' }

      // Defaults that are on stay on unless the user turned them off.
      const before = JSON.stringify(settings.value)
      settings.value = withDefaultsOn(settings.value)
      if (!hadLocalPrefs || JSON.stringify(settings.value) !== before) {
        await persistAppSettings()
      }

      settingsHydrated = true
      isLoaded.value = true
      await applyPresentation()
    } catch (error) {
      console.error('Error loading settings:', error)
      settingsHydrated = true
      isLoaded.value = true
    }
  }

  const saveSettings = async (newSettings: Partial<AppSettings>): Promise<void> => {
    const touched = ON_BY_DEFAULT.filter((key) => key in newSettings)
    const userChosen = touched.length
      ? [...new Set([...(settings.value.userChosen ?? []), ...touched])]
      : settings.value.userChosen
    settings.value = { ...settings.value, ...newSettings, userChosen }
    try {
      await persistAppSettings()
      void syncRoutingSettingsToBackend()
    } catch (error) {
      console.error('Error saving settings:', error)
      throw error
    }
  }

  const setLanguage = async (language: string) => {
    applyLocale(language)
    await saveSettings({
      language,
      isFirstTime: false,
    })
  }

  /** One adapter's load balancing weight; 0 = automatic (by its speed). */
  const setLoadBalanceWeight = async (name: string, weight: number) => {
    const next = { ...(settings.value.loadBalanceWeights ?? {}) }
    if (weight > 0) next[name] = Math.min(10, Math.round(weight))
    else delete next[name]
    await saveSettings({ loadBalanceWeights: next })
  }

  const setTheme = async (themeSetting: 'system' | 'light' | 'dark') => {
    applyTheme(themeSetting)
    await saveSettings({ theme: themeSetting })
    Events.Emit('app-theme-changed', themeSetting)
  }

  const setAllowSendDebugInfo = async (allowSendDebugInfo: boolean) => {
    await saveSettings({ allowSendDebugInfo })
  }

  const setAllowSendAnonymousData = async (allowSendAnonymousData: boolean) => {
    await saveSettings({ allowSendAnonymousData })
  }

  const setLaunchOnStartup = async (launchOnStartup: boolean) => {
    const patch: Partial<AppSettings> = { launchOnStartup }
    if (!launchOnStartup) {
      patch.launchOnStartupMinimize = false
    }
    await saveSettings(patch)
  }

  const setLaunchOnStartupMinimize = async (launchOnStartupMinimize: boolean) => {
    await saveSettings({ launchOnStartupMinimize })
  }

  const setActiveOnStart = async (activeOnStart: boolean) => {
    await saveSettings({ activeOnStart })
  }

  const setFastStart = async (fastStart: boolean) => {
    await saveSettings({ fastStart })
  }

  const setGpuAcceleration = async (gpuAcceleration: boolean) => {
    await saveSettings({ gpuAcceleration })
  }

  const setRouteAccuracy = async (routeAccuracy: RouteAccuracySetting) => {
    await saveSettings({ routeAccuracy })
  }

  const setRouteProtocol = async (routeProtocol: RouteProtocolSetting) => {
    await saveSettings({ routeProtocol })
  }

  const setRouteIp = async (routeIp: RouteIPSetting) => {
    await saveSettings({ routeIp })
  }

  const setRealtimeOptimization = async (realtimeOptimization: boolean) => {
    await saveSettings({ realtimeOptimization })
  }

  const setDnsLookupProtocol = async (dnsLookupProtocol: DnsLookupProtocol) => {
    await saveSettings({ dnsLookupProtocol, proxyDnsRequests: dnsLookupProtocol !== 'off' })
  }

  const setDnsResolver = async (dnsResolver: string) => {
    await saveSettings({ dnsResolver })
  }

  const setGamingPriority = async (gamingPriority: boolean) => {
    await saveSettings({ gamingPriority })
  }

  const setRelayTransportFallback = async (relayTransportFallback: boolean) => {
    await saveSettings({ relayTransportFallback })
  }

  const setPreferredTransport = async (preferredTransport: PreferredTransportSetting) => {
    await saveSettings({ preferredTransport })
  }

  const setAllowLocalRoutes = async (allowLocalRoutes: boolean) => {
    await saveSettings({ allowLocalRoutes })
  }

  const setEnglishTitleNames = async (englishTitleNames: boolean) => {
    await saveSettings({ englishTitleNames })
  }


  const setLatinNumbers = async (latinNumbers: boolean) => {
    await saveSettings({ latinNumbers })
  }

  const setSuggestions = async (suggestions: boolean) => {
    await saveSettings({ suggestions })
  }

  /** A tip shows unless tips are off or the user closed this one. */
  const hintShown = (key: string) =>
    settings.value.suggestions !== false && !(settings.value.dismissedHints ?? []).includes(key)

  const dismissHint = async (key: string) => {
    const hidden = settings.value.dismissedHints ?? []
    if (!hidden.includes(key)) await saveSettings({ dismissedHints: [...hidden, key] })
  }

  const resetHints = async () => {
    await saveSettings({ dismissedHints: [] })
  }

  const setDiscordPresence = async (discordPresence: boolean) => {
    await saveSettings({ discordPresence })
  }

  /** Saving also syncs it to the backend (syncRoutingSettingsToBackend). */
  const setAdapterOrder = async (adapterOrder: string[]) => {
    await saveSettings({ adapterOrder })
  }

  /** The relay DNS lookups go through; '' lets LagZap pick it. */
  const setDnsRelay = async (dnsRelay: string) => {
    await saveSettings({ dnsRelay })
  }

  /** Switches capture mode now; a TUN start failure leaves NDIS running and
   * the setting off. */
  const setVirtualAdapter = async (virtualAdapter: boolean) => {
    try {
      await SetVirtualAdapter(virtualAdapter)
    } catch (error) {
      await saveSettings({ virtualAdapter: false })
      throw error
    }
    await saveSettings({ virtualAdapter })
  }

  const setInternetPingTarget = async (internetPingTarget: InternetPingTargetId) => {
    try {
      await SetInternetPingTarget(internetPingTarget)
    } catch (error) {
      console.warn('Could not set internet ping target:', error)
    }
    await saveSettings({ internetPingTarget })
  }

  const normalizeFavoriteTitleIds = (ids: string[]): string[] => {
    const seen = new Set<string>()
    const out: string[] = []
    for (const id of ids) {
      if (!id || seen.has(id)) {
        continue
      }
      seen.add(id)
      out.push(id)
      if (out.length >= MAX_FAVORITE_TITLES) {
        break
      }
    }
    return out
  }

  /** Local UI state only: saved without syncing routing settings to the backend. */
  const setTitleCategorySlug = async (titleCategorySlug: string) => {
    if ((settings.value.titleCategorySlug ?? '') === titleCategorySlug) {
      return
    }
    settings.value = { ...settings.value, titleCategorySlug }
    try {
      await persistAppSettings()
    } catch (error) {
      console.error('Error saving settings:', error)
    }
  }

  const setFavoritesView = async (favoritesView: 'grid' | 'list') => {
    await saveSettings({ favoritesView })
  }

  const setFavoriteTitleIds = async (favoriteTitleIds: string[]) => {
    await saveSettings({
      favoriteTitleIds: normalizeFavoriteTitleIds(favoriteTitleIds),
    })
  }

  const normalizeFavoriteTicketIds = (ids: string[]): string[] => {
    const seen = new Set<string>()
    const out: string[] = []
    for (const id of ids) {
      if (!id || seen.has(id)) {
        continue
      }
      seen.add(id)
      out.push(id)
      if (out.length >= MAX_FAVORITE_TICKETS) {
        break
      }
    }
    return out
  }

  const setFavoriteTicketIds = async (favoriteTicketIds: string[]) => {
    await saveSettings({
      favoriteTicketIds: normalizeFavoriteTicketIds(favoriteTicketIds),
    })
  }

  const normalizeRecentTickets = (
    entries: RecentTicketEntry[],
  ): RecentTicketEntry[] => {
    const seen = new Set<string>()
    const out: RecentTicketEntry[] = []
    const sorted = [...entries].sort((a, b) => b.visitedAt - a.visitedAt)
    for (const entry of sorted) {
      if (!entry?.id || seen.has(entry.id)) {
        continue
      }
      seen.add(entry.id)
      out.push({
        id: entry.id,
        visitedAt: Number(entry.visitedAt) || Date.now(),
      })
      if (out.length >= MAX_RECENT_TICKETS) {
        break
      }
    }
    return out
  }

  const setRecentTickets = async (recentTickets: RecentTicketEntry[]) => {
    await saveSettings({
      recentTickets: normalizeRecentTickets(recentTickets),
    })
  }

  const touchRecentTicket = async (ticketId: string) => {
    if (!ticketId) {
      return
    }
    const next = [
      { id: ticketId, visitedAt: Date.now() },
      ...(settings.value.recentTickets ?? []).filter(
        (entry) => entry.id !== ticketId,
      ),
    ]
    await setRecentTickets(next)
  }

  const getLanguages = () => [
    { title: 'English', value: 'en', flag: '🇺🇸' },
    { title: 'فارسی', value: 'fa', flag: '🇮🇷' }
  ]

  const getThemes = () => [
    { title: 'System', value: 'system' },
    { title: 'Light', value: 'light' },
    { title: 'Dark', value: 'dark' }
  ]

  const getRouteAccuracyOptions = () => [
    { value: 'veryLow' as const },
    { value: 'low' as const },
    { value: 'medium' as const },
    { value: 'high' as const },
  ]

  const getRouteProtocolOptions = () => [
    { value: 'tcpUdp' as const },
    { value: 'icmp' as const },
    { value: 'tcp' as const },
    { value: 'udp' as const },
  ]

  const getRouteIpOptions = () => [
    { value: 'dualstack' as const },
    { value: 'ipv4' as const },
    { value: 'ipv6' as const },
  ]

  return {
    setLoadBalanceWeight,
    settings: readonly(settings),
    isLoaded: readonly(isLoaded),
    loadSettings,
    setLanguage,
    setTheme,
    setAllowSendDebugInfo,
    setAllowSendAnonymousData,
    setLaunchOnStartup,
    setLaunchOnStartupMinimize,
    setActiveOnStart,
    setFastStart,
    setGpuAcceleration,
    setRouteAccuracy,
    setRouteProtocol,
    setRouteIp,
    setRealtimeOptimization,
    setDnsLookupProtocol,
    setDnsResolver,
    setGamingPriority,
    setRelayTransportFallback,
    setPreferredTransport,
    setAllowLocalRoutes,
    setEnglishTitleNames,
    setLatinNumbers,
    setSuggestions,
    hintShown,
    dismissHint,
    resetHints,
    setDiscordPresence,
    setVirtualAdapter,
    setAdapterOrder,
    setDnsRelay,
    setInternetPingTarget,
    setFavoriteTitleIds,
    setFavoritesView,
    setTitleCategorySlug,
    setFavoriteTicketIds,
    setRecentTickets,
    touchRecentTicket,
    syncRoutingSettingsToBackend,
    getLanguages,
    getThemes,
    getRouteAccuracyOptions,
    getRouteProtocolOptions,
    getRouteIpOptions,
  }
}

let routingSyncRegistered = false

export function registerRoutingSettingsSync() {
  if (routingSyncRegistered || typeof window === 'undefined') {
    return
  }
  routingSyncRegistered = true

  Events.On('service-started', async () => {
    if (!(await IsReady())) {
      return
    }
    const { syncRoutingSettingsToBackend } = useSettings()
    void syncRoutingSettingsToBackend()
  })
}
