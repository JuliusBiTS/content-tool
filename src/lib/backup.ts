/**
 * Own backup file: everything of one account, and a restore that only ever
 * adds back what is missing — it never overwrites something that exists now.
 */
import { db, getMeta, setMeta } from './db'
import { tr } from './i18n'
import { enqueue } from './repo'
import { ALL_KINDS } from './kinds'
import type { EpisodeNote, Item, ListEntry, ProgressEvent, SharedList } from './types'

export const BACKUP_VERSION = 2
/** remind after this long without a backup */
export const BACKUP_REMIND_DAYS = 30

export interface Backup {
  version: number
  exportedAt: string
  userId?: string
  items: Item[]
  events: ProgressEvent[]
  episodeNotes: EpisodeNote[]
  /** own lists only; memberships are not part of a backup */
  lists: SharedList[]
  listEntries: ListEntry[]
}

export async function buildBackup(userId: string): Promise<Backup> {
  const items = (await db.items.toArray()).filter((i) => !i.deleted_at)
  const ids = new Set(items.map((i) => i.id))
  const lists = (await db.lists.toArray()).filter((l) => l.owner_id === userId)
  const listIds = new Set(lists.map((l) => l.id))
  return {
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    userId,
    items,
    events: (await db.events.toArray()).filter((e) => ids.has(e.item_id)),
    episodeNotes: (await db.episodeNotes.toArray()).filter((n) => ids.has(n.item_id)),
    lists,
    listEntries: (await db.listEntries.toArray()).filter((e) => listIds.has(e.list_id)),
  }
}

const backupKey = (userId: string) => `backup:lastAt:${userId}`
export const lastBackupAt = (userId: string) => getMeta(backupKey(userId))
export const markBackedUp = (userId: string) => setMeta(backupKey(userId), new Date().toISOString())

// ---------------------------------------------------------------- reading ---

const STATUSES = ['watching', 'done', 'planned', 'paused', 'dropped']
const SOURCES = ['tmdb', 'anilist', 'openlibrary', 'googlebooks', 'manual']
const EVENTS = ['progress', 'status', 'rating', 'add', 'rewatch', 'note']

const isText = (v: unknown): v is string => typeof v === 'string' && v.length > 0
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const textOr = (v: unknown, other: string | null) => (typeof v === 'string' ? v : other)
const intOr = <T>(v: unknown, other: T) => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : other)

/** Only known fields with valid values survive: the server would reject the rest. */
function cleanItem(r: unknown): Item | null {
  if (!isObject(r) || !isText(r.id) || !isText(r.title)) return null
  if (!ALL_KINDS.includes(r.kind as Item['kind']) || !STATUSES.includes(r.status as string)) return null
  const rating = intOr(r.rating, null)
  const ts = new Date().toISOString()
  return {
    id: r.id,
    user_id: textOr(r.user_id, '')!,
    kind: r.kind as Item['kind'],
    title: r.title,
    sort_title: textOr(r.sort_title, r.title.toLowerCase())!,
    poster_url: textOr(r.poster_url, null),
    backdrop_url: textOr(r.backdrop_url, null),
    source: (SOURCES.includes(r.source as string) ? r.source : 'manual') as Item['source'],
    source_id: textOr(r.source_id, null),
    status: r.status as Item['status'],
    rating: rating != null && rating >= 1 && rating <= 10 ? rating : null,
    current_position: Math.max(0, intOr(r.current_position, 0)),
    total_units: intOr(r.total_units, null),
    metadata: isObject(r.metadata) ? (r.metadata as Item['metadata']) : {},
    started_at: textOr(r.started_at, null),
    finished_at: textOr(r.finished_at, null),
    created_at: textOr(r.created_at, ts)!,
    updated_at: textOr(r.updated_at, ts)!,
    deleted_at: textOr(r.deleted_at, null),
  }
}

export function parseBackup(text: string): Backup {
  const wrong = () => new Error(tr('Das ist keine MediaLog-Sicherung.', 'This is not a MediaLog backup.'))
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw wrong()
  }
  if (!isObject(raw) || !Array.isArray(raw.items) || typeof raw.version !== 'number') throw wrong()
  if (raw.version > BACKUP_VERSION) {
    throw new Error(tr('Diese Sicherung stammt aus einer neueren Version. Bitte App neu laden.', 'This backup comes from a newer version. Please reload the app.'))
  }
  const list = (v: unknown) => (Array.isArray(v) ? v.filter(isObject) : [])
  return {
    version: raw.version,
    exportedAt: textOr(raw.exportedAt, '')!,
    userId: textOr(raw.userId, null) ?? undefined,
    items: raw.items.map(cleanItem).filter((i): i is Item => !!i),
    events: list(raw.events).filter(
      (e) => isText(e.id) && isText(e.item_id) && EVENTS.includes(e.kind as string) && isText(e.occurred_at),
    ) as unknown as ProgressEvent[],
    episodeNotes: list(raw.episodeNotes).filter(
      (n) => isText(n.id) && isText(n.item_id) && typeof n.season === 'number' && typeof n.episode === 'number',
    ) as unknown as EpisodeNote[],
    lists: list(raw.lists).filter((l) => isText(l.id) && isText(l.name)) as unknown as SharedList[],
    listEntries: list(raw.listEntries).filter(
      (e) => isText(e.id) && isText(e.list_id) && isText(e.title) && ALL_KINDS.includes(e.kind as Item['kind']) &&
        SOURCES.includes(e.source as string) && typeof e.position === 'number',
    ) as unknown as ListEntry[],
  }
}

