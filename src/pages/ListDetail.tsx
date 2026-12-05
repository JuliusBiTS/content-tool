import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ListSearchSheet } from '../components/ListSearchSheet'
import { Poster } from '../components/Poster'
import { Icon } from '../components/Icon'
import { SortableList } from '../components/SortableList'
import { useToast } from '../components/Toast'
import { useEntryTexts, useListRefresh, useListView, type ListView } from '../hooks/useLists'
import { useAuth } from '../lib/auth'
import { tr } from '../lib/i18n'
import { KIND_LABEL } from '../lib/kinds'
import { deleteList, inviteLink, moveEntry, removeEntry, removeMember, renameList, setEntryWatched } from '../lib/listRepo'
import { entryAsResult, entryDisplay } from '../lib/listView'
import { addFromSearch } from '../lib/repo'
import type { ItemStatus, ListEntry, SharedList } from '../lib/types'

const STATUS: Record<ItemStatus, string> = {
  watching: tr('Schaue', 'Watching'),
  planned: tr('Geplant', 'Planned'),
  paused: tr('Pausiert', 'Paused'),
  done: tr('Fertig', 'Done'),
  dropped: tr('Abgebrochen', 'Dropped'),
}

export function ListDetail() {
  const { id } = useParams()
  const { userId, localOnly } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const view = useListView(id)
  const [searchOpen, setSearchOpen] = useState(false)
  useListRefresh()
  useEntryTexts(view ? [...view.open, ...view.watched] : [])

  if (!view) return <div className="p-8 text-center text-muted">{tr('Lädt…', 'Loading…')}</div>
  const { list, open, watched } = view
  if (!list || !userId) {
    return (
      <div className="p-8 text-center text-muted">
        {tr('Diese Liste gibt es nicht (mehr).', 'This list does not exist (any more).')}{' '}
        <Link to="/lists" className="text-accent">
          {tr('Alle Listen', 'All lists')}
        </Link>
      </div>
    )
  }
  const owner = list.owner_id === userId

  const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : tr('Das hat nicht geklappt.', 'That did not work.'))

  const nameOf = (userIdOf: string | null) =>
    userIdOf === userId ? tr('dir', 'you') : (view.members.find((m) => m.user_id === userIdOf)?.name ?? tr('jemandem', 'someone'))

  const row = (e: ListEntry) => (
    <EntryRow
      entry={e}
      view={view}
      addedBy={view.members.length > 1 ? nameOf(e.added_by) : null}
      onAddToLibrary={async () => {
        const item = await addFromSearch(entryAsResult(e), { userId, status: 'planned' })
        toast.show(tr(`„${item.title}“ in deiner Bibliothek`, `“${item.title}” added to your library`))
      }}
    />
  )

  return (
    <div className="px-4 pb-28 pt-4 lg:px-8 lg:pb-10 lg:pt-8">
      <Link to="/lists" className="text-sm text-muted">
        <Icon name="back" className="mr-1" />
        {tr('Listen', 'Lists')}
      </Link>
      <ListTitle list={list} editable={owner} />

      <Sharing view={view} userId={userId} owner={owner} localOnly={localOnly} onError={fail} />

      <button onClick={() => setSearchOpen(true)} className="mb-4 w-full rounded-lg bg-accent py-3 font-semibold text-white">
        + {tr('Titel hinzufügen', 'Add titles')}
      </button>

      {open.length === 0 && (
        <p className="my-8 text-center text-sm text-muted">{tr('Nichts offen. Füge etwas hinzu!', 'Nothing queued. Add something!')}</p>
      )}
      <SortableList rows={open} onMove={(entryId, to) => void moveEntry(list.id, entryId, to)} render={row} />

      {watched.length > 0 && (
        <details className="mt-6">
          <summary className="cursor-pointer text-sm font-semibold text-muted">
            {tr('Gesehen', 'Watched')} ({watched.length})
          </summary>
          <ul className="mt-2 space-y-2 opacity-70">
            {watched.map((e) => (
              <li key={e.id} className="rounded-card border border-border bg-surface pl-3">
                {row(e)}
              </li>
            ))}
          </ul>
        </details>
      )}

      {owner && (
        <button
          onClick={async () => {
            if (!confirm(tr(`Liste „${list.name}“ für alle löschen?`, `Delete the list “${list.name}” for everyone?`))) return
            await deleteList(list)
            navigate('/lists', { replace: true })
          }}
          className="mt-8 w-full rounded-lg border border-danger/40 py-2.5 text-sm text-danger"
        >
          {tr('Liste löschen', 'Delete list')}
        </button>
      )}

      <ListSearchSheet open={searchOpen} listId={list.id} userId={userId} entries={[...open, ...watched]} onClose={() => setSearchOpen(false)} />
    </div>
  )
}

function ListTitle({ list, editable }: { list: SharedList; editable: boolean }) {
  const [draft, setDraft] = useState<string | null>(null)
  if (draft != null) {
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void renameList(list, draft)
          setDraft(null)
        }}
        className="my-2 flex gap-2"
      >
        <input
          autoFocus
          value={draft}
          maxLength={80}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setDraft(null)}
          aria-label={tr('Name der Liste', 'List name')}
          className="min-w-0 flex-1 rounded-lg border border-border bg-surface-2 px-3 py-2 text-lg outline-none focus:border-accent"
        />
        <button type="submit" className="rounded-lg bg-accent px-4 text-sm font-semibold text-white">
          {tr('Speichern', 'Save')}
        </button>
      </form>
    )
  }
  return (
    <div className="my-2 flex items-center gap-2">
      <h1 className="min-w-0 truncate text-xl font-bold lg:text-2xl">{list.name}</h1>
      {editable && (
        <button onClick={() => setDraft(list.name)} aria-label={tr('Umbenennen', 'Rename')} className="text-muted">
          <Icon name="pencil" size={18} />
        </button>
      )}
    </div>
  )
}

