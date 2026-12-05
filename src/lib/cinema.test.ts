/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Item } from './types'

const proxy = vi.hoisted(() => ({ calls: [] as Record<string, unknown>[], fail: false, raw: {} as object }))

vi.mock('./supabase', () => ({
  hasSupabaseConfig: false,
  supabase: {
    functions: {
      invoke: async (_n: string, { body }: { body: Record<string, unknown> }) => {
        proxy.calls.push(body)
        return proxy.fail ? { data: null, error: new Error('unknown mode') } : { data: proxy.raw, error: null }
      },
    },
  },
}))

const { db } = await import('./db')
const { extrasKey, loadExtras, parseExtras, pickTrailer } = await import('./extras')
const { finaleFacts, onFinished } = await import('./finale')

const { luminance, parseHex, richAccent } = await import('./color')
const { addManual, bumpProgress, setPosition, setStatus } = await import('./repo')

const video = (over: object) => ({ site: 'YouTube', type: 'Trailer', key: 'abcdef123', ...over })
const item = (over: Partial<Item>): Item =>
  ({ kind: 'series', source: 'tmdb', source_id: 'tv:1', current_position: 0, total_units: null, metadata: {}, started_at: null, finished_at: null, ...over }) as Item

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  proxy.calls = []
  proxy.fail = false
  proxy.raw = {}
})

describe('trailer, cast and scenes', () => {
  it('prefers a trailer over a teaser, then the reader’s language, official and newest', () => {
    const list = [
      video({ key: 'teaser01', type: 'Teaser', iso_639_1: 'de', official: true }),
      video({ key: 'english1', iso_639_1: 'en', official: true }),
      video({ key: 'german01', iso_639_1: 'de' }),
      video({ key: 'german02', iso_639_1: 'de', official: true }),
    ]
    expect(pickTrailer(list, 'de')!.key).toBe('german02')
    expect(pickTrailer(list, 'en')!.key).toBe('english1')
    expect(pickTrailer([list[0]], 'en')!.key).toBe('teaser01')
  })

  it('accepts only YouTube trailers with a well-formed id', () => {
    expect(pickTrailer([video({ site: 'Vimeo' }), video({ type: 'Clip' }), video({ key: '../x?autoplay' }), video({ key: undefined })], 'en')).toBeNull()
  })

  it('reads series and film casts, and keeps only clean, large, unlettered pictures', () => {
    const parsed = parseExtras(
      {
        aggregate_credits: { cast: [{ id: 1, name: 'A', roles: [{ character: 'Hero' }], profile_path: '/a.jpg' }, { name: 'no id' }] },
        images: {
          backdrops: [
            { file_path: '/low.jpg', vote_average: 1, width: 1920 },
            { file_path: '/best.jpg', vote_average: 9, width: 3840 },
            { file_path: '/lettered.jpg', iso_639_1: 'en', vote_average: 10 },
            { file_path: '/small.jpg', width: 500, vote_average: 10 },
            { file_path: 'https://evil.example/x.jpg', vote_average: 10 },
          ],
        },
      },
      'en',
    )
    expect(parsed.cast).toEqual([{ id: 1, name: 'A', role: 'Hero', photo: 'https://image.tmdb.org/t/p/w185/a.jpg' }])
    expect(parsed.scenes).toEqual(['https://image.tmdb.org/t/p/w1280/best.jpg', 'https://image.tmdb.org/t/p/w1280/low.jpg'])
    expect(parseExtras({ credits: { cast: [{ id: 2, name: 'B', character: 'Villain' }] } }, 'en').cast[0]).toMatchObject({ role: 'Villain', photo: null })
    expect(parseExtras({}, 'en')).toEqual({ trailer: null, cast: [], scenes: [] })
  })

  it('caches per language and asks only once', async () => {
    proxy.raw = { videos: { results: [video({})] } }
    await Promise.all([loadExtras(item({})), loadExtras(item({}))])
    await loadExtras(item({}))
    expect(proxy.calls).toEqual([{ mode: 'extras', type: 'tv', id: '1', lang: 'de' }])
    expect((await db.extras.get('tv:1:de'))!.trailer!.key).toBe('abcdef123')
  })

  it('stays quiet and caches nothing while the server function is old or offline', async () => {
    proxy.fail = true
    await expect(loadExtras(item({}))).resolves.toBeUndefined()
    expect(await db.extras.count()).toBe(0)
  })

  it('asks nothing for titles TMDB does not know', async () => {
    expect(extrasKey(item({ source: 'manual' }))).toBeNull()
    await loadExtras(item({ source: 'anilist', source_id: '5' }))
    expect(proxy.calls).toEqual([])
  })

})

