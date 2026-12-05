import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { LibraryTabs } from '../components/LibraryTabs'
import { Poster } from '../components/Poster'
import { Icon } from '../components/Icon'
import { useListRefresh, useLists, useListsUnsupported } from '../hooks/useLists'
import { useAuth } from '../lib/auth'
import { tr } from '../lib/i18n'
import { createList } from '../lib/listRepo'
import { entryDisplay } from '../lib/listView'
import { accountName } from '../lib/username'

export function Lists() {
  const { userId, session } = useAuth()
  const navigate = useNavigate()
  const lists = useLists()
  const unsupported = useListsUnsupported()
  const [name, setName] = useState('')
  useListRefresh(30_000)

  async function create(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim() || !userId) return
    const list = await createList(userId, name, accountName(session?.user.email))
    setName('')
    navigate(`/lists/${list.id}`)
  }

  return (
    <div className="px-4 pb-28 pt-4 lg:px-8 lg:pb-10 lg:pt-8">
      <LibraryTabs />
      <h1 className="mb-1 text-xl font-bold lg:text-2xl">{tr('Listen', 'Lists')}</h1>
      <p className="mb-4 text-sm text-muted">
        {tr('Für dich allein oder gemeinsam mit Freunden.', 'Just for you, or together with friends.')}
      </p>

      {unsupported && (
        <p className="mb-4 rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm text-danger">
          {tr(
            'Die Datenbank kennt Listen noch nicht. Sie bleiben auf diesem Gerät, bis das Update eingespielt ist.',
            'The database does not know about lists yet. They stay on this device until it has been updated.',
          )}
        </p>
      )}

      <form onSubmit={create} className="mb-5 flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          placeholder={tr('Neue Liste, z. B. „Zusammen schauen“', 'New list, e.g. “Watch together”')}
          className="min-w-0 flex-1 rounded-lg border border-border bg-surface-2 px-4 py-2.5 outline-none focus:border-accent"
        />
        <button type="submit" disabled={!name.trim()} className="rounded-lg bg-accent px-4 font-semibold text-white disabled:opacity-50">
          {tr('Anlegen', 'Create')}
        </button>
      </form>

      {lists?.length === 0 && <p className="mt-10 text-center text-sm text-muted">{tr('Noch keine Liste.', 'No lists yet.')}</p>}

      <div className="grid gap-3 lg:grid-cols-2">
        {lists?.map(({ list, members, open, posters }) => (
          <Link key={list.id} to={`/lists/${list.id}`} className="flex gap-3 rounded-card border border-border bg-surface p-3">
            <div className="grid h-20 w-20 shrink-0 grid-cols-2 grid-rows-2 gap-px overflow-hidden rounded-lg bg-surface-2">
              {posters.map((e) => (
                <Poster key={e.id} url={entryDisplay(e).poster} title="" kind={e.kind} className="h-full w-full rounded-none" />
              ))}
            </div>
            <div className="flex min-w-0 flex-col justify-center">
              <span className="truncate font-semibold">{list.name}</span>
              <span className="text-xs text-muted">
                {open} {open === 1 ? tr('Titel offen', 'title to watch') : tr('Titel offen', 'titles to watch')}
              </span>
              <span className="truncate text-xs text-muted">
                {members.length > 1 && <Icon name="users" className="mr-1" />}
                {members.length > 1
                  ? members.map((m) => (m.user_id === userId ? tr('du', 'you') : m.name)).join(', ')
                  : tr('Nur du', 'Only you')}
              </span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
