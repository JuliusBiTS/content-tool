/**
 * Trailer, cast and scene pictures of a TMDB title. A derived cache (never
 * synced), fetched when a detail page is opened.
 */
import { db } from './db'
import { getLang, type Lang } from './i18n'
import { callTmdb, tmdbPoster } from './tmdb'
import type { CastMember, ExtrasCache, Item } from './types'

export const EXTRAS_FRESH_MS = 7 * 864e5
const MAX_CAST = 16
const MAX_SCENES = 6
const VIDEO_KEY = /^[A-Za-z0-9_-]{6,20}$/
const IMAGE_PATH = /^\/[A-Za-z0-9_-]+\.(jpg|png|webp)$/

interface RawVideo {
  site?: string
  type?: string
  key?: string
  name?: string
  official?: boolean
  iso_639_1?: string | null
  published_at?: string
}
interface RawPerson {
  id?: number
  name?: string
  character?: string
  roles?: { character?: string }[]
  profile_path?: string | null
}
export interface RawExtras {
  _language?: string
  videos?: { results?: RawVideo[] }
  credits?: { cast?: RawPerson[] }
  aggregate_credits?: { cast?: RawPerson[] }
  images?: { backdrops?: { file_path?: string; iso_639_1?: string | null; vote_average?: number; width?: number }[] }
}

const image = (path: string | null | undefined, size: string) =>
  path && IMAGE_PATH.test(path) ? tmdbPoster(path, size) : null

/** The best YouTube trailer: a trailer before a teaser, our language, official, newest. */
export function pickTrailer(videos: RawVideo[], lang: Lang): { key: string; name: string } | null {
  const score = (v: RawVideo) =>
    (v.type === 'Trailer' ? 8 : 0) + (v.iso_639_1 === lang ? 4 : v.iso_639_1 === 'en' ? 2 : 0) + (v.official ? 1 : 0)
  const best = videos
    .filter((v) => v.site === 'YouTube' && (v.type === 'Trailer' || v.type === 'Teaser') && VIDEO_KEY.test(v.key ?? ''))
    .sort((a, b) => score(b) - score(a) || (b.published_at ?? '').localeCompare(a.published_at ?? ''))[0]
  return best ? { key: best.key!, name: best.name ?? 'Trailer' } : null
}

export function parseExtras(raw: RawExtras, lang: Lang): Pick<ExtrasCache, 'trailer' | 'cast' | 'scenes'> {
  const people = raw.aggregate_credits?.cast ?? raw.credits?.cast ?? []
  const cast: CastMember[] = people
    .filter((p) => p.id != null && p.name)
    .slice(0, MAX_CAST)
    .map((p) => ({
      id: p.id!,
      name: p.name!,
      role: p.character || p.roles?.[0]?.character || '',
      photo: image(p.profile_path, 'w185'),
    }))
  const scenes = (raw.images?.backdrops ?? [])
    // pictures without lettering on them, large enough to fill a screen
    .filter((b) => !b.iso_639_1 && (b.width ?? 1280) >= 1280)
    .sort((a, b) => (b.vote_average ?? 0) - (a.vote_average ?? 0))
    .map((b) => image(b.file_path, 'w1280'))
    .filter((u): u is string => !!u)
    .slice(0, MAX_SCENES)
  return { trailer: pickTrailer(raw.videos?.results ?? [], lang), cast, scenes }
}

export const extrasKey = (item: Pick<Item, 'source' | 'source_id'>): string | null =>
  item.source === 'tmdb' && /^(tv|movie):\d+$/.test(item.source_id ?? '') ? `${item.source_id}:${getLang()}` : null

const inflight = new Map<string, Promise<void>>()

/** Fill or renew the cache. Quietly does nothing when it cannot (offline, old server function). */
export function loadExtras(item: Pick<Item, 'source' | 'source_id'>): Promise<void> {
  const key = extrasKey(item)
  if (!key) return Promise.resolve()
  const running = inflight.get(key)
  if (running) return running
  const job = (async () => {
    const cached = await db.extras.get(key)
    if (cached && Date.now() - Date.parse(cached.fetchedAt) < EXTRAS_FRESH_MS) return
    const [type, id] = item.source_id!.split(':')
    try {
      const raw = await callTmdb<RawExtras>({ mode: 'extras', type, id })
      await db.extras.put({ key, fetchedAt: new Date().toISOString(), ...parseExtras(raw, getLang()) })
    } catch (e) {
      console.warn('[extras] unavailable', e)
    }
  })().finally(() => inflight.delete(key))
  inflight.set(key, job)
  return job
}
