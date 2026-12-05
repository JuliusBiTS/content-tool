import { db, getMeta, setMeta } from './db'
import { isMissingTable, pullLists } from './listSync'
import { unsubscribeDevice } from './push'
import { hasSupabaseConfig, supabase } from './supabase'
import type { EpisodeNote, Item, ProgressEvent } from './types'
import { tr } from './i18n'

let timer: ReturnType<typeof setTimeout> | null = null
let running = false
let pendingAgain = false

type Listener = (state: SyncState) => void
export interface SyncState {
  online: boolean
  syncing: boolean
  pending: number
  /** rows the server rejected repeatedly and gave up on */
  quarantined: number
  lastSyncedAt: string | null
  error: string | null
}

const listeners = new Set<Listener>()
let state: SyncState = {
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  syncing: false,
  pending: 0,
  quarantined: 0,
  lastSyncedAt: null,
  error: null,
}

function emit() {
  for (const l of listeners) l(state)
}

export function subscribeSync(l: Listener): () => void {
  listeners.add(l)
  l(state)
  return () => listeners.delete(l)
}

async function refreshPending() {
  const all = await db.outbox.toArray()
  const quarantined = all.filter((o) => o.quarantined).length
  state = {
    ...state,
    pending: all.length - quarantined,
    quarantined,
  }
  emit()
}

export function queueSync(delay = 800): void {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => void runSync(), delay)
}

async function isAuthed(): Promise<boolean> {
  if (!hasSupabaseConfig) return false
  const { data } = await supabase.auth.getSession()
  return Boolean(data.session)
}

export async function runSync(): Promise<void> {
  if (running) {
    pendingAgain = true
    return
  }
  if (!(await isAuthed())) {
    await refreshPending()
    return
  }
  running = true
  state = { ...state, syncing: true }
  emit()
  try {
    const rowError = await pushOutbox()
    await pullDeltas()
    const at = new Date().toISOString()
    state = { ...state, lastSyncedAt: at, error: rowError }
    await setMeta('sync:lastAt', at)
  } catch (e) {
    console.warn('[sync] failed', e)
    const msg = e instanceof Error ? e.message : tr('Sync fehlgeschlagen', 'Sync failed')
    state = { ...state, error: msg }
  } finally {
    running = false
    state = { ...state, syncing: false }
    await refreshPending()
    if (pendingAgain) {
      pendingAgain = false
      queueSync(200)
    }
  }
}

const MAX_ATTEMPTS = 6

/** Returns a human message if some rows were rejected, else null. */
async function pushOutbox(): Promise<string | null> {
  const ops = await db.outbox.orderBy('created_at').toArray()
  const failedRows = new Set<string>()
  let lastRowError: string | null = null

  for (const op of ops) {
    if (op.quarantined) {
      failedRows.add(op.row_id)
      continue
    }
    // A row whose parent insert failed this pass can't be pushed either.
    const dependsOnFailed =
      failedRows.has(op.row_id) ||
      (op.table === 'events' && failedRows.has(String(op.payload.item_id))) ||
      (op.table === 'list_entries' && failedRows.has(String(op.payload.list_id)))
    if (dependsOnFailed) {
      failedRows.add(op.row_id)
      continue
    }

    const { error } =
      op.op === 'insert'
        ? await supabase.from(op.table).upsert(op.payload, { onConflict: 'id' })
        : op.op === 'delete'
          ? await supabase.from(op.table).delete().eq('id', op.row_id)
          : await supabase.from(op.table).update(op.payload).eq('id', op.row_id)

    if (!error) {
      await db.outbox.delete(op.id)
      continue
    }

    // A network/transport failure means "try the whole batch again later".
    if (isTransportError(error)) throw error

    // lists before the database migration: keep the change, don't count it
    if (isMissingTable(error)) {
      failedRows.add(op.row_id)
      continue
    }

    // A data-level rejection (constraint, RLS, …) is specific to this row.
    // Retry a few times, then quarantine so it can't stall everything —
    // the user can fix the cause and hit "retry" to flush it.
    failedRows.add(op.row_id)
    lastRowError = error.message
    const attempts = (op.attempts ?? 0) + 1
    await db.outbox.update(op.id, {
      attempts,
      last_error: error.message,
      quarantined: attempts >= MAX_ATTEMPTS,
    })
  }

  return lastRowError
}

/** Clear quarantine + attempt counters so the next sync re-tries every row. */
export async function retryFailedSync(): Promise<void> {
  const ops = await db.outbox.toArray()
  await Promise.all(
    ops.map((o) =>
      db.outbox.update(o.id, { quarantined: false, attempts: 0, last_error: undefined }),
    ),
  )
  await refreshPending()
  queueSync(100)
}

export function isTransportError(e: { message?: string; code?: string }): boolean {
  if (e.code) return false // has a Postgres/PostgREST code → data-level rejection
  const m = (e.message ?? '').toLowerCase()
  return (
    m.includes('fetch') ||
    m.includes('network') ||
    m.includes('load failed') ||
    m.includes('timeout') ||
    m.includes('connection')
  )
}

