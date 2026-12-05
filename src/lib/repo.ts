import { db } from './db'
import { announceFinished } from './finale'
import { EPISODIC, isComplete, stepSize, totalEpisodes } from './progress'
import type {
  EpisodeNote,
  Item,
  ItemMetadata,
  ItemStatus,
  MediaKind,
  OutboxOp,
  ProgressEvent,
  SearchResult,
} from './types'
import { resolveMeta, type ResolvedMeta } from './search'
import { queueSync } from './sync'

function uuid(): string {
  return crypto.randomUUID()
}

function now(): string {
  return new Date().toISOString()
}

export async function enqueue(
  table: OutboxOp['table'],
  op: 'insert' | 'update' | 'delete',
  row_id: string,
  payload: Record<string, unknown>,
): Promise<void> {
  await db.outbox.add({ id: uuid(), table, op, row_id, payload, created_at: queueStamp() })
  queueSync()
}

let lastStamp = 0
/** strictly increasing, so the outbox is sent in the order it was written */
function queueStamp(): string {
  lastStamp = Math.max(Date.now(), lastStamp + 1)
  return new Date(lastStamp).toISOString()
}

// ---------- Create ----------

export async function addFromSearch(
  result: SearchResult,
  opts: {
    userId: string
    status: ItemStatus
    kindOverride?: MediaKind
    /** already-fetched details, to skip a second round-trip (bulk imports) */
    resolved?: ResolvedMeta
    /** added as finished: when it was finished; null = the user doesn't know */
    finishedAt?: string | null
  },
): Promise<Item> {
  const resolved = opts.resolved ?? (await resolveMeta(result))
  const ts = now()
  const kind = opts.kindOverride ?? result.kind
  const item: Item = {
    id: uuid(),
    user_id: opts.userId,
    kind,
    title: result.title,
    sort_title: result.title.toLowerCase().replace(/^(the|a|an|der|die|das) /i, ''),
    poster_url: result.poster_url,
    backdrop_url: null,
    source: result.source,
    source_id: result.source_id,
    status: opts.status,
    rating: null,
    current_position: 0,
    total_units: resolved.total_units,
    metadata: resolved.metadata,
    started_at: opts.status === 'watching' ? ts : null,
    finished_at: null,
    created_at: ts,
    updated_at: ts,
    deleted_at: null,
  }
  if (opts.status === 'done') {
    // finished means all of it, not "done" at position zero
    const all = EPISODIC.includes(kind) ? totalEpisodes(item) : item.total_units
    item.current_position = all ?? (kind === 'movie' ? 1 : 0)
    item.finished_at = opts.finishedAt ?? null
    if (opts.finishedAt === null) item.metadata = { ...item.metadata, dateUnknown: true }
  }
  await db.items.add(item)
  await enqueue('items', 'insert', item.id, item as unknown as Record<string, unknown>)
  await logEvent(item, 'add', null, null, null)
  // a film seen on a known day counts for that day's watch time (a whole
  // series would not: nobody watched it in one sitting)
  if (kind === 'movie' && item.finished_at && item.current_position > 0) {
    await logEvent(item, 'progress', 0, item.current_position, null, item.finished_at)
  }
  return item
}

/**
 * Bulk-import a film without a metadata detail round-trip (used by the
 * Letterboxd importer). `result` may be a TMDB search hit or a manual stub.
 */
export async function importFilm(opts: {
  userId: string
  title: string
  year: number | null
  posterUrl: string | null
  source: Item['source']
  sourceId: string | null
  status: ItemStatus
  rating: number | null
  watchedAt: string | null
}): Promise<Item> {
  const ts = now()
  const done = opts.status === 'done'
  const item: Item = {
    id: uuid(),
    user_id: opts.userId,
    kind: 'movie',
    title: opts.title,
    sort_title: opts.title.toLowerCase().replace(/^(the|a|an|der|die|das) /i, ''),
    poster_url: opts.posterUrl,
    backdrop_url: null,
    source: opts.source,
    source_id: opts.sourceId,
    status: opts.status,
    rating: opts.rating,
    current_position: done ? 1 : 0,
    total_units: null,
    metadata: {
      ...(opts.year ? { year: opts.year } : {}),
      ...(done && !opts.watchedAt ? { dateUnknown: true } : {}),
    },
    started_at: done ? opts.watchedAt : null,
    finished_at: done ? opts.watchedAt : null,
    created_at: ts,
    updated_at: ts,
    deleted_at: null,
  }
  await db.items.add(item)
  await enqueue('items', 'insert', item.id, item as unknown as Record<string, unknown>)
  await logEvent(item, 'add', null, null, null)
  if (opts.rating != null) await logEvent(item, 'rating', null, opts.rating, null)
  return item
}

