/**
 * Lists are shared, small and can disappear (left, removed, deleted), so they
 * are pulled as a whole snapshot instead of by delta cursor. Local changes that
 * have not been pushed yet stay on top.
 */
import { db, getMeta, setMeta } from './db'
import { supabase } from './supabase'
import type { ListEntry, ListMember, OutboxOp, SharedList } from './types'

const PAGE = 1000
const UNSUPPORTED = 'lists:unsupported'

/** the database has not been migrated for lists yet */
export const isMissingTable = (e: { code?: string } | null | undefined): boolean =>
  e?.code === 'PGRST205' || e?.code === '42P01'

export const listsUnsupported = async (): Promise<boolean> => (await getMeta(UNSUPPORTED)) === '1'

export function mergeSnapshot<T extends { id: string }>(server: T[], local: T[], ops: OutboxOp[]): T[] {
  const out = new Map(server.map((r) => [r.id, r]))
  const mine = new Map(local.map((r) => [r.id, r]))
  for (const op of ops) {
    if (op.op === 'delete') out.delete(op.row_id)
    else {
      const row = mine.get(op.row_id)
      if (row) out.set(op.row_id, row)
    }
  }
  return [...out.values()]
}

async function fetchAll<T>(table: string, order: string[]): Promise<T[] | null> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE) {
    let q = supabase.from(table).select('*')
    for (const column of order) q = q.order(column)
    const { data, error } = await q.range(from, from + PAGE - 1)
    if (isMissingTable(error)) return null
    if (error) throw error
    rows.push(...((data ?? []) as T[]))
    if ((data ?? []).length < PAGE) return rows
  }
}

export async function pullLists(): Promise<void> {
  const lists = await fetchAll<SharedList>('lists', ['id'])
  const members = lists && (await fetchAll<ListMember>('list_members', ['list_id', 'user_id']))
  const entries = members && (await fetchAll<ListEntry>('list_entries', ['id']))
  if (!lists || !members || !entries) {
    await setMeta(UNSUPPORTED, '1')
    return
  }
  await setMeta(UNSUPPORTED, '')

  await db.transaction('rw', [db.lists, db.listMembers, db.listEntries, db.outbox], async () => {
    const ops = await db.outbox.toArray()
    const keptLists = mergeSnapshot(lists, await db.lists.toArray(), ops.filter((o) => o.table === 'lists'))
    const alive = new Set(keptLists.map((l) => l.id))
    const entryOps = ops.filter((o) => o.table === 'list_entries')
    const localEntries = await db.listEntries.toArray()
    const merged = mergeSnapshot(entries, localEntries, entryOps)
    const keptEntries = merged.filter((e) => alive.has(e.list_id))

    // changes to lists we can no longer reach would be rejected forever
    const lost = new Set(
      [...merged, ...localEntries].filter((e) => !alive.has(e.list_id)).map((e) => e.id),
    )
    await db.outbox.bulkDelete(entryOps.filter((o) => lost.has(o.row_id)).map((o) => o.id))

    // a list created offline has no member rows on the server yet
    const pendingNew = new Set(keptLists.filter((l) => !lists.some((s) => s.id === l.id)).map((l) => l.id))
    const ownRows = (await db.listMembers.toArray()).filter((m) => pendingNew.has(m.list_id))

    await db.lists.clear()
    await db.lists.bulkPut(keptLists)
    await db.listMembers.clear()
    await db.listMembers.bulkPut([...members, ...ownRows])
    await db.listEntries.clear()
    await db.listEntries.bulkPut(keptEntries)
  })
}
