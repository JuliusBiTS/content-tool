import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ListEntry, SharedList } from './types'

const server = vi.hoisted(() => ({
  tables: { lists: [] as object[], list_members: [] as object[], list_entries: [] as object[] },
  missing: false,
}))

vi.mock('./supabase', () => ({
  hasSupabaseConfig: true,
  supabase: {
    auth: { getSession: async () => ({ data: { session: null } }) },
    from: (table: keyof typeof server.tables) => {
      const b = {
        select: () => b,
        order: () => b,
        range: async (from: number, to: number) =>
          server.missing
            ? { data: null, error: { code: 'PGRST205', message: 'no such table' } }
            : { data: server.tables[table].slice(from, to + 1), error: null },
      }
      return b
    },
  },
}))

const { db } = await import('./db')
const { planMove, splitEntries } = await import('./listOrder')
const { addEntry, createList, deleteList, moveEntry, removeEntry, setEntryWatched } = await import('./listRepo')
const { listsUnsupported, pullLists } = await import('./listSync')
const { entryDisplay, safePoster } = await import('./listView')

const entry = (id: string, position: number, over: Partial<ListEntry> = {}): ListEntry => ({
  id,
  list_id: 'L',
  added_by: 'a',
  kind: 'movie',
  title: id,
  poster_url: null,
  source: 'tmdb',
  source_id: 'movie:' + id,
  year: null,
  texts: {},
  position,
  watched_at: null,
  created_at: '2026-12-06T10:00:00.000Z',
  updated_at: '2026-12-06T10:00:00.000Z',
  ...over,
})
const list = (id: string): SharedList => ({ id, owner_id: 'a', name: id, created_at: '', updated_at: '' })

const order = async (listId: string) =>
  splitEntries(await db.listEntries.where('list_id').equals(listId).toArray()).open.map((e) => e.title)

const film = (title: string, id = title) => ({
  kind: 'movie' as const, title, poster_url: null, source: 'tmdb' as const, source_id: 'movie:' + id, year: 1999,
})

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  server.tables = { lists: [], list_members: [], list_entries: [] }
  server.missing = false
})

describe('ordering', () => {
  const open = [entry('a', 1), entry('b', 2), entry('c', 3), entry('d', 4)]
  const apply = (moves: Map<string, number>) =>
    splitEntries(open.map((e) => ({ ...e, position: moves.get(e.id) ?? e.position }))).open.map((e) => e.id).join('')

  it('moves to the top, the bottom and in between by changing one row', () => {
    for (const [id, to, want] of [['c', 0, 'cabd'], ['a', 3, 'bcda'], ['d', 1, 'adbc'], ['a', 1, 'bacd']] as const) {
      const moves = planMove(open, id, to)
      expect(moves.size).toBe(1)
      expect(apply(moves)).toBe(want)
    }
  })

  it('ignores moves that change nothing and clamps out-of-range targets', () => {
    expect(planMove(open, 'a', 0).size).toBe(0)
    expect(planMove(open, 'a', -1).size).toBe(0)
    expect(planMove(open, 'zz', 1).size).toBe(0)
    expect(apply(planMove(open, 'a', 99))).toBe('bcda')
  })

  it('renumbers when two neighbours have no room left', () => {
    const tight = [entry('a', 1), entry('b', 1.0000001), entry('c', 5)]
    const moves = planMove(tight, 'c', 1)
    expect([...moves]).toEqual([['a', 1], ['c', 2], ['b', 3]])
  })

  it('keeps ticked-off titles apart, newest first', () => {
    const s = splitEntries([entry('x', 1, { watched_at: '2026-01-01' }), entry('y', 2), entry('z', 3, { watched_at: '2026-02-01' })])
    expect([s.open.map((e) => e.id), s.watched.map((e) => e.id)]).toEqual([['y'], ['z', 'x']])
  })
})

