import { unstable_cache } from 'next/cache'

// The result is rebuilt hourly by the high-rollers Lambda; cache briefly so every visitor
// (and the TVs) share one read. Acknowledgements stay live.
const CACHE_SECONDS = 120

export type AlertType = 'HIGH ROLLER' | 'PLAYER UP'

export interface HighRollerAlert {
  alert_id: string
  alert_type: AlertType
  site: string
  device: string
  table: string
  alert_time: string
  visit_start: string
  visit_spins: number
  big_spins_window: number
  wagered_window: number
  largest_bet_window: number
  visit_wagered: number
  /** Player's side of the visit: positive = player ahead */
  visit_net: number
}

export interface HighRollersData {
  generated_at: string
  history_days: number
  rules: {
    big_bet_usd: number
    window_minutes: number
    min_big_spins: number
    min_wagered_usd: number
    player_up_usd: number
    visit_gap_minutes: number
    hold_hours: number
    seat_change_minutes: number
    stale_after_hours: number
  }
  terminal_spins_scanned: number
  sites: { site: string; last_wager: string | null; stale: boolean }[]
  new_alert_count: number
  new_alerts: HighRollerAlert[]
  recent_alerts: HighRollerAlert[]
}

export interface HighRollerAck {
  session_key: string
  site?: string
  device?: string
  visit_start?: string
  acknowledged_at?: string
  acknowledged_by?: string
}

/** One session (a visit on one terminal) with all of its alerts. */
export interface HighRollerSession extends HighRollerAlert {
  key: string
  types: AlertType[]
  times: Partial<Record<AlertType, string>>
}

export const sessionKey = (a: Pick<HighRollerAlert, 'site' | 'device' | 'visit_start'>) =>
  `${a.site}|${a.device}|${a.visit_start}`

/**
 * A high roller and a player up alert in the same session become one row.
 * Alerts must be newest first, so each row keeps the later alert's numbers.
 */
export function condense(alerts: HighRollerAlert[]): HighRollerSession[] {
  const rows = new Map<string, HighRollerSession>()
  for (const a of alerts) {
    const k = sessionKey(a)
    const r = rows.get(k)
    if (r) {
      if (!r.types.includes(a.alert_type)) r.types.push(a.alert_type)
      r.times[a.alert_type] = a.alert_time
    } else {
      rows.set(k, { ...a, key: k, types: [a.alert_type], times: { [a.alert_type]: a.alert_time } })
    }
  }
  return [...rows.values()]
}

export const isCombo = (s: HighRollerSession) => s.types.length > 1

/** Days of alerts that count toward the dashboard badge and Slack */
export const HIGH_ROLLER_ALERT_DAYS = 7

async function fetchHighRollersUncached(): Promise<HighRollersData | null> {
  try {
    const res = await fetch(`${process.env.EXACTA_API_BASE_URL}/high-rollers`, {
      headers: { 'x-api-key': process.env.EXACTA_API_KEY ?? '' },
      cache: 'no-store',
    })
    if (!res.ok) return null
    const raw = await res.json()
    const body = typeof raw?.body === 'string' ? JSON.parse(raw.body) : raw?.body ?? raw
    return body?.recent_alerts ? (body as HighRollersData) : null
  } catch {
    return null
  }
}

export const fetchHighRollers = unstable_cache(fetchHighRollersUncached, ['high-rollers'], { revalidate: CACHE_SECONDS })

// Live (not cached) so an acknowledgement shows up right away
export async function fetchHighRollersAcknowledged(): Promise<HighRollerAck[]> {
  const res = await fetch(`${process.env.EXACTA_API_BASE_URL}/high-rollers/acknowledge`, {
    headers: { 'x-api-key': process.env.EXACTA_API_KEY ?? '' },
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`Failed to fetch High Rollers acknowledgements: ${res.status}`)
  const json = await res.json()
  const body = typeof json.body === 'string' ? JSON.parse(json.body) : json
  return body.acknowledged ?? []
}