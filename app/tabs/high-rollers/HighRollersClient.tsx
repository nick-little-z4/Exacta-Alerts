'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  condense, isCombo, sessionKey,
  type HighRollerAck, type HighRollersData, type HighRollerSession,
} from '@/lib/fetchHighRollers'

const TZ = 'America/Chicago'
const fmtTime = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const fmtFull = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ, year: 'numeric', month: 'short', day: 'numeric',
  hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'short',
})
const usd = (v: number) => (v < 0 ? '-$' : '$') + Math.abs(Math.round(v)).toLocaleString('en-US')
const signed = (v: number) => (v > 0 ? '+' : v < 0 ? '-' : '') + '$' + Math.abs(Math.round(v)).toLocaleString('en-US')
const n0 = (v: number) => Math.round(v).toLocaleString('en-US')
const siteName = (s: string) => s.replace(/^ky_(cdi_|rr_)?/, '').toUpperCase()
const ts = (s: string) => new Date(s)

const WINDOWS: [number, string][] = [[1, 'Last 24 hours'], [7, 'Last 7 days'], [30, 'Last 30 days']]
const WIN_KEY = 'hr-win'

function InfoButton({ s, open, onToggle }: { s: HighRollerSession; open: boolean; onToggle: () => void }) {
  const rows: [string, string][] = [
    ['Table', s.table],
    ['Visit started', fmtTime.format(ts(s.visit_start))],
    ['Spins in visit', s.visit_spins.toLocaleString('en-US')],
    ['Wagered in visit', usd(s.visit_wagered)],
    ['Operator net', signed(-s.visit_net)],
  ]
  const hr = s.times['HIGH ROLLER'], up = s.times['PLAYER UP']
  if (hr && up && hr !== up) rows.unshift(['High roller at', fmtTime.format(ts(hr))], ['Player up at', fmtTime.format(ts(up))])
  return (
    <span data-hr-info className="relative inline-block">
      <button type="button" aria-label="Visit details" aria-expanded={open}
        onClick={onToggle}
        className="w-5 h-5 rounded-full border border-slate-600 text-slate-400 text-xs font-bold hover:border-sky-500 hover:text-sky-400">
        i
      </button>
      {open && (
        <span role="tooltip"
          className="absolute right-0 top-full mt-2 z-50 w-64 rounded-lg border border-slate-700 bg-[#0a0b14] p-3 text-left text-xs shadow-xl">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            {rows.map(([k, v]) => (
              <span key={k} className="contents">
                <dt className="text-slate-500">{k}</dt>
                <dd className="text-right text-slate-200">{v}</dd>
              </span>
            ))}
          </dl>
        </span>
      )}
    </span>
  )
}

