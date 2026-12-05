import Dexie, { type EntityTable, type Table } from 'dexie'
import type {
  EpisodeNote,
  ExtrasCache,
  Item,
  ListEntry,
  ListMember,
  SharedList,
  OutboxOp,
  ProgressEvent,
  ReleaseCache,
  ShowCache,
} from './types'

/**
 * Local-first cache. The app reads/writes here first; the sync engine
 * (see sync.ts) drains the outbox to Supabase and pulls deltas back.
 *
 * `shows` and `palettes` are derived-from-TMDB caches — never synced, each
 * device refills them on demand.
 */
class MediaLogDB extends Dexie {
  items!: EntityTable<Item, 'id'>
  events!: EntityTable<ProgressEvent, 'id'>
  episodeNotes!: EntityTable<EpisodeNote, 'id'>
  outbox!: EntityTable<OutboxOp, 'id'>
  meta!: EntityTable<{ key: string; value: string }, 'key'>
  shows!: EntityTable<ShowCache, 'tmdbId'>
  releases!: EntityTable<ReleaseCache, 'key'>
  lists!: EntityTable<SharedList, 'id'>
  listMembers!: Table<ListMember, [string, string]>
  listEntries!: EntityTable<ListEntry, 'id'>
  extras!: EntityTable<ExtrasCache, 'key'>
  palettes!: EntityTable<{ url: string; hex: string }, 'url'>

  constructor() {
    super('medialog')
    this.version(1).stores({
      items: 'id, status, kind, updated_at, sort_title',
      events: 'id, item_id, occurred_at',
      outbox: 'id, created_at',
      meta: 'key',
    })
    this.version(2).stores({
      items: 'id, status, kind, updated_at, sort_title',
      events: 'id, item_id, occurred_at',
      outbox: 'id, created_at',
      meta: 'key',
      shows: 'tmdbId, fetchedAt',
      palettes: 'url',
    })
    this.version(3).stores({
      items: 'id, status, kind, updated_at, sort_title',
      events: 'id, item_id, occurred_at',
      episodeNotes: 'id, item_id, updated_at',
      outbox: 'id, created_at',
      meta: 'key',
      shows: 'tmdbId, fetchedAt',
      palettes: 'url',
    })
    this.version(4).stores({
      items: 'id, status, kind, updated_at, sort_title',
      events: 'id, item_id, occurred_at',
      episodeNotes: 'id, item_id, updated_at',
      outbox: 'id, created_at',
      meta: 'key',
      shows: 'tmdbId, fetchedAt',
      releases: 'key, fetchedAt',
      palettes: 'url',
    })
    this.version(5).stores({
      items: 'id, status, kind, updated_at, sort_title',
      events: 'id, item_id, occurred_at',
      episodeNotes: 'id, item_id, updated_at',
      outbox: 'id, created_at',
      meta: 'key',
      shows: 'tmdbId, fetchedAt',
      releases: 'key, fetchedAt',
      palettes: 'url',
      lists: 'id',
      listMembers: '[list_id+user_id], list_id',
      listEntries: 'id, list_id',
    })
    this.version(6).stores({
      items: 'id, status, kind, updated_at, sort_title',
      events: 'id, item_id, occurred_at',
      episodeNotes: 'id, item_id, updated_at',
      outbox: 'id, created_at',
      meta: 'key',
      shows: 'tmdbId, fetchedAt',
      releases: 'key, fetchedAt',
      palettes: 'url',
      lists: 'id',
      listMembers: '[list_id+user_id], list_id',
      listEntries: 'id, list_id',
      extras: 'key',
    })
  }
}

export const db = new MediaLogDB()

export async function getMeta(key: string): Promise<string | undefined> {
  return (await db.meta.get(key))?.value
}

export async function setMeta(key: string, value: string): Promise<void> {
  await db.meta.put({ key, value })
}
