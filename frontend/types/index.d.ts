declare module "*.vue" {
  import Vue from "vue";
  export default Vue;
}

interface DataResponse {
  user: Subscriber
  log_level: string
  dns_servers: string[]
  abilities?: string[]
  client: ClientInfo
  /** The team the user is in; absent when not in one. */
  team?: import("~/bindings/github.com/lagzap/lagzap/adapter/models").Team | null
  /** Invitations addressed to the user. */
  team_invites?: import("~/bindings/github.com/lagzap/lagzap/adapter/models").TeamInvite[]
  /** The beta or free trial on offer; absent when none. */
  access_offer?: import("~/bindings/github.com/lagzap/lagzap/adapter/models").AccessOffer | null
  /** Recruit a Friend: the user's code, progress and recruits. */
  referral?: Referral | null
}

interface ReferralRecruit {
  name: string
  joined_at: string
  status: "joined" | "bought"
  points_earned: number
  points_pending: number
}

type ReferralGift = { type: "points"; points: number } | { type: "percent_off"; percent: number }

interface Referral {
  code: string
  link: string
  enabled: boolean
  percent: number
  pays: "first" | "first_n_months" | "every"
  pays_months: number | null
  min_months: number
  hold_days: number
  claim_window_days: number
  gift: ReferralGift | null
  points_earned: number
  points_pending: number
  recruits: ReferralRecruit[]
  recruited_by?: { name: string } | null
  can_claim: boolean
}

/** LZ points: GET /points. */
interface Points {
  balance: number
  pending: number
  expiring: { points: number; at: string } | null
  usd_cents_per_point: number
}

interface SessionResponse {
  coordinator: string
  proxy: string
}

interface Subscriber {
  id: string
  name?: string
  email?: string
  phone?: number
  status?: string
}

interface ClientInfo {
  isp: string
  ip: string
  city: string
  region: string
  country: string
  continent: string
  currency: string
  timezone: string
  latitude: number
  longitude: number
  vpn: boolean
}
