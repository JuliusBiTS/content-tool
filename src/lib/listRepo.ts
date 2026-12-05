/** Write path for lists: local cache + outbox, like repo.ts for the library. */
import { db } from './db'
import { getLang, tr, type Lang } from './i18n'
import { nextPosition, planMove, splitEntries } from './listOrder'
import { isMissingTable } from './listSync'
import { enqueue } from './repo'
import { hasSupabaseConfig, supabase } from './supabase'
import { runSync } from './sync'
import type { ListEntry, MediaKind, MetaSource, SharedList } from './types'

const now = () => new Date().toISOString()
export const MAX_LIST_NAME = 80

export async function createList(userId: string, name: string, ownerName: string): Promise<SharedList> {
  const ts = now()
  const list: SharedList = {
    id: crypto.randomUUID(),
    owner_id: userId,
    name: name.trim().slice(0, MAX_LIST_NAME),
    created_at: ts,
    updated_at: ts,
  }
  await db.lists.add(list)
  await db.listMembers.put({ list_id: list.id, user_id: userId, name: ownerName, created_at: ts })
  await enqueue('lists', 'insert', list.id, list as unknown as Record<string, unknown>)
  return list
}

export async function renameList(list: SharedList, name: string): Promise<void> {
  const clean = name.trim().slice(0, MAX_LIST_NAME)
  if (!clean || clean === list.name) return
  await db.lists.update(list.id, { name: clean })
  await enqueue('lists', 'update', list.id, { name: clean })
}

async function forgetList(id: string): Promise<void> {
  const entries = await db.listEntries.where('list_id').equals(id).primaryKeys()
  await db.listEntries.bulkDelete(entries)
  await db.listMembers.where('list_id').equals(id).delete()
  await db.lists.delete(id)
}

/** owner only; entries and memberships go with it */
export async function deleteList(list: SharedList): Promise<void> {
  await forgetList(list.id)
  await enqueue('lists', 'delete', list.id, {})
}

export interface NewEntry {
  kind: MediaKind
  title: string
  poster_url: string | null
  source: MetaSource
  source_id: string | null
  year: number | null
  /** language the title and poster are in */
  lang?: Lang
}

const sameTitle = (e: ListEntry, n: NewEntry) =>
  e.source === n.source &&
  (n.source_id ? e.source_id === n.source_id : e.title.toLowerCase() === n.title.toLowerCase())

/** Append a title; adding it twice returns the existing entry. */
export async function addEntry(listId: string, userId: string, input: NewEntry): Promise<ListEntry> {
  const entries = await db.listEntries.where('list_id').equals(listId).toArray()
  const existing = entries.find((e) => sameTitle(e, input))
  if (existing) {
    // asking for it again puts a ticked-off title back on the list
    if (existing.watched_at) await setEntryWatched(existing, false)
    return existing
  }
  const ts = now()
  const title = input.title.slice(0, 300) || tr('Unbenannt', 'Untitled')
  const entry: ListEntry = {
    id: crypto.randomUUID(),
    list_id: listId,
    added_by: userId,
    kind: input.kind,
    title,
    poster_url: input.poster_url,
    source: input.source,
    source_id: input.source_id,
    year: input.year,
    texts: { [input.lang ?? getLang()]: { title, poster_url: input.poster_url } },
    position: nextPosition(entries),
    watched_at: null,
    created_at: ts,
    updated_at: ts,
  }
  await db.listEntries.add(entry)
  await enqueue('list_entries', 'insert', entry.id, entry as unknown as Record<string, unknown>)
  return entry
}

async function patchEntry(id: string, patch: Partial<ListEntry>): Promise<void> {
  const full = { ...patch, updated_at: now() }
  if (!(await db.listEntries.update(id, full))) return
  await enqueue('list_entries', 'update', id, full as Record<string, unknown>)
}

export async function removeEntry(entry: ListEntry): Promise<void> {
  await db.listEntries.delete(entry.id)
  await enqueue('list_entries', 'delete', entry.id, {})
}

/** "watched" is shared: it means the group has seen it */
export async function setEntryWatched(entry: ListEntry, watched: boolean): Promise<void> {
  if (watched) return patchEntry(entry.id, { watched_at: now() })
  // back to the end of the queue
  const entries = await db.listEntries.where('list_id').equals(entry.list_id).toArray()
  return patchEntry(entry.id, { watched_at: null, position: nextPosition(entries) })
}

export async function moveEntry(listId: string, entryId: string, toIndex: number): Promise<void> {
  const entries = await db.listEntries.where('list_id').equals(listId).toArray()
  for (const [id, position] of planMove(splitEntries(entries).open, entryId, toIndex)) {
    await patchEntry(id, { position })
  }
}

/** remember a title in another language, so each reader sees their own */
export async function addEntryText(
  entryId: string,
  lang: Lang,
  text: { title: string; poster_url: string | null },
): Promise<void> {
  const entry = await db.listEntries.get(entryId)
  if (!entry || entry.texts?.[lang]) return
  await patchEntry(entryId, { texts: { ...entry.texts, [lang]: text } })
}

// ---------- sharing (needs a connection) ----------

function sharingError(e: { message?: string; code?: string }): Error {
  const m = e.message ?? ''
  if (e.code === 'PGRST202' || isMissingTable(e)) {
    return new Error(tr('Die Datenbank braucht noch das Update für Listen.', 'The database still needs the update for lists.'))
  }
  if (m.includes('invite_invalid')) {
    return new Error(tr('Dieser Einladungslink ist ungültig oder abgelaufen.', 'This invite link is invalid or has expired.'))
  }
  if (m.includes('fetch') || m.includes('network')) {
    return new Error(tr('Keine Verbindung zum Server.', 'Cannot reach the server.'))
  }
  return new Error(m || tr('Das hat nicht geklappt.', 'That did not work.'))
}

const needsServer = () => {
  if (!hasSupabaseConfig) throw new Error(tr('Teilen geht nur mit Server.', 'Sharing needs the server.'))
}

/** owner: a link others can join with (valid 14 days) */
export async function inviteLink(listId: string): Promise<string> {
  needsServer()
  await runSync() // the list itself must have arrived on the server
  const { data, error } = await supabase.rpc('create_list_invite', { p_list: listId })
  if (error) throw sharingError(error)
  return `${location.origin}/join/${data as string}`
}

export async function joinList(code: string): Promise<string> {
  needsServer()
  if (!/^[0-9a-f-]{36}$/i.test(code)) throw sharingError({ message: 'invite_invalid' })
  const { data, error } = await supabase.rpc('join_list', { p_code: code })
  if (error) throw sharingError(error)
  await runSync()
  return data as string
}

/** leave a list, or (as owner) remove someone from it */
export async function removeMember(listId: string, userId: string, isSelf: boolean): Promise<void> {
  needsServer()
  const { error } = await supabase.from('list_members').delete().eq('list_id', listId).eq('user_id', userId)
  if (error) throw sharingError(error)
  if (isSelf) await forgetList(listId)
  else await db.listMembers.delete([listId, userId])
  await runSync()
}
