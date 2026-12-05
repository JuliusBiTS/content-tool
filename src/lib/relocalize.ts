/**
 * Titles, posters, descriptions and season names are stored on the item in the
 * language that was active when they were fetched (`metadata.lang`, missing =
 * German, from before the app spoke English). After a language change this
 * brings the library over — in either direction.
 */
import { db } from './db'
import { getLang, tr, type Lang } from './i18n'
import { mapWithConcurrency } from './import/pool'
import { adoptAccountLanguage } from './language'
import { patchItemFresh } from './repo'
import { hasSupabaseConfig, supabase } from './supabase'
import { callTmdb, pickLogo, responseLang, tmdbPoster, type TmdbLocalized } from './tmdb'
import type { Item } from './types'

export const textLang = (item: Pick<Item, 'metadata'>): Lang => item.metadata.lang ?? 'de'

const isTmdb = (i: Item) => i.source === 'tmdb' && /^(tv|movie):\d+$/.test(i.source_id ?? '')

/** the one season name we invent ourselves (AniList has none) */
const GENERIC_SEASON = /^(?:Staffel|Season) (\d+)$/
const genericName = (n: string) => tr(`Staffel ${n}`, `Season ${n}`)

const hasForeignSeasonName = (i: Item) =>
  i.source !== 'tmdb' &&
  (i.metadata.seasons ?? []).some((s) => {
    const m = GENERIC_SEASON.exec(s.name)
    return !!m && s.name !== genericName(m[1])
  })

export const needsRelocalize = (i: Item): boolean =>
  !i.deleted_at && ((isTmdb(i) && textLang(i) !== getLang()) || hasForeignSeasonName(i))

export function renameSeasons(item: Item): Partial<Item> {
  const seasons = (item.metadata.seasons ?? []).map((s) => {
    const m = GENERIC_SEASON.exec(s.name)
    return m ? { ...s, name: genericName(m[1]) } : s
  })
  return { metadata: { ...item.metadata, seasons } }
}

/** What changes on an item when its TMDB texts arrive in another language. */
export function localizedPatch(item: Item, data: TmdbLocalized, lang: Lang): Partial<Item> {
  const title = data.name || data.title || item.title
  const names = new Map((data.seasons ?? []).map((s) => [s.season_number, s.name]))
  const meta = { ...item.metadata, lang }

  // a description in the old language beats none at all …
  if (data.overview) meta.overview = data.overview
  // … but a slogan or logo in the wrong language is better left out
  if (data.tagline) meta.tagline = data.tagline
  else delete meta.tagline
  if (data.images) {
    const logo = pickLogo(data.images.logos)
    if (logo) meta.logo_url = logo
    else delete meta.logo_url
  }
  if (data.genres?.length) meta.genres = data.genres.map((g) => g.name)
  if (meta.seasons?.length) {
    // names only: sizes are kept in step by the show refresh
    meta.seasons = meta.seasons.map((s) => ({
      ...s,
      name: names.get(s.number) || (GENERIC_SEASON.test(s.name) ? genericName(String(s.number)) : s.name),
    }))
  }

  return {
    title,
    sort_title: title.toLowerCase().replace(/^(the|a|an|der|die|das) /i, ''),
    poster_url: tmdbPoster(data.poster_path ?? null) ?? item.poster_url,
    metadata: meta,
  }
}

/** true when this device is behind the account's language (it switches then) */
async function deviceIsBehind(): Promise<boolean> {
  if (!hasSupabaseConfig) return false
  const { data } = await supabase.auth.getUser()
  const chosen = data.user?.user_metadata?.lang
  if (!data.user || !chosen || chosen === getLang()) return false
  await adoptAccountLanguage(data.user)
  return true
}

let running: Promise<number> | null = null

/** Bring every stored text into the active language. Returns how many items changed. */
export function relocalizeLibrary(): Promise<number> {
  running ??= run().finally(() => {
    running = null
  })
  return running
}

async function run(): Promise<number> {
  const pending = (await db.items.toArray()).filter(needsRelocalize)
  if (!pending.length) return 0
  // a device that missed a language change must not translate everything back
  if (await deviceIsBehind()) return 0

  const lang = getLang()
  let changed = 0
  let unsupported = false

  await mapWithConcurrency(pending, 3, async (item) => {
    try {
      if (!isTmdb(item)) {
        await patchItemFresh(item.id, (cur) => (needsRelocalize(cur) ? renameSeasons(cur) : null))
        changed++
        return
      }
      if (unsupported) return
      const [type, id] = item.source_id!.split(':')
      const data = await callTmdb<TmdbLocalized>(
        type === 'tv' ? { mode: 'show', id } : { mode: 'detail', type, id },
      )
      // an outdated server function ignores the language: leave the item alone
      if (responseLang(data) !== lang) {
        unsupported = true
        return
      }
      await patchItemFresh(item.id, (cur) => (needsRelocalize(cur) ? localizedPatch(cur, data, lang) : null))
      changed++
    } catch (e) {
      console.warn('[relocalize] failed', item.title, e)
    }
  })
  return changed
}
