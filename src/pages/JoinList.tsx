import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { tr } from '../lib/i18n'
import { joinList } from '../lib/listRepo'

/** Target of an invite link. Joining needs a click: a link alone adds nobody. */
export function JoinList() {
  const { code } = useParams()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function join() {
    setBusy(true)
    setError(null)
    try {
      const id = await joinList(code ?? '')
      navigate(`/lists/${id}`, { replace: true })
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('Das hat nicht geklappt.', 'That did not work.'))
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-sm px-6 py-16 text-center">
      <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-accent-soft text-accent">
        <Icon name="users" size={30} />
      </div>
      <h1 className="mt-3 text-xl font-bold">{tr('Einladung zu einer Liste', 'You are invited to a list')}</h1>
      <p className="mt-2 text-sm text-muted">
        {tr(
          'Ihr könnt gemeinsam Titel hinzufügen und sortieren. Deine Bibliothek bleibt privat.',
          'You can add and reorder titles together. Your library stays private.',
        )}
      </p>
      {error && <p className="mt-4 text-sm text-danger">{error}</p>}
      <button onClick={() => void join()} disabled={busy} className="mt-6 w-full rounded-lg bg-accent py-3 font-semibold text-white disabled:opacity-50">
        {busy ? '…' : tr('Beitreten', 'Join')}
      </button>
      <Link to="/lists" className="mt-3 block text-sm text-muted">
        {tr('Nicht jetzt', 'Not now')}
      </Link>
    </div>
  )
}
