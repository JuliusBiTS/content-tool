/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

/** A TMDB proxy that answers in whatever language it is asked for. */
const proxy = vi.hoisted(() => ({
  /** false = an outdated function that ignores `lang` and never says what it sent */
  speaksLanguages: true,
  calls: [] as Record<string, unknown>[],
  accountLang: undefined as string | undefined,
}))

vi.mock('./supabase', () => ({
  hasSupabaseConfig: true,
  supabase: {
    auth: {
      getUser: async () => ({ data: { user: { id: 'u', created_at: '', user_metadata: { lang: proxy.accountLang } } } }),
      getSession: async () => ({ data: { session: null } }),
      updateUser: async () => ({ error: null }),
    },
    functions: {
      invoke: async (_name: string, { body }: { body: Record<string, unknown> }) => {
        proxy.calls.push(body)
        const en = proxy.speaksLanguages && body.lang === 'en'
        const t = (de: string, e: string) => (en ? e : de)
        const marker = proxy.speaksLanguages ? { _language: en ? 'en-US' : 'de-DE' } : {}
        if (body.mode === 'season') {
          return {
            data: { episodes: [{ season_number: 1, episode_number: 1, name: t('Ein pochendes Herz', 'A Beating Heart'), overview: '', air_date: '2025-07-11' }] },
            error: null,
          }
        }
        if (body.mode === 'show') {
          return {
            data: {
              ...marker,
              name: t('Dexter: Wiedererwachen', 'Dexter: Resurrection'),
              overview: t('Dexter erwacht.', 'Dexter wakes up.'),
              tagline: t('Zurück.', 'Back.'),
              poster_path: t('/de.jpg', '/en.jpg'),
              genres: [{ name: t('Krimi', 'Crime') }],
              status: 'Returning Series',
              in_production: true,
              backdrop_path: null,
              next_episode_to_air: null,
              last_episode_to_air: null,
              seasons: [{ season_number: 1, name: t('Staffel 1', 'Season 1'), episode_count: 1 }],
              images: { logos: [{ file_path: '/logo-de.png', iso_639_1: 'de' }, { file_path: '/logo-en.png', iso_639_1: 'en' }] },
            },
            error: null,
          }
        }
        return {
          data: { ...marker, title: t('Ankunft', 'Arrival'), overview: t('Aliens.', 'Aliens land.'), tagline: '', poster_path: '/m.jpg', genres: [] },
          error: null,
        }
      },
    },
  },
}))

const { db } = await import('./db')
const { storeLang } = await import('./i18n')
const { needsRelocalize, relocalizeLibrary } = await import('./relocalize')
const { getShow } = await import('./shows')
import type { Item } from './types'

const base = (over: Partial<Item>): Item => ({
  id: 'x',
  user_id: 'u',
  kind: 'series',
  title: 'Dexter: Wiedererwachen',
  sort_title: 'dexter: wiedererwachen',
  poster_url: 'https://image.tmdb.org/t/p/w342/de.jpg',
  backdrop_url: null,
  source: 'tmdb',
  source_id: 'tv:9',
  status: 'watching',
  rating: 8,
  current_position: 1,
  total_units: 1,
  metadata: {
    overview: 'Dexter erwacht.',
    tagline: 'Zurück.',
    logo_url: 'https://image.tmdb.org/t/p/w500/logo-de.png',
    genres: ['Krimi'],
    seasons: [{ number: 1, name: 'Staffel 1', episodeCount: 1 }],
  },
  started_at: null,
  finished_at: null,
  created_at: '2026-09-01T10:00:00Z',
  updated_at: '2026-09-01T10:00:00Z',
  deleted_at: null,
  ...over,
})

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  proxy.speaksLanguages = true
  proxy.calls = []
  proxy.accountLang = undefined
  storeLang('en')
})
afterAll(() => void storeLang('de'))