describe('list actions', () => {
  it('adds in order, never twice, reorders, ticks off and brings back', async () => {
    const l = await createList('a', '  Together ', 'me')
    expect(l.name).toBe('Together')
    const heat = await addEntry(l.id, 'a', film('Heat'))
    await addEntry(l.id, 'a', film('Alien'))
    const fargo = await addEntry(l.id, 'a', film('Fargo'))
    expect((await addEntry(l.id, 'a', film('Heat'))).id).toBe(heat.id)
    expect(await order(l.id)).toEqual(['Heat', 'Alien', 'Fargo'])

    await moveEntry(l.id, fargo.id, 0)
    expect(await order(l.id)).toEqual(['Fargo', 'Heat', 'Alien'])

    await setEntryWatched((await db.listEntries.get(heat.id))!, true)
    expect(await order(l.id)).toEqual(['Fargo', 'Alien'])
    // asking for it again puts it back, at the end
    await addEntry(l.id, 'a', film('Heat'))
    expect(await order(l.id)).toEqual(['Fargo', 'Alien', 'Heat'])

    await removeEntry((await db.listEntries.get(heat.id))!)
    expect(await order(l.id)).toEqual(['Fargo', 'Alien'])
  })

  it('queues changes strictly in the order they were made', async () => {
    const l = await createList('a', 'x', 'me')
    for (let i = 0; i < 25; i++) await addEntry(l.id, 'a', film('F' + i))
    const ops = await db.outbox.orderBy('created_at').toArray()
    expect(ops[0].table).toBe('lists')
    expect(new Set(ops.map((o) => o.created_at)).size).toBe(ops.length)
    expect(ops.slice(1).map((o) => o.payload.title)).toEqual(Array.from({ length: 25 }, (_, i) => 'F' + i))
  })

  it('deleting a list removes everything of it locally', async () => {
    const l = await createList('a', 'x', 'me')
    await addEntry(l.id, 'a', film('Heat'))
    await deleteList(l)
    expect([await db.lists.count(), await db.listEntries.count(), await db.listMembers.count()]).toEqual([0, 0, 0])
  })
})

describe('pulling lists', () => {
  it('takes over the other person’s changes, including removals', async () => {
    await db.lists.add(list('L'))
    await db.listEntries.bulkAdd([entry('gone', 1), entry('moved', 2)])
    server.tables.lists = [list('L')]
    server.tables.list_entries = [entry('moved', 0.5), entry('new', 3)]
    await pullLists()
    expect(await order('L')).toEqual(['moved', 'new'])
  })

  it('does not undo what has not been sent yet', async () => {
    server.tables.lists = [list('L')]
    server.tables.list_entries = [entry('a', 1), entry('b', 2)]
    await pullLists()
    await moveEntry('L', 'b', 0)
    await removeEntry((await db.listEntries.get('a'))!)
    await addEntry('L', 'a', film('c'))
    const mine = await createList('a', 'offline list', 'me')
    await pullLists() // server still knows nothing of it
    expect(await order('L')).toEqual(['b', 'c'])
    expect(await db.lists.get(mine.id)).toBeDefined()
    expect(await db.listMembers.where('list_id').equals(mine.id).count()).toBe(1)
  })

  it('drops a list one lost access to, with the changes that could never be sent', async () => {
    server.tables.lists = [list('L')]
    server.tables.list_entries = [entry('a', 1)]
    await pullLists()
    await addEntry('L', 'a', film('mine'))
    await setEntryWatched((await db.listEntries.get('a'))!, true)
    server.tables.lists = [] // removed from the list
    server.tables.list_entries = []
    await pullLists()
    expect([await db.lists.count(), await db.listEntries.count(), await db.outbox.count()]).toEqual([0, 0, 0])
  })

  it('copes with a database that has no list tables yet', async () => {
    server.missing = true
    await createList('a', 'kept', 'me')
    await expect(pullLists()).resolves.toBeUndefined()
    expect(await listsUnsupported()).toBe(true)
    expect(await db.lists.count()).toBe(1)
  })
})

describe('what other people wrote is handled with care', () => {
  it('loads posters only from the known artwork hosts', () => {
    expect(safePoster('https://image.tmdb.org/t/p/w342/x.jpg')).toContain('image.tmdb.org')
    for (const bad of ['https://tracker.example/p.gif', 'http://image.tmdb.org/x', 'javascript:alert(1)', 'data:image/png;base64,x', 'https://image.tmdb.org.evil.example/x', 'nonsense', null]) {
      expect(safePoster(bad)).toBeNull()
    }
    expect(entryDisplay(entry('x', 1, { poster_url: 'https://tracker.example/p.gif' })).poster).toBeNull()
  })

  it('shows each reader the title in their language', () => {
    const e = entry('x', 1, { title: 'Ankunft', texts: { de: { title: 'Ankunft', poster_url: null }, en: { title: 'Arrival', poster_url: null } } })
    expect(entryDisplay(e).title).toBe('Ankunft') // tests run in German
  })
})
