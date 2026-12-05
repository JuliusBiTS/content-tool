/**
 * The poster you tap flies into the detail page (and back). Built on the View
 * Transitions API directly: React Router only offers it for data routers.
 * Browsers without it simply switch pages.
 */
const NAME = 'hero-poster'
/** the page is frozen while we wait for the destination: keep that short */
const WAIT_MS = 350
const DECODE_MS = 80
/** a browser that does not draw a frame must never swallow a tap */
const GIVE_UP_MS = 300

type Transition = {
  finished: Promise<unknown>
  ready?: Promise<unknown>
  updateCallbackDone?: Promise<unknown>
  skipTransition?: () => void
}
type StartTransition = (update: () => Promise<void>) => Transition

/** one flight at a time; whoever taps again meanwhile just navigates */
let flying = false

const startTransition = (): StartTransition | null => {
  const d = typeof document === 'undefined' ? null : (document as unknown as { startViewTransition?: StartTransition })
  if (!d?.startViewTransition || document.hidden || flying) return null
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return null
  return d.startViewTransition.bind(document)
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** Timers, not animation frames: rendering is paused while a transition starts. */
async function waitFor(selector: string): Promise<HTMLElement | null> {
  const until = Date.now() + WAIT_MS
  for (;;) {
    const el = document.querySelector<HTMLElement>(selector)
    if (el) {
      const img = el.querySelector('img')
      if (img) await Promise.race([img.decode().catch(() => {}), sleep(DECODE_MS)])
      return el
    }
    if (Date.now() > until) return null
    await sleep(12)
  }
}

const escape = (v: string) => v.replace(/["\\]/g, '')

/** where each list page was scrolled to when an item was opened from it */
const scrollMemory = new Map<string, number>()

function run(source: HTMLElement | null, navigate: () => void, arrive: () => Promise<HTMLElement | null>): void {
  const start = startTransition()
  if (!start || !source) {
    navigate()
    void arrive()
    return
  }
  source.style.viewTransitionName = NAME
  document.documentElement.dataset.morphing = '1'
  let target: HTMLElement | null = null
  let gone: 'pending' | 'transition' | 'plain' = 'pending'
  flying = true
  const done = () => {
    flying = false
    source.style.viewTransitionName = ''
    if (target) target.style.viewTransitionName = ''
    delete document.documentElement.dataset.morphing
  }
  const transition = start(async () => {
    if (gone === 'plain') return
    gone = 'transition'
    source.style.viewTransitionName = ''
    navigate()
    target = await arrive()
    if (target) target.style.viewTransitionName = NAME
  })
  const watchdog = setTimeout(() => {
    if (gone !== 'pending') return
    gone = 'plain'
    transition.skipTransition?.()
    done()
    navigate()
    void arrive()
  }, GIVE_UP_MS)
  // a skipped transition rejects these: expected, not an error
  const ignore = () => {}
  transition.ready?.catch(ignore)
  transition.updateCallbackDone?.catch(ignore)
  void transition.finished.catch(ignore).finally(() => {
    clearTimeout(watchdog)
    done()
  })
}

/** list → detail. `origin` is the clicked element; its poster takes off. */
export function morphToItem(origin: Element, id: string, navigate: () => void): void {
  scrollMemory.set(location.pathname, window.scrollY)
  const source = origin.querySelector<HTMLElement>('[data-poster]')
  run(source, navigate, async () => {
    const hero = await waitFor(`[data-hero="${escape(id)}"]`)
    window.scrollTo(0, 0)
    return hero
  })
}

/** detail → list: restore the scroll position, then land on the same poster. */
export function morphBack(id: string, goBack: () => void): void {
  const from = location.pathname
  const source = document.querySelector<HTMLElement>(`[data-hero="${escape(id)}"]`)
  run(source, goBack, async () => {
    const until = Date.now() + WAIT_MS
    while (location.pathname === from && Date.now() < until) await sleep(12)
    const card = await waitFor(`[data-item="${escape(id)}"]`)
    if (!card) return null
    const y = scrollMemory.get(location.pathname)
    // the list may still be filling in
    for (let i = 0; y && i < 20 && document.documentElement.scrollHeight < y + innerHeight; i++) await sleep(12)
    if (y != null) window.scrollTo(0, y)
    const poster = card.querySelector<HTMLElement>('[data-poster]')
    if (!poster) return null
    const box = poster.getBoundingClientRect()
    // never fly to something outside the screen
    return box.bottom > 0 && box.top < innerHeight ? poster : null
  })
}
