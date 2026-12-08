'use client'

/**
 * TV mode: shows the dashboard pages like slides, one after another.
 *
 * - <TvModeToggle /> on the home page starts it (jumps straight to the first tab).
 * - <TvModeRunner seconds={...} /> in app/layout.tsx runs on every page: moves to
 *   the next page every `seconds` (set by TV_SECONDS_PER_PAGE on the server,
 *   default 60) and hides page chrome so only the content shows.
 * - Right / left arrow: next / previous page.
 * - Exit: click anywhere or press any other key (Esc included).
 *
 * On/off is saved in this browser only (localStorage), so a wall TV stays in
 * TV mode after a reload, and nobody else is affected.
 *
 * Each loop does a full page reload when it wraps back to the first page, so TVs
 * pick up new deployments on their own. Home is not part of the loop.
 *
 * Pages don't scroll: each one is shrunk to fit on one screen (not below 25% size).
 * A page can mark where the fit ends with data-tv-scroll-stop; the rest is left off.
 * Needs the page content wrapped in <div id="tv-content"> (app/layout.tsx).
 * Pages with sub-tabs (buttons marked data-tv-subtab, e.g. Low Pools / Roulette Graph)
 * show each sub-tab for a full slide before moving on. The label shows the sub-tab
 * name: data-tv-subtab="Roulette" sets it, otherwise the button text is used.
 *
 * Page chrome hidden in TV mode (see globals.css): back links, "How to read this
 * page", footers, "Updated" labels and tooltips, and anything marked data-tv-hide.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { tabs } from '@/lib/tabs'

function pageLabel(path: string) {
  if (path === '/') return 'Home'
  const slug = path.replace('/tabs/', '')
  return tabs.find(t => t.slug === slug)?.title ?? slug
}

function pageIcon(path: string) {
  const slug = path.replace('/tabs/', '')
  return tabs.find(t => t.slug === slug)?.icon ?? ''
}

// Fit to screen: space kept free at the bottom for the page label and progress bar,
// and the smallest the page may shrink to before the rest is left off
const TV_BOTTOM_ROOM = 48
// Height of the TV title bar at the top of each page (not on Home)
const TV_TITLE_HEIGHT = 64
const TV_MIN_ZOOM = 0.25

// Length of each half of the cross fade between pages
const FADE_MS = 400

/** Shrink the page content by `scale` (1 = normal). A transform measures the same in
 * every browser, including older ones on TVs; the width is widened to match so the
 * shrunk page still fills the screen side to side. */
function setScale(content: HTMLElement, scale: number) {
  if (scale >= 1) {
    content.style.transform = ''
    content.style.transformOrigin = ''
    content.style.width = ''
    return
  }
  content.style.transformOrigin = 'top left'
  content.style.transform = `scale(${scale})`
  content.style.width = `${100 / scale}%`
}

// When the network is down, wait this long before trying the next page again
const TV_RETRY_MS = 30_000

/** True if the site can be reached right now (any answer counts; only a network failure doesn't). */
async function online(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 5000)
  try {
    await fetch(`/favicon.ico?tv=${Date.now()}`, { cache: 'no-store', signal: ctrl.signal })
    return true
  } catch {
    return false
  } finally {
    clearTimeout(t)
  }
}

const STORAGE_KEY = 'exacta-tv-mode'
const CHANGE_EVENT = 'exacta-tv-mode-change'
const START_EVENT = 'exacta-tv-mode-start'

// Tabs left out of TV mode
const TV_EXCLUDE = ['zero-takeout-monitor', 'daily-report-mismatch', 'machine-counts']

// Seconds per slide for specific pages (everything else uses TV_SECONDS_PER_PAGE)
const PAGE_SECONDS: Record<string, number> = {}

// Every other tab in the order of lib/tabs.ts (Home is not in the loop)
export const TV_PAGES = tabs.filter(t => !TV_EXCLUDE.includes(t.slug)).map(t => `/tabs/${t.slug}`)

function readEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'on'
  } catch {
    return false
  }
}