export async function addManual(opts: {
  userId: string
  kind: MediaKind
  title: string
  status: ItemStatus
  totalUnits: number | null
}): Promise<Item> {
  const ts = now()
  const item: Item = {
    id: uuid(),
    user_id: opts.userId,
    kind: opts.kind,
    title: opts.title,
    sort_title: opts.title.toLowerCase(),
    poster_url: null,
    backdrop_url: null,
    source: 'manual',
    source_id: null,
    status: opts.status,
    rating: null,
    current_position: 0,
    total_units: opts.totalUnits,
    metadata: {},
    started_at: opts.status === 'watching' ? ts : null,
    finished_at: null,
    created_at: ts,
    updated_at: ts,
    deleted_at: null,
  }
  await db.items.add(item)
  await enqueue('items', 'insert', item.id, item as unknown as Record<string, unknown>)
  await logEvent(item, 'add', null, null, null)
  return item
}

// ---------- Progress ----------

async function logEvent(
  item: Item,
  kind: ProgressEvent['kind'],
  from: number | null,
  to: number | null,
  note: string | null,
  /** when it really happened (imports); created_at stays 'now' so sync still sees it */
  at?: string,
): Promise<void> {
  const ev: ProgressEvent = {
    id: uuid(),
    user_id: item.user_id,
    item_id: item.id,
    kind,
    from_position: from,
    to_position: to,
    note,
    occurred_at: at ?? now(),
    created_at: now(),
  }
  await db.events.add(ev)
  await enqueue('events', 'insert', ev.id, ev as unknown as Record<string, unknown>)
}

async function patchItem(item: Item, patch: Partial<Item>): Promise<Item> {
  // Merge onto the *current* row, not the (possibly stale) object the caller
  // holds — background enrichment must never revert a fresh user action.
  const current = (await db.items.get(item.id)) ?? item
  const updated: Item = { ...current, ...patch, updated_at: now() }
  await db.items.put(updated)
  await enqueue('items', 'update', item.id, { ...patch, updated_at: updated.updated_at })
  return updated
}

/** Public escape hatch for enrichment code (backdrop/logo backfill). */
export async function patchItemFields(item: Item, patch: Partial<Item>): Promise<Item> {
  return patchItem(item, patch)
}

/**
 * Re-read the row, let `build` derive a patch from its *current* state, and
 * apply it only if there is something to change. Safe for background jobs.
 */
export async function patchItemFresh(
  itemId: string,
  build: (current: Item) => Partial<Item> | null,
): Promise<Item | null> {
  const current = await db.items.get(itemId)
  if (!current || current.deleted_at) return null
  const patch = build(current)
  if (!patch || Object.keys(patch).length === 0) return current
  return patchItem(current, patch)
}

/** Append an event for a change made outside the normal user actions. */
export async function recordEvent(
  item: Item,
  kind: ProgressEvent['kind'],
  from: number | null,
  to: number | null,
  note: string | null,
): Promise<void> {
  await logEvent(item, kind, from, to, note)
}

/** The core "+1" action. Returns the updated item. */
export async function bumpProgress(item: Item, deltaOverride?: number): Promise<Item> {
  const from = item.current_position
  const to = Math.max(0, from + (deltaOverride ?? stepSize(item)))
  return setPosition(item, to, from)
}

export async function setPosition(item: Item, to: number, from = item.current_position): Promise<Item> {
  const patch: Partial<Item> = { current_position: to }

  if (item.status === 'planned' && to > 0) {
    patch.status = 'watching'
    patch.started_at = item.started_at ?? now()
  }
  if (isComplete(item, to)) {
    patch.status = 'done'
    patch.finished_at = now()
  } else if (item.status === 'done' && !isComplete(item, to)) {
    patch.status = 'watching'
    patch.finished_at = null
  }

  const wasDone = ((await db.items.get(item.id)) ?? item).status === 'done'
  const updated = await patchItem(item, patch)
  await logEvent(updated, 'progress', from, to, null)
  if (!wasDone && updated.status === 'done') announceFinished(updated.id)
  return updated
}

export async function setStatus(item: Item, status: ItemStatus): Promise<Item> {
  const patch: Partial<Item> = { status }
  if (status === 'watching' && !item.started_at) patch.started_at = now()
  if (status === 'done') patch.finished_at = now()
  const wasDone = ((await db.items.get(item.id)) ?? item).status === 'done'
  const updated = await patchItem(item, patch)
  await logEvent(updated, 'status', null, null, status)
  if (!wasDone && status === 'done') announceFinished(updated.id)
  return updated
}

