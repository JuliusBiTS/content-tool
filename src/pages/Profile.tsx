import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth'
import {
  subscribeSync,
  resetSyncCache,
  retryFailedSync,
  flushOutbox,
  type SyncState,
} from '../lib/sync'
import { refreshAll } from '../lib/refresh'
import { useAllItems } from '../hooks/useData'
import { ImportSheet } from '../components/ImportSheet'
import { NetflixImportSheet } from '../components/NetflixImportSheet'
import { PasswordSheet } from '../components/PasswordSheet'
import { LanguageSwitch } from '../components/LanguageSwitch'
import { accountName } from '../lib/username'
import { exportJson, exportCsv } from '../lib/export'
import {
  soundEnabled,
  setSoundEnabled,
  punchSound,
  spoilerGuard,
  setSpoilerGuard,
} from '../lib/fx'
import {
  pushStatus,
  enablePush,
  disablePush,
  pushSupported,
} from '../lib/push'
import { tr, locale } from '../lib/i18n'

export function Profile() {
  const { session, localOnly, signOut } = useAuth()
  const items = useAllItems()
  const [s, setS] = useState<SyncState | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [netflixOpen, setNetflixOpen] = useState(false)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [sound, setSound] = useState(soundEnabled())
  const [spoilers, setSpoilers] = useState(spoilerGuard())
  const [push, setPush] = useState<
    'unsupported' | 'off' | 'on' | 'denied' | 'busy'
  >('off')
  useEffect(() => subscribeSync(setS), [])
  useEffect(() => {
    void pushStatus().then(setPush)
  }, [])

  async function logout() {
    setLeaving(true)
    const left = await flushOutbox()
    const sure =
      left === 0 ||
      confirm(
        tr(
          `${left} ${left === 1 ? 'Änderung ist' : 'Änderungen sind'} noch nicht synchronisiert und ${left === 1 ? 'geht' : 'gehen'} beim Abmelden verloren. Trotzdem abmelden?`,
          `${left} ${left === 1 ? 'change has' : 'changes have'} not been synced yet and will be lost when you sign out. Sign out anyway?`,
        ),
      )
    if (!sure) return setLeaving(false)
    try {
      await signOut()
    } catch (e) {
      setLeaving(false)
      alert(e instanceof Error ? e.message : tr('Abmelden fehlgeschlagen', 'Signing out failed'))
    }
  }

  async function togglePush() {
    if (push === 'on') {
      setPush('busy')
      await disablePush()
      setPush('off')
    } else {
      setPush('busy')
      const r = await enablePush()
      setPush(r === 'on' ? 'on' : r === 'denied' ? 'denied' : 'off')
    }
  }

  return (
    <div className="mx-auto max-w-xl px-4 pb-28 pt-4 lg:px-8 lg:pb-10 lg:pt-8">
      <h1 className="mb-4 text-xl font-bold lg:text-2xl">{tr('Profil', 'Profile')}</h1>

      <div className="rounded-card border border-border bg-surface p-4">
        <div className="text-sm text-muted">{tr('Angemeldet als', 'Signed in as')}</div>
        <div className="font-medium">
          {localOnly ? tr('Lokaler Modus (kein Backend)', 'Local mode (no server)') : accountName(session?.user.email)}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 rounded-card border border-border bg-surface p-4 text-sm">
        <span>{tr('Sprache', 'Language')}</span>
        <LanguageSwitch signedIn={!!session} />
      </div>

      <div className="mt-4 rounded-card border border-border bg-surface p-4 text-sm">
        <Row label={tr('Titel gesamt', 'Titles')} value={items?.length ?? '…'} />
        <Row label={tr('Offene Syncs', 'Waiting to sync')} value={s?.pending ?? 0} />
        {!!s?.quarantined && <Row label={tr('Vom Server abgelehnt', 'Rejected by the server')} value={s.quarantined} />}
        <Row
          label={tr('Letzter Sync', 'Last sync')}
          value={
            s?.lastSyncedAt
              ? new Date(s.lastSyncedAt).toLocaleTimeString(locale())
              : '—'
          }
        />
      </div>

      {s?.error && (
        <p className="mt-3 rounded-lg border border-danger/40 bg-danger/10 p-3 text-xs text-danger">
          {s.error}
        </p>
      )}

      {pushSupported() && (
        <label className="mt-4 flex items-center justify-between rounded-card border border-border bg-surface p-4 text-sm">
          <span>
            {tr('Benachrichtigung bei neuen Folgen', 'New episode notifications')}
            <span className="block text-xs text-muted">
              {push === 'denied'
                ? tr('Im Browser blockiert — in den Website-Einstellungen erlauben', 'Blocked by the browser — allow it in the site settings')
                : tr('Push, wenn eine Folge deiner laufenden Serien ausgestrahlt wird', 'A push when an episode of a show you follow airs')}
            </span>
          </span>
          <input
            type="checkbox"
            disabled={push === 'busy' || push === 'denied'}
            checked={push === 'on'}
            onChange={() => void togglePush()}
            className="h-5 w-5 accent-[var(--color-accent)]"
          />
        </label>
      )}

      <label className="mt-4 flex items-center justify-between rounded-card border border-border bg-surface p-4 text-sm">
        <span>
          {tr('Spoiler-Schutz', 'Spoiler protection')}
          <span className="block text-xs text-muted">
            {tr('Titel & Bilder ungesehener Folgen unscharf', 'Blur titles and images of unwatched episodes')}
          </span>
        </span>
        <input
          type="checkbox"
          checked={spoilers}
          onChange={(e) => {
            setSpoilers(e.target.checked)
            setSpoilerGuard(e.target.checked)
          }}
          className="h-5 w-5 accent-[var(--color-accent)]"
        />
      </label>

      <label className="mt-4 flex items-center justify-between rounded-card border border-border bg-surface p-4 text-sm">
        <span>
          {tr('Sound-Effekt beim Loggen', 'Sound when logging')}
          <span className="block text-xs text-muted">{tr('Leiser „Tick“ bei „+1“', 'A quiet tick on “+1”')}</span>
        </span>
        <input
          type="checkbox"
          checked={sound}
          onChange={(e) => {
            setSound(e.target.checked)
            setSoundEnabled(e.target.checked)
            if (e.target.checked) punchSound()
          }}
          className="h-5 w-5 accent-[var(--color-accent)]"
        />
      </label>

      <div className="mt-4 space-y-2">
        <button
          onClick={() => setImportOpen(true)}
          className="w-full rounded-lg border border-border py-2.5 text-sm"
        >
          {tr('Aus Letterboxd importieren', 'Import from Letterboxd')}
        </button>
        <button
          onClick={() => setNetflixOpen(true)}
          className="w-full rounded-lg border border-border py-2.5 text-sm"
        >
          {tr('Aus Netflix importieren', 'Import from Netflix')}
        </button>
        <div className="flex gap-2">
          <button
            onClick={() => void exportJson()}
            className="flex-1 rounded-lg border border-border py-2.5 text-sm"
          >
            {tr('Export JSON', 'Export JSON')}
          </button>
          <button
            onClick={() => void exportCsv()}
            className="flex-1 rounded-lg border border-border py-2.5 text-sm"
          >
            {tr('Export CSV', 'Export CSV')}
          </button>
        </div>
        {!localOnly && (
          <button
            onClick={() => void refreshAll({ force: true })}
            className="w-full rounded-lg border border-border py-2.5 text-sm"
          >
            {tr('Jetzt synchronisieren & neue Folgen prüfen', 'Sync now & check for new episodes')}
          </button>
        )}
        {!localOnly && (!!s?.quarantined || !!s?.error) && (
          <button
            onClick={() => void retryFailedSync()}
            className="w-full rounded-lg border border-accent bg-accent-soft py-2.5 text-sm"
          >
            {tr('Abgelehnte erneut senden', 'Retry rejected changes')}
          </button>
        )}
        <button
          onClick={async () => {
            if (confirm(tr('Lokalen Cache leeren und neu laden? (Server-Daten bleiben)', 'Clear the local cache and reload? (Data on the server stays.)'))) {
              await resetSyncCache()
              location.reload()
            }
          }}
          className="w-full rounded-lg border border-border py-2.5 text-sm text-muted"
        >
          {tr('Lokalen Cache zurücksetzen', 'Reset local cache')}
        </button>
        {!localOnly && (
          <button
            onClick={() => setPasswordOpen(true)}
            className="w-full rounded-lg border border-border py-2.5 text-sm"
          >
            {tr('Passwort ändern', 'Change password')}
          </button>
        )}
        {!localOnly && (
          <button
            onClick={() => void logout()}
            disabled={leaving}
            className="w-full rounded-lg border border-danger/40 py-2.5 text-sm text-danger disabled:opacity-50"
          >
            {leaving ? tr('Melde ab…', 'Signing out…') : tr('Abmelden', 'Sign out')}
          </button>
        )}
      </div>

      <p className="mt-8 text-center text-xs text-muted">MediaLog · v0.1</p>

      <ImportSheet open={importOpen} onClose={() => setImportOpen(false)} />
      <NetflixImportSheet open={netflixOpen} onClose={() => setNetflixOpen(false)} />
      <PasswordSheet open={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </div>
  )
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between py-1">
      <span className="text-muted">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  )
}