describe('the finale', () => {
  const announced: string[] = []
  onFinished((id) => announced.push(id))
  beforeEach(() => void (announced.length = 0))
  const book = () => addManual({ userId: 'u', kind: 'book', title: 'Dune', status: 'watching', totalUnits: 20 })

  it('is announced once, when the last step is taken', async () => {
    let b = await book()
    b = await bumpProgress(b)
    expect(announced).toEqual([])
    b = await bumpProgress(b)
    expect(b.status).toBe('done')
    expect(announced).toEqual([b.id])
    // correcting the position of something already finished is not a new finish
    await setPosition(b, 20)
    await setStatus(b, 'done')
    expect(announced).toEqual([b.id])
  })

  it('is announced when set to finished by hand, and again after an undo', async () => {
    const b = await book()
    await setStatus(b, 'done')
    await setPosition((await db.items.get(b.id))!, 5)
    await setPosition((await db.items.get(b.id))!, 20)
    expect(announced).toEqual([b.id, b.id])
  })

  it('is not announced when something is added as already finished', async () => {
    await addManual({ userId: 'u', kind: 'movie', title: 'Old film', status: 'done', totalUnits: null })
    expect(announced).toEqual([])
  })

  it('adds up what it was', () => {
    const series = item({ current_position: 10, metadata: { seasons: [{ number: 1, name: 's', episodeCount: 10 }], runtimeMinutes: 60 }, started_at: '2026-11-01T10:00:00Z', finished_at: '2026-11-13T10:00:00Z' })
    expect(finaleFacts(series).map((f) => f.value)).toEqual(['10', '10 Std', '12'])
    expect(finaleFacts(item({ kind: 'movie', metadata: { runtimeMinutes: 120 } })).map((f) => f.value)).toEqual(['2.0 Std'])
    expect(finaleFacts(item({ kind: 'book', current_position: 412, metadata: { rewatches: 1 } })).map((f) => f.value)).toEqual(['412', '2×'])
    expect(finaleFacts(item({ kind: 'movie' }))).toEqual([])
  })
})

describe('poster colours', () => {
  it('become rich enough to carry white text, keeping their hue', () => {
    for (const muddy of ['#ac8266', '#a08872', '#8f8a66', '#a58080', '#ffe000', '#00ffcc', '#101010', '#f0f0f0']) {
      const rgb = parseHex(richAccent(muddy))!
      expect(1.05 / (luminance(rgb) + 0.05), muddy).toBeGreaterThanOrEqual(4)
    }
    const [r, g, b] = parseHex(richAccent('#ac8266'))!
    expect(r).toBeGreaterThan(g)
    expect(g).toBeGreaterThan(b)
    expect(r - b).toBeGreaterThan((0xac - 0x66) / 255)
  })

  it('leaves grey posters grey and ignores what is not a colour', () => {
    const [r, g, b] = parseHex(richAccent('#9a9a9a'))!
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(0.02)
    expect(richAccent('var(--x)')).toBe('var(--x)')
  })
})

describe('one icon language', () => {
  it('no emoji slipped back into the interface', () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : [],
      )
    const emoji = /\p{Emoji_Presentation}|️/u
    const found = walk(resolve('src')).flatMap((f) =>
      readFileSync(f, 'utf8').split('\n').flatMap((line, i) => (emoji.test(line) ? [`${f}:${i + 1} ${line.trim()}`] : [])),
    )
    expect(found).toEqual([])
  })
})