export async function setRating(item: Item, rating: number | null): Promise<Item> {
  const updated = await patchItem(item, { rating })
  await logEvent(updated, 'rating', null, rating, null)
  return updated
}

export async function setMetadata(
  item: Item,
  patch: Partial<ItemMetadata>,
): Promise<Item> {
  const current = (await db.items.get(item.id)) ?? item
  return patchItem(current, { metadata: { ...current.metadata, ...patch } })
}

export async function setEpisodeNote(
  item: Item,
  season: number,
  episode: number,
  patch: { note?: string | null; rating?: number | null },
): Promise<void> {
  const existing = await db.episodeNotes
    .where('item_id')
    .equals(item.id)
    .and((n) => n.season === season && n.episode === episode)
    .first()

  const ts = now()
  const row: EpisodeNote = existing
    ? { ...existing, ...patch, updated_at: ts }
    : {
        id: uuid(),
        user_id: item.user_id,
        item_id: item.id,
        season,
        episode,
        note: patch.note ?? null,
        rating: patch.rating ?? null,
        updated_at: ts,
        created_at: ts,
      }
  await db.episodeNotes.put(row)
  await enqueue(
    'episode_notes',
    existing ? 'update' : 'insert',
    row.id,
    existing ? { ...patch, updated_at: ts } : (row as unknown as Record<string, unknown>),
  )
}

/**
 * Correct when something was actually finished — e.g. a film that was added as
 * "Schon fertig" and only carries the day it was entered.
 */
export async function setFinishedAt(item: Item, iso: string): Promise<Item> {
  const current = (await db.items.get(item.id)) ?? item
  const patch: Partial<Item> = { finished_at: iso }
  if (current.metadata.dateUnknown) {
    const { dateUnknown: _unused, ...rest } = current.metadata
    void _unused
    patch.metadata = rest
  }
  if (current.started_at && current.started_at > iso) patch.started_at = iso
  return patchItem(current, patch)
}

/**
 * Apply a watch history from an import: one progress event per step at its
 * real date (so heatmap / watch-time stats are right), and the item ends up at
 * the final position. Never moves an item backwards.
 */
export async function importProgressHistory(
  item: Item,
  steps: { to: number; at: string }[],
  status: ItemStatus,
  opts: { redate?: boolean } = {},
): Promise<Item> {
  const current = (await db.items.get(item.id)) ?? item
  const ordered = [...steps].sort((a, b) => a.at.localeCompare(b.at))
  const top = ordered.reduce((m, s) => Math.max(m, s.to), 0)

  let from = current.current_position
  if (opts.redate && top > 0) {
    // Replace what an earlier import logged (often one big jump on a single day)
    // by the real day-by-day steps. Anything beyond the imported position is the
    // user's own progress and stays untouched.
    const old = (await db.events.where('item_id').equals(item.id).toArray()).filter(
      (e) => e.kind === 'progress' && (e.to_position ?? 0) <= top,
    )
    for (const e of old) {
      await db.events.delete(e.id)
      await enqueue('events', 'delete', e.id, {})
    }
    from = 0
  }

  for (const s of ordered) {
    if (s.to <= from) continue
    await logEvent(current, 'progress', from, s.to, null, s.at)
    from = s.to
  }

  // never move the item itself backwards
  const position = Math.max(current.current_position, from)
  const ahead = position > current.current_position
  if (!ahead && status === current.status && !opts.redate) return current

  const first = ordered[0]?.at ?? null
  const last = ordered[ordered.length - 1]?.at ?? null
  const patch: Partial<Item> = { current_position: position }
  if (first && (!current.started_at || first < current.started_at)) patch.started_at = first
  if (ahead || !opts.redate) {
    patch.status = status
    patch.finished_at = status === 'done' ? (last ?? now()) : null
  } else if (current.status === 'done' && last) {
    // same position as before: only the date was wrong
    patch.finished_at = last
  }
  return patchItem(current, patch)
}

/** Start a fresh run: keep the history, reset progress, bump the rewatch count. */
export async function startRewatch(item: Item): Promise<Item> {
  const updated = await patchItem(item, {
    current_position: 0,
    status: 'watching',
    finished_at: null,
    metadata: { ...item.metadata, rewatches: (item.metadata.rewatches ?? 0) + 1 },
  })
  await logEvent(updated, 'rewatch', item.current_position, 0, null)
  return updated
}

export async function softDelete(item: Item): Promise<void> {
  await patchItem(item, { deleted_at: now() })
}
