import { useRef, useState } from 'react'
import { Sheet } from './Sheet'
import { useToast } from './Toast'
import { useAuth } from '../lib/auth'
import { accountName } from '../lib/username'
import { tr } from '../lib/i18n'

const MIN_LENGTH = 8

export function PasswordSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  // mounted only while open, so no password lingers in state afterwards
  if (!open) return null
  return <PasswordForm onClose={onClose} />
}

function PasswordForm({ onClose }: { onClose: () => void }) {
  const { changePassword, session } = useAuth()
  const toast = useToast()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inFlight = useRef(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (inFlight.current) return // a second submit would fail against the new password
    if (next.length < MIN_LENGTH) return setError(tr(`Mindestens ${MIN_LENGTH} Zeichen.`, `At least ${MIN_LENGTH} characters.`))
    if (next !== repeat) return setError(tr('Die neuen Passwörter stimmen nicht überein.', 'The new passwords do not match.'))
    if (next === current) {
      return setError(tr('Das neue Passwort muss sich vom alten unterscheiden.', 'The new password must differ from the old one.'))
    }
    inFlight.current = true
    setBusy(true)
    setError(null)
    try {
      await changePassword(current, next)
      toast.show(tr('Passwort geändert', 'Password changed'))
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Ändern fehlgeschlagen', 'Change failed'))
      inFlight.current = false
      setBusy(false)
    }
  }

  const field =
    'w-full rounded-lg border border-border bg-surface-2 px-4 py-3 outline-none focus:border-accent'

  return (
    <Sheet open title={tr('Passwort ändern', 'Change password')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        {/* helps password managers file the new password under the right account */}
        <input type="text" autoComplete="username" value={accountName(session?.user.email)} readOnly hidden />
        <input
          type="password"
          required
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          placeholder={tr('Aktuelles Passwort', 'Current password')}
          autoComplete="current-password"
          className={field}
        />
        <input
          type="password"
          required
          minLength={MIN_LENGTH}
          value={next}
          onChange={(e) => setNext(e.target.value)}
          placeholder={tr(`Neues Passwort (mind. ${MIN_LENGTH} Zeichen)`, `New password (min. ${MIN_LENGTH} characters)`)}
          autoComplete="new-password"
          className={field}
        />
        <input
          type="password"
          required
          minLength={MIN_LENGTH}
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
          placeholder={tr('Neues Passwort wiederholen', 'Repeat new password')}
          autoComplete="new-password"
          className={field}
        />
        {error && <p className="text-sm text-danger">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-lg bg-accent py-3 font-semibold text-white disabled:opacity-50"
        >
          {busy ? '…' : tr('Passwort speichern', 'Save password')}
        </button>
      </form>
    </Sheet>
  )
}
