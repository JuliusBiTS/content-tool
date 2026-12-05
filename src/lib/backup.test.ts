import { beforeEach, describe, expect, it } from 'vitest'
import { applyRestore, buildBackup, parseBackup, planRestore } from './backup'
import { dayToIso } from './dates'
import { db } from './db'
import { buildHistory } from './history'
import { addEntry, createList } from './listRepo'
import { addFromSearch, importProgressHistory, softDelete } from './repo'
import type { SearchResult } from './types'

const result = (title: string, over: Partial<SearchResult> = {}): SearchResult => ({
  source: 'manual', source_id: '', kind: 'movie', title, year: 2000, poster_url: null, overview: null, ...over,
})
const resolved = (total: number | null, seasons?: number[]) => ({
  total_units: total,
  metadata: seasons ? { seasons: seasons.map((n, i) => ({ number: i + 1, name: 's', episodeCount: n })) } : {},
})

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('adding something as finished', () => {
  it('a film with a date: finished that day and counted for that day', async () => {
    const when = dayToIso('2026-11-20', new Date(2026, 11, 6))
    const item = await addFromSearch(result('Heat'), { userId: 'u', status: 'done', finishedAt: when, resolved: resolved(170) })
    expect(item).toMatchObject({ status: 'done', finished_at: when, current_position: 170 })
    const [row] = buildHistory(await db.items.toArray(), await db.events.toArray())
    expect(row).toMatchObject({ kind: 'finish', day: '2026-11-20', estimated: false, undated: false })
    const progress = (await db.events.toArray()).filter((e) => e.kind === 'progress')
    expect(progress.map((e) => [e.to_position, e.occurred_at])).toEqual([[170, when]])
  })

  it('"don’t know" gets no invented date', async () => {
    const item = await addFromSearch(result('Alien'), { userId: 'u', status: 'done', finishedAt: null, resolved: resolved(117) })
    expect(item.finished_at).toBeNull()
    expect(item.metadata.dateUnknown).toBe(true)
    expect(buildHistory([item], [])[0].undated).toBe(true)
  })

  it('a finished series is complete, without putting its whole watch time on one day', async () => {
    const item = await addFromSearch(result('Dark', { kind: 'series' }), { userId: 'u', status: 'done', finishedAt: new Date().toISOString(), resolved: resolved(26, [10, 8, 8]) })
    expect(item.current_position).toBe(26)
    expect((await db.events.toArray()).filter((e) => e.kind === 'progress')).toEqual([])
  })

  it('other statuses are unchanged', async () => {
    const item = await addFromSearch(result('Dune'), { userId: 'u', status: 'planned', resolved: resolved(155) })
    expect(item).toMatchObject({ current_position: 0, finished_at: null })
  })

  it('a picked day never lies in the future', () => {
    const now = new Date(2026, 11, 6, 8, 0)
    expect(Date.parse(dayToIso('2026-12-06', now))).toBe(now.getTime())
    expect(new Date(dayToIso('2026-12-05', now)).getHours()).toBe(12)
  })
})

async function library() {
  const heat = await addFromSearch(result('Heat', { source: 'tmdb', source_id: 'movie:949' }), { userId: 'u', status: 'done', finishedAt: '2026-11-01T11:00:00.000Z', resolved: resolved(170) })
  const own = await addFromSearch(result('Home video'), { userId: 'u', status: 'planned', resolved: resolved(null) })
  const show = await addFromSearch(result('Dark', { kind: 'series' }), { userId: 'u', status: 'watching', resolved: resolved(26, [26]) })
  await importProgressHistory(show, [{ to: 3, at: '2026-10-01T18:00:00.000Z' }], 'watching')
  const list = await createList('u', 'Watch together', 'me')
  await addEntry(list.id, 'u', { kind: 'movie', title: 'Alien', poster_url: null, source: 'manual', source_id: null, year: null })
  return { heat, own, show }
}

