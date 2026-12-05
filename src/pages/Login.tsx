import { useState } from 'react'
import { LanguageSwitch } from '../components/LanguageSwitch'
import { useAuth } from '../lib/auth'
import { isUsernameAccount, loginToEmail } from '../lib/username'
import { tr } from '../lib/i18n'

type Mode = 'in' | 'forgot'

export function Login() {
  const { signIn, sendPasswordReset } = useAuth()
  const [mode, setMode] = useState<Mode>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    setMsg(null)
    try {
      const address = loginToEmail(email)
      if (!address) {
        throw new Error(tr('Bitte Benutzername oder E-Mail-Adresse prüfen.', 'Please check the user name or e-mail address.'))
      }
      if (mode === 'in') {
        await signIn(address, password)
      } else {
        if (isUsernameAccount(address)) {
          throw new Error(
            tr('Konten mit Benutzername haben keine E-Mail. Der Betreiber kann dir ein neues Passwort setzen.', 'Accounts with a user name have no e-mail. The owner of this site can set a new password for you.'),
          )
        }
        await sendPasswordReset(address)
        setMsg(tr('Falls es ein Konto gibt, ist eine E-Mail mit Link unterwegs.', 'If the account exists, an e-mail with a link is on its way.'))
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : tr('Fehler', 'Error'))
    } finally {
      setBusy(false)
    }
  }

  const title = mode === 'in' ? tr('Anmelden', 'Sign in') : tr('Link senden', 'Send link')

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-6 py-12">
      <div className="mb-8 text-center">
        <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-accent text-2xl">
          ▶
        </div>
        <h1 className="text-2xl font-bold">MediaLog</h1>
        <p className="mt-1 text-sm text-muted">
          {tr('Serien, Filme, Anime & Bücher — Fortschritt in einem Tap.', 'Series, movies, anime & books — track progress in one tap.')}
        </p>
      </div>

      <form onSubmit={submit} className="space-y-3">
        <input
          type="text"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={tr('Benutzername oder E-Mail', 'User name or e-mail')}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="w-full rounded-lg border border-border bg-surface-2 px-4 py-3 outline-none focus:border-accent"
        />
        {mode !== 'forgot' && (
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={tr('Passwort', 'Password')}
            autoComplete="current-password"
            className="w-full rounded-lg border border-border bg-surface-2 px-4 py-3 outline-none focus:border-accent"
          />
        )}

        {err && <p className="text-sm text-danger">{err}</p>}
        {msg && <p className="text-sm text-success">{msg}</p>}

        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-lg bg-accent py-3 font-semibold text-white disabled:opacity-50"
        >
          {busy ? '…' : title}
        </button>
      </form>

      <div className="mt-4 flex flex-col items-center gap-2 text-sm text-muted">
        {mode === 'in' && (
          <>
            <button onClick={() => switchMode('forgot')}>{tr('Passwort vergessen?', 'Forgot your password?')}</button>
            <p className="mt-2 text-center text-xs">
              {tr('Noch kein Konto? Zugänge werden vom Betreiber angelegt.', 'No account yet? Accounts are created by the owner of this site.')}
            </p>
          </>
        )}
        {mode === 'forgot' && (
          <>
            <p className="text-center text-xs">
              {tr('Kommt keine Mail an? Dann kann dir der Betreiber ein neues Passwort setzen.', 'No e-mail arriving? The owner of this site can set a new password for you.')}
            </p>
            <button onClick={() => switchMode('in')}>{tr('Zurück zur Anmeldung', 'Back to sign in')}</button>
          </>
        )}
      </div>

      <div className="mt-8 flex justify-center">
        <LanguageSwitch signedIn={false} />
      </div>
    </div>
  )

  function switchMode(m: Mode) {
    setMode(m)
    setErr(null)
    setMsg(null)
  }
}
