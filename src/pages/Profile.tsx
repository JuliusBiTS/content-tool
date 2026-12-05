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
        `${left} ${left === 1 ? 'Änderung ist' : 'Änderungen sind'} noch nicht synchronisiert und ${
          left === 1 ? 'geht' : 'gehen'
        } beim Abmelden verloren. Trotzdem abmelden?`,
      )
    if (!sure) return setLeaving(false)
    try {
      await signOut()
    } catch (e) {
      setLeaving(false)
      alert(e instanceof Error ? e.message : 'Abmelden fehlgeschlagen')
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
      <h1 className="mb-4 text-xl font-bold lg:text-2xl">Profil</h1>

      <div className="rounded-card border border-border bg-surface p-4">
        <div className="text-sm text-muted">Angemeldet als</div>
        <div className="font-medium">
          {localOnly ? 'Lokaler Modus (kein Backend)' : session?.user.email}
        </div>
      </div>

      <div className="mt-4 rounded-card border border-border bg-surface p-4 text-sm">
        <Row label="Titel gesamt" value={items?.length ?? '…'} />
        <Row label="Offene Syncs" value={s?.pending ?? 0} />
        {!!s?.quarantined && <Row label="Vom Server abgelehnt" value={s.quarantined} />}
        <Row
          label="Letzter Sync"
          value={
            s?.lastSyncedAt
              ? new Date(s.lastSyncedAt).toLocaleTimeString('de-DE')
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
            Benachrichtigung bei neuen Folgen
            <span className="block text-xs text-muted">
              {push === 'denied'
                ? 'Im Browser blockiert — in den Website-Einstellungen erlauben'
                : 'Push, wenn eine Folge deiner laufenden Serien ausgestrahlt wird'}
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
          Spoiler-Schutz
          <span className="block text-xs text-muted">
            Titel &amp; Bilder ungesehener Folgen unscharf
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
          Sound-Effekt beim Loggen
          <span className="block text-xs text-muted">Leiser „Tick" bei „+1"</span>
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
          Aus Letterboxd importieren
        </button>
        <button
          onClick={() => setNetflixOpen(true)}
          className="w-full rounded-lg border border-border py-2.5 text-sm"
        >
          Aus Netflix importieren
        </button>
        <div className="flex gap-2">
          <button
            onClick={() => void exportJson()}
            className="flex-1 rounded-lg border border-border py-2.5 text-sm"
          >
            Export JSON
          </button>
          <button
            onClick={() => void exportCsv()}
            className="flex-1 rounded-lg border border-border py-2.5 text-sm"
          >
            Export CSV
          </button>
        </div>
        {!localOnly && (
          <button
            onClick={() => void refreshAll({ force: true })}
            className="w-full rounded-lg border border-border py-2.5 text-sm"
          >
            Jetzt synchronisieren &amp; neue Folgen prüfen
          </button>
        )}
        {!localOnly && (!!s?.quarantined || !!s?.error) && (
          <button
            onClick={() => void retryFailedSync()}
            className="w-full rounded-lg border border-accent bg-accent-soft py-2.5 text-sm"
          >
            Abgelehnte erneut senden
          </button>
        )}
        <button
          onClick={async () => {
            if (confirm('Lokalen Cache leeren und neu laden? (Server-Daten bleiben)')) {
              await resetSyncCache()
              location.reload()
            }
          }}
          className="w-full rounded-lg border border-border py-2.5 text-sm text-muted"
        >
          Lokalen Cache zurücksetzen
        </button>
        {!localOnly && (
          <button
            onClick={() => setPasswordOpen(true)}
            className="w-full rounded-lg border border-border py-2.5 text-sm"
          >
            Passwort ändern
          </button>
        )}
        {!localOnly && (
          <button
            onClick={() => void logout()}
            disabled={leaving}
            className="w-full rounded-lg border border-danger/40 py-2.5 text-sm text-danger disabled:opacity-50"
          >
            {leaving ? 'Melde ab…' : 'Abmelden'}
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
