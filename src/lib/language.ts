/**
 * Which language an account uses. The choice lives in the account
 * (`user_metadata.lang`) so it follows the user across devices and is known to
 * the push notification job.
 */
import type { User } from '@supabase/supabase-js'
import { db } from './db'
import { DEFAULT_LANG, getLang, isLang, storeLang, type Lang } from './i18n'
import { hasSupabaseConfig, supabase } from './supabase'

/**
 * Accounts that existed before the app spoke English keep German until they
 * choose otherwise; everybody newer starts in English.
 * (Mirrored in supabase/functions/notify-airing.)
 */
export const GERMAN_ACCOUNTS_BEFORE = '2026-12-01T00:00:00Z'

/** an explicit choice that has not reached the account yet */
const PENDING_KEY = 'medialog:lang-pending'

export function resolveLanguage(input: {
  pending: unknown
  saved: unknown
  createdAt: string | undefined
}): { lang: Lang; save: boolean } {
  // `saved` may be a stale cached copy, so an unsynced choice is always written
  if (isLang(input.pending)) return { lang: input.pending, save: true }
  if (isLang(input.saved)) return { lang: input.saved, save: false }
  const created = Date.parse(input.createdAt ?? '')
  const old = Number.isFinite(created) && created < Date.parse(GERMAN_ACCOUNTS_BEFORE)
  return { lang: old ? 'de' : DEFAULT_LANG, save: true }
}

function readPending(): string | null {
  try {
    return localStorage.getItem(PENDING_KEY)
  } catch {
    return null
  }
}

function writePending(lang: Lang | null): void {
  try {
    if (lang) localStorage.setItem(PENDING_KEY, lang)
    else localStorage.removeItem(PENDING_KEY)
  } catch {
    /* ignore */
  }
}

async function saveToAccount(lang: Lang): Promise<void> {
  const { error } = await supabase.auth.updateUser({ data: { lang } })
  if (!error) writePending(null)
}

/** Switch the running app: titles and texts from TMDB are refetched too. */
async function apply(lang: Lang): Promise<void> {
  if (lang === getLang()) return
  // without storage a reload would just come back in the old language
  if (!storeLang(lang)) return
  await db.shows.clear().catch(() => {})
  location.reload()
}

/** The user picked a language (profile or login screen). */
export async function chooseLanguage(lang: Lang, signedIn: boolean): Promise<void> {
  writePending(lang)
  if (signedIn && hasSupabaseConfig) {
    await Promise.race([
      saveToAccount(lang).catch(() => {}),
      new Promise((r) => setTimeout(r, 3000)),
    ])
  }
  if (!hasSupabaseConfig) writePending(null)
  await apply(lang)
}

/** After sign-in: take over the account's language (or record one for it). */
export async function adoptAccountLanguage(user: User): Promise<void> {
  const pending = readPending()
  let account = user
  let reachable = true
  if (!isLang(pending) && !isLang(user.user_metadata?.lang)) {
    // the cached session may be older than a choice made on another device
    const { data, error } = await supabase.auth.getUser()
    if (error || !data.user) reachable = false
    else account = data.user
  }
  const { lang, save } = resolveLanguage({
    pending,
    saved: account.user_metadata?.lang,
    createdAt: account.created_at,
  })
  // never record a default we could not check against the server
  if (save && reachable) await saveToAccount(lang).catch(() => {})
  else writePending(null)
  await apply(lang)
}
