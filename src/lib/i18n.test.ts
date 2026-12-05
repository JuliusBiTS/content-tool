/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import ts from 'typescript'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { storeLang, tr } from './i18n'
import { GERMAN_ACCOUNTS_BEFORE, resolveLanguage } from './language'

afterEach(() => {
  storeLang('de')
  vi.resetModules()
})

describe('language', () => {
  it('tr picks the active language', () => {
    storeLang('en')
    expect(tr('Hallo', 'Hello')).toBe('Hello')
    storeLang('de')
    expect(tr('Hallo', 'Hello')).toBe('Hallo')
  })

  it('new accounts start in English', () => {
    expect(resolveLanguage({ pending: null, saved: undefined, createdAt: '2026-12-06T10:00:00Z' })).toEqual({
      lang: 'en',
      save: true,
    })
    expect(resolveLanguage({ pending: null, saved: undefined, createdAt: undefined }).lang).toBe('en')
  })

  it('accounts from before the English version keep German', () => {
    expect(resolveLanguage({ pending: null, saved: undefined, createdAt: '2026-08-27T10:00:00Z' }).lang).toBe('de')
  })

  it('the account’s saved choice wins, an unsynced explicit choice wins over that', () => {
    const old = '2026-08-27T10:00:00Z'
    expect(resolveLanguage({ pending: null, saved: 'en', createdAt: old })).toEqual({ lang: 'en', save: false })
    expect(resolveLanguage({ pending: 'de', saved: 'en', createdAt: old })).toEqual({ lang: 'de', save: true })
    expect(resolveLanguage({ pending: 'xx', saved: 'fr', createdAt: old }).lang).toBe('de')
  })

  it('the notification job uses the same cut-off', () => {
    const job = readFileSync(resolve('supabase/functions/notify-airing/index.ts'), 'utf8')
    expect(job).toContain(`const GERMAN_ACCOUNTS_BEFORE = '${GERMAN_ACCOUNTS_BEFORE}'`)
  })

  it('label tables come out in English when the app starts in English', async () => {
    vi.resetModules()
    const i18n = await import('./i18n')
    i18n.storeLang('en')
    const { KIND_LABEL } = await import('./kinds')
    const { SORT_OPTIONS } = await import('./sorting')
    const { positionLabel } = await import('./progress')
    expect(KIND_LABEL.movie).toBe('Movie')
    expect(SORT_OPTIONS.map((o) => o.label)).toContain('Recently finished')
    expect(positionLabel({ kind: 'manga', current_position: 0, metadata: {} } as never)).toBe('Not started yet')
    i18n.storeLang('de')
  })
})

// ------------------------------------------------------------ completeness ---

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name)
    if (e.isDirectory()) return e.name === 'test' ? [] : sources(p)
    return /\.(ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : []
  })
}

/** names, file names and words that are the same in both languages */
const NEUTRAL = [
  'CONTENT_INTERACTION/ViewingActivity.csv',
  'NetflixViewingHistory.csv',
  'Export Your Data',
  'Import Export',
  'Settings',
  'MediaLog',
  'Netflix',
  'Watchlist',
  'Status',
  'Streak',
  'Trailer',
  '.csv',
  '.zip',
]

const wordsLeft = (text: string) =>
  /[A-Za-zÄÖÜäöü]{2,}/.test(
    NEUTRAL.reduce((t, n) => t.replaceAll(n, ' '), text.split(/\s+/).join(' ')),
  )

const GERMAN =
  /[ÄÖÜäöüß„]|\b(und|oder|nicht|noch|kein|keine|der|die|das|ist|sind|mit|für|dein|deine|Folge|Folgen|Seite|Staffel|Heute|Gestern|Alle|Fertig|Abbrechen|Speichern|Suche|Profil|Verlauf|Konto|Weiter|Zurück|Fehler|Titel|Filme|Serien|Seiten|Buch|Bücher|Gesehen|Geplant|Pausiert|Aktiv|Tage|Tagen|Teilen|Entfernen|Datum|Eintrag|Neu|Los)\b/

/** Files where German words are data, not interface text. */
const DATA_FILES = ['import/netflix.ts', 'import/text.ts', 'i18n.ts']

function untranslated(file: string): string[] {
  const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
  const found: string[] = []
  const report = (n: ts.Node, text: string) => {
    const line = sf.getLineAndCharacterOfPosition(n.getStart()).line + 1
    found.push(`${file}:${line}  ${text.replace(/\s+/g, ' ').trim().slice(0, 80)}`)
  }
  const visit = (n: ts.Node) => {
    // anything handed to tr(de, en) is translated by construction
    if (ts.isCallExpression(n) && ['tr', 'say'].includes(n.expression.getText(sf))) return
    if (ts.isImportDeclaration(n)) return
    if (ts.isCallExpression(n) && n.expression.getText(sf).startsWith('console.')) return

    if (ts.isJsxText(n)) {
      const text = n.text.replace(/&[a-z]+;/g, ' ').trim()
      if (wordsLeft(text)) report(n, text)
    } else if (ts.isJsxAttribute(n)) {
      const name = n.name.getText(sf)
      const v = n.initializer
      if (['placeholder', 'aria-label', 'title', 'alt', 'label', 'sub'].includes(name) && v && ts.isStringLiteral(v)) {
        if (wordsLeft(v.text) && v.text !== 'Language / Sprache') report(n, v.text)
        return
      }
      if (name === 'className') return
    } else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      if (GERMAN.test(n.text) && n.text !== 'Deutsch' && n.text !== 'Language / Sprache') report(n, n.text)
    } else if (ts.isTemplateExpression(n)) {
      const fixed = [n.head.text, ...n.templateSpans.map((s) => s.literal.text)].join(' ')
      if (GERMAN.test(fixed)) report(n, n.getText(sf))
    }
    ts.forEachChild(n, visit)
  }
  visit(sf)
  return found
}

describe('every interface text exists in both languages', () => {
  it('no text in src/ bypasses tr()', () => {
    const files = sources(resolve('src')).filter(
      (f) => !DATA_FILES.some((d) => f.replaceAll('\\', '/').endsWith(d)),
    )
    expect(files.length).toBeGreaterThan(40)
    expect(files.flatMap(untranslated)).toEqual([])
  })

  it('every tr() call has two non-empty texts', () => {
    const bad: string[] = []
    for (const file of sources(resolve('src'))) {
      const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
      const visit = (n: ts.Node) => {
        if (ts.isCallExpression(n) && n.expression.getText(sf) === 'tr') {
          const empty = n.arguments.some((a) => ts.isStringLiteral(a) && !a.text.trim())
          const english = n.arguments[1]?.getText(sf) ?? ''
          if (n.arguments.length !== 2 || empty || /[ÄÖÜäöüß„]/.test(english)) bad.push(`${file}: ${n.getText(sf)}`)
        }
        ts.forEachChild(n, visit)
      }
      visit(sf)
    }
    expect(bad).toEqual([])
  })
})
