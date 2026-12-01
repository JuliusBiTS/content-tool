import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../db'
import { importProgressHistory } from '../repo'
import type { Item } from '../types'

const base: Item = {
  id: 'show-1',
  user_id: 'u',
  kind: 'series',
  title: 'Person of Interest',
  sort_title: 'person of interest',
  poster_url: null,
  backdrop_url: null,
  source: 'tmdb',
  source_id: 'tv:1',
  status: 'planned',
  rating: null,
  current_position: 0,
  total_units: 60,
  metadata: {},
  started_at: null,
  finished_at: null,
  created_at: '2026-04-06T10:00:00.000Z',
  updated_at: '2026-04-06T10:00:00.000Z',
  deleted_at: null,
}

const progress = async () =>
  (await db.events.where('item_id').equals('show-1').toArray())
    .filter((e) => e.kind === 'progress')
    .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))

beforeEach(async () => {
  await db.items.clear()
  await db.events.clear()
  await db.outbox.clear()
  await db.items.add({ ...base })
})

describe('importProgressHistory — redate', () => {
  it('replaces one collapsed jump by the real day-by-day steps', async () => {
    // first (old) import: everything dumped on one day
    await importProgressHistory(base, [{ to: 40, at: '2026-04-06T20:00:00.000Z' }], 'watching')
    expect(await progress()).toHaveLength(1)

    const real = [
      { to: 10, at: '2025-11-01T20:00:00.000Z' },
      { to: 25, at: '2025-11-08T20:00:00.000Z' },
      { to: 40, at: '2025-12-03T20:00:00.000Z' },
    ]
    const current = (await db.items.get('show-1'))!
    await importProgressHistory(current, real, 'watching', { redate: true })

    const evs = await progress()
    expect(evs.map((e) => [e.from_position, e.to_position, e.occurred_at.slice(0, 10)])).toEqual([
      [0, 10, '2025-11-01'],
      [10, 25, '2025-11-08'],
      [25, 40, '2025-12-03'],
    ])
    const item = (await db.items.get('show-1'))!
    expect(item.current_position).toBe(40)
    // the deletion of the old event is queued for the server
    expect((await db.outbox.toArray()).some((o) => o.table === 'events' && o.op === 'delete')).toBe(true)
  })

  it('keeps the user’s own progress beyond the imported position', async () => {
    await importProgressHistory(base, [{ to: 40, at: '2026-04-06T20:00:00.000Z' }], 'watching')
    const afterImport = (await db.items.get('show-1'))!
    // user kept watching to 45 on their own
    await db.events.add({
      id: 'own',
      user_id: 'u',
      item_id: 'show-1',
      kind: 'progress',
      from_position: 40,
      to_position: 45,
      note: null,
      occurred_at: '2026-05-01T20:00:00.000Z',
      created_at: '2026-05-01T20:00:00.000Z',
    })
    await db.items.put({ ...afterImport, current_position: 45 })

    await importProgressHistory(
      (await db.items.get('show-1'))!,
      [
        { to: 20, at: '2025-11-01T20:00:00.000Z' },
        { to: 40, at: '2025-11-09T20:00:00.000Z' },
      ],
      'watching',
      { redate: true },
    )
    const evs = await progress()
    expect(evs.map((e) => e.to_position)).toEqual([20, 40, 45])
    expect((await db.items.get('show-1'))!.current_position).toBe(45) // never moved back
  })

  it('without redate an already-synced position is left alone', async () => {
    await importProgressHistory(base, [{ to: 40, at: '2026-04-06T20:00:00.000Z' }], 'watching')
    await importProgressHistory(
      (await db.items.get('show-1'))!,
      [{ to: 40, at: '2025-11-01T20:00:00.000Z' }],
      'watching',
    )
    expect(await progress()).toHaveLength(1)
  })
})
