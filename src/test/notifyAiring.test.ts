import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { fake } from './stubs/supabase'
import { push } from './stubs/webpush'

type Handler = (req: Request) => Promise<Response>
let handle: Handler
let helpers: {
  absoluteIndex: (s: { number: number; episodeCount: number }[], season: number, ep: number) => number | null
  chapterEntries: (f: unknown[]) => { number: number; at: number }[]
  sinceFor: (l: (string | null)[], now: number) => number
  isQuietHour: (h: number) => boolean
  berlinHour: (now: number) => number
  buildPushes: (h: { title: string; body: string; tag: string; at: number }[], lang?: string) => { title: string; body: string; tag: string }[]
}

const ENV: Record<string, string> = {
  CRON_SECRET: 's3cret',
  TMDB_TOKEN: 't',
  VAPID_PUBLIC_KEY: 'pub',
  VAPID_PRIVATE_KEY: 'priv',
  SUPABASE_URL: 'http://x',
  SUPABASE_SERVICE_ROLE_KEY: 'k',
}

beforeAll(async () => {
  ;(globalThis as Record<string, unknown>).Deno = {
    serve: () => {},
    env: { get: (k: string) => ENV[k] },
  }
  const mod = await import('../../supabase/functions/notify-airing/index.ts')
  handle = mod.handle as Handler
  helpers = mod as unknown as typeof helpers
})

const NOON = '2026-10-13T12:00:00Z' // 14:00 in Berlin
const call = (secret = 's3cret') =>
  handle(new Request('http://x', { method: 'POST', headers: { 'x-cron-secret': secret } }))

const item = (over: Record<string, unknown>) => ({
  id: 'i1',
  user_id: 'u1',
  title: 'Show',
  kind: 'series',
  status: 'watching',
  source: 'tmdb',
  source_id: 'tv:1',
  current_position: 0,
  metadata: { seasons: [{ number: 1, episodeCount: 6 }] },
  deleted_at: null,
  ...over,
})

