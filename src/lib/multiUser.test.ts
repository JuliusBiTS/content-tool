import { beforeEach, describe, expect, it, vi } from 'vitest'

/** A controllable stand-in for the server. */
const server = vi.hoisted(() => ({
  mode: 'ok' as 'ok' | 'offline' | 'hang' | 'rejected',
  writes: [] as { table: string; op: string }[],
}))

vi.mock('./supabase', () => {
  const respond = () => {
    if (server.mode === 'hang') return new Promise(() => {})
    if (server.mode === 'offline') {
      return Promise.resolve({ data: null, error: { message: 'TypeError: Failed to fetch' } })
    }
    if (server.mode === 'rejected') {
      return Promise.resolve({ data: null, error: { code: '42501', message: 'row-level security' } })
    }
    return Promise.resolve({ data: [], error: null })
  }
  const from = (table: string) => {
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'gt', 'order', 'limit', 'eq']) b[m] = () => b
    for (const op of ['upsert', 'update', 'delete']) {
      b[op] = () => (server.writes.push({ table, op }), b)
    }
    b.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => respond().then(res, rej)
    return b
  }
  return {
    hasSupabaseConfig: true,
    supabase: { from, auth: { getSession: async () => ({ data: { session: { user: { id: 'a' } } } }) } },
  }
})

const { db } = await import('./db')
const { flushOutbox, switchAccount } = await import('./sync')

const queued = (id: string) => ({
  id,
  table: 'items' as const,
  op: 'update' as const,
  row_id: 'row-' + id,
  payload: {},
  created_at: '2026-12-05T10:00:00.000Z',
})

async function seed() {
  await db.items.add({ id: 'i1', title: 'Privat' } as never)
  await db.events.add({ id: 'e1', item_id: 'i1', occurred_at: '2026-12-01T10:00:00.000Z' } as never)
  await db.episodeNotes.add({ id: 'n1', item_id: 'i1', updated_at: '' } as never)
  await db.outbox.add(queued('o1'))
  await db.shows.add({ tmdbId: 1, fetchedAt: '' } as never)
  await db.releases.add({ key: 'anilist:1', fetchedAt: '' } as never)
}

const counts = async () =>
  Promise.all(
    [db.items, db.events, db.episodeNotes, db.outbox, db.shows, db.releases].map((t) => t.count()),
  )

beforeEach(async () => {
  server.mode = 'ok'
  server.writes = []
  await Promise.all(db.tables.map((t) => t.clear()))
})

describe('flushOutbox (before logging out)', () => {
  it('sends what is waiting and reports nothing left', async () => {
    await db.outbox.add(queued('o1'))
    expect(await flushOutbox()).toBe(0)
    expect(server.writes).toEqual([{ table: 'items', op: 'update' }])
  })

  it('reports the changes that stay behind when offline', async () => {
    server.mode = 'offline'
    await db.outbox.bulkAdd([queued('o1'), queued('o2')])
    expect(await flushOutbox()).toBe(2)
  })

  it('counts rows the server rejects as not saved', async () => {
    server.mode = 'rejected'
    await db.outbox.add(queued('o1'))
    expect(await flushOutbox()).toBe(1)
  })

  it('does not block the logout when the network hangs', async () => {
    server.mode = 'hang'
    await db.outbox.add(queued('o1'))
    expect(await flushOutbox(100)).toBe(1)
  })
})

describe('switchAccount (another person on the same browser)', () => {
  it('leaves nothing of the previous account behind', async () => {
    await switchAccount('user-a')
    await seed()
    await switchAccount('user-b')
    expect(await counts()).toEqual([0, 0, 0, 0, 0, 0])
    expect((await db.meta.get('account:owner'))?.value).toBe('user-b')
  })

  it('keeps everything when the same account comes back', async () => {
    await switchAccount('user-a')
    await seed()
    await switchAccount('user-a')
    expect(await counts()).toEqual([1, 1, 1, 1, 1, 1])
  })

  it('forgets the previous sync position so the new account pulls from the start', async () => {
    await switchAccount('user-a')
    await db.meta.put({ key: 'sync:items:cursor', value: '2026-12-01T00:00:00Z' })
    await switchAccount('user-b')
    expect(await db.meta.get('sync:items:cursor')).toBeUndefined()
  })
})
