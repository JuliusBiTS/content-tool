import { useRef, useState } from 'react'
import { Sheet } from './Sheet'
import { useToast } from './Toast'
import { useAuth } from '../lib/auth'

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
    if (next.length < MIN_LENGTH) return setError(`Mindestens ${MIN_LENGTH} Zeichen.`)
    if (next !== repeat) return setError('Die neuen Passwörter stimmen nicht überein.')
    if (next === current) return setError('Das neue Passwort muss sich vom alten unterscheiden.')
    inFlight.current = true
    setBusy(true)
    setError(null)
    try {
      await changePassword(current, next)
      toast.show('Passwort geändert')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ändern fehlgeschlagen')
      inFlight.current = false
      setBusy(false)
    }
  }

  const field =
    'w-full rounded-lg border border-border bg-surface-2 px-4 py-3 outline-none focus:border-accent'

  return (
    <Sheet open title="Passwort ändern" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        {/* helps password managers file the new password under the right account */}
        <input type="email" autoComplete="username" value={session?.user.email ?? ''} readOnly hidden />
        <input
          type="password"
          required
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          placeholder="Aktuelles Passwort"
          autoComplete="current-password"
          className={field}
        />
        <input
          type="password"
          required
          minLength={MIN_LENGTH}
          value={next}
          onChange={(e) => setNext(e.target.value)}
          placeholder={`Neues Passwort (mind. ${MIN_LENGTH} Zeichen)`}
          autoComplete="new-password"
          className={field}
        />
        <input
          type="password"
          required
          minLength={MIN_LENGTH}
          value={repeat}
          onChange={(e) => setRepeat(e.target.value)}
          placeholder="Neues Passwort wiederholen"
          autoComplete="new-password"
          className={field}
        />
        {error && <p className="text-sm text-danger">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-lg bg-accent py-3 font-semibold text-white disabled:opacity-50"
        >
          {busy ? '…' : 'Passwort speichern'}
        </button>
      </form>
    </Sheet>
  )
}