// -------------------------------------------------------------- restoring ---

export interface RestorePlan {
  items: Item[]
  /** how many of `items` had been deleted and come back */
  revived: number
  events: ProgressEvent[]
  episodeNotes: EpisodeNote[]
  lists: SharedList[]
  listEntries: ListEntry[]
  /** titles already in the library, left as they are */
  kept: number
}

/** A new, stable id: restoring the same file twice must not create twins. */
async function remap(userId: string, id: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${userId}:${id}`)))
  const hex = [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

export async function planRestore(backup: Backup, userId: string): Promise<RestorePlan> {
  // ids of another account's rows are taken on the server: give them new ones
  const sameAccount = backup.userId ? backup.userId === userId : backup.items.every((i) => i.user_id === userId)
  const idFor = async (id: string) => (sameAccount ? id : remap(userId, id))
  const now = new Date().toISOString()

  const current = await db.items.toArray()
  const byId = new Map(current.map((i) => [i.id, i]))
  const mediaKey = (i: Item) => (i.source !== 'manual' && i.source_id ? `${i.source}:${i.source_id}` : null)
  const present = new Set(current.filter((i) => !i.deleted_at).map(mediaKey).filter(Boolean))

  const plan: RestorePlan = { items: [], revived: 0, events: [], episodeNotes: [], lists: [], listEntries: [], kept: 0 }
  const restored = new Map<string, string>() // id in the file → id here

  for (const item of backup.items) {
    if (item.deleted_at) continue
    const id = await idFor(item.id)
    const here = byId.get(id)
    const key = mediaKey(item)
    if ((here && !here.deleted_at) || (key && present.has(key))) {
      plan.kept++
      continue
    }
    if (here) plan.revived++
    if (key) present.add(key)
    restored.set(item.id, id)
    // updated_at = now, or other devices would never download the row
    plan.items.push({ ...item, id, user_id: userId, deleted_at: null, updated_at: now })
  }

  const haveEvents = new Set((await db.events.toArray()).map((e) => e.id))
  for (const e of backup.events) {
    const itemId = restored.get(e.item_id)
    const id = await idFor(e.id)
    if (!itemId || haveEvents.has(id)) continue
    plan.events.push({
      id, user_id: userId, item_id: itemId, kind: e.kind,
      from_position: intOr(e.from_position, null), to_position: intOr(e.to_position, null),
      note: textOr(e.note, null), occurred_at: e.occurred_at, created_at: now,
    })
  }

  const haveNotes = new Set((await db.episodeNotes.toArray()).map((n) => `${n.item_id}:${n.season}:${n.episode}`))
  for (const n of backup.episodeNotes) {
    const itemId = restored.get(n.item_id)
    if (!itemId || haveNotes.has(`${itemId}:${n.season}:${n.episode}`)) continue
    plan.episodeNotes.push({
      id: await idFor(n.id), user_id: userId, item_id: itemId, season: n.season, episode: n.episode,
      note: textOr(n.note, null), rating: intOr(n.rating, null), created_at: textOr(n.created_at, now)!, updated_at: now,
    })
  }

  const haveLists = new Set((await db.lists.toArray()).map((l) => l.id))
  for (const l of backup.lists) {
    const id = await idFor(l.id)
    if (haveLists.has(id)) continue
    plan.lists.push({ id, owner_id: userId, name: l.name.slice(0, 80), created_at: textOr(l.created_at, now)!, updated_at: now })
    for (const e of backup.listEntries.filter((x) => x.list_id === l.id)) {
      plan.listEntries.push({
        id: await idFor(e.id), list_id: id, added_by: userId, kind: e.kind, title: e.title.slice(0, 300),
        poster_url: textOr(e.poster_url, null), source: e.source, source_id: textOr(e.source_id, null),
        year: intOr(e.year, null), texts: isObject(e.texts) ? e.texts : {}, position: e.position,
        watched_at: textOr(e.watched_at, null), created_at: textOr(e.created_at, now)!, updated_at: now,
      })
    }
  }
  return plan
}

export async function applyRestore(plan: RestorePlan, ownerName: string): Promise<void> {
  type Row = Record<string, unknown>
  // parents before children: the server checks that they exist
  // distinct, increasing moments: other devices page through rows by time
  let tick = Date.now() - (plan.items.length + plan.events.length + plan.episodeNotes.length)
  const moment = () => new Date(++tick).toISOString()
  for (const planned of plan.items) {
    const item = { ...planned, updated_at: moment() }
    await db.items.put(item)
    await enqueue('items', 'insert', item.id, item as unknown as Row)
  }
  for (const planned of plan.events) {
    const e = { ...planned, created_at: moment() }
    await db.events.put(e)
    await enqueue('events', 'insert', e.id, e as unknown as Row)
  }
  for (const planned of plan.episodeNotes) {
    const n = { ...planned, updated_at: moment() }
    await db.episodeNotes.put(n)
    await enqueue('episode_notes', 'insert', n.id, n as unknown as Row)
  }
  for (const l of plan.lists) {
    await db.lists.put(l)
    await db.listMembers.put({ list_id: l.id, user_id: l.owner_id, name: ownerName, created_at: l.created_at })
    await enqueue('lists', 'insert', l.id, l as unknown as Row)
  }
  for (const e of plan.listEntries) {
    await db.listEntries.put(e)
    await enqueue('list_entries', 'insert', e.id, e as unknown as Row)
  }
}