const snapshot = async () => ({
  items: (await db.items.toArray()).filter((i) => !i.deleted_at).map((i) => [i.title, i.status, i.current_position, i.finished_at]).sort(),
  events: (await db.events.toArray()).length,
  lists: (await db.lists.toArray()).map((l) => l.name),
  entries: (await db.listEntries.toArray()).map((e) => e.title),
})

describe('backup and restore', () => {
  it('brings a whole library back after it was lost', async () => {
    await library()
    const before = await snapshot()
    const file = JSON.stringify(await buildBackup('u'))
    await Promise.all(db.tables.map((t) => t.clear()))

    const plan = await planRestore(parseBackup(file), 'u')
    await applyRestore(plan, 'me')
    expect(await snapshot()).toEqual(before)
    // fresh timestamps, so other devices download the rows
    expect((await db.items.toArray()).every((i) => Date.now() - Date.parse(i.updated_at) < 60_000)).toBe(true)
    expect((await db.events.toArray()).every((e) => Date.now() - Date.parse(e.created_at) < 60_000)).toBe(true)
    // items are queued before their history
    const ops = await db.outbox.orderBy('created_at').toArray()
    expect(ops.findIndex((o) => o.table === 'events')).toBeGreaterThan(ops.findLastIndex((o) => o.table === 'items'))
  })

  it('only adds what is missing and never overwrites newer data', async () => {
    const { heat, own } = await library()
    const file = JSON.stringify(await buildBackup('u'))
    await db.items.update(heat.id, { rating: 10 }) // changed after the backup
    await softDelete((await db.items.get(own.id))!) // deleted by accident

    const plan = await planRestore(parseBackup(file), 'u')
    expect(plan.items.map((i) => i.title)).toEqual(['Home video'])
    expect(plan.revived).toBe(1)
    expect(plan.kept).toBe(2)
    await applyRestore(plan, 'me')
    expect((await db.items.get(heat.id))!.rating).toBe(10)
    expect((await db.items.get(own.id))!.deleted_at).toBeNull()
  })

  it('moves into another account with new ids, and doing it twice adds nothing', async () => {
    await library()
    const file = JSON.stringify(await buildBackup('u'))
    const oldIds = (await db.items.toArray()).map((i) => i.id)
    await Promise.all(db.tables.map((t) => t.clear()))

    await applyRestore(await planRestore(parseBackup(file), 'other'), 'new me')
    const items = await db.items.toArray()
    expect(items).toHaveLength(3)
    expect(items.every((i) => i.user_id === 'other' && !oldIds.includes(i.id))).toBe(true)
    const ids = new Set(items.map((i) => i.id))
    expect((await db.events.toArray()).every((e) => ids.has(e.item_id) && e.user_id === 'other')).toBe(true)
    expect((await db.listEntries.toArray())[0].added_by).toBe('other')

    const again = await planRestore(parseBackup(file), 'other')
    expect([again.items.length, again.events.length, again.lists.length]).toEqual([0, 0, 0])
  })

  it('reads old (version 1) files and refuses what is not a backup', () => {
    const v1 = JSON.stringify({ version: 1, items: [{ id: 'x', title: 'Old', kind: 'movie', status: 'done' }], events: [] })
    expect(parseBackup(v1).items).toHaveLength(1)
    for (const bad of ['', 'not json', '[]', '{"items":[]}', '{"version":99,"items":[]}']) {
      expect(() => parseBackup(bad), bad).toThrow()
    }
  })

  it('drops rows the server could never accept', () => {
    const file = JSON.stringify({ version: 2, items: [
      { id: 'ok', title: 'A', kind: 'movie', status: 'done', rating: 99, source: 'evil', extra: 1 },
      { id: 'bad', title: 'B', kind: 'podcast', status: 'done' },
      'garbage',
    ] })
    const [item, ...rest] = parseBackup(file).items
    expect(rest).toEqual([])
    expect(item).toMatchObject({ rating: null, source: 'manual' })
    expect(item).not.toHaveProperty('extra')
  })
})
