'use client'
import { useEffect } from 'react'

export default function Error({ reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    // Retry after 30s so TV mode recovers by itself
    const t = setTimeout(() => window.location.reload(), 30000)
    return () => clearTimeout(t)
  }, [])
  return (
    <div className="min-h-screen bg-[#0a0b14] text-slate-400 flex flex-col items-center justify-center gap-4">
      <p>This page hit an error. Retrying in 30 seconds.</p>
      <button onClick={reset} className="px-4 py-2 rounded border border-slate-700 hover:border-orange-500">
        Retry now
      </button>
    </div>
  )
}