/** Route outgoing fetches to canned provider responses. */
function stubNetwork(routes: {
  tmdb?: Record<string, unknown>
  anilist?: { mediaId: number; episode: number; airingAt: number }[]
  mangadex?: Record<string, unknown[]>
}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const u = String(url)
      const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
      if (u.includes('themoviedb')) {
        const id = u.match(/\/tv\/(\d+)/)?.[1] ?? ''
        return json(routes.tmdb?.[id] ?? {})
      }
      if (u.includes('anilist')) {
        return json({
          data: { Page: { pageInfo: { hasNextPage: false }, airingSchedules: routes.anilist ?? [] } },
        })
      }
      if (u.includes('mangadex')) {
        const id = u.match(/manga\/([^/]+)\/feed/)?.[1] ?? ''
        return json({ data: routes.mangadex?.[id] ?? [] })
      }
      return { ok: false, status: 404, json: async () => ({}) }
    }),
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(NOON))
  fake.reset()
  push.reset()
  fake.subs.push({
    user_id: 'u1',
    endpoint: 'https://push/1',
    p256dh: 'p',
    auth: 'a',
    last_notified_at: null,
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('notify-airing helpers', () => {
  it('quiet hours are 22:00–07:00 Berlin time', () => {
    expect(helpers.isQuietHour(23)).toBe(true)
    expect(helpers.isQuietHour(3)).toBe(true)
    expect(helpers.isQuietHour(7)).toBe(false)
    expect(helpers.isQuietHour(14)).toBe(false)
  })

  it('reads the Berlin hour across the DST boundary', () => {
    expect(helpers.berlinHour(Date.parse('2026-10-13T12:00:00Z'))).toBe(14) // CEST
    expect(helpers.berlinHour(Date.parse('2026-11-13T12:00:00Z'))).toBe(13) // CET
  })

  it('absoluteIndex maps season/episode to a running number', () => {
    const s = [
      { number: 1, episodeCount: 6 },
      { number: 2, episodeCount: 6 },
    ]
    expect(helpers.absoluteIndex(s, 2, 3)).toBe(9)
    expect(helpers.absoluteIndex([], 1, 1)).toBeNull()
  })

  it('cursor: default lookback, oldest device wins, capped at 9 days', () => {
    const now = Date.parse(NOON)
    expect(helpers.sinceFor([null], now)).toBe(now - 26 * 3600e3)
    const a = new Date(now - 5 * 3600e3).toISOString()
    const b = new Date(now - 2 * 3600e3).toISOString()
    expect(helpers.sinceFor([a, b], now)).toBe(now - 5 * 3600e3)
    // a weekly cron (7 days between runs) must not lose anything
    expect(helpers.sinceFor([new Date(now - 7 * 864e5).toISOString()], now)).toBe(now - 7 * 864e5)
    expect(helpers.sinceFor([new Date(now - 30 * 864e5).toISOString()], now)).toBe(now - 9 * 864e5)
  })

  it('buildPushes: individual pushes up to four, then one summary', () => {
    const hit = (n: number) => ({ title: `Show ${n}`, body: `Folge ${n}`, tag: `t${n}`, at: n })
    expect(helpers.buildPushes([hit(1), hit(2)])).toHaveLength(2)
    expect(helpers.buildPushes([hit(1), hit(2), hit(3), hit(4)])).toHaveLength(4)
    const digest = helpers.buildPushes([hit(1), hit(2), hit(3), hit(4), hit(5), hit(6)])
    expect(digest).toHaveLength(1)
    expect(digest[0].tag).toBe('digest')
    expect(digest[0].body).toBe('6 Neuerscheinungen: Show 6, Show 5, Show 4 und 3 weitere')
  })

  it('chapterEntries merges languages and drops old re-uploads', () => {
    const feed = [
      { attributes: { chapter: '1195', publishAt: '2026-10-11T15:11:00+00:00' } },
      { attributes: { chapter: '1195', publishAt: '2026-10-11T15:10:00+00:00' } },
      { attributes: { chapter: '4', publishAt: '2026-10-12T10:00:00+00:00' } },
    ]
    const e = helpers.chapterEntries(feed)
    expect(e).toHaveLength(1)
    expect(e[0].number).toBe(1195)
  })
})

describe('notify-airing handler', () => {
  it('rejects a wrong secret', async () => {
    expect((await call('nope')).status).toBe(403)
  })

  it('stays silent at night and leaves the cursor alone', async () => {
    vi.setSystemTime(new Date('2026-10-13T22:30:00Z')) // 00:30 Berlin
    fake.items.push(item({}))
    stubNetwork({})
    const body = await (await call()).json()
    expect(body).toMatchObject({ ok: true, sent: 0, quiet: true })
    expect(fake.updates).toHaveLength(0)
  })

  it('TMDB: notifies for an episode released today that the user has not seen', async () => {
    fake.items.push(item({ current_position: 3 }))
    stubNetwork({
      tmdb: {
        '1': { last_episode_to_air: { air_date: '2026-10-13', season_number: 1, episode_number: 5, name: 'Titel' } },
      },
    })
    const body = await (await call()).json()
    expect(body.sent).toBe(1)
    expect(push.sent[0].payload.title).toBe('Show')
    expect(push.sent[0].payload.body).toContain('S1 E5 – Titel ist da.')
    expect(push.sent[0].payload.body).toContain('2 offen') // 5 vs position 3
  })

  it('TMDB: no notification when the episode is already watched or too old', async () => {
    fake.items.push(item({ current_position: 5 }))
    stubNetwork({
      tmdb: { '1': { last_episode_to_air: { air_date: '2026-10-13', season_number: 1, episode_number: 5 } } },
    })
    expect((await (await call()).json()).sent).toBe(0)

    push.reset()
    fake.items[0] = item({ current_position: 0 })
    stubNetwork({
      tmdb: { '1': { last_episode_to_air: { air_date: '2026-09-01', season_number: 1, episode_number: 5 } } },
    })
    expect((await (await call()).json()).sent).toBe(0)
  })

  it('anime: notifies with the exact episode, only for what aired since the cursor', async () => {
    fake.items.push(item({ id: 'a1', kind: 'anime', source: 'anilist', source_id: '966', current_position: 1355, metadata: {} }))
    const sec = Math.floor(Date.parse(NOON) / 1000)
    stubNetwork({
      anilist: [
        { mediaId: 966, episode: 1356, airingAt: sec - 3 * 3600 },
        { mediaId: 966, episode: 1357, airingAt: sec - 1800 },
      ],
    })
    const body = await (await call()).json()
    expect(body.sent).toBe(1)
    expect(push.sent[0].payload.body).toBe('Folge 1357 ist da. · 2 offen')
  })

  it('manga: notifies for the newest chapter ahead of the reader', async () => {
    fake.items.push(
      item({ id: 'm1', kind: 'manga', source: 'anilist', source_id: '30013', current_position: 1194, metadata: { mangadexId: 'md-1' } }),
    )
    stubNetwork({
      mangadex: {
        'md-1': [
          { attributes: { chapter: '1195', publishAt: '2026-10-13T09:00:00+00:00' } },
          { attributes: { chapter: '1195', publishAt: '2026-10-13T09:05:00+00:00' } },
          { attributes: { chapter: '1194', publishAt: '2026-09-27T15:00:00+00:00' } },
        ],
      },
    })
    const body = await (await call()).json()
    expect(body.sent).toBe(1)
    expect(push.sent[0].payload.body).toBe('Kapitel 1195 ist erschienen.')
    expect(push.sent[0].payload.tag).toBe('ch-m1')
  })

  it('does not notify the same release twice: the cursor advances after a run', async () => {
    fake.items.push(item({ id: 'a1', kind: 'anime', source: 'anilist', source_id: '966', current_position: 1356, metadata: {} }))
    const sec = Math.floor(Date.parse(NOON) / 1000)
    const sched = [{ mediaId: 966, episode: 1357, airingAt: sec - 600 }]

    stubNetwork({ anilist: sched })
    expect((await (await call()).json()).sent).toBe(1)
    expect(fake.updates).toHaveLength(1)
    const cursor = fake.updates[0].payload.last_notified_at as string
    expect(cursor).toBe(new Date(NOON).toISOString())

    // an hour later the same episode is older than the stored cursor
    push.reset()
    fake.subs[0].last_notified_at = cursor
    vi.setSystemTime(new Date('2026-10-13T13:00:00Z'))
    stubNetwork({ anilist: sched.filter((s) => s.airingAt * 1000 > Date.parse(cursor)) })
    expect((await (await call()).json()).sent).toBe(0)
  })

  it('days the cron missed are not lost — and a pile-up becomes one summary push', async () => {
    // nothing ran for six days: the cursor is six days old, releases from days 1–5 are due
    fake.subs[0].last_notified_at = new Date(Date.parse(NOON) - 6 * 864e5).toISOString()
    const sec = Math.floor(Date.parse(NOON) / 1000)
    const ids = [101, 102, 103, 104, 105]
    ids.forEach((id) =>
      fake.items.push(
        item({ id: `a${id}`, title: `Anime ${id}`, kind: 'anime', source: 'anilist', source_id: String(id), current_position: 4, metadata: {} }),
      ),
    )
    stubNetwork({
      anilist: ids.map((id, n) => ({ mediaId: id, episode: 5, airingAt: sec - (n + 1) * 86400 })),
    })
    const body = await (await call()).json()
    expect(body.sent).toBe(1) // five releases → one push
    expect(push.sent[0].payload.tag).toBe('digest')
    expect(push.sent[0].payload.body).toContain('5 Neuerscheinungen')
  })

  it('removes subscriptions the push service reports as gone', async () => {
    fake.items.push(item({ current_position: 0 }))
    stubNetwork({
      tmdb: { '1': { last_episode_to_air: { air_date: '2026-10-13', season_number: 1, episode_number: 1 } } },
    })
    push.failWith = { statusCode: 410 }
    await call()
    expect(fake.deleted).toContain('https://push/1')
  })

  it('a failing provider does not take the others down', async () => {
    fake.items.push(item({ id: 'a1', kind: 'anime', source: 'anilist', source_id: '966', current_position: 1, metadata: {} }))
    fake.items.push(item({ id: 'm1', kind: 'manga', source: 'anilist', source_id: '9', current_position: 1, metadata: { mangadexId: 'md-1' } }))
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (String(url).includes('anilist')) throw new Error('boom')
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: [{ attributes: { chapter: '5', publishAt: '2026-10-13T10:00:00+00:00' } }] }),
        }
      }),
    )
    const body = await (await call()).json()
    expect(body.sent).toBe(1) // the manga one still went out
    expect(push.sent[0].payload.body).toContain('Kapitel 5')
  })
})

