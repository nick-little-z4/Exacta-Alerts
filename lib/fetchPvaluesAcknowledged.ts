import type { BetTypeRow } from '@/lib/fetchBetTypePvalues'

export interface AcknowledgedPvalue {
  ack_key: string
  site: string
  wager_name: string
  players_ahead_at_ack: number
  z_at_ack?: number | null
  is_acknowledged?: boolean
  acknowledged_at?: string
  acknowledged_by?: string
}

export const PVALUE_ALPHA = 0.05

export const pvalueAckKey = (r: Pick<BetTypeRow, 'site' | 'wager_name'>) => `${r.site}|${r.wager_name}`

/** Players ahead and significant after BH on either test (dollars or hit rate). */
export function isPvalueAlert(r: BetTypeRow): boolean {
  if (!r.tested) return false
  const usd = (r.p_usd_bh ?? 1) < PVALUE_ALPHA && (r.z ?? 0) > 0
  const hits = (r.p_hits_bh ?? 1) < PVALUE_ALPHA && (r.hit_z ?? 0) > 0
  return usd || hits
}

/** Acknowledged, and players are not further ahead than when it was acknowledged. */
export function isPvalueAcked(r: BetTypeRow, acks: Map<string, AcknowledgedPvalue>): boolean {
  const a = acks.get(pvalueAckKey(r))
  if (!a) return false
  return (r.net_vs_theo ?? 0) <= a.players_ahead_at_ack
}

// Live (not cached) so an acknowledgement shows up right away
export async function fetchPvaluesAcknowledged(): Promise<AcknowledgedPvalue[]> {
  const res = await fetch(`${process.env.EXACTA_API_BASE_URL}/bet-type-pvalues/acknowledge`, {
    headers: { 'x-api-key': process.env.EXACTA_API_KEY ?? '' },
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`Failed to fetch p-value acknowledgements: ${res.status}`)
  const json = await res.json()
  const body = typeof json.body === 'string' ? JSON.parse(json.body) : json
  return body.acknowledged ?? []
}