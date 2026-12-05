/**
 * Two languages, side by side: every user-facing text is written as
 * `tr('Deutsch', 'English')`. The language is fixed while the app runs —
 * switching stores the choice and reloads (see language.ts), so module-level
 * label tables are fine.
 *
 * `i18n.test.ts` fails when a text slips in without both languages.
 */
export type Lang = 'en' | 'de'

export const DEFAULT_LANG: Lang = 'en'
const KEY = 'medialog:lang'

export const isLang = (v: unknown): v is Lang => v === 'en' || v === 'de'

/** null outside a browser (tests), and a throw when storage is blocked */
const storage = (): Storage | null => (typeof window === 'undefined' ? null : window.localStorage)

function stored(): Lang {
  try {
    const v = storage()?.getItem(KEY)
    if (isLang(v)) return v
  } catch {
    /* storage blocked */
  }
  return DEFAULT_LANG
}

let current: Lang = stored()

export const getLang = (): Lang => current

export const tr = (de: string, en: string): string => (current === 'de' ? de : en)

/** BCP 47 tag for date and time formatting. */
export const locale = (): string => (current === 'de' ? 'de-DE' : 'en-GB')

/** Remember a language. Returns false when the browser refuses to store it. */
export function storeLang(lang: Lang): boolean {
  current = lang
  try {
    const s = storage()
    s?.setItem(KEY, lang)
    return s?.getItem(KEY) === lang
  } catch {
    return false
  }
}