describe('notify-airing with several users', () => {
  it('still finds a release behind the first 1000 titles', async () => {
    const filler = Array.from({ length: 1100 }, (_, i) =>
      item({ id: 'f' + i, kind: 'anime', source: 'manual', source_id: null }),
    )
    fake.items = [...filler, item({ id: 'last', title: 'Hinten' })]
    stubNetwork({
      tmdb: { '1': { last_episode_to_air: { air_date: '2026-10-13', season_number: 1, episode_number: 2 } } },
    })
    await call()
    expect(push.sent).toHaveLength(1)
  })
})

describe('notify-airing: one user’s odd data never costs another their pushes', () => {
  const mine = () => item({ id: 'mine', title: 'Meine Serie' })
  const tvToday = {
    '1': { last_episode_to_air: { air_date: '2026-10-13', season_number: 1, episode_number: 2 } },
  }

  beforeEach(() => {
    fake.subs.push({ user_id: 'u2', endpoint: 'https://push/2', p256dh: 'p', auth: 'a', last_notified_at: null })
  })

  const minePushed = () => push.sent.filter((p) => p.endpoint === 'https://push/1')

  it('survives metadata of the wrong shape', async () => {
    fake.items = [
      item({ id: 'bad', user_id: 'u2', metadata: { seasons: { length: 3 } } }),
      mine(),
    ]
    stubNetwork({ tmdb: tvToday })
    expect((await call()).status).toBe(200)
    expect(minePushed()).toHaveLength(1)
  })

  it('never puts a crafted id into a provider URL or the shared anime query', async () => {
    fake.items = [
      item({ id: 'a', user_id: 'u2', kind: 'anime', source: 'anilist', source_id: 'kaputt' }),
      item({ id: 'b', user_id: 'u2', source_id: 'tv:1/../../account' }),
      item({ id: 'c', user_id: 'u2', kind: 'manga', source: 'anilist', source_id: '5', metadata: { mangadexId: '../../x?' } }),
      item({ id: 'ok', title: 'Mein Anime', kind: 'anime', source: 'anilist', source_id: '21', current_position: 3 }),
    ]
    stubNetwork({ anilist: [{ mediaId: 21, episode: 4, airingAt: Date.parse('2026-10-13T08:00:00Z') / 1000 }] })
    await call()
    const calls = vi.mocked(fetch).mock.calls
    expect(calls.some(([u]) => String(u).includes('..'))).toBe(false)
    const query = calls.find(([u]) => String(u).includes('anilist'))!
    expect(JSON.parse(String((query[1] as { body: string }).body)).variables.ids).toEqual([21])
    expect(minePushed()).toHaveLength(1)
  })
})