export default function HighRollersClient({ data, acknowledged = [] }: { data: HighRollersData; acknowledged?: HighRollerAck[] }) {
  const maxDays = data.history_days || 30
  const [win, setWin] = useState(7)
  const [openInfo, setOpenInfo] = useState<string | null>(null)
  const [acks, setAcks] = useState(() => new Set(acknowledged.map(a => a.session_key)))
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Remembered window choice (this browser only)
  useEffect(() => {
    try {
      if (document.documentElement.hasAttribute('data-tv')) return // TV always shows 7 days
      const s = Number(localStorage.getItem(WIN_KEY))
      if ([1, 7, 30].includes(s) && s <= maxDays) setWin(s)
    } catch { /* storage blocked: keep the default */ }
  }, [maxDays])
  useEffect(() => {
    // Close on clicks outside an info button or popover
    const close = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.('[data-hr-info]')) return
      setOpenInfo(null)
    }
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [])

  const chooseWin = (w: number) => {
    setWin(w)
    try { localStorage.setItem(WIN_KEY, String(w)) } catch { /* ignore */ }
  }

  const ref = ts(data.generated_at)
  const all = useMemo(
    () => [...(data.recent_alerts ?? [])].sort((a, b) => ts(b.alert_time).getTime() - ts(a.alert_time).getTime()),
    [data],
  )
  const newIds = useMemo(() => new Set((data.new_alerts ?? []).map(a => a.alert_id)), [data])

  const cutoff = new Date(ref.getTime() - win * 86400000)
  const inWin = all.filter(a => ts(a.alert_time) >= cutoff)
  const hrCount = inWin.filter(a => a.alert_type === 'HIGH ROLLER').length
  const upCount = inWin.filter(a => a.alert_type === 'PLAYER UP').length
  const winRows = condense(inWin)
  const comboRows = winRows.filter(isCombo)
  const openCombos = comboRows.filter(s => !acks.has(s.key)).length

  // Sessions with a new alert, shown with all of that session's alerts
  const freshKeys = new Set(all.filter(a => newIds.has(a.alert_id)).map(sessionKey))
  const freshRows = condense(all.filter(a => freshKeys.has(sessionKey(a))))

  const label = win === 1 ? 'last 24 hours' : `last ${win} days`
  const count = (k: number) => (k === 1 ? '1 alert' : `${k} alerts`)
  const R = data.rules

  const toggleAck = async (s: HighRollerSession) => {
    const was = acks.has(s.key)
    setBusy(s.key); setError(null)
    setAcks(prev => { const n = new Set(prev); if (was) n.delete(s.key); else n.add(s.key); return n })
    try {
      const res = await fetch('/api/high-rollers/acknowledge', {
        method: was ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_key: s.key, site: s.site, device: s.device, visit_start: s.visit_start }),
      })
      if (!res.ok) throw new Error(String(res.status))
    } catch (e) {
      setAcks(prev => { const n = new Set(prev); if (was) n.add(s.key); else n.delete(s.key); return n })
      setError(`Failed to save (${e instanceof Error ? e.message : 'network'}). Please try again.`)
    } finally {
      setBusy(null)
    }
  }

  const table = (rows: HighRollerSession[], emptyText: string, idPrefix: string) => {
    if (!rows.length) return <p className="px-5 py-6 text-sm text-slate-500">{emptyText}</p>
    return (
      <div className="overflow-visible">
        <table className="w-full text-sm [html[data-tv]_&]:text-xl [html[data-tv]_&_td]:py-4 [html[data-tv]_&_td_span]:text-base [html[data-tv]_&_th]:py-4">
          <thead>
            <tr className="border-b border-slate-700 text-xs [html[data-tv]_&]:text-base font-semibold text-slate-400 uppercase tracking-wider">
              <th className="px-4 py-3 text-left">Site</th>
              <th className="px-4 py-3 text-left">Terminal</th>
              <th className="px-4 py-3 text-left">Alert</th>
              <th className="px-4 py-3 text-left">Time</th>
              <th className="px-4 py-3 text-right">Big spins (30 min)</th>
              <th className="px-4 py-3 text-right">Wagered (30 min)</th>
              <th className="px-4 py-3 text-right">Largest bet</th>
              <th className="px-4 py-3 text-right">Operator net</th>
              <th data-tv-hide className="px-4 py-3" />
              <th className="px-4 py-3 text-right">Ack</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(s => {
              const both = isCombo(s)
              const up = s.types.includes('PLAYER UP')
              const net = -s.visit_net // operator's result: positive = operator ahead
              const acked = acks.has(s.key)
              const id = `${idPrefix}|${s.key}`
              return (
                  <tr key={s.key} className={`border-t border-slate-800 hover:bg-[#1a1d35] ${both ? 'font-bold' : ''} ${both && acked ? 'opacity-60' : ''} ${both && !acked ? 'hr-glow' : ''}`}>
                  <td className="px-4 py-2.5 text-slate-200">{siteName(s.site)}</td>
                  <td className="px-4 py-2.5 text-slate-300">{s.device}</td>
                  <td className="px-4 py-2.5">
                    <span className={`inline-block px-2 py-0.5 rounded text-xs font-bold ${
                      both ? `bg-violet-600 text-white ${acked ? '' : 'hr-pulse'}` : up ? 'bg-orange-900/60 text-orange-300' : 'bg-rose-900/60 text-rose-300'
                    }`}>
                      {both ? 'High roller + Player up' : up ? 'Player up' : 'High roller'}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-300">{fmtTime.format(ts(s.alert_time))}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-300">{s.big_spins_window}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-300">{usd(s.wagered_window)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-300">{usd(s.largest_bet_window)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    <span className={`inline-block px-2 py-0.5 rounded text-xs font-bold ${
                      net > 0 ? 'bg-emerald-950/60 text-emerald-400' : net < 0 ? 'bg-rose-950/60 text-rose-400' : 'bg-slate-800 text-slate-400'
                    }`}>{signed(net)}</span>
                  </td>
                  <td data-tv-hide className="px-4 py-2.5 text-right">
                    <InfoButton s={s} open={openInfo === id} onToggle={() => setOpenInfo(openInfo === id ? null : id)} />
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {/* Only High roller + Player up sessions alert, so only they can be acknowledged */}
                    {both ? (
                      <button type="button" onClick={() => toggleAck(s)} disabled={busy === s.key}
                        className={`text-xs px-3 py-1 rounded border transition-all disabled:opacity-40 ${
                          acked
                            ? 'border-emerald-800 text-emerald-500 bg-emerald-950/20 hover:border-rose-500 hover:text-rose-400'
                            : 'border-slate-600 text-slate-400 hover:border-emerald-500 hover:text-emerald-400 hover:bg-emerald-950/30'
                        }`}>
                        {busy === s.key ? 'Saving…' : acked ? '✅ Acknowledged' : 'Acknowledge'}
                      </button>
                    ) : (
                      <span className="text-xs text-slate-600">-</span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    )
  }

  return (
    <>
      {/* Updated (hidden in TV mode, like the other pages) */}
      <div data-tv-hide className="flex flex-wrap gap-3 mb-6">
        <div className="flex items-center gap-2 bg-[#13152a] border border-slate-800 rounded-md px-3 py-2">
          <span className="text-slate-500 text-xs uppercase tracking-widest">Updated</span>
          <span className="text-slate-200 text-xs font-semibold">{fmtFull.format(ref)}</span>
        </div>
        <div className="flex items-center gap-2 bg-[#13152a] border border-slate-800 rounded-md px-3 py-2">
          <span className="text-slate-500 text-xs uppercase tracking-widest">Refreshes</span>
          <span className="text-slate-200 text-xs font-semibold">Every 4 hours</span>
        </div>
      </div>

      <details className="group mb-6 rounded-lg border border-slate-800 bg-[#13152a] px-5 py-3 text-sm text-slate-300">
        <summary className="cursor-pointer select-none font-semibold text-slate-200 list-none flex items-center gap-2">
          <span className="text-slate-500 group-open:rotate-90 transition-transform">▶</span>
          How to read this page
        </summary>
        <ul className="mt-3 list-disc pl-5 space-y-1.5 leading-relaxed">
          <li><span className="font-semibold text-slate-200">High roller</span>: within {R.window_minutes} minutes, one terminal made {R.min_big_spins} or more
            spins of ${n0(R.big_bet_usd)}+ and wagered ${n0(R.min_wagered_usd)}+ in total.</li>
          <li><span className="font-semibold text-slate-200">Player up</span>: during a visit that met the high roller rule, the terminal&apos;s net for the
            visit reached +${n0(R.player_up_usd)} (wins minus wagers, including pari pool wins).</li>
          <li>A <span className="font-semibold text-slate-200">visit</span> is continuous play on one terminal; it ends after {R.visit_gap_minutes} minutes
            with no spins. Each alert type fires once per visit, and not again on the same terminal for {R.hold_hours} hour{R.hold_hours === 1 ? '' : 's'}.
            A high roller alert is skipped if another terminal at the same table alerted in the previous {R.seat_change_minutes} minutes (a likely seat change).</li>
          <li>The data has no player ID, so a <span className="font-semibold text-slate-200">terminal</span> stands in for the player.</li>
          <li><span className="font-semibold text-slate-200">Operator net</span> is the operator&apos;s result for the visit so far (wagers minus wins). Green and
            positive means the operator is ahead; red and negative means the player is ahead.</li>
          <li>When a session gets both alerts, it shows as one <span className="font-semibold text-slate-200">High roller + Player up</span> line with the later
            alert&apos;s numbers. <span className="font-semibold text-slate-200">Only these lines alert</span> (dashboard badge and Slack, last {7} days);
            click Acknowledge once reviewed. The High rollers and Player up cards still count each alert.</li>
          <li>Times are US Central. The page is rebuilt every 4 hours; an alert can appear up to 4 hours after the play.</li>
        </ul>
      </details>

      {/* Window switch (hidden in TV mode, which shows the last 7 days) */}
      <div data-tv-hide className="inline-flex overflow-hidden rounded-lg border border-slate-700 mb-6">
        {WINDOWS.filter(([w]) => w <= maxDays).map(([w, l]) => (
          <button key={w} type="button" onClick={() => chooseWin(w)} aria-pressed={w === win}
            className={`px-3 py-1.5 text-sm ${w === win ? 'bg-orange-400 text-slate-950 font-semibold' : 'text-slate-300 hover:bg-slate-800'}`}>
            {l}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-6 px-4 py-3 bg-rose-950 border border-rose-700 rounded-lg text-rose-300 text-sm">{error}</div>
      )}

      <div className="grid grid-cols-3 gap-4 mb-8">
        <div className={`bg-[#13152a] border rounded-lg p-5 [html[data-tv]_&]:p-8 ${openCombos > 0 ? 'border-violet-500 shadow-[0_0_18px_rgba(139,92,246,0.25)]' : 'border-violet-900/50'}`}>
          <div className="text-xs [html[data-tv]_&]:text-base text-slate-400 uppercase tracking-widest mb-1">High roller + Player up</div>
          <div className={`text-3xl [html[data-tv]_&]:text-6xl font-bold ${openCombos > 0 ? 'text-violet-300' : 'text-white'}`}>{comboRows.length}</div>
          <div className="text-xs [html[data-tv]_&]:text-base text-slate-500 mt-1">
            Both alerts on the same session
          </div>
        </div>
        <div className="bg-[#13152a] border border-rose-900/50 rounded-lg p-5 [html[data-tv]_&]:p-8">
          <div className="text-xs [html[data-tv]_&]:text-base text-slate-400 uppercase tracking-widest mb-1">High rollers</div>
          <div className="text-3xl [html[data-tv]_&]:text-6xl font-bold text-rose-400">{hrCount}</div>
          <div className="text-xs [html[data-tv]_&]:text-base text-slate-500 mt-1">Alerts in the {label}</div>
        </div>
        <div className="bg-[#13152a] border border-orange-900/50 rounded-lg p-5 [html[data-tv]_&]:p-8">
          <div className="text-xs [html[data-tv]_&]:text-base text-slate-400 uppercase tracking-widest mb-1">Player up</div>
          <div className="text-3xl [html[data-tv]_&]:text-6xl font-bold text-orange-400">{upCount}</div>
          <div className="text-xs [html[data-tv]_&]:text-base text-slate-500 mt-1">Up ${n0(R.player_up_usd)}+ in a visit</div>
        </div>
      </div>

      <section className="mb-8 rounded-lg border border-sky-700/50 bg-[#13152a]">
        <div className="px-5 py-3 border-b border-slate-800 flex items-center gap-3">
          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-500 text-slate-950">NEW</span>
          <h2 className="text-sm [html[data-tv]_&]:text-xl font-bold text-slate-200 uppercase tracking-widest">New since last update</h2>
          <span className="ml-auto text-xs text-slate-500">{count(freshRows.length)}</span>
        </div>
        {table(freshRows, 'No new alerts since the last update.', 'new')}
      </section>

      <section className="mb-8 rounded-lg border border-slate-800 bg-[#13152a]">
        <div className="px-5 py-3 border-b border-slate-800 flex items-center gap-3">
          <h2 className="text-sm [html[data-tv]_&]:text-xl font-bold text-slate-200 uppercase tracking-widest">All alerts</h2>
          <span className="ml-auto text-xs text-slate-500">{count(winRows.length)}, {label}</span>
        </div>
        {table(winRows, `No alerts in the ${label}.`, 'all')}
      </section>

      {/* Data feed: hidden in TV mode unless a site is stale */}
      <section
        {...((data.sites ?? []).some(s => s.stale) ? {} : { 'data-tv-hide': '' })}
        className="rounded-lg border border-slate-800 bg-[#13152a]"
      >
        <div className="px-5 py-3 border-b border-slate-800 flex items-center gap-3">
          <h2 className="text-sm [html[data-tv]_&]:text-xl font-bold text-slate-200 uppercase tracking-widest">Data feed</h2>
          <span className="ml-auto text-xs text-slate-500">
            Latest wager per site · <span className="text-slate-300">White</span>: data in the last {R.stale_after_hours}h ·{' '}
            <span className="text-orange-300">Orange</span>: no wagers for {R.stale_after_hours}h+
          </span>
        </div>
        <div className="flex flex-wrap gap-3 p-5">
          {(data.sites ?? []).map(s => (
            <div key={s.site} className={`rounded-md border px-3 py-2 text-xs ${
              s.stale ? 'border-orange-700 bg-orange-950/30 text-orange-300' : 'border-slate-700 text-slate-300'
            }`}>
              <span className="font-bold mr-2">{siteName(s.site)}</span>
              {s.last_wager ? fmtTime.format(ts(s.last_wager)) : 'no data'}
            </div>
          ))}
        </div>
      </section>

      <p data-tv-hide className="mt-4 text-xs text-slate-600">
        {(data.terminal_spins_scanned || 0).toLocaleString('en-US')} terminal-spins scanned in the last run. Source: ETG roulette warehouse.
      </p>
    </>
  )
}