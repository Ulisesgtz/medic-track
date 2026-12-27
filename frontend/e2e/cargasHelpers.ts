import type { Page } from '@playwright/test'

// specs/110 (research R10): how the loading of a screen is slowed down and measured. No screenshots while measuring: a full
// page one changes the viewport and adds shifts that are not there.

const API = 'http://localhost:8080'

interface SlowApi {
  /** Delay of the first GET; each one after it takes `stepMs` more. */
  firstMs?: number
  stepMs?: number
  accountMs?: number
  /** GETs whose path matches wait until `release()`. */
  hold?: RegExp
}

/** Delays every GET to the API (the account on its own, shorter delay). Call it before opening the screen. */
export async function slowApi(page: Page, { firstMs = 700, stepMs = 250, accountMs = 300, hold }: SlowApi = {}) {
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  let asked = 0
  await page.route(`${API}/**`, async (route) => {
    const request = route.request()
    if (request.method() !== 'GET') return route.fallback()
    const path = new URL(request.url()).pathname
    if (hold?.test(path)) await released
    else await new Promise((resolve) => setTimeout(resolve, path === '/accounts/me' ? accountMs : firstMs + stepMs * asked++))
    // The page may be gone by then (the test ended).
    await route.fallback().catch(() => {})
  })
  return { release }
}

interface Position {
  x: number
  y: number
}

export interface LoadingReport {
  /** Sections already shown that changed place: `from` where first seen, `to` the farthest from it. */
  moved: { slot: string; from: Position; to: Position }[]
  /** Loading announcements (`status`) on screen at once, at most. */
  maxNotices: number
  /** «Cargando…» texts that could be seen at once, at most. */
  maxVisibleTexts: number
  /** Where those texts were seen. */
  visibleTexts: string[]
  /** Sum of the browser's layout shifts (Chromium only). */
  shift: number
  shifts: { value: number; sources: { node: string; from: number[]; to: number[] }[] }[]
}

/** Starts recording, on every frame, what `loadingReport` returns. Call it before opening the screen. */
export async function watchLoading(page: Page) {
  await page.addInitScript(() => {
    const report: LoadingReport = { moved: [], maxNotices: 0, maxVisibleTexts: 0, visibleTexts: [], shift: 0, shifts: [] }
    const first = new Map<string, Position>()
    const moved = new Map<string, LoadingReport['moved'][number]>()
    Object.assign(window, { __loading: report })

    const rect = (r: DOMRectReadOnly) => [r.x, r.y, r.width, r.height].map(Math.round)
    const describe = (node: Node | null) => {
      const el = node instanceof Element ? node : node?.parentElement
      if (!el) return 'unknown'
      const slot = el.closest('[data-slot]')?.getAttribute('data-slot')
      return `${el.tagName.toLowerCase()}${slot ? `[${slot}]` : ''}.${el.getAttribute('class')?.slice(0, 60) ?? ''}`
    }
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as {
        value: number
        hadRecentInput: boolean
        sources: { node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[]
      }[]) {
        if (entry.hadRecentInput) continue
        report.shift += entry.value
        report.shifts.push({
          value: entry.value,
          sources: entry.sources.map((s) => ({ node: describe(s.node), from: rect(s.previousRect), to: rect(s.currentRect) })),
        })
      }
    }).observe({ type: 'layout-shift', buffered: true })

    // A `display: contents` element has no box: its children are what is measured.
    const boxes = (el: Element): Element[] =>
      [...el.children].flatMap((child) => (getComputedStyle(child).display === 'contents' ? boxes(child) : child.getClientRects().length ? [child] : []))
    const boxedParent = (el: Element) => {
      let parent = el.parentElement
      while (parent && getComputedStyle(parent).display === 'contents') parent = parent.parentElement
      return parent
    }
    /** Whether a sticky ancestor (or itself) is being held by the scroll: then its place says nothing about the layout. */
    const stuck = (el: Element) => {
      for (let node: Element | null = el; node && node !== document.body; node = node.parentElement) {
        const style = getComputedStyle(node)
        if (style.position !== 'sticky') continue
        const top = node.getBoundingClientRect().top
        const box = boxedParent(node)
        if (box && top <= parseFloat(style.top) + 0.5 && box.getBoundingClientRect().top < top - 1) return true
      }
      return false
    }

    const measure = (content: Element) => {
      const children = boxes(content)
      if (!children.length || children.some(stuck)) return
      const rects = children.map((child) => child.getBoundingClientRect())
      // In the document, so that scrolling is not a move.
      const at = { x: Math.min(...rects.map((r) => r.left)) + scrollX, y: Math.min(...rects.map((r) => r.top)) + scrollY }
      const slot = content.getAttribute('data-slot') ?? ''
      const key = `${location.pathname}|${slot}`
      const from = first.get(key)
      if (!from) return void first.set(key, at)
      const distance = (p: Position) => Math.abs(p.x - from.x) + Math.abs(p.y - from.y)
      if (distance(at) > 1 && distance(at) > distance(moved.get(key)?.to ?? from)) {
        moved.set(key, { slot, from, to: at })
        report.moved = [...moved.values()]
      }
    }

    const frame = () => {
      requestAnimationFrame(frame)
      if (!document.body) return
      document.querySelectorAll('[data-reveal="content"]').forEach(measure)
      const notices = [...document.querySelectorAll('[role="status"]')].filter(
        (el) => !el.closest('[hidden]') && /Cargando/.test(el.getAttribute('aria-label') ?? el.textContent ?? ''),
      )
      report.maxNotices = Math.max(report.maxNotices, notices.length)
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      let texts = 0
      while (walker.nextNode()) {
        const parent = walker.currentNode.parentElement
        if (/Cargando/.test(walker.currentNode.textContent ?? '') && parent && !parent.closest('.sr-only, script, style') && parent.checkVisibility()) {
          texts++
          const where = `${describe(parent)} @ ${location.pathname}: ${walker.currentNode.textContent}`
          if (!report.visibleTexts.includes(where)) report.visibleTexts.push(where)
        }
      }
      report.maxVisibleTexts = Math.max(report.maxVisibleTexts, texts)
    }
    requestAnimationFrame(frame)
  })
}

export async function loadingReport(page: Page): Promise<LoadingReport> {
  return page.evaluate(() => (window as unknown as { __loading: LoadingReport }).__loading)
}