function Sharing({
  view,
  userId,
  owner,
  localOnly,
  onError,
}: {
  view: ListView
  userId: string
  owner: boolean
  localOnly: boolean
  onError: (e: unknown) => void
}) {
  const toast = useToast()
  const navigate = useNavigate()
  const [link, setLink] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const list = view.list!

  async function invite() {
    setBusy(true)
    try {
      const url = await inviteLink(list.id)
      setLink(url)
      if (navigator.share) await navigator.share({ title: list.name, url }).catch(() => {})
      else {
        await navigator.clipboard.writeText(url).then(
          () => toast.show(tr('Link kopiert', 'Link copied')),
          () => {},
        )
      }
    } catch (e) {
      onError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mb-4 rounded-card border border-border bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2">
        {view.members.map((m) => (
          <span key={m.user_id} className="flex items-center gap-1.5 rounded-full border border-border py-1 pl-3 pr-2 text-sm">
            {m.user_id === userId ? tr('Du', 'You') : m.name}
            {m.user_id === list.owner_id && <Icon name="star" filled size={11} className="text-muted" />}
            {owner && m.user_id !== userId && (
              <button
                aria-label={tr(`${m.name} entfernen`, `Remove ${m.name}`)}
                onClick={async () => {
                  if (!confirm(tr(`${m.name} aus der Liste entfernen?`, `Remove ${m.name} from this list?`))) return
                  setLink(null)
                  await removeMember(list.id, m.user_id, false).catch(onError)
                }}
                className="text-muted"
              >
                <Icon name="close" size={14} />
              </button>
            )}
          </span>
        ))}
        {owner && !localOnly && (
          <button onClick={() => void invite()} disabled={busy} className="rounded-full bg-accent-soft px-3 py-1 text-sm disabled:opacity-50">
            <Icon name="link" className="mr-1.5" />
            {tr('Einladen', 'Invite')}
          </button>
        )}
        {!owner && (
          <button
            onClick={async () => {
              if (!confirm(tr('Diese Liste verlassen?', 'Leave this list?'))) return
              try {
                await removeMember(list.id, userId, true)
                navigate('/lists', { replace: true })
              } catch (e) {
                onError(e)
              }
            }}
            className="ml-auto text-sm text-muted underline"
          >
            {tr('Verlassen', 'Leave')}
          </button>
        )}
      </div>
      {link && (
        <div className="mt-3">
          <input
            readOnly
            value={link}
            onFocus={(e) => e.target.select()}
            aria-label={tr('Einladungslink', 'Invite link')}
            className="w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-xs"
          />
          <p className="mt-1 text-xs text-muted">
            {tr(
              '14 Tage gültig. Wer den Link hat und ein Konto hier besitzt, kann beitreten.',
              'Valid for 14 days. Anyone with this link and an account here can join.',
            )}
          </p>
        </div>
      )}
    </div>
  )
}

function EntryRow({
  entry,
  view,
  addedBy,
  onAddToLibrary,
}: {
  entry: ListEntry
  view: ListView
  addedBy: string | null
  onAddToLibrary: () => Promise<void>
}) {
  const mine = view.mine.get(entry.id)
  const shown = entryDisplay(entry, mine)
  const [busy, setBusy] = useState(false)
  const done = !!entry.watched_at

  return (
    <div className="flex items-center gap-3 py-2 pr-2">
      <Poster url={shown.poster} title={shown.title} kind={entry.kind} className="h-16 w-11" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{shown.title}</div>
        <div className="truncate text-xs text-muted">
          {KIND_LABEL[entry.kind]}
          {entry.year ? ` · ${entry.year}` : ''}
          {addedBy ? ` · ${tr('von', 'added by')} ${addedBy}` : ''}
        </div>
        <div className="mt-0.5 text-[11px]">
          {mine ? (
            <Link to={`/item/${mine.id}`} className="text-accent">
              {tr('Bei dir', 'Yours')}: {STATUS[mine.status]}
            </Link>
          ) : (
            entry.source_id && (
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true)
                  await onAddToLibrary().finally(() => setBusy(false))
                }}
                className="text-muted underline decoration-dotted disabled:opacity-50"
              >
                + {tr('In meine Bibliothek', 'Add to my library')}
              </button>
            )
          )}
        </div>
      </div>
      <button
        onClick={() => void setEntryWatched(entry, !done)}
        aria-label={done ? tr('Wieder auf die Liste', 'Put back on the list') : tr('Als gesehen abhaken', 'Tick off as watched')}
        title={done ? tr('Wieder auf die Liste', 'Put back on the list') : tr('Als gesehen abhaken', 'Tick off as watched')}
        className={'grid h-9 w-9 shrink-0 place-items-center rounded-full border ' + (done ? 'border-accent bg-accent-soft' : 'border-border text-muted')}
      >
        <Icon name={done ? 'refresh' : 'check'} size={18} />
      </button>
      <button onClick={() => void removeEntry(entry)} aria-label={tr('Von der Liste entfernen', 'Remove from the list')} className="shrink-0 px-1 text-muted">
        <Icon name="close" size={18} />
      </button>
    </div>
  )
}
