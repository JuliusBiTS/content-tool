import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { morphToItem } from './morph'

/** just enough of a page: elements that can be found and named */
const element = () => ({ style: { viewTransitionName: '' }, querySelector: () => null as unknown })
let hero: ReturnType<typeof element> | null
let update: (() => Promise<void>) | null
let finish: () => void
let skipped = 0

const origin = () => {
  const poster = element()
  return { poster, el: { querySelector: () => poster } as unknown as Element }
}

beforeEach(() => {
  vi.useFakeTimers()
  hero = element()
  update = null
  skipped = 0
  vi.stubGlobal('window', { scrollY: 0, scrollTo: () => {}, matchMedia: () => ({ matches: false }) })
  vi.stubGlobal('location', { pathname: '/library' })
  vi.stubGlobal('document', {
    hidden: false,
    documentElement: { dataset: {} as Record<string, string> },
    querySelector: () => hero,
    startViewTransition: (cb: () => Promise<void>) => {
      update = cb
      const finished = new Promise<void>((r) => (finish = r))
      return { finished, skipTransition: () => (skipped++, finish()) }
    },
  })
})
afterEach(async () => {
  finish?.()
  await vi.runAllTimersAsync()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the flying poster never gets in the way', () => {
  it('names both ends during the flight and cleans up after it', async () => {
    const { poster, el } = origin()
    const navigate = vi.fn()
    morphToItem(el, 'x', navigate)
    expect(poster.style.viewTransitionName).toBe('hero-poster')
    const done = update!()
    await vi.advanceTimersByTimeAsync(50)
    await done
    expect(navigate).toHaveBeenCalledTimes(1)
    expect([poster.style.viewTransitionName, hero!.style.viewTransitionName]).toEqual(['', 'hero-poster'])
    finish()
    await vi.advanceTimersByTimeAsync(1)
    expect(hero!.style.viewTransitionName).toBe('')
    expect(document.documentElement.dataset.morphing).toBeUndefined()
  })

  it('navigates anyway when the browser draws no frame — exactly once', async () => {
    const { el } = origin()
    const navigate = vi.fn()
    morphToItem(el, 'x', navigate)
    await vi.advanceTimersByTimeAsync(400)
    expect(skipped).toBe(1)
    expect(navigate).toHaveBeenCalledTimes(1)
    await update!() // the late callback must do nothing
    expect(navigate).toHaveBeenCalledTimes(1)
    expect(document.documentElement.dataset.morphing).toBeUndefined()
  })

  it('a second tap during a flight simply navigates', async () => {
    const first = vi.fn()
    const second = vi.fn()
    morphToItem(origin().el, 'x', first)
    const callback = update
    morphToItem(origin().el, 'y', second)
    expect(second).toHaveBeenCalledTimes(1)
    expect(update).toBe(callback) // no second transition was started
    await vi.advanceTimersByTimeAsync(400)
  })

  it('without browser support it is an ordinary link', () => {
    ;(document as unknown as Record<string, unknown>).startViewTransition = undefined
    const navigate = vi.fn()
    morphToItem(origin().el, 'x', navigate)
    expect(navigate).toHaveBeenCalledTimes(1)
  })
})
