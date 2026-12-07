export const INTERNET_PING_TARGET_BEST = 'bestPing' as const
export const INTERNET_PING_TARGET_CUSTOM = 'custom' as const
const CUSTOM_PREFIX = 'custom:'

export const INTERNET_PING_TARGETS = [
  { id: 'pisgaman', ipv4: '5.202.100.100', ipv6: '' },
  { id: 'zirsakht1', ipv4: '217.218.127.127', ipv6: '' },
  { id: 'zirsakht2', ipv4: '217.218.155.155', ipv6: '' },
  { id: 'google', ipv4: '8.8.8.8', ipv6: '2001:4860:4860::8888' },
  { id: 'cloudflare', ipv4: '1.1.1.1', ipv6: '2606:4700:4700::1111' },
  { id: 'quad9', ipv4: '9.9.9.9', ipv6: '2620:fe::fe' },
  { id: 'opendns', ipv4: '208.67.222.222', ipv6: '2620:119:35::35' },
  { id: 'adguard', ipv4: '94.140.14.14', ipv6: '2a10:50c0::ad1:ad1:ad1:ad1' },
  { id: 'level3', ipv4: '4.2.2.4', ipv6: '' },
  { id: 'google2', ipv4: '8.8.4.4', ipv6: '2001:4860:4860::8844' },
  { id: 'cloudflare2', ipv4: '1.0.0.1', ipv6: '2606:4700:4700::1001' },
  { id: 'shecan', ipv4: '178.22.122.100', ipv6: '' },
  { id: 'electro', ipv4: '78.157.42.100', ipv6: '' },
  { id: 'controld', ipv4: '76.76.2.0', ipv6: '2606:1a40::' },
  { id: 'dnssb', ipv4: '185.222.222.222', ipv6: '2a09::' },
  { id: 'yandex', ipv4: '77.88.8.8', ipv6: '2a02:6b8::feed:0ff' },
] as const

export type InternetPingPresetId = (typeof INTERNET_PING_TARGETS)[number]['id']
export type CustomInternetPingTargetId = `custom:${string}`
export type InternetPingTargetId = typeof INTERNET_PING_TARGET_BEST | InternetPingPresetId | CustomInternetPingTargetId

/** The address of a "custom:<ip>" target, or '' for any other target. */
export function customPingAddress(id: string | undefined): string {
  return id?.startsWith(CUSTOM_PREFIX) ? id.slice(CUSTOM_PREFIX.length) : ''
}

/** A usable IPv4 or IPv6 address the user typed, trimmed, or '' when it is not one. */
export function parseCustomPingAddress(input: string): string {
  const value = input.trim()
  const v4 = value.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (v4) {
    const parts = v4.slice(1).map(Number)
    if (parts.some((n) => n > 255) || parts[0] === 0 || parts[0] === 127 || parts[0]! >= 224) return ''
    return parts.join('.')
  }
  if (value.includes(':') && /^[0-9a-fA-F:.]+$/.test(value) && value !== '::' && value !== '::1') {
    try {
      return new URL(`http://[${value}]/`).hostname.slice(1, -1)
    } catch {
      return ''
    }
  }
  return ''
}

export function customPingTarget(address: string): CustomInternetPingTargetId {
  return `${CUSTOM_PREFIX}${address}`
}

export const DEFAULT_INTERNET_PING_TARGET: InternetPingTargetId = INTERNET_PING_TARGET_BEST

export function isInternetPingPreset(id: InternetPingTargetId): id is InternetPingPresetId {
  return id !== INTERNET_PING_TARGET_BEST && !customPingAddress(id)
}

export function internetPingTargetLabel(
  id: InternetPingTargetId,
  t: (key: string) => string,
): string {
  if (id === INTERNET_PING_TARGET_BEST) {
    return t('$vuetify.settings.route.internetPingTarget.presets.bestPing')
  }
  const custom = customPingAddress(id)
  if (custom) {
    return `${t('$vuetify.settings.route.internetPingTarget.presets.custom')} (${custom})`
  }
  return t(`$vuetify.settings.route.internetPingTarget.presets.${id}`)
}

export function internetPingTargetAddress(id: InternetPingTargetId): string {
  const custom = customPingAddress(id)
  if (custom) {
    return custom
  }
  if (!isInternetPingPreset(id)) {
    return ''
  }
  const preset = INTERNET_PING_TARGETS.find((item) => item.id === id)
  if (!preset) {
    return '8.8.8.8'
  }
  if (preset.ipv6) {
    return `${preset.ipv4} / ${preset.ipv6}`
  }
  return preset.ipv4
}