async function pullDeltas(): Promise<void> {
  await pullTable<Item>('items', 'updated_at', (rows) => db.items.bulkPut(rows))
  await pullTable<ProgressEvent>('events', 'created_at', (rows) => db.events.bulkPut(rows))
  await pullTable<EpisodeNote>('episode_notes', 'updated_at', (rows) =>
    db.episodeNotes.bulkPut(rows),
  )
  await pullLists()
}

async function pullTable<T>(
  table: 'items' | 'events' | 'episode_notes',
  cursorCol: 'updated_at' | 'created_at',
  apply: (rows: T[]) => Promise<unknown>,
): Promise<void> {
  const key = `sync:${table}:cursor`
  let cursor = (await getMeta(key)) ?? '1970-01-01T00:00:00Z'
  for (;;) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .gt(cursorCol, cursor)
      .order(cursorCol, { ascending: true })
      .limit(PAGE)
    if (error) throw error
    const rows = (data ?? []) as T[]
    if (!rows.length) break

    await applyPulled(table, rows, apply)

    cursor = (rows[rows.length - 1] as Record<string, string>)[cursorCol]
    // a full page may cut through rows sharing one timestamp (bulk writes):
    // fetch all of that moment before moving past it
    if (rows.length === PAGE) await pullMoment(table, cursorCol, cursor, apply)
    await setMeta(key, cursor)
    if (rows.length < PAGE) break
  }
}

const PAGE = 500

/** Don't clobber rows that still have unsynced local edits. */
async function applyPulled<T>(table: string, rows: T[], apply: (rows: T[]) => Promise<unknown>): Promise<void> {
  const pendingIds = new Set(
    (await db.outbox.toArray()).filter((o) => o.table === table).map((o) => o.row_id),
  )
  const safeRows = rows.filter((r) => !pendingIds.has((r as { id: string }).id))
  if (safeRows.length) await apply(safeRows)
}

async function pullMoment<T>(
  table: 'items' | 'events' | 'episode_notes',
  cursorCol: 'updated_at' | 'created_at',
  moment: string,
  apply: (rows: T[]) => Promise<unknown>,
): Promise<void> {
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .eq(cursorCol, moment)
      .order('id')
      .range(from, from + PAGE - 1)
    if (error) throw error
    await applyPulled(table, (data ?? []) as T[], apply)
    if ((data ?? []).length < PAGE) return
  }
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/**
 * Try to send whatever is still waiting (e.g. before logging out).
 * Returns how many changes are still only on this device.
 */
export async function flushOutbox(timeoutMs = 8000): Promise<number> {
  const push = async () => {
    while (running) await sleep(100)
    await runSync()
  }
  if ((await db.outbox.count()) > 0) await Promise.race([push(), sleep(timeoutMs)])
  return db.outbox.count()
}

/** Wipe the local cursors + cache so the next sync does a full pull. */
export async function resetSyncCache(): Promise<void> {
  await db.items.clear()
  await db.events.clear()
  await db.episodeNotes.clear()
  await db.outbox.clear()
  await db.lists.clear()
  await db.listMembers.clear()
  await db.listEntries.clear()
  // derived caches too: they reveal which shows the previous account follows
  await db.shows.clear()
  await db.releases.clear()
  await db.extras.clear()
  await db.meta.where('key').startsWith('sync:').delete()
  await refreshPending()
}

/**
 * Subscribe to Postgres changes for this user so edits from another device
 * trigger a delta pull. Returns an unsubscribe function.
 */
export function startRealtime(): () => void {
  if (!hasSupabaseConfig) return () => {}
  const channel = supabase
    .channel('medialog-sync')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, () =>
      queueSync(400),
    )
    .on('postgres_changes', { event: '*', schema: 'public', table: 'events' }, () =>
      queueSync(400),
    )
    .subscribe()
  // a channel of its own: if lists are not in the database yet, the library
  // updates above must keep working
  const lists = supabase.channel('medialog-lists')
  for (const table of ['lists', 'list_members', 'list_entries']) {
    lists.on('postgres_changes', { event: '*', schema: 'public', table }, () => queueSync(400))
  }
  lists.subscribe()
  return () => {
    void supabase.removeChannel(channel)
    void supabase.removeChannel(lists)
  }
}

/**
 * Bind the local cache to an account. If the cache currently belongs to a
 * different account (or to local-only mode), drop it so we never push another
 * account's rows or leave orphans that fail RLS forever.
 */
export async function switchAccount(ownerId: string): Promise<void> {
  const key = 'account:owner'
  const current = await getMeta(key)
  if (current === ownerId) return
  // someone else used this browser before: their notifications must not keep coming
  if (current) void unsubscribeDevice().catch(() => {})
  await resetSyncCache()
  await setMeta(key, ownerId)
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    state = { ...state, online: true }
    emit()
    queueSync(100)
  })
  window.addEventListener('offline', () => {
    state = { ...state, online: false }
    emit()
  })
  void refreshPending()
}