describe('notify-airing: each user gets their own language', () => {
  it('sends German and English side by side, including the episode name', async () => {
    fake.subs.push({ user_id: 'u2', endpoint: 'https://push/2', p256dh: 'p', auth: 'a', last_notified_at: null })
    fake.users.u2 = { created_at: '2026-12-06T00:00:00Z' } // new account → English
    fake.items = [item({ id: 'g' }), item({ id: 'e', user_id: 'u2' })]
    stubNetwork({
      tmdb: { '1': { last_episode_to_air: { air_date: '2026-10-13', season_number: 1, episode_number: 3 } } },
    })
    await call()
    const body = (endpoint: string) => push.sent.find((p) => p.endpoint === endpoint)!.payload.body
    expect(body('https://push/1')).toBe('S1 E3 ist da. · 3 offen')
    expect(body('https://push/2')).toBe('S1 E3 is out. · 3 to catch up')
    const urls = vi.mocked(fetch).mock.calls.map(([u]) => String(u))
    expect(urls.some((u) => u.includes('language=de-DE'))).toBe(true)
    expect(urls.some((u) => u.includes('language=en-US'))).toBe(true)
  })

  it('a saved choice beats the account age, and the summary is translated', async () => {
    fake.users.u1 = { user_metadata: { lang: 'en' }, created_at: '2026-08-01T00:00:00Z' }
    const hit = (n: number) => ({ title: `Show ${n}`, body: '', tag: `t${n}`, at: n })
    const digest = helpers.buildPushes([1, 2, 3, 4, 5].map(hit), 'en')
    expect(digest[0].body).toBe('5 new releases: Show 5, Show 4, Show 3 and 2 more')
    fake.items = [item({ id: 'g' })]
    stubNetwork({
      tmdb: { '1': { last_episode_to_air: { air_date: '2026-10-13', season_number: 1, episode_number: 1 } } },
    })
    await call()
    expect(push.sent[0].payload.body).toBe('S1 E1 is out.')
  })
})
