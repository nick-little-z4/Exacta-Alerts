'use client'

import type { TopTitlesData, TopTitleRow } from '@/lib/fetchTopTitles'

const usd0 = (v: number | null) => (v == null ? '-' : '$' + Math.round(v).toLocaleString('en-US'))
const usd2 = (v: number | null) =>
  v == null ? '-' : '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const pct0 = (v: number | null) => (v == null ? '-' : Math.round(v * 100) + '%')
function usdShort(v: number | null) {
  if (v == null) return '-'
  const a = Math.abs(v)
  if (a >= 1e9) return '$' + (v / 1e9).toPrecision(3) + 'B'
  if (a >= 1e6) return '$' + (v / 1e6).toPrecision(3) + 'M'
  if (a >= 1e3) return '$' + (v / 1e3).toPrecision(3) + 'K'
  return '$' + Math.round(v)
}
const squash = (s: string) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '')

// Dates in the result are plain days (YYYY-MM-DD); show them without shifting time zones
const day = (s: string) => new Date(s + 'T00:00:00Z')
const fmtDay = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })
const fmtDayY = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' })
const fmtUpdated = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric',
  hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
})

function joinList(xs: string[]) {
  if (xs.length <= 1) return xs[0] ?? ''
  return xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]
}

export default function TopTitlesClient({ data }: { data: TopTitlesData }) {
  const R = data.rules
  const period = `${fmtDay.format(day(data.first_day))} to ${fmtDayY.format(day(data.last_day))} (last ${R.days} days)`
  const rows: TopTitleRow[] = data.top ?? []

  return (
    <>
      {/* Period and Updated (hidden in TV mode, like the other pages) */}
      <div data-tv-hide className="flex flex-wrap gap-3 mb-6">
        <div className="flex items-center gap-2 bg-[#13152a] border border-slate-800 rounded-md px-3 py-2">
          <span className="text-slate-500 text-xs uppercase tracking-widest">Period</span>
          <span className="text-slate-200 text-xs font-semibold">{period}</span>
        </div>
        <div className="flex items-center gap-2 bg-[#13152a] border border-slate-800 rounded-md px-3 py-2">
          <span className="text-slate-500 text-xs uppercase tracking-widest">Updated</span>
          <span className="text-slate-200 text-xs font-semibold">{fmtUpdated.format(new Date(data.generated_at))}</span>
        </div>
      </div>

      <details className="group mb-6 rounded-lg border border-slate-800 bg-[#13152a] px-5 py-3 text-sm text-slate-300">
        <summary className="cursor-pointer select-none font-semibold text-slate-200 list-none flex items-center gap-2">
          <span className="text-slate-500 group-open:rotate-90 transition-transform">▶</span>
          How to read this page
        </summary>
        <ul className="mt-3 list-disc pl-5 space-y-1.5 leading-relaxed">
          <li><span className="font-semibold text-slate-200">Revenue</span> is takeout plus breakage, the house&apos;s share of each parimutuel wager.</li>
          <li>A <span className="font-semibold text-slate-200">machine-day</span> is one machine (site and asset number) that played the title on a given day.
            Ranking by revenue per machine-day keeps titles on many machines from winning just by being widely installed.</li>
          <li>Only titles on at least {R.min_machines} machines and played on at least {R.min_days} of the {R.days} days are ranked
            ({data.titles_ranked.toLocaleString('en-US')} of {data.titles_played.toLocaleString('en-US')} titles played).</li>
          <li>Titles on several maths or denominations count as one.{' '}
            {data.excluded_sites?.length
              ? `All sites are included except ${joinList(data.excluded_sites)}.`
              : 'All sites are included.'}</li>
          <li>Full titles come from the game&apos;s MDF files. The small grey name under a title is how the machine reports it.</li>
          <li><span className="font-semibold text-slate-200">Payout</span> is prizes divided by handle.{' '}
            <span className="font-semibold text-slate-200">Avg bet</span> is handle divided by plays.</li>
          <li>Days are US Central calendar days. The page is rebuilt once a day, in the morning, with the latest full days of play.</li>
        </ul>
      </details>

      <section className="rounded-lg border border-rose-900/50 bg-[#13152a] overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-800 flex flex-wrap items-center gap-3">
          <h2 className="text-sm font-bold text-slate-200 uppercase tracking-widest">Top {R.top} titles</h2>
          <span className="ml-auto text-xs text-slate-500">Ranked by revenue per machine-day · {period}</span>
        </div>
        {rows.length === 0 ? (
          <p className="px-5 py-6 text-sm text-slate-500">No titles met the ranking rules for this period.</p>
        ) : (
          <div className="overflow-x-auto">
              <table className="w-full text-sm [html[data-tv]_&]:text-lg">
              <thead>
                <tr className="border-b border-slate-700 text-xs font-semibold text-slate-400 uppercase tracking-wider [html[data-tv]_&]:text-sm">
                  <th className="px-4 py-3 text-right">#</th>
                  <th className="px-4 py-3 text-left">Title</th>
                  <th className="px-4 py-3 text-left">Mfr</th>
                  <th className="px-4 py-3 text-right">Sites</th>
                  <th className="px-4 py-3 text-right">Machines</th>
                  <th className="px-4 py-3 text-right">Rev / machine-day</th>
                  <th className="px-4 py-3 text-right">Handle / machine-day</th>
                  <th className="px-4 py-3 text-right">{R.days}-day revenue</th>
                  <th className="px-4 py-3 text-right">Payout</th>
                  <th className="px-4 py-3 text-right">Avg bet</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => {
                  const lead = r.rank === 1
                  const showCode = r.full_title && squash(r.full_title) !== squash(r.title)
                  //TV Mode: the top 5 get bigger text and logos
                  const big = r.rank <= 5

                  return (
                    <tr key={`${r.manufacturer}|${r.title}`}
                      style={big ? { animationDelay: `${(r.rank - 1) * 0.4}s` } : undefined}
                      className={`border-t border-slate-800 hover:bg-[#1a1d35] transition-colors tabular-nums ${lead ? 'font-bold' : ''} ${big ? '[html[data-tv]_&]:text-xl [html[data-tv]_&_td]:py-4 [html[data-tv]_&]:animate-[tv-glow_3s_ease-in-out_infinite]' : ''}`}>
                      <td className={`px-4 py-3 text-right font-bold ${lead ? 'text-rose-400' : 'text-slate-500'}`}>{r.rank}</td>
                      <td className="px-4 py-3 text-slate-100 min-w-[260px]">
                        <div className="flex items-center gap-3.5">
                          {/* Game logo (84 x 56); an empty tile when there is none */}
                          {r.art ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={r.art} alt="" width={84} height={56}
                              style={big ? { animationDelay: `${(r.rank - 1) * 0.4}s` } : undefined}
                              className={`shrink-0 w-[84px] h-[56px] ${big ? '[html[data-tv]_&]:w-[126px] [html[data-tv]_&]:h-[84px] [html[data-tv]_&]:animate-[tv-pulse_3s_ease-in-out_infinite]' : ''} rounded-md border border-slate-700 bg-[#1a1d35] object-cover`} />
                          ) : (
                            <span aria-hidden="true" className={`shrink-0 w-[84px] h-[56px] ${big ? '[html[data-tv]_&]:w-[126px] [html[data-tv]_&]:h-[84px]' : ''} rounded-md border border-slate-700 bg-[#1a1d35]`} />
                          )}
                          <div>
                            {r.full_title || r.title}
                            {showCode && <span className="block text-xs font-normal text-slate-500 mt-0.5">{r.title}</span>}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-400">{r.manufacturer}</td>
                      <td className="px-4 py-3 text-right text-slate-300">{r.sites}</td>
                      <td className="px-4 py-3 text-right text-slate-300">{r.machines}</td>
                      <td className="px-4 py-3 text-right">
                        <span className="inline-block px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-400 font-bold">{usd0(r.rev_per_md)}</span>
                      </td>
                      <td className="px-4 py-3 text-right text-slate-300">{usd0(r.handle_per_md)}</td>
                      <td className="px-4 py-3 text-right text-slate-300">{usdShort(r.revenue)}</td>
                      <td className="px-4 py-3 text-right text-slate-300">{pct0(r.payout)}</td>
                      <td className="px-4 py-3 text-right text-slate-300">{usd2(r.avg_bet)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p data-tv-hide className="mt-4 text-xs text-slate-600">Source: gameplay database, hourly totals.</p>
    </>
  )
}