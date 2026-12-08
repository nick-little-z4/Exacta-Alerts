import { unstable_cache } from 'next/cache'

// The result is rebuilt once a day by the top-titles Lambda; cache briefly so every
// visitor (and the TVs) share one read.
const CACHE_SECONDS = 120

export interface TopTitleRow {
  rank: number
  full_title: string
  title: string
  manufacturer: string
  sites: number
  machines: number
  machine_days: number
  handle: number
  revenue: number
  rev_per_md: number | null
  handle_per_md: number | null
  payout: number | null
  avg_bet: number | null
  /** Game logo thumbnail as a data URI, or null when there is none */
  art?: string | null
}

export interface TopTitlesData {
  generated_at: string
  first_day: string
  last_day: string
  rules: { days: number; min_machines: number; min_days: number; top: number }
  excluded_sites: string[]
  titles_played: number
  titles_ranked: number
  fleet_rev_per_md: number | null
  top: TopTitleRow[]
}

async function fetchTopTitlesUncached(): Promise<TopTitlesData | null> {
  try {
    const res = await fetch(`${process.env.EXACTA_API_BASE_URL}/top-titles`, {
      headers: { 'x-api-key': process.env.EXACTA_API_KEY ?? '' },
      cache: 'no-store',
    })
    if (!res.ok) return null
    const raw = await res.json()
    const body = typeof raw?.body === 'string' ? JSON.parse(raw.body) : raw?.body ?? raw
    return body?.top ? (body as TopTitlesData) : null
  } catch {
    return null
  }
}

export const fetchTopTitles = unstable_cache(fetchTopTitlesUncached, ['top-titles'], { revalidate: CACHE_SECONDS })