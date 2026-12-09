import Link from 'next/link'
import { fetchTopTitles } from '@/lib/fetchTopTitles'
import TopTitlesClient from './TopTitlesClient'

export const dynamic = 'force-dynamic'

export default async function TopTitlesPage() {
  const data = await fetchTopTitles()

  return (
    <div className="min-h-screen bg-[#0a0b14] text-slate-100 px-6 py-10">
        <div className="max-w-7xl mx-auto [html[data-tv]_&]:max-w-none">

        <Link href="/" className="inline-flex items-center gap-2 text-sm text-orange-400 hover:text-orange-300 font-semibold mb-8 transition-colors">
          ← Back to Dashboard
        </Link>

        {/* Header is hidden in TV mode (TV mode shows its own title bar) */}
        <div data-tv-hide className="border-b border-slate-800 pb-6 mb-8">
          <div className="flex items-center gap-3">
            <span className="text-3xl">👑</span>
            <h1 className="text-2xl font-bold text-white">Top {data?.rules.top ?? 10} Titles</h1>
          </div>
          <p className="text-slate-400 text-sm mt-2">
            Best performing game titles by revenue per machine-day.
          </p>
        </div>

        {data ? (
          <TopTitlesClient data={data} />
        ) : (
          <div className="rounded-lg border border-slate-800 bg-[#13152a] p-6 text-slate-400">
            No Top Titles data yet. Check that the top-titles Lambda has run and the API route is deployed.
          </div>
        )}

        <footer className="mt-12 text-center text-xs text-slate-600">
          Exacta Alerts · Top Titles
        </footer>
      </div>
    </div>
  )
}