function writeEnabled(on: boolean) {
  try {
    if (on) localStorage.setItem(STORAGE_KEY, 'on')
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

function useTvEnabled(): boolean {
  const [enabled, setEnabled] = useState(false)
  useEffect(() => {
    const sync = () => setEnabled(readEnabled())
    sync()
    window.addEventListener(CHANGE_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  return enabled
}

/** Home page button: starts TV mode and goes straight to the next page. */
export function TvModeToggle() {
  const router = useRouter()
  const start = () => {
    writeEnabled(true)
    window.dispatchEvent(new Event(START_EVENT))
    // Wait for the runner's fade to dark, then switch to the first page
    setTimeout(() => router.push(TV_PAGES[0]), FADE_MS + 20)
  }
  return (
    <button
      data-tv-hide
      onClick={start}
      className="text-xs px-3 py-1.5 rounded-md border border-slate-700 text-slate-200 hover:border-orange-400 hover:text-orange-300 transition-colors"
    >
      📺 TV Mode
    </button>
  )
}

/** Runs on every page (in app/layout.tsx). */
export function TvModeRunner({ seconds: defaultSeconds }: { seconds: number }) {
  const enabled = useTvEnabled()
  const pathname = usePathname()
  const router = useRouter()
  const seconds = PAGE_SECONDS[pathname] ?? defaultSeconds

  const pages = TV_PAGES

  // On a page outside the cycle, the next stop is the first tab
  const index = pages.indexOf(pathname)
  const next = pages[(index + 1) % pages.length]
  const prev = pages[(index - 1 + pages.length) % pages.length]

  const exit = useCallback(() => writeEnabled(false), [])

  // Cross fade between pages: cover, switch, uncover
  const [covering, setCovering] = useState(false)
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const go = useCallback(async (path: string) => {
    if (retryTimer.current) { clearTimeout(retryTimer.current); retryTimer.current = null }
    // Check the network first. If it is down (TVs often drop Wi-Fi overnight), changing
    // page would land on the browser's own error page, which can't recover by itself.
    // Instead stay on this page and try again shortly.
    if (!(await online())) {
      retryTimer.current = setTimeout(() => go(path), TV_RETRY_MS)
      return
    }
    setCovering(true)
    setTimeout(() => {
      // Screen is dark now: undo the fit-to-screen shrink so the next page's
      // loading spinner shows full size and centered
      const content = document.getElementById('tv-content')
      if (content) setScale(content, 1)
      // Once per loop (back to the first page), do a full reload instead, so a TV picks
      // up newly deployed code without anyone refreshing it. TV mode stays on after the
      // reload (saved in localStorage) and carries on from there.
      if (path === TV_PAGES[0]) window.location.assign(path)
      else router.push(path)
    }, FADE_MS)
  }, [router])
  useEffect(() => () => { if (retryTimer.current) clearTimeout(retryTimer.current) }, [])
  // A full reload (once per loop) starts with the screen dark too, until the page is fitted
  useEffect(() => { if (enabled) setCovering(true) }, [enabled])
  useEffect(() => {
    // New page is in. The slide sequence fades the cover out once the page has been
    // fitted to the screen (so the resize isn't seen); this is only a fallback.
    const t = setTimeout(() => setCovering(false), enabled ? 2000 : 50)
    return () => clearTimeout(t)
  }, [pathname, enabled])

  // Entering TV mode fades too: the TV Mode button asks for the cover
  // (a reload of a TV already in TV mode doesn't, so the page isn't hidden)
  useEffect(() => {
    // Small delay so the cover mounts see-through first, then fades to dark
    const cover = () => { setTimeout(() => setCovering(true), 20) }
    window.addEventListener(START_EVENT, cover)
    return () => window.removeEventListener(START_EVENT, cover)
  }, [])

  // /tv/activate sends the TV to /?tvstart=1: turn TV mode on and go to the first page
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tvstart') === '1') {
      writeEnabled(true)
      setTimeout(() => setCovering(true), 20)
      setTimeout(() => router.replace(TV_PAGES[0]), FADE_MS + 20)
    }
  }, [router])

  // Mark the page so globals.css can hide chrome and the cursor
  useEffect(() => {
    if (enabled) document.documentElement.setAttribute('data-tv', 'on')
    else document.documentElement.removeAttribute('data-tv')
    return () => document.documentElement.removeAttribute('data-tv')
  }, [enabled])

  // Sub-tabs (buttons marked data-tv-subtab) each get their own full slide time
  // Name of the sub-tab being shown, for the page label (e.g. "Pool Monitor")
  const [subLabel, setSubLabel] = useState<string | null>(null)
  // Which sub-tab is showing, for the progress bar
  const [segIndex, setSegIndex] = useState(0)
  // Lets the arrow keys move between sub-tabs: returns false when there is no
  // sub-tab in that direction (then the arrow changes page instead)
  const stepSegment = useRef<(dir: 1 | -1) => boolean>(() => false)

  // Slide sequence for the current page: for each sub-tab (or once if none),
  // click it and fit it to the screen.
  // Then go to the next page. Restarts on every page change.
  useEffect(() => {
    if (!enabled) return
    router.prefetch(next)

    let cancelled = false
    const timers: ReturnType<typeof setTimeout>[] = []
    let cleanupSegments = () => {}
    let frame = 0

    // No scrolling: shrink the page so it fits on one screen. A page can mark where
    // the fit should end (data-tv-scroll-stop, e.g. N Prizes stops at 2 prizes and
    // below); anything past that point is left off.
    const fitToScreen = () => {
      const content = document.getElementById('tv-content')
      if (!content) return
      setScale(content, 1)
      document.body.style.overflow = 'hidden'
      // Pages use min-h-screen, which would always measure at least one screen tall
      content.querySelectorAll<HTMLElement>('.min-h-screen').forEach(el => { el.style.minHeight = '0' })
      // Use the TV's full width: page containers (max-w-* mx-auto) lose their max width
      content.querySelectorAll<HTMLElement>('.mx-auto').forEach(el => { el.style.maxWidth = 'none' })
      // Room for the title bar (body padding is not shrunk with the page)
      const top = pathname === '/' ? 0 : TV_TITLE_HEIGHT
      document.body.style.paddingTop = `${top}px`
      const room = window.innerHeight - top - TV_BOTTOM_ROOM
      const stopEl = content.querySelector<HTMLElement>('[data-tv-scroll-stop]')
      // Height on screen at the current size (up to the stop mark, if the page has one)
      const measure = () => stopEl
        ? stopEl.getBoundingClientRect().top - content.getBoundingClientRect().top
        : content.getBoundingClientRect().height
      // Shrinking lets the page reflow wider (and so shorter), so fit in a few rounds
      let zoom = 1
      for (let round = 0; round < 4; round++) {
        const h = measure()
        if (h <= 0) break
        const nextZoom = Math.max(TV_MIN_ZOOM, Math.min(1, zoom * (room / h)))
        if (Math.abs(nextZoom - zoom) < 0.005) break
        zoom = nextZoom
        setScale(content, zoom)
      }
      // Never leave it a little too tall
      while (zoom > TV_MIN_ZOOM && measure() > room) {
        zoom = Math.max(TV_MIN_ZOOM, zoom - 0.02)
        setScale(content, zoom)
      }
    }

    // Give the page a moment to render before looking for sub-tabs
    timers.push(setTimeout(() => {
      if (cancelled) return
      const subtabs = Array.from(document.querySelectorAll<HTMLElement>('[data-tv-subtab]'))
      const count = Math.max(1, subtabs.length)

      // Timers for the sub-tab on screen, cleared when an arrow key jumps ahead
      let segTimers: ReturnType<typeof setTimeout>[] = []
      let current = 0

      const runSegment = (i: number, covered = false) => {
        if (cancelled) return
        segTimers.forEach(clearTimeout)
        segTimers = []
        if (i >= count) {
          go(next)
          return
        }
        // Switching sub-tab: fade to dark first so the switch and resize aren't seen
        if (!covered && i > 0) {
          setCovering(true)
          segTimers.push(setTimeout(() => runSegment(i, true), FADE_MS))
          return
        }
        current = i
        setSegIndex(i)
        if (subtabs[i]) {
          subtabs[i].click()
          // Label: the attribute's value if set (data-tv-subtab="Roulette"), else the button text
          const name = subtabs[i].getAttribute('data-tv-subtab') || subtabs[i].textContent || ''
          setSubLabel(name.trim() || null)
        }
        cancelAnimationFrame(frame)
        window.scrollTo(0, 0)
        // Let the sub-tab render, fit it, then fade it in
        segTimers.push(setTimeout(() => { fitToScreen(); setCovering(false) }, 400))
        segTimers.push(setTimeout(() => runSegment(i + 1), seconds * 1000))
      }
      stepSegment.current = (dir) => {
        const target = current + dir
        if (target < 0 || target >= count) return false
        if (target === 0) {
          setCovering(true)
          segTimers.forEach(clearTimeout)
          segTimers = [setTimeout(() => runSegment(0, true), FADE_MS)]
        } else runSegment(target)
        return true
      }
      cleanupSegments = () => segTimers.forEach(clearTimeout)
      runSegment(0)
    }, 300))

    return () => {
      cancelled = true
      timers.forEach(clearTimeout)
      cleanupSegments()
      stepSegment.current = () => false
      setSegIndex(0)
      cancelAnimationFrame(frame)
      setSubLabel(null)
      const content = document.getElementById('tv-content')
      document.body.style.paddingTop = ''
      if (content) {
        setScale(content, 1)
        document.body.style.overflow = ''
        content.querySelectorAll<HTMLElement>('.min-h-screen').forEach(el => { el.style.minHeight = '' })
        content.querySelectorAll<HTMLElement>('.mx-auto').forEach(el => { el.style.maxWidth = '' })
      }
    }
  }, [enabled, seconds, pathname, next, router, go])

  // Any click or key exits. Small delay so the click that started TV mode doesn't stop it.
  useEffect(() => {
    if (!enabled) return
    let armed = false
    const arm = setTimeout(() => { armed = true }, 1000)
    // e.isTrusted: ignore the runner's own sub-tab clicks
    const stop = (e?: Event) => { if (armed && (!e || e.isTrusted)) exit() }
    // Right arrow: next sub-tab (e.g. Low Pools to Roulette), else next page.
    // Left arrow: previous sub-tab, else previous page. Any other key exits.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); if (!stepSegment.current(1)) go(next); return }
      if (e.key === 'ArrowLeft') { e.preventDefault(); if (!stepSegment.current(-1)) go(prev); return }
      stop(e)
    }
    window.addEventListener('click', stop, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      clearTimeout(arm)
      window.removeEventListener('click', stop, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [enabled, exit, next, prev, go])

  if (!enabled) return null

  // Thin progress bar along the bottom, like a slide timer.
  return (
    <>
      {/* Cross fade: fades to dark, switches page, fades the new page in */}
      <div
        className="fixed inset-0 z-[110] pointer-events-none bg-[#0a0b14] transition-opacity ease-in-out"
        style={{ opacity: covering ? 1 : 0, transitionDuration: `${FADE_MS}ms` }}
      />
      {/* Page title along the top (each page's own header is hidden in TV mode) */}
      {pathname !== '/' && (
        <div className="fixed top-0 left-0 right-0 z-[100] pointer-events-none bg-[#0a0b14]/95 border-b border-slate-800 flex items-center gap-3 px-8"
          style={{ height: TV_TITLE_HEIGHT }}>
          <span className="text-2xl">{pageIcon(pathname)}</span>
          <span className="text-xl font-bold text-white">{pageLabel(pathname)}</span>
          {subLabel && <span className="text-xl text-slate-400">· {subLabel}</span>}
        </div>
      )}
      {/* Which slide this is */}
      <div className="fixed bottom-3 left-4 z-[100] pointer-events-none text-xs text-slate-300 bg-[#0a0b14]/80 border border-slate-800 rounded-full px-3 py-1 flex items-center gap-2">
        {index >= 0 && <span className="font-semibold tabular-nums text-orange-400">{index + 1} / {pages.length}</span>}
        <span className="text-slate-600">·</span>
        <span>{pageLabel(pathname)}{subLabel ? ` - ${subLabel}` : ''}</span>
      </div>
      <div className="fixed bottom-0 left-0 right-0 h-1 z-[100] bg-slate-900/60 pointer-events-none">
        <div
          key={`${pathname}-${segIndex}`}
          className="h-full bg-gradient-to-r from-orange-400 to-pink-500"
          style={{ animation: `tv-progress ${seconds}s linear forwards` }}
        />
      </div>
    </>
  )
}