describe('switching the language brings the library along', () => {
  it('translates title, poster, logo, slogan, description, genres and season names', async () => {
    await db.items.add(base({}))
    expect(await relocalizeLibrary()).toBe(1)
    const i = (await db.items.get('x'))!
    expect(i.title).toBe('Dexter: Resurrection')
    expect(i.poster_url).toContain('/en.jpg')
    expect(i.metadata).toMatchObject({
      lang: 'en',
      overview: 'Dexter wakes up.',
      tagline: 'Back.',
      genres: ['Crime'],
      seasons: [{ number: 1, name: 'Season 1', episodeCount: 1 }],
    })
    expect(i.metadata.logo_url).toContain('logo-en.png')
    // the user's own data is untouched
    expect(i).toMatchObject({ rating: 8, current_position: 1, status: 'watching' })
    // and the change is queued for the other devices
    expect(await db.outbox.count()).toBeGreaterThan(0)
  })

  it('handles movies, and drops a slogan that has no translation', async () => {
    await db.items.add(base({ kind: 'movie', source_id: 'movie:1', metadata: { tagline: 'Warum?' } }))
    await relocalizeLibrary()
    const i = (await db.items.get('x'))!
    expect(i.title).toBe('Arrival')
    expect(i.metadata.tagline).toBeUndefined()
  })

  it('goes back to German just as well', async () => {
    await db.items.add(base({}))
    await relocalizeLibrary()
    storeLang('de')
    await relocalizeLibrary()
    expect((await db.items.get('x'))!.title).toBe('Dexter: Wiedererwachen')
  })

  it('does nothing — and asks for nothing — when everything already matches', async () => {
    storeLang('de')
    await db.items.add(base({})) // unmarked items are German
    expect(await relocalizeLibrary()).toBe(0)
    expect(proxy.calls).toEqual([])
  })

  it('leaves items alone while the server function is outdated, and catches up later', async () => {
    await db.items.add(base({}))
    proxy.speaksLanguages = false
    expect(await relocalizeLibrary()).toBe(0)
    expect((await db.items.get('x'))!.metadata.lang).toBeUndefined()
    proxy.speaksLanguages = true
    expect(await relocalizeLibrary()).toBe(1)
  })

  it('renames the season we invented for AniList titles', async () => {
    const anime = base({ kind: 'anime', source: 'anilist', source_id: '5', metadata: { seasons: [{ number: 1, name: 'Staffel 1', episodeCount: 12 }] } })
    await db.items.add(anime)
    await relocalizeLibrary()
    expect((await db.items.get('x'))!.metadata.seasons![0].name).toBe('Season 1')
    expect(needsRelocalize((await db.items.get('x'))!)).toBe(false)
  })

  it('a device that missed the switch does not translate everything back', async () => {
    storeLang('de') // this device still believes German
    proxy.accountLang = 'en'
    await db.items.add(base({ metadata: { lang: 'en' } }))
    expect(await relocalizeLibrary()).toBe(0)
    expect(proxy.calls).toEqual([])
  })
})

describe('episode lists follow the language', () => {
  it('asks in the app language and replaces a cache in the other one', async () => {
    await db.shows.put({
      tmdbId: 9, status: null, inProduction: true, backdrop: null, logo: null, tagline: null, nextAir: null,
      seasons: [{ number: 1, name: 'Staffel 1', episodeCount: 1 }],
      episodes: [{ season: 1, number: 1, name: 'Ein pochendes Herz', overview: '', airDate: '2025-07-11', runtime: null, still: null }],
      full: true,
      fetchedAt: new Date().toISOString(), // brand new, but German
    })
    const show = await getShow(base({ metadata: { lang: 'en', seasons: [{ number: 1, name: 'Season 1', episodeCount: 1 }] } }))
    expect(proxy.calls.length).toBeGreaterThan(0)
    expect(proxy.calls.every((c) => c.lang === 'en')).toBe(true)
    expect(show!.episodes.map((e) => e.name)).toEqual(['A Beating Heart'])
  })

  it('there is only one way to call the proxy, so the language cannot be forgotten again', () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [join(dir, e.name)] : [],
      )
    const callers = walk(resolve('src')).filter((f) => readFileSync(f, 'utf8').includes("'tmdb-search'"))
    expect(callers.map((f) => f.replaceAll('\\', '/').split('/src/')[1])).toEqual(['lib/tmdb.ts'])
  })
})
