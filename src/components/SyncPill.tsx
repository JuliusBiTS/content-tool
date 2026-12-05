import { useEffect, useState } from 'react'
import { subscribeSync, type SyncState } from '../lib/sync'
import { refreshAll } from '../lib/refresh'
import { useRefreshState } from '../hooks/useRefresh'
import { useAuth } from '../lib/auth'
import { Icon } from './Icon'
import { tr } from '../lib/i18n'

/** Status + manual "update everything now" button. */
export function SyncPill() {
  const { localOnly } = useAuth()
  const [s, setS] = useState<SyncState | null>(null)
  const refresh = useRefreshState()
  useEffect(() => subscribeSync(setS), [])

  if (!s) return null

  const busy = s.syncing || refresh.refreshing

  let label = tr('Aktuell', 'Up to date')
  let color = 'text-muted'
  if (localOnly) {
    label = tr('Nur lokal', 'Local only')
  } else if (!s.online) {
    label = 'Offline'
    color = 'text-danger'
  } else if (busy) {
    label = tr('Aktualisiere…', 'Updating…')
    color = 'text-accent'
  } else if (s.pending > 0) {
    label = tr(`${s.pending} offen`, `${s.pending} pending`)
    color = 'text-accent'
  } else if (s.error) {
    label = tr('Sync-Fehler', 'Sync error')
    color = 'text-danger'
  }

  return (
    <button
      type="button"
      disabled={localOnly || busy || !s.online}
      onClick={() => void refreshAll({ force: true })}
      title={tr('Jetzt synchronisieren & neue Folgen prüfen', 'Sync now & check for new episodes')}
      className={`flex items-center gap-1.5 text-xs ${color} disabled:cursor-default`}
    >
      <span className={'inline-block ' + (busy ? 'animate-spin' : '')} aria-hidden>
        <Icon name="refresh" />
      </span>
      {label}
    </button>
  )
}
