import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Sheet } from './Sheet'
import { useAuth } from '../lib/auth'
import { db } from '../lib/db'
import { tr } from '../lib/i18n'
import { addEntry, createList, removeEntry } from '../lib/listRepo'
import { accountName } from '../lib/username'
import type { Item } from '../lib/types'

/** Tick the lists a library title should be on. */
export function AddToListSheet({ item, open, onClose }: { item: Item; open: boolean; onClose: () => void }) {
  const { userId, session } = useAuth()
  const [name, setName] = useState('')
  const lists = useLiveQuery(() => db.lists.orderBy('id').toArray())
  const entries = useLiveQuery(() => db.listEntries.toArray())

  const onList = (listId: string) =>
    entries?.find(
      (e) =>
        e.list_id === listId &&
        !e.watched_at &&
        e.source === item.source &&
        (item.source_id ? e.source_id === item.source_id : e.title === item.title),
    )

  const put = (listId: string) =>
    addEntry(listId, userId!, {
      kind: item.kind,
      title: item.title,
      poster_url: item.poster_url,
      source: item.source,
      source_id: item.source_id,
      year: item.metadata.year ?? null,
      lang: item.metadata.lang ?? 'de',
    })

  async function createAndAdd(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim() || !userId) return
    const list = await createList(userId, name, accountName(session?.user.email))
    await put(list.id)
    setName('')
  }

  return (
    <Sheet open={open} onClose={onClose} title={tr('Zu Liste hinzufügen', 'Add to a list')}>
      <ul className="space-y-1.5">
        {(lists ?? [])
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((l) => {
            const entry = onList(l.id)
            return (
              <li key={l.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-sm">
                  <input
                    type="checkbox"
                    checked={!!entry}
                    onChange={() => void (entry ? removeEntry(entry) : put(l.id))}
                    className="h-5 w-5 accent-[var(--color-accent)]"
                  />
                  <span className="min-w-0 flex-1 truncate">{l.name}</span>
                </label>
              </li>
            )
          })}
      </ul>
      {lists?.length === 0 && <p className="text-sm text-muted">{tr('Noch keine Liste.', 'No lists yet.')}</p>}

      <form onSubmit={createAndAdd} className="mt-4 flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          placeholder={tr('Neue Liste…', 'New list…')}
          className="min-w-0 flex-1 rounded-lg border border-border bg-surface-2 px-3 py-2.5 text-sm outline-none focus:border-accent"
        />
        <button type="submit" disabled={!name.trim()} className="rounded-lg bg-accent px-4 text-sm font-semibold text-white disabled:opacity-50">
          {tr('Anlegen', 'Create')}
        </button>
      </form>
      <Link to="/lists" onClick={onClose} className="mt-4 block text-center text-sm text-accent">
        {tr('Alle Listen', 'All lists')} →
      </Link>
    </Sheet>
  )